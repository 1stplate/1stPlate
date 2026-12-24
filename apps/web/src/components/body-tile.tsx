"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Input } from "@/components/ui";
import { useExpenditure } from "@/lib/food";
import { useGoals } from "@/lib/goals";
import { formatBodyFat, parseBodyFat, useLogBody, useMeasurements } from "@/lib/measurements";
import { reveal, useLogRequest } from "@/lib/quick-log";
import { formatWeight, toKg, type UnitSystem, weightUnit } from "@/lib/units";

const DAY = 86_400_000;

/** Dashboard tile: latest weight and body fat, the change over the last 30 days (or since the first weigh-in), and a quick weigh-in. */
export function BodyTile({ unit, className = "" }: { unit: UnitSystem; className?: string }) {
  const weights = useMeasurements("body_mass", 60);
  const fat = useMeasurements("body_fat", 1);
  const trend = useExpenditure().data?.trend;
  const goal = useGoals().data?.find((g) => g.kind === "measurement" && g.metric === "body_mass" && !g.achieved && !g.abandonedAt)?.target;
  const [logging, setLogging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useLogRequest("weight", () => {
    setLogging(true);
    reveal(ref.current);
  });

  const latest = weights.data?.[0];
  // The month up to the latest weigh-in.
  const since = latest ? Date.parse(latest.recordedAt) - 30 * DAY : 0;
  const month = (weights.data ?? []).filter((w) => Date.parse(w.recordedAt) >= since);
  const oldest = month.at(-1);
  const change = latest && oldest && oldest.id !== latest.id ? latest.value - oldest.value : null;
  // The days the change covers: fewer than 30 when weigh-ins started more recently.
  const days = latest && oldest ? Math.max(1, Math.round((Date.parse(latest.recordedAt) - Date.parse(oldest.recordedAt)) / DAY)) : 0;
  const points = [...month].reverse();
  const u = weightUnit(unit);

  return (
    <div ref={ref} className={`flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4 md:p-4.5 ${className}`}>
      <div className="flex items-center gap-2 text-muted">
        <Icon name="weight" size={15} />
        <Link href="/readiness/body" className="label flex-1 hover:text-foreground">
          Body
        </Link>
        {!logging && (
          <button
            type="button"
            onClick={() => setLogging(true)}
            className="-my-1 flex min-h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised"
          >
            <Icon name="plus" size={14} strokeWidth={2} />
            Log
          </button>
        )}
      </div>

      {logging ? (
        <WeighIn unit={unit} onClose={() => setLogging(false)} />
      ) : weights.isPending ? (
        <span className="text-sm text-muted">Loading…</span>
      ) : !latest ? (
        <span className="flex flex-1 flex-col justify-end gap-1">
          <span className="text-sm font-medium">No weigh-ins yet</span>
          <span className="text-xs text-muted">Log weight and body fat to see the trend.</span>
        </span>
      ) : (
        <>
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-medium tracking-tight">{formatWeight(latest.value, unit)}</span>
            <span className="text-sm text-muted">{u}</span>
            {fat.data?.[0] && (
              <span className="ml-auto font-mono text-sm">
                {formatBodyFat(fat.data[0].value)} <span className="text-muted">fat</span>
              </span>
            )}
          </span>
          {points.length >= 2 ? <Sparkline values={points.map((p) => p.value)} goal={goal} /> : <span className="h-8" />}
          <span className="font-mono text-xs text-muted">
            {change === null
              ? "One weigh-in in the last 30 days"
              : `${change > 0 ? "+" : change < 0 ? "−" : "±"}${formatWeight(Math.abs(change), unit)} ${u} in ${days} ${days === 1 ? "day" : "days"}`}
          </span>
          {trend && trend.weeklyKg !== null && (
            <span className="-mt-2.5 font-mono text-xs text-muted" title="Weigh-ins smoothed, so daily swings don't hide the direction">
              Trend {formatWeight(trend.kg, unit)} {u}, {trend.weeklyKg > 0 ? "+" : trend.weeklyKg < 0 ? "−" : "±"}
              {formatWeight(Math.abs(trend.weeklyKg), unit)} {u} a week
            </span>
          )}
        </>
      )}
      <ErrorText>{weights.isError && "Could not load weigh-ins."}</ErrorText>
    </div>
  );
}

/** The weigh-ins as a line, with the weight goal (if any) dashed across it. */
function Sparkline({ values, goal }: { values: number[]; goal?: number }) {
  const all = goal === undefined ? values : [...values, goal];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const y = (v: number) => 36 - ((v - min) / span) * 32 - 2;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${y(v)}`).join(" ");
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="h-8 w-full" aria-hidden="true">
      {goal !== undefined && (
        <line x1="0" x2="100" y1={y(goal)} y2={y(goal)} className="stroke-muted" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      )}
      <polyline points={points} fill="none" className="stroke-accent" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function WeighIn({ unit, onClose }: { unit: UnitSystem; onClose: () => void }) {
  const log = useLogBody();
  const [weight, setWeight] = useState("");
  const [fat, setFat] = useState("");
  const [problem, setProblem] = useState<string>();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const w = weight.trim() ? Number(weight) : null;
    const f = parseBodyFat(fat);
    if (w !== null && !(w > 0)) return setProblem("Weight must be a number.");
    if (f === undefined) return setProblem("Body fat is a percentage, 1 to 75.");
    if (w === null && f === null) return setProblem("Enter a weight, body fat, or both.");
    setProblem(undefined);
    log.mutate({ weightKg: w === null ? null : toKg(w, unit), bodyFat: f }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2.5">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Weight ({weightUnit(unit)})
          <Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} autoFocus className="px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Body fat (%)
          <Input inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="Optional" className="px-2 py-1.5" />
        </label>
      </div>
      <ErrorText>{problem ?? (log.isError && "Could not save. Try again.")}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={log.isPending} className="px-3 py-1.5">
          {log.isPending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose} className="px-3 py-1.5">
          Cancel
        </Button>
      </div>
    </form>
  );
}
