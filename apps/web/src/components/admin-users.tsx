"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, ok } from "@/lib/api";
import { ErrorText, PageHeader } from "./ui";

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

/** Every account on the instance, with sign-up and activity at a glance. */
export function AdminUsers() {
  const query = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => (await ok(api.admin.users.$get())).json(),
  });
  const users = query.data?.users;
  const [now] = useState(Date.now);
  const within = (iso: string | null, days: number) => iso !== null && now - Date.parse(iso) < days * DAY;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Accounts" eyebrow="Instance" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Accounts" value={users?.length ?? "–"} />
        <Stat label="New, last 7 days" value={users?.filter((u) => within(u.createdAt, 7)).length ?? "–"} />
        <Stat label="Active, last 7 days" value={users?.filter((u) => within(u.lastActiveAt, 7)).length ?? "–"} />
      </div>

      {query.isError && <ErrorText>Could not load accounts. Reload to try again.</ErrorText>}

      <section className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="label px-4 py-3 font-normal">Account</th>
              <th className="label px-4 py-3 font-normal">Joined</th>
              <th className="label px-4 py-3 font-normal">Last active</th>
              <th className="label px-4 py-3 text-right font-normal">Workouts</th>
            </tr>
          </thead>
          <tbody>
            {users?.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-b-0">
                <td className="px-4 py-3">
                  <span className="flex flex-col">
                    <span className="font-medium">{u.name}</span>
                    <span className="text-muted">{u.email}</span>
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{dateFormat.format(new Date(u.createdAt))}</td>
                <td className="px-4 py-3 whitespace-nowrap text-muted">{formatAgo(u.lastActiveAt, now)}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">{u.workouts}</td>
              </tr>
            ))}
            {query.isPending && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-muted">
                  Loading accounts…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
