import { addDays, DAY_KEY } from "./schedule.ts";

/** Ranges a check-in chart can show, in days; "custom" uses two dates. */
export const TREND_RANGES = [
  { value: "14", label: "2 weeks" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "1 year" },
  { value: "custom", label: "Custom dates" },
] as const;
export type TrendRange = (typeof TREND_RANGES)[number]["value"];

/** How the check-in charts are set up. `from` and `to` are used when `range` is "custom". */
export type TrendSettings = { range: TrendRange; from: string; to: string; line: boolean };
export const DEFAULT_TREND: TrendSettings = { range: "30", from: "", to: "", line: true };

/** Most days a chart shows; the API allows a year at a time. */
const MAX_DAYS = 366;
/** Past this many days a bar is a week, not a day, so bars stay wide enough to see. */
const MAX_DAILY = 60;

export type Span = { from: string; to: string };
export const spanDays = ({ from, to }: Span) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** The days a chart covers. Custom dates are kept in order, up to today, and within a year. */
export function trendSpan(s: TrendSettings, today: string): Span {
  if (s.range !== "custom") return { from: addDays(today, 1 - Number(s.range)), to: today };
  const to = DAY_KEY.test(s.to) && s.to < today ? s.to : today;
  const earliest = addDays(to, 1 - MAX_DAYS);
  const from = DAY_KEY.test(s.from) ? s.from : addDays(to, -29);
  return { from: from > to ? to : from < earliest ? earliest : from, to };
}

/** Saved settings, or the defaults for anything missing or out of date. */
export function readTrendSettings(raw: string | null): TrendSettings {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<TrendSettings> | null;
    return {
      range: TREND_RANGES.find((r) => r.value === v?.range)?.value ?? DEFAULT_TREND.range,
      from: typeof v?.from === "string" ? v.from : "",
      to: typeof v?.to === "string" ? v.to : "",
      line: typeof v?.line === "boolean" ? v.line : DEFAULT_TREND.line,
    };
  } catch {
    return DEFAULT_TREND;
  }
}

export type DayValue = { day: string; value: number; note?: string | null };
/** One bar: a day, or a week's average. `value` is null with nothing logged. */
export type Bar = Span & { value: number | null; count: number; lastDay: string; note: boolean };

/** Bars for a span, a day each, or a week each for long spans. Weeks count back from the last day. */
export function trendBars(values: DayValue[], span: Span): Bar[] {
  const days = spanDays(span);
  const size = days > MAX_DAILY ? 7 : 1;
  const bars: Bar[] = [];
  for (let end = span.to; end >= span.from; end = addDays(end, -size)) {
    const start = addDays(end, 1 - size);
    const from = start < span.from ? span.from : start;
    const inside = values.filter((v) => v.day >= from && v.day <= end);
    bars.unshift({
      from,
      to: end,
      value: inside.length ? inside.reduce((n, v) => n + v.value, 0) / inside.length : null,
      count: inside.length,
      lastDay: inside.at(-1)?.day ?? end,
      note: inside.some((v) => v.note),
    });
  }
  return bars;
}

/**
 * The straight line that best fits the logged days, from the first to the last of them. `x` counts days
 * from the start of the span, `y` is the value there. Null under 3 days.
 */
export function trendLine(values: DayValue[], span: Span): { x: number; y: number }[] | null {
  const points = values.filter((v) => v.day >= span.from && v.day <= span.to).map((v) => ({ x: spanDays({ from: span.from, to: v.day }) - 1, y: v.value }));
  if (points.length < 3) return null;
  const mx = points.reduce((n, p) => n + p.x, 0) / points.length;
  const my = points.reduce((n, p) => n + p.y, 0) / points.length;
  const slope = points.reduce((n, p) => n + (p.x - mx) * (p.y - my), 0) / points.reduce((n, p) => n + (p.x - mx) ** 2, 0);
  return [points[0]!, points.at(-1)!].map(({ x }) => ({ x, y: my + slope * (x - mx) }));
}
