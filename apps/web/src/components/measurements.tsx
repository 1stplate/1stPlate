"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { LinkRow } from "@/components/link-row";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { formatDay, formatGoalValue, inputUnit, parseGoalInput } from "@/lib/goals";
import { useLatestMeasurements, useLogMeasurement } from "@/lib/measurements";
import { HEART_METRICS, inRange, METRICS, type Metric } from "@/lib/metrics";
import { useToday } from "@/lib/mood";
import { useProfile } from "@/lib/profile";
import { dayKey, zonedInstant } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";

type Latest = NonNullable<ReturnType<typeof useLatestMeasurements>["data"]>[number];

export const showMetric = (metric: Metric, value: number, unit: UnitSystem) => formatGoalValue({ kind: "measurement", metric }, value, unit);

/** "+1.2 cm", "−0.4 kg"; null when nothing changed or there's one reading. */
function change(l: Latest, unit: UnitSystem) {
  if (!l.previous) return null;
  const by = l.value - l.previous.value;
  const text = showMetric(l.metric, Math.abs(by), unit);
  return Number.parseFloat(text) === 0 ? "No change" : `${by > 0 ? "+" : "−"}${text}`;
}

/** The latest value of each metric, each leading to its history, with one form to log any of them. */
export function MeasurementList({ metrics, title }: { metrics: readonly Metric[]; title: string }) {
  const profile = useProfile().data;
  const latest = useLatestMeasurements();
  const [logging, setLogging] = useState(false);
  if (latest.isError) return <ErrorText>Could not load your measurements. Reload to try again.</ErrorText>;
  if (!latest.data || !profile) return <p className="text-sm text-muted">Loading…</p>;
  const { unitSystem: unit, timezone } = profile;
  const byMetric = new Map(latest.data.map((l) => [l.metric, l]));

  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {!logging && (
          <Button type="button" onClick={() => setLogging(true)}>
            Log
          </Button>
        )}
      </div>
      {logging && <LogForm metrics={metrics} unit={unit} timeZone={timezone} onDone={() => setLogging(false)} />}
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {metrics.map((m) => {
          const l = byMetric.get(m);
          const row = (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium">{METRICS[m].label}</span>
                <span className="text-xs text-muted">{l ? formatDay(dayKey(new Date(l.recordedAt), timezone)) : "Nothing logged"}</span>
              </span>
              {l && (
                <span className="flex flex-col items-end">
                  <span className="font-mono text-sm">{showMetric(m, l.value, unit)}</span>
                  <span className="font-mono text-xs text-muted">{change(l, unit)}</span>
                </span>
              )}
            </>
          );
          return (
            <li key={m}>
              {l ? (
                <Link href={`/readiness/trend/${m}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-raised">
                  {row}
                  <Icon name="chevron" size={16} className="text-muted" />
                </Link>
              ) : (
                <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LogForm({
  metrics,
  unit,
  timeZone,
  onDone,
}: {
  metrics: readonly Metric[];
  unit: UnitSystem;
  timeZone: string;
  onDone: () => void;
}) {
  const today = useToday()!;
  const log = useLogMeasurement();
  const [values, setValues] = useState<Partial<Record<Metric, string>>>({});
  const [day, setDay] = useState(today);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const typed = metrics.filter((m) => values[m]?.trim());
    if (typed.length === 0) return setProblem("Enter at least one value.");
    const entries: { metric: Metric; value: number }[] = [];
    for (const metric of typed) {
      const value = parseGoalInput({ kind: "measurement", metric }, values[metric]!, unit);
      if (value === undefined || !inRange(metric, value)) return setProblem(`Check the ${METRICS[metric].label.toLowerCase()} value.`);
      entries.push({ metric, value });
    }
    if (!day || day > today) return setProblem("Choose today or an earlier day.");
    const at = day === today ? new Date() : zonedInstant(day, "12:00", timeZone);
    setProblem(undefined);
    setSaving(true);
    try {
      for (const entry of entries) {
        await log.mutateAsync({ ...entry, at });
        // Saved ones leave the form, so trying again after a failure doesn't log them twice.
        setValues((v) => ({ ...v, [entry.metric]: "" }));
      }
      onDone();
    } catch {
      setProblem("Could not save everything. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
        {metrics.map((m) => (
          <Field key={m} label={`${METRICS[m].label} (${inputUnit({ kind: "measurement", metric: m }, unit)})`}>
            <Input inputMode="decimal" value={values[m] ?? ""} onChange={(e) => setValues({ ...values, [m]: e.target.value })} />
          </Field>
        ))}
        <Field label="Day">
          <Input type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      </div>
      <ErrorText>{problem}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" disabled={saving} onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Readiness page links to the heart and body pages, with the latest values. */
export function MeasurementLinks() {
  const unit = useProfile().data?.unitSystem;
  const latest = useLatestMeasurements().data ?? [];
  const line = (metrics: Metric[]) =>
    metrics
      .flatMap((m) => {
        const l = latest.find((x) => x.metric === m);
        return l && unit ? [`${METRICS[m].label} ${showMetric(m, l.value, unit)}`] : [];
      })
      .join(" · ");
  return (
    <>
      <LinkRow href="/readiness/heart" title="Heart" detail={line([...HEART_METRICS].slice(0, 2)) || "VO2 max, resting heart rate and variability."} />
      <LinkRow href="/readiness/body" title="Body" detail={line(["body_mass", "body_fat", "waist_circumference"]) || "Weight, body fat and tape measurements."} />
    </>
  );
}
