"use client";

import Link from "next/link";
import { use, useState } from "react";
import { showMetric } from "@/components/measurements";
import { ProgressChart } from "@/components/progress-chart";
import { ErrorText, PageHeader } from "@/components/ui";
import { displayScale, formatDay, toInput, useGoals } from "@/lib/goals";
import { useDeleteMeasurement, useMeasurements } from "@/lib/measurements";
import { GOAL_METRICS, isHeart, METRICS, type Metric } from "@/lib/metrics";
import { useProfile } from "@/lib/profile";
import { dayKey } from "@/lib/schedule";

/** Every reading of one body, size or heart metric. */
export default function TrendPage({ params }: PageProps<"/readiness/trend/[metric]">) {
  const metric = use(params).metric as Metric;
  if (!GOAL_METRICS.includes(metric)) return <p className="text-sm text-muted">There&apos;s no such measurement.</p>;
  return <Trend metric={metric} />;
}

function Trend({ metric }: { metric: Metric }) {
  const profile = useProfile().data;
  const readings = useMeasurements(metric, 365);
  const remove = useDeleteMeasurement();
  const goal = useGoals().data?.find((g) => g.metric === metric && !g.abandonedAt);
  const [confirming, setConfirming] = useState<string>();
  const subject = { kind: "measurement", metric } as const;
  const back = isHeart(metric) ? { href: "/readiness/heart", label: "Heart" } : { href: "/readiness/body", label: "Body" };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href={back.href} className="text-sm text-muted hover:text-foreground">
        ← {back.label}
      </Link>
      <PageHeader title={METRICS[metric].label} />
      <ErrorText>{readings.isError && "Could not load these. Reload to try again."}</ErrorText>
      {!readings.isError && (!readings.data || !profile) && <p className="text-sm text-muted">Loading…</p>}
      {readings.data?.length === 0 && <p className="text-sm text-muted">Nothing logged yet.</p>}
      {readings.data && readings.data.length > 0 && profile && (
        <>
          <div className="rounded-xl border border-line bg-surface p-4">
            <ProgressChart
              points={[...readings.data].reverse().map((r) => ({ date: new Date(r.recordedAt), value: r.value, label: "" }))}
              title={METRICS[metric].label}
              format={(v) => toInput(subject, v, profile.unitSystem)}
              formatDate={(d) => new Intl.DateTimeFormat(undefined, { timeZone: profile.timezone, day: "numeric", month: "short", year: "2-digit" }).format(d)}
              scale={displayScale(subject, profile.unitSystem)}
              goal={goal?.target}
            />
          </div>
          {!goal && (
            <Link href={`/profile/goals?add&metric=${metric}`} className="self-start text-sm font-semibold text-accent">
              Set a goal
            </Link>
          )}
          <ErrorText>{remove.isError && "Could not delete. Try again."}</ErrorText>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {readings.data.map((r) => {
              const day = formatDay(dayKey(new Date(r.recordedAt), profile.timezone));
              return (
                <li key={r.id} className="flex min-h-12 items-center gap-3 px-4 py-2">
                  <span className="flex-1 text-sm">{day}</span>
                  <span className="font-mono text-sm">{showMetric(metric, r.value, profile.unitSystem)}</span>
                  {confirming === r.id ? (
                    <span className="flex gap-2 text-sm font-medium">
                      <button type="button" className="text-danger" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>
                        Delete
                      </button>
                      <button type="button" className="text-muted" onClick={() => setConfirming(undefined)}>
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button type="button" aria-label={`Delete ${day}`} onClick={() => setConfirming(r.id)} className="flex size-8 items-center justify-center text-muted hover:text-danger">
                      ×
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
