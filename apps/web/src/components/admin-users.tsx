"use client";

import { useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { Fragment, useState } from "react";
import { api, ok } from "@/lib/api";
import { TIER_NAMES } from "@/lib/plans";
import { AdminAccount, AuditLog, PurgeNow } from "./admin-account";
import { ErrorText, PageHeader } from "./ui";

type AdminUsersResponse = InferResponseType<typeof api.admin.users.$get, 200>;
export type AdminUser = AdminUsersResponse["users"][number];
export type AdminPlans = AdminUsersResponse["plans"];

const DAY = 24 * 60 * 60 * 1000;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const relativeFormat = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "today", "yesterday", "3 days ago", then a plain date after a month. */
function formatAgo(iso: string | null, now: number) {
  if (!iso) return "Never";
  const days = Math.floor((now - Date.parse(iso)) / DAY);
  if (days < 1) return "Today";
  if (days < 31) return relativeFormat.format(-days, "day");
  return dateFormat.format(new Date(iso));
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface px-4 py-3.5">
      <span className="label">{label}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/** Plan, closed and held markers beside an account's name. Free shows nothing. */
function Status({ user }: { user: AdminUser }) {
  if (!user.deletionRequestedAt && !user.hold && user.plan.tier === "free") return null;
  return (
    <span className="flex flex-wrap gap-1.5 pt-1">
      {user.plan.tier !== "free" && (
        <span className="rounded bg-raised px-1.5 py-0.5 text-xs font-medium">{TIER_NAMES[user.plan.tier]}</span>
      )}
      {user.purgeAfter && (
        <span className="rounded bg-danger-soft px-1.5 py-0.5 text-xs text-danger">
          Closed · purge {dateFormat.format(new Date(user.purgeAfter))}
        </span>
      )}
      {user.hold && <span className="rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent">Legal hold</span>}
    </span>
  );
}

/** Every account on the instance, with sign-up and activity at a glance. */
export function AdminUsers() {
  const query = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => (await ok(api.admin.users.$get())).json(),
  });
  const users = query.data?.users;
  const [now] = useState(Date.now);
  const [managing, setManaging] = useState<string>();
  const within = (iso: string | null, days: number) => iso !== null && now - Date.parse(iso) < days * DAY;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Accounts" eyebrow="Instance" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Accounts" value={users?.length ?? "–"} />
        <Stat label="New, last 7 days" value={users?.filter((u) => within(u.createdAt, 7)).length ?? "–"} />
        <Stat label="Active, last 7 days" value={users?.filter((u) => within(u.lastActiveAt, 7)).length ?? "–"} />
        <Stat label="Pro or Athlete" value={users?.filter((u) => u.plan.tier !== "free").length ?? "–"} />
      </div>

      {query.isError && <ErrorText>Could not load accounts. Reload to try again.</ErrorText>}

      <section className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="label px-4 py-3 font-normal">Account</th>
              <th className="label px-4 py-3 font-normal">Joined</th>
              <th className="label px-4 py-3 font-normal">Last active</th>
              <th className="label px-4 py-3 text-right font-normal">Workouts</th>
              <th className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users?.map((u) => (
              <Fragment key={u.id}>
                <tr className="border-b border-line last:border-b-0">
                  <td className="px-4 py-3">
                    <span className="flex flex-col">
                      <span className="font-medium">{u.name}</span>
                      <span className="text-muted">{u.email}</span>
                      <Status user={u} />
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{dateFormat.format(new Date(u.createdAt))}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">{formatAgo(u.lastActiveAt, now)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{u.workouts}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      aria-expanded={managing === u.id}
                      onClick={() => setManaging(managing === u.id ? undefined : u.id)}
                      className="rounded-md px-3 py-1.5 text-sm font-semibold text-accent hover:bg-raised"
                    >
                      {managing === u.id ? "Close" : "Manage"}
                    </button>
                  </td>
                </tr>
                {managing === u.id && (
                  <tr className="border-b border-line bg-background last:border-b-0">
                    <td colSpan={5} className="px-4 py-4">
                      {query.data && <AdminAccount user={u} plans={query.data.plans} />}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {query.isPending && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted">
                  Loading accounts…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <PurgeNow />
      <AuditLog />
    </div>
  );
}
