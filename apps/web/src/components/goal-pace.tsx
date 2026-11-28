"use client";

import { useState } from "react";
import { Field, Input, Select } from "@/components/ui";
import { formatDay, formatPace, formatRate, type GoalSubject } from "@/lib/goals";
import {
  arrivalAt,
  type Direction,
  healthyMax,
  MAX_PACE,
  type PaceLevel,
  type PaceMetric,
  paceLevel,
  paceNeeded,
  perWeekFromPace,
  presets,
} from "@/lib/pace";
import type { UnitSystem } from "@/lib/units";

const LEVEL_LABELS: Record<PaceLevel, string> = {
  gentle: "Gentle",
  steady: "Steady",
  aggressive: "Aggressive",
  fast: "Fast",
  unsafe: "Unsafe",
};

const isoDay = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Pace for a weight or body-fat goal, and the timeline it gives. Shows when the
 * chosen pace gets there; with no pace but a date, what pace that date needs,
 * with a warning and a safer date when it asks too much; with neither, when a
 * steady pace would get there.
 *
 * `current` is the latest logged value and `target` the parsed target, both
 * SI; nothing is shown until both are known. `pace` is null for no chosen pace.
 */
export function GoalPace({
  metric,
  current,
  target,
  date,
  pace,
  unit,
  onPace,
  onDate,
}: {
  metric: PaceMetric;
  current: number | null;
  target: number | undefined;
  date: string;
  pace: number | null;
  unit: UnitSystem;
  onPace: (pace: number | null) => void;
  onDate: (iso: string) => void;
}) {
  const direction: Direction | null =
    current === null || target === undefined || target === current ? null : target < current ? "down" : "up";
  const options = direction ? presets(direction) : [];
  const isPreset = pace !== null && options.some((o) => o.pace === pace);
  const [custom, setCustom] = useState(pace !== null && !isPreset);
  const [customText, setCustomText] = useState(pace !== null && !isPreset ? String(Number((pace * 100).toFixed(2))) : "");

  if (current === null)
    return <p className="text-xs text-muted">Log a weigh-in to plan a pace and see when you could get there.</p>;
  if (!direction || target === undefined) return null;

  const subject: GoalSubject = { kind: "measurement", metric };
  const verb = direction === "down" ? "lose" : "gain";
  // A rate for a pace, over the whole stretch from now to the target.
  const rate = (p: number) => formatRate(subject, perWeekFromPace(metric, p, (current + target) / 2, direction), unit);
  const choice = custom ? "custom" : pace === null ? "" : String(pace);

  function choose(value: string) {
    if (value === "custom") {
      setCustom(true);
      const n = Number(customText) / 100;
      onPace(Number.isFinite(n) && n > 0 ? n : null);
      return;
    }
    setCustom(false);
    onPace(value ? Number(value) : null);
  }

  function typeCustom(text: string) {
    setCustomText(text);
    const n = Number(text) / 100;
    onPace(text.trim() && Number.isFinite(n) && n > 0 ? n : null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Pace (optional)">
          <Select value={choice} onChange={(e) => choose(e.target.value)}>
            <option value="">No set pace</option>
            {options.map((o) => (
              <option key={o.level} value={String(o.pace)}>
                {LEVEL_LABELS[o.level]} · {formatPace(o.pace)} a week (about {rate(o.pace)})
              </option>
            ))}
            <option value="custom">Custom…</option>
          </Select>
        </Field>
        {custom && (
          <Field label={`% of body weight to ${verb} a week`}>
            <Input inputMode="decimal" value={customText} onChange={(e) => typeCustom(e.target.value)} placeholder="0.75" />
          </Field>
        )}
      </div>
      <Timeline
        {...{ metric, current, target, date, pace, direction, rate, onDate }}
        tooFast={pace !== null && pace > MAX_PACE}
      />
    </div>
  );
}

function Timeline({
  metric,
  current,
  target,
  date,
  pace,
  direction,
  rate,
  tooFast,
  onDate,
}: {
  metric: PaceMetric;
  current: number;
  target: number;
  date: string;
  pace: number | null;
  direction: Direction;
  rate: (pace: number) => string;
  tooFast: boolean;
  onDate: (iso: string) => void;
}) {
  const arrive = (p: number) => isoDay(arrivalAt(metric, p, current, target));
  const dateButton = (iso: string) => (
    <button
      type="button"
      className="ml-1 font-semibold text-accent underline-offset-2 hover:underline"
      onClick={() => onDate(iso)}
    >
      Use {formatDay(iso)}
    </button>
  );

  if (tooFast)
    return (
      <p role="alert" className="text-xs text-danger">
        {formatPace(MAX_PACE)} of body weight a week is the most 1stPlate will plan for.
      </p>
    );

  // A chosen pace: when it arrives, against the date if there is one.
  if (pace !== null) {
    const level = paceLevel(pace, direction);
    const when = arrive(pace);
    const late = date ? Math.round((Date.parse(when) - Date.parse(date)) / 86_400_000) : null;
    return (
      <p className={`text-xs ${level === "unsafe" ? "text-danger" : "text-muted"}`}>
        About {rate(pace)}, reaching your target around {formatDay(when)}.
        {late !== null && late > 0 && <> That&apos;s {weeks(late)} after your date.{dateButton(when)}</>}
        {late !== null && late < 0 && <> That&apos;s {weeks(-late)} ahead of your date.</>}
        {(level === "fast" || level === "unsafe") && <> {warning(level, direction)}</>}
      </p>
    );
  }

  // No pace, but a date: what that date asks for.
  if (date) {
    const needed = paceNeeded(metric, current, target, new Date(), new Date(`${date}T00:00:00Z`));
    if (needed === null || !Number.isFinite(needed)) return null;
    const level = paceLevel(needed, direction);
    const safe = arrive(healthyMax(direction));
    if (level === "fast" || level === "unsafe")
      return (
        <p role="alert" className={`text-xs ${level === "unsafe" ? "text-danger" : "text-accent"}`}>
          Your date needs about {rate(needed)} ({formatPace(needed)} of body weight). {warning(level, direction)} At an
          aggressive but healthy {formatPace(healthyMax(direction))} a week you&apos;d get there around {formatDay(safe)}.
          {dateButton(safe)}
        </p>
      );
    return (
      <p className="text-xs text-muted">
        Your date needs about {rate(needed)} ({formatPace(needed)} of body weight), a {LEVEL_LABELS[level].toLowerCase()}{" "}
        pace.
      </p>
    );
  }

  // Neither: suggest a timeline at a steady pace.
  const steady = presets(direction).find((o) => o.level === "steady")!.pace;
  return (
    <p className="text-xs text-muted">
      At a steady {formatPace(steady)} a week (about {rate(steady)}) you&apos;d get there around {formatDay(arrive(steady))}.
    </p>
  );
}

const weeks = (days: number) => (days < 14 ? `${days} ${days === 1 ? "day" : "days"}` : `${Math.round(days / 7)} weeks`);

function warning(level: PaceLevel, d: Direction) {
  if (d === "down")
    return level === "unsafe"
      ? "That isn't a safe pace to keep up: losing this fast costs muscle and is hard on the body."
      : "That's faster than generally recommended and is likely to cost some muscle.";
  return level === "unsafe"
    ? "Gaining this fast is mostly fat, not muscle."
    : "That's faster than generally recommended; more of the gain will be fat.";
}
