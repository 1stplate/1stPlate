"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { AdminPhotos } from "./admin-photos";
import { AdminPlan } from "./admin-plan";
import type { AdminPlans, AdminUser } from "./admin-users";
import { Button, DetailList, ErrorText, Field, Input, Textarea } from "./ui";

type AuditEntry = InferResponseType<typeof api.admin.audit.$get, 200>["entries"][number];

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const actionLabels: Record<AuditEntry["action"], string> = {
  deletion_requested: "Deleted by user",
  restored: "Restored by user",
  purged: "Purged",
  hold_placed: "Legal hold placed",
  hold_lifted: "Legal hold lifted",
  exported: "Data exported",
  plan_changed: "Plan changed",
  license_issued: "Licence key issued",
  photo_viewed: "Photo viewed",
  photo_removed: "Photo removed",
  photo_quarantined: "Photo quarantined",
  photo_restored: "Photo restored",
  lift_approved: "Lift approved",
  lift_rejected: "Lift rejected",
};

function actorLabel(entry: AuditEntry) {
  if (entry.action === "purged" && entry.actorEmail) return `${entry.actorEmail} (deleted now)`;
  if (!entry.actorEmail) return entry.action === "purged" ? "Purge job" : "Automatic";
  return entry.actorId === entry.userId ? "The user" : entry.actorEmail;
}

/** Status, plan, legal hold, export and history for one account. Opened from its row. */
export function AdminAccount({ user, plans }: { user: AdminUser; plans: AdminPlans }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<"hold" | "lift" | "delete">();
  const [confirmEmail, setConfirmEmail] = useState("");
  const [reason, setReason] = useState("");

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
  };
  const hold = useMutation({
    mutationFn: async () => {
      const param = { id: user.id };
      const json = { reason: reason.trim() };
      return form === "lift"
        ? (await ok(api.admin.users[":id"].hold.lift.$post({ param, json }))).json()
        : (await ok(api.admin.users[":id"].hold.$post({ param, json }))).json();
    },
    onSuccess: () => {
      setForm(undefined);
      setReason("");
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: async () =>
      (
        await ok(
          api.admin.users[":id"].delete.$post({ param: { id: user.id }, json: { reason: reason.trim(), email: confirmEmail.trim() } }),
        )
      ).json(),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async () => {
      const res = await ok(api.admin.users[":id"].export.$get({ param: { id: user.id } }));
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name ?? `1stplate-account-${user.id}.json`;
      link.click();
      URL.revokeObjectURL(url);
    },
    onSuccess: refresh,
  });

  const status =
    user.state === "active" || !user.deletionRequestedAt
      ? "Open"
      : user.state === "gone"
        ? "Closed; grace period over, awaiting purge or kept by a legal hold"
        : `Closed by the user on ${dateFormat.format(new Date(user.deletionRequestedAt))}`;

  function open(which: "hold" | "lift" | "delete") {
    hold.reset();
    remove.reset();
    setReason("");
    setConfirmEmail("");
    setForm(which);
  }

  return (
    <div className="flex flex-col gap-4">
      <DetailList
        items={[
          { label: "Status", value: status },
          {
            label: "Purge",
            value: user.purgeAfter ? dateFormat.format(new Date(user.purgeAfter)) : null,
            note: user.purgeAfter && user.hold ? "Skipped while the hold is on" : undefined,
          },
          {
            label: "Legal hold",
            value: user.hold ? user.hold.reason : "None",
            note: user.hold
              ? `Placed ${user.hold.placedAt ? dateFormat.format(new Date(user.hold.placedAt)) : ""} by ${user.hold.placedByEmail}`
              : undefined,
          },
        ]}
      />

      {form === "delete" ? (
        <form
          className="flex flex-col gap-3 rounded-xl border border-danger p-4"
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate();
          }}
        >
          <p className="text-sm">
            This permanently deletes {user.email} and all of its data now, with no grace period. It can&apos;t be undone.
            The user is not emailed.
          </p>
          <Field label="Reason">
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
          </Field>
          <Field label="Type the account's email to confirm">
            <Input value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" required />
          </Field>
          <ErrorText>
            {remove.isError && "Could not delete. The admin account, and accounts under legal hold, can't be deleted."}
          </ErrorText>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="danger"
              disabled={
                remove.isPending || reason.trim().length < 3 || confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()
              }
            >
              {remove.isPending ? "Deleting…" : "Delete permanently"}
            </Button>
            <Button type="button" variant="secondary" disabled={remove.isPending} onClick={() => setForm(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : form ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            hold.mutate();
          }}
        >
          <p className="text-sm text-muted">
            {form === "hold"
              ? "A held account is never purged. If its user deletes it, it closes for them as usual, but the data stays until the hold is lifted. The user is not told."
              : "Once lifted, an account that was deleted and is past its grace period is purged on the next run."}
          </p>
          <Field label={form === "hold" ? "Reason for the hold" : "Reason for lifting it"}>
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
          </Field>
          <ErrorText>{hold.isError && "Could not save. Reload and try again."}</ErrorText>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={hold.isPending || reason.trim().length < 3}>
              {form === "hold" ? "Place hold" : "Lift hold"}
            </Button>
            <Button type="button" variant="secondary" disabled={hold.isPending} onClick={() => setForm(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => open(user.hold ? "lift" : "hold")}>
            {user.hold ? "Lift legal hold" : "Place legal hold"}
          </Button>
          <Button variant="secondary" onClick={() => download.mutate()} disabled={download.isPending}>
            {download.isPending ? "Preparing…" : "Download data (JSON)"}
          </Button>
          {!user.hold && (
            <Button variant="danger" onClick={() => open("delete")}>
              Delete account
            </Button>
          )}
        </div>
      )}
      <ErrorText>{download.isError && "Could not export this account. Try again."}</ErrorText>

      <AdminPlan user={user} plans={plans} />

      {user.photos > 0 && <AdminPhotos user={user} />}

      <AuditLog userId={user.id} />
    </div>
  );
}

