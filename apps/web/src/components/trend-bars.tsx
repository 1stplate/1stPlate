"use client";

import { useId, useState } from "react";
import { Field, Input, Select } from "@/components/ui";
import { type DayValue, readTrendSettings, type Span, spanDays, TREND_RANGES, trendBars, trendLine, type TrendRange, type TrendSettings, trendSpan } from "@/lib/trend";

const STORAGE_KEY = "1stplate:readiness-chart";

/** The check-in charts' range and trend line, kept in localStorage. */
export function useTrendSettings() {
  const [settings, setSettings] = useState<TrendSettings>(() => {
    try {
      return readTrendSettings(localStorage.getItem(STORAGE_KEY));
    } catch {
      return readTrendSettings(null);
    }
  });
  const change = (patch: Partial<TrendSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The charts still change; the choice just isn't remembered.
    }
  };
  return [settings, change] as const;
}

/** Picks what the check-in charts show. */
export function TrendControls({ settings, today, onChange }: { settings: TrendSettings; today: string; onChange: (patch: Partial<TrendSettings>) => void }) {
  const span = trendSpan(settings, today);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="w-40">
          <Select
            aria-label="Chart range"
            value={settings.range}
            onChange={(e) => {
              const range = e.target.value as TrendRange;
              // Custom starts from the dates on screen.
              onChange(range === "custom" ? { range, ...span } : { range });
            }}
          >
            {TREND_RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex min-h-9 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-accent" checked={settings.line} onChange={(e) => onChange({ line: e.target.checked })} />
          Trend line
        </label>
      </div>
      {settings.range === "custom" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <Input type="date" max={span.to} value={settings.from} onChange={(e) => onChange({ from: e.target.value })} />
          </Field>
          <Field label="To">
            <Input type="date" max={today} value={settings.to} onChange={(e) => onChange({ to: e.target.value })} />
          </Field>
        </div>
      )}
    </div>
  );
}

/** "Mon, Dec 7", or "Dec 1 to Dec 7" for a week. */
function barLabel({ from, to }: Span) {
  const format = (day: string, weekday?: "short") =>
    new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday, day: "numeric", month: "short" }).format(new Date(`${day}T00:00:00Z`));
  return from === to ? format(from, "short") : `${format(from)} to ${format(to)}`;
}

/**
 * Bars over time, growing from `baseline`, with an optional trend line. A tap
 * picks the day, or the last logged day of a week. Empty days stay blank.
 */
export function TrendBars({
  title,
  values,
  span,
  min,
  max,
  baseline,
  line,
  selected,
  isBad,
  describe,
  onPick,
}: {
  title: string;
  values: DayValue[];
  span: Span;
  min: number;
  max: number;
  baseline: number;
  /** Draw the trend line. */
  line: boolean;
  /** The day to highlight, if any. */
  selected: string | null;
  /** Bars to show in grey. */
  isBad?: (value: number) => boolean;
  describe: (value: number) => string;
  onPick: (day: string) => void;
}) {
  const clip = useId();
  const bars = trendBars(values, span);
  const trend = line ? trendLine(values, span) : null;
  const logged = bars.reduce((n, b) => n + b.count, 0);
  /** Height of a value from the bottom, in percent. */
  const y = (v: number) => ((v - min) / (max - min)) * 100;
  const zero = y(baseline);
  /** Middle of a day's slot, in percent across. */
  const x = (day: number) => ((day + 0.5) / spanDays(span)) * 100;

  return (
    <div className="relative flex h-24 gap-0.5" role="group" aria-label={`${title}: ${logged} logged in ${spanDays(span)} days`}>
      <span className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${zero}%` }} />
      {bars.map((b) => {
        const on = selected !== null && selected >= b.from && selected <= b.to;
        const up = b.value !== null && b.value >= baseline;
        return (
          <button
            key={b.to}
            type="button"
            aria-pressed={on}
            aria-label={`${barLabel(b)}: ${b.value === null ? "not logged" : `${describe(b.value)}${b.note ? ", has a note" : ""}`}`}
            onClick={() => onPick(b.lastDay)}
            className={`relative min-w-0 flex-1 rounded-sm ${on ? "bg-raised ring-1 ring-accent" : "hover:bg-raised"}`}
          >
            {b.value !== null && (
              <span
                className={`absolute inset-x-0 rounded-sm ${isBad?.(b.value) ? "bg-muted" : "bg-accent"} ${selected !== null && !on ? "opacity-40" : ""}`}
                style={{ [up ? "bottom" : "top"]: `${up ? zero : 100 - zero}%`, height: `${Math.max(4, Math.abs(y(b.value) - zero))}%` }}
              />
            )}
            {/* A dot marks notes. */}
            {b.note && <span className="absolute top-0 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground/50" />}
          </button>
        );
      })}
      {trend && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-trend-line className="pointer-events-none absolute inset-0 size-full">
          <clipPath id={clip}>
            <rect width="100" height="100" />
          </clipPath>
          <line
            x1={x(trend[0]!.x)}
            x2={x(trend[1]!.x)}
            y1={100 - y(trend[0]!.y)}
            y2={100 - y(trend[1]!.y)}
            clipPath={`url(#${clip})`}
            className="stroke-foreground"
            strokeWidth={2}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}

/** The change along the trend line, e.g. "trend +0.4". Empty without enough days. */
export function trendChange(values: DayValue[], span: Span, format: (change: number) => string) {
  const t = trendLine(values, span);
  return t ? ` · trend\u00a0${format(t[1]!.y - t[0]!.y)}` : "";
}
