"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText, Field, Input, PageHeader, SectionHeading, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";

type Connections = InferResponseType<typeof api.connections.$get, 200>;
const KEY = ["connections"];

const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const date = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : null);

/** Connect AI apps (Claude and others) to the MCP server, and manage what's connected. */
export default function AiCoachPage() {
  const data = useQuery({ queryKey: KEY, queryFn: async () => (await ok(api.connections.$get())).json() });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="AI coach" eyebrow={<Link href="/profile">Profile</Link>} />
      <p className="-mt-4 text-muted">
        Connect Claude or another AI app that supports MCP. It can read your training and update workouts, templates,
        routines, goals and targets for you.
      </p>
      {data.isPending && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{data.isError && "Could not load your connections."}</ErrorText>
      {data.data && (
        <>
          {data.data.mcpAllowed ? (
            <HowTo data={data.data} />
          ) : (
            <p className="rounded-xl border border-line bg-surface p-4 text-sm">
              AI coach connections are part of the Pro plan. Tokens still work with the API.{" "}
              <Link href="/profile" className="font-medium text-accent">
                See your plan
              </Link>
            </p>
          )}
          <Tokens data={data.data} />
          {data.data.apps.length > 0 && <Apps data={data.data} />}
        </>
      )}
    </div>
  );
}

function Copyable({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-2 pl-3">
      <code className="min-w-0 flex-1 overflow-x-auto text-sm whitespace-nowrap">{value}</code>
      <button
        type="button"
        className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-accent hover:bg-raised"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function HowTo({ data }: { data: Connections }) {
  const url = data.mcpUrl ?? "";
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Connect" />
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Server address</h3>
        <Copyable value={url} />
      </div>
      {data.oauth && (
        <div className="flex flex-col gap-1 text-sm">
          <h3 className="font-semibold">Claude (web, desktop and mobile)</h3>
          <p className="text-muted">
            In Claude, open Settings → Connectors → Add custom connector, paste the address, then sign in here when asked.
          </p>
        </div>
      )}
      <div className="flex flex-col gap-1 text-sm">
        <h3 className="font-semibold">Claude Code and other apps</h3>
        <p className="text-muted">Make a token below. You&apos;ll get a command to paste.</p>
      </div>
    </section>
  );
}

function Tokens({ data }: { data: Connections }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [days, setDays] = useState("90");
  const [made, setMade] = useState<string>();
  const create = useMutation({
    mutationFn: async () =>
      (await ok(api.connections.tokens.$post({ json: { name: name.trim(), expiresInDays: days === "never" ? null : Number(days) } }))).json(),
    onSuccess: (res) => {
      setMade(res.token);
      setName("");
      queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const revoke = useMutation({
    mutationFn: async (id: string) => ok(api.connections.tokens[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Tokens" description="For Claude Code, scripts and apps you set up by hand. Treat them like a password." />
      {made && (
        <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft/40 p-4">
          <p className="text-sm font-semibold">Copy your token now. It won&apos;t be shown again.</p>
          <Copyable value={made} />
          {data.mcpAllowed && (
            <>
              <p className="text-sm text-muted">Claude Code:</p>
              <Copyable value={`claude mcp add --transport http 1stplate ${data.mcpUrl} --header "Authorization: Bearer ${made}"`} />
            </>
          )}
          <div>
            <Button variant="secondary" onClick={() => setMade(undefined)}>
              Done
            </Button>
          </div>
        </div>
      )}
      {data.tokens.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {data.tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">
                  {t.name} <span className="font-normal text-muted">…{t.hint}</span>
                </span>
                <span className="text-xs text-muted">
                  {t.lastUsedAt ? `Last used ${date(t.lastUsedAt)}` : "Never used"} ·{" "}
                  {t.expiresAt ? `Expires ${date(t.expiresAt)}` : "Never expires"}
                </span>
              </span>
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-danger hover:bg-raised disabled:opacity-50"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(t.id)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create.mutate();
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude Code on laptop" maxLength={60} required />
        </Field>
        <Field label="Expires">
          <Select value={days} onChange={(e) => setDays(e.target.value)} className="w-auto!">
            <option value="30">In 30 days</option>
            <option value="90">In 90 days</option>
            <option value="366">In a year</option>
            <option value="never">Never</option>
          </Select>
        </Field>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Making…" : "Make token"}
        </Button>
      </form>
      <ErrorText>{(create.isError && "Could not make a token. Try again.") || (revoke.isError && "Could not revoke. Try again.")}</ErrorText>
    </section>
  );
}

function Apps({ data }: { data: Connections }) {
  const queryClient = useQueryClient();
  const disconnect = useMutation({
    mutationFn: async (clientId: string) => ok(api.connections.apps.disconnect.$post({ json: { clientId } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Connected apps" />
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {data.apps.map((a) => (
          <li key={a.clientId} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{a.name}</span>
              {a.since && <span className="text-xs text-muted">Since {date(a.since)}</span>}
            </span>
            <button
              type="button"
              className="shrink-0 rounded-md px-2 py-1 text-sm font-semibold text-danger hover:bg-raised disabled:opacity-50"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate(a.clientId)}
            >
              Disconnect
            </button>
          </li>
        ))}
      </ul>
      <ErrorText>{disconnect.isError && "Could not disconnect. Try again."}</ErrorText>
    </section>
  );
}
