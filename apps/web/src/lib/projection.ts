/**
 * When a goal is likely to be reached, from the recent trend. Derived on
 * request, never stored.
 *
 * The trend is a straight line fitted to the last `WINDOW_DAYS` of
 * observations (weigh-ins, tape measurements, or each workout's best set),
 * with recent ones counting more: a point's weight halves every
 * `HALF_LIFE_DAYS`. A line through many points shrugs off one odd weigh-in in
 * a way that "latest minus first" does not. The projected date is where that
 * line meets the target. Only observations since the goal was set count, so a
 * new goal starts fresh (see `trendSince`).
 *
 * A goal can also carry a plan: the weekly change the person means to make
 * (see `lib/pace.ts`). With a plan there is a date from day one, read from the
 * plan alone; as observations build up, the trend takes over. The trend has
 * full say once it covers `TRUST_DAYS` with `TRUST_POINTS` observations.
 */

const DAY = 86_400_000;

/** How far back observations count. */
export const WINDOW_DAYS = 90;
const HALF_LIFE_DAYS = 30;
/** Fewer points, or points closer together than this, say nothing about a trend. */
const MIN_POINTS = 3;
const MIN_SPAN_DAYS = 7;
/** A pace that needs longer than this is treated as no progress, not a date. */
const MAX_DAYS = 3 * 365;
/** How much data before the trend outweighs the plan entirely. */
const TRUST_DAYS = 28;
const TRUST_POINTS = 7;

/**
 * From when observations count for a goal set at `startedAt`: the day before,
 * so that morning's weigh-in is included, but never beyond the window.
 */
export const trendSince = (startedAt: Date, now: Date) =>
  new Date(Math.max(startedAt.getTime() - DAY, now.getTime() - WINDOW_DAYS * DAY));

export type TrendPoint = { at: Date; value: number };

export type Projection = {
  /** `toward`: closing on the target. `away`: moving the wrong way. `flat`: too slow to give a date. */
  trend: "toward" | "away" | "flat";
  /** When the trend reaches the target; null unless the trend is `toward`. */
  projectedAt: Date | null;
  /** Change per week in the value's own unit, signed: the rate the date is read from. */
  perWeek: number;
  /** What the observations alone say, signed per week; null while there are too few to call. */
  trendPerWeek: number | null;
  /** How much the trend counts against the plan, 0 to 1 (1 with no plan). */
  trendWeight: number;
};

export type ProjectionOptions = {
  now?: Date;
  /** The plan's change per week, signed. */
  planPerWeek?: number | null;
  /** The latest value, to project the plan from when there is no trend to read. */
  latest?: number | null;
};

/** Fits the weighted trend line: slope per day and the line's value today. Null with too little data. */
function fitTrend(points: TrendPoint[], t0: number) {
  // x in days relative to now (negative = past), so the intercept is the trend's value today.
  const recent = points
    .map((p) => ({ x: (p.at.getTime() - t0) / DAY, y: p.value }))
    .filter((p) => p.x <= 0 && p.x >= -WINDOW_DAYS);
  if (recent.length < MIN_POINTS) return null;
  const xs = recent.map((p) => p.x);
  const spanDays = Math.max(...xs) - Math.min(...xs);
  if (spanDays < MIN_SPAN_DAYS) return null;

  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const { x, y } of recent) {
    const w = 0.5 ** (-x / HALF_LIFE_DAYS);
    sw += w;
    sx += w * x;
    sy += w * y;
    sxx += w * x * x;
    sxy += w * x * y;
  }
  const denominator = sw * sxx - sx * sx;
  if (denominator <= 0) return null;
  const slope = (sw * sxy - sx * sy) / denominator;
  return {
    slope,
    today: (sy - slope * sx) / sw,
    trust: Math.min(1, spanDays / TRUST_DAYS, (recent.length - 1) / (TRUST_POINTS - 1)),
  };
}

/**
 * Null when there is neither a plan nor enough recent data to call a trend.
 * `direction` is which way the goal aims: `down` for a target below the
 * starting value.
 */
export function projectGoal(
  points: TrendPoint[],
  target: number,
  direction: "up" | "down",
  { now = new Date(), planPerWeek = null, latest = null }: ProjectionOptions = {},
): Projection | null {
  const t0 = now.getTime();
  const fit = fitTrend(points, t0);
  const plan = planPerWeek === null ? null : planPerWeek / 7;
  let slope: number; // per day
  let today: number;
  let trendWeight: number;
  if (fit && plan !== null) {
    trendWeight = fit.trust;
    slope = trendWeight * fit.slope + (1 - trendWeight) * plan;
    today = fit.today;
  } else if (fit) {
    trendWeight = 1;
    slope = fit.slope;
    today = fit.today;
  } else if (plan !== null && latest !== null) {
    trendWeight = 0;
    slope = plan;
    today = latest;
  } else {
    return null;
  }

  const sign = direction === "up" ? 1 : -1;
  const remaining = (target - today) * sign;
  const pace = slope * sign; // positive = closing on the target
  const result = { perWeek: slope * 7, trendPerWeek: fit ? fit.slope * 7 : null, trendWeight };

  // The trend line is already there; the next logged value should confirm it.
  if (remaining <= 0) return { trend: "toward", projectedAt: now, ...result };
  if (pace <= 0) return { trend: pace * MAX_DAYS < -remaining ? "away" : "flat", projectedAt: null, ...result };
  const days = remaining / pace;
  if (days > MAX_DAYS) return { trend: "flat", projectedAt: null, ...result };
  return { trend: "toward", projectedAt: new Date(t0 + days * DAY), ...result };
}
