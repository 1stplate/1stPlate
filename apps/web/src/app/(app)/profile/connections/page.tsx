"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorText, Field, Input, PageHeader, SectionHeading, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { API_DOCS_URL } from "@/lib/links";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/webhooks";

type Connections = InferResponseType<typeof api.connections.$get, 200>;
const KEY = ["connections"];

const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const date = (iso: string | null) => (iso ? dateFormat.format(new Date(iso)) : null);

/** Connect AI apps (Claude and others), scripts and webhooks, and manage what's connected. */
export default function ConnectionsPage() {
  const data = useQuery({ queryKey: KEY, queryFn: async () => (await ok(api.connections.$get())).json() });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Connections" eyebrow={<Link href="/profile">Profile</Link>} />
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
          {data.data.apps.length > 0 && <Apps data={data.data} />}
          <Tokens data={data.data} />
          <Webhooks />
          <section className="flex flex-col gap-2">
            <SectionHeading title="API" />
            <p className="text-sm text-muted">
              Everything the app does is in the API. Send a token in the <code>Authorization</code> header.{" "}
              <a href={API_DOCS_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-accent">
                API docs
              </a>
            </p>
          </section>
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
      <SectionHeading
        title="AI coach"
        description="Connect Claude or another app that supports MCP. It can read your training and update workouts, templates, routines, goals and targets."
      />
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

type Webhook = InferResponseType<typeof api.webhooks.$get, 200>[number];
const HOOKS = ["webhooks"];

function Webhooks() {
  const queryClient = useQueryClient();
  const hooks = useQuery({ queryKey: HOOKS, queryFn: async () => (await ok(api.webhooks.$get())).json() });
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<string>();
  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Webhooks" description="We send a signed POST to your address when something changes." />
      {secret && (
        <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft/40 p-4">
          <p className="text-sm font-semibold">Copy the signing secret now. It won&apos;t be shown again.</p>
          <Copyable value={secret} />
          <p className="text-sm text-muted">
            Check the <code>1stPlate-Signature</code> header with it.{" "}
            <a href={`${API_DOCS_URL}#webhooks`} target="_blank" rel="noopener noreferrer" className="font-medium text-accent">
              How
            </a>
          </p>
          <div>
            <Button variant="secondary" onClick={() => setSecret(undefined)}>
              Done
            </Button>
          </div>
        </div>
      )}
      <ErrorText>{hooks.isError && "Could not load webhooks."}</ErrorText>
      {hooks.data && hooks.data.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {hooks.data.map((h) => (
            <WebhookRow key={h.id} hook={h} onChange={() => queryClient.invalidateQueries({ queryKey: HOOKS })} />
          ))}
        </ul>
      )}
      {adding ? (
        <AddWebhook
          onDone={(s) => {
            setAdding(false);
            if (s) setSecret(s);
            queryClient.invalidateQueries({ queryKey: HOOKS });
          }}
        />
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add webhook
          </Button>
        </div>
      )}
    </section>
  );
}

function WebhookRow({ hook, onChange }: { hook: Webhook; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<string>();
  const deliveries = useQuery({
    queryKey: [...HOOKS, hook.id, "deliveries"],
    queryFn: async () => (await ok(api.webhooks[":id"].deliveries.$get({ param: { id: hook.id } }))).json(),
    enabled: open,
  });
  const test = useMutation({
    mutationFn: async () => (await ok(api.webhooks[":id"].test.$post({ param: { id: hook.id } }))).json(),
    onSuccess: (r) => {
      setResult(r.delivered ? "Test delivered." : `Test failed: ${r.error ?? "no response"}`);
      onChange();
      deliveries.refetch();
    },
  });
  const toggle = useMutation({
    mutationFn: async () => ok(api.webhooks[":id"].$patch({ param: { id: hook.id }, json: { enabled: Boolean(hook.disabledAt) } })),
    onSuccess: onChange,
  });
  const remove = useMutation({
    mutationFn: async () => ok(api.webhooks[":id"].$delete({ param: { id: hook.id } })),
    onSuccess: onChange,
  });
  const status = hook.disabledAt ? "Off" : hook.failures > 0 ? `Failing (${hook.failures} in a row)` : "On";
  const events = hook.events.includes("*") ? "All events" : `${hook.events.length} event${hook.events.length === 1 ? "" : "s"}`;
  const busy = test.isPending || toggle.isPending || remove.isPending;
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <button type="button" className="flex min-w-0 flex-col text-left" onClick={() => setOpen(!open)}>
          <span className="truncate text-sm font-medium">{hook.url}</span>
          <span className={`text-xs ${hook.failures > 0 && !hook.disabledAt ? "text-danger" : "text-muted"}`}>
            {status} · {events}
          </span>
        </button>
        <div className="flex shrink-0 gap-1">
          {[
            { label: "Test", run: () => test.mutate(), hide: Boolean(hook.disabledAt) },
            { label: hook.disabledAt ? "Turn on" : "Turn off", run: () => toggle.mutate() },
            { label: "Delete", run: () => remove.mutate(), danger: true },
          ]
            .filter((a) => !a.hide)
            .map((a) => (
              <button
                key={a.label}
                type="button"
                disabled={busy}
                onClick={a.run}
                className={`rounded-md px-2 py-1 text-sm font-semibold hover:bg-raised disabled:opacity-50 ${a.danger ? "text-danger" : "text-accent"}`}
              >
                {a.label}
              </button>
            ))}
        </div>
      </div>
      {result && <p className="text-xs text-muted">{result}</p>}
      <ErrorText>{(test.isError || toggle.isError || remove.isError) && "That didn't work. Try again."}</ErrorText>
      {open && (
        <div className="flex flex-col gap-1 text-xs text-muted">
          {deliveries.isError && <span>Could not load what was sent.</span>}
          {deliveries.data?.length === 0 && <span>Nothing sent yet.</span>}
          {deliveries.data?.map((d) => (
            <span key={d.id}>
              {new Date(d.createdAt).toLocaleString()} · {d.event} ·{" "}
              {d.deliveredAt ? "delivered" : d.nextAttemptAt ? `failed (${d.lastError}), retrying` : `failed (${d.lastError})`}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

function AddWebhook({ onDone }: { onDone: (secret?: string) => void }) {
  const [url, setUrl] = useState("");
  const [all, setAll] = useState(true);
  const [picked, setPicked] = useState<Set<WebhookEvent>>(new Set(["workout.finished"]));
  const create = useMutation({
    mutationFn: async () => {
      const res = await api.webhooks.$post({ json: { url: url.trim(), events: all ? ["*"] : [...picked] } });
      const body = await res.json();
      if (!res.ok) throw new Error("message" in body && typeof body.message === "string" ? `The address ${body.message}.` : "Could not add the webhook.");
      return body as { secret: string };
    },
    onSuccess: (r) => onDone(r.secret),
  });
  return (
    <form
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <Field label="Address">
        <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/1stplate" required />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Events</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={all} onChange={() => setAll(true)} /> All events
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={!all} onChange={() => setAll(false)} /> Choose
        </label>
        {!all && (
          <div className="grid gap-1 pl-6 sm:grid-cols-2">
            {WEBHOOK_EVENTS.map((e) => (
              <label key={e.name} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.has(e.name)}
                  onChange={() => {
                    const next = new Set(picked);
                    if (next.has(e.name)) next.delete(e.name);
                    else next.add(e.name);
                    setPicked(next);
                  }}
                />
                {e.label}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <ErrorText>{create.error?.message}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={create.isPending || (!all && picked.size === 0)}>
          {create.isPending ? "Adding…" : "Add"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => onDone()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