/** The account audit log: everything for one account, or the latest entries for all. */
export function AuditLog({ userId }: { userId?: string }) {
  const query = useQuery({
    queryKey: ["admin", "audit", userId ?? "all"],
    queryFn: async () => (await ok(api.admin.audit.$get({ query: userId ? { userId } : {} }))).json(),
  });
  const entries = query.data?.entries;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">{userId ? "History" : "Account log"}</h2>
      {query.isError && <ErrorText>Could not load the log.</ErrorText>}
      {entries?.length === 0 && <p className="text-sm text-muted">Nothing yet.</p>}
      {entries && entries.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="label px-4 py-2.5 font-normal">When</th>
                {!userId && <th className="label px-4 py-2.5 font-normal">Account</th>}
                <th className="label px-4 py-2.5 font-normal">What</th>
                <th className="label px-4 py-2.5 font-normal">By</th>
                <th className="label px-4 py-2.5 font-normal">Reason</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-line align-top last:border-b-0">
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{timeFormat.format(new Date(e.createdAt))}</td>
                  {!userId && <td className="px-4 py-2.5">{e.userEmail}</td>}
                  <td className="px-4 py-2.5 whitespace-nowrap">{actionLabels[e.action]}</td>
                  <td className="px-4 py-2.5">{actorLabel(e)}</td>
                  <td className="px-4 py-2.5 whitespace-pre-wrap text-muted">{e.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Run the purge now instead of waiting for the schedule. */
export function PurgeNow() {
  const queryClient = useQueryClient();
  const purge = useMutation({
    mutationFn: async () => (await ok(api.admin.purge.$post())).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
  const result = purge.data;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="label">Purge</h2>
      <p className="text-sm text-muted">
        Accounts closed more than 30 days ago are permanently deleted every few hours, except those under a legal
        hold. Run it now to check.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={() => purge.mutate()} disabled={purge.isPending}>
          {purge.isPending ? "Purging…" : "Run purge now"}
        </Button>
        {result && (
          <span className="text-sm text-muted">
            {result.ran
              ? `Purged ${result.purged}, kept by a hold ${result.held}, failed ${result.failed}.`
              : "Another purge was already running."}
          </span>
        )}
      </div>
      <ErrorText>{purge.isError && "The purge failed. See the server log."}</ErrorText>
    </section>
  );
}
