"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { type Tier, TIER_NAMES, TIERS } from "@/lib/plans";
import type { AdminPlans, AdminUser } from "./admin-users";
import { Button, DetailList, ErrorText, Field, Input, Select } from "./ui";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const sourceLabels: Record<NonNullable<AdminUser["plan"]["stored"]>["source"], string> = {
  manual: "Set by an admin",
  key: "Licence key",
  billing: "Billing",
};

const KEY_LENGTHS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 180, label: "6 months" },
  { days: 365, label: "1 year" },
];

/** The account's plan, a form to change it by hand, and licence keys for its desktop app. */
export function AdminPlan({ user, plans }: { user: AdminUser; plans: AdminPlans }) {
  const stored = user.plan.stored;
  const lapsed = stored !== null && user.plan.tier === "free";
  const [editing, setEditing] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Plan</h2>
      <DetailList
        items={[
          {
            label: "Plan",
            value: TIER_NAMES[user.plan.tier],
            note: lapsed
              ? `${TIER_NAMES[stored.tier]} ended${stored.expiresAt ? ` ${dateFormat.format(new Date(stored.expiresAt))}` : ""}`
              : stored
                ? [
                    sourceLabels[stored.source],
                    stored.expiresAt ? `until ${dateFormat.format(new Date(stored.expiresAt))}` : "no end date",
                    stored.note,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : undefined,
          },
        ]}
      />
      {!plans.enforced && (
        <p className="text-sm text-muted">
          Plans aren&apos;t enforced on this instance (HOSTED_PLANS is off), so every account already has everything.
        </p>
      )}
      {plans.enforced &&
        (editing ? (
          <PlanForm user={user} onDone={() => setEditing(false)} />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Change plan
            </Button>
          </div>
        ))}
      {plans.canIssueLicenses && <IssueKey user={user} />}
    </section>
  );
}

function PlanForm({ user, onDone }: { user: AdminUser; onDone: () => void }) {
  const queryClient = useQueryClient();
  const stored = user.plan.stored;
  const [tier, setTier] = useState<Tier>(user.plan.tier);
  const [ends, setEnds] = useState(stored?.expiresAt && user.plan.tier !== "free" ? stored.expiresAt.slice(0, 10) : "");
  const [note, setNote] = useState(user.plan.tier !== "free" ? (stored?.note ?? "") : "");
  const save = useMutation({
    mutationFn: async () =>
      (
        await ok(
          api.admin.users[":id"].plan.$put({
            param: { id: user.id },
            // The grant runs to the end of the chosen day, UTC.
            json: { tier, expiresAt: ends ? `${ends}T23:59:59Z` : null, note: note.trim() || null },
          }),
        )
      ).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
      onDone();
    },
  });
  const today = new Date().toISOString().slice(0, 10);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Plan">
          <Select value={tier} onChange={(e) => setTier(e.target.value as Tier)}>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {TIER_NAMES[t]}
              </option>
            ))}
          </Select>
        </Field>
        {tier !== "free" && (
          <>
            <Field label="Ends (optional)">
              <Input type="date" min={today} value={ends} onChange={(e) => setEnds(e.target.value)} />
            </Field>
            <Field label="Note">
              <Input value={note} maxLength={500} placeholder="e.g. Beta tester" onChange={(e) => setNote(e.target.value)} />
            </Field>
          </>
        )}
      </div>
      <p className="text-sm text-muted">
        {tier === "free"
          ? "Free removes any grant. The account keeps everything it has stored."
          : "The account moves back to Free when the grant ends. The change is logged."}
      </p>
      <ErrorText>{save.isError && "Could not save. Reload and try again."}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save plan"}
        </Button>
        <Button type="button" variant="secondary" disabled={save.isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Issue a signed key the account can paste into its desktop or self-hosted copy. */
function IssueKey({ user }: { user: AdminUser }) {
  const queryClient = useQueryClient();
  const [tier, setTier] = useState<"pro" | "athlete">(user.plan.tier === "athlete" ? "athlete" : "pro");
  const [days, setDays] = useState(90);
  const [copied, setCopied] = useState(false);
  const issue = useMutation({
    mutationFn: async () =>
      (await ok(api.admin.users[":id"].license.$post({ param: { id: user.id }, json: { tier, days } }))).json(),
    onSuccess: () => {
      setCopied(false);
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-muted">
        A licence key unlocks hosted add-ons from this person&apos;s desktop or self-hosted copy. It never limits what
        runs on their own machine. Keys can&apos;t be revoked, so keep beta keys short.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Key for">
          <Select value={tier} onChange={(e) => setTier(e.target.value as "pro" | "athlete")}>
            <option value="pro">{TIER_NAMES.pro}</option>
            <option value="athlete">{TIER_NAMES.athlete}</option>
          </Select>
        </Field>
        <Field label="Valid for">
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {KEY_LENGTHS.map((l) => (
              <option key={l.days} value={l.days}>
                {l.label}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex items-end">
          <Button variant="secondary" disabled={issue.isPending} onClick={() => issue.mutate()}>
            {issue.isPending ? "Issuing…" : "Issue key"}
          </Button>
        </div>
      </div>
      {issue.data && (
        <div className="flex flex-col gap-2">
          <textarea
            readOnly
            rows={3}
            value={issue.data.key}
            aria-label="Licence key"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-lg border border-line bg-background px-3 py-2 font-mono text-xs break-all"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(issue.data.key);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy key"}
            </Button>
            <span className="text-sm text-muted">
              Expires {dateFormat.format(new Date(issue.data.expiresAt))}. Send it to the person; it isn&apos;t shown
              again.
            </span>
          </div>
        </div>
      )}
      <ErrorText>{issue.isError && "Could not issue a key. Try again."}</ErrorText>
    </div>
  );
}
