/**
 * When a goal is likely to be reached, from the recent trend. Derived on
 * request, never stored.
 *
 * The trend is a straight line fitted to the last `WINDOW_DAYS` of
 * observations (weigh-ins, tape measurements, or each workout's best set),
 * with recent ones counting more: a point's weight halves every
 * `HALF_LIFE_DAYS`. A line through many points shrugs off one odd weigh-in in
 * a way that "latest minus first" does not. The projected date is where that
 * line meets the target.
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

export type TrendPoint = { at: Date; value: number };

export type Projection = {
  /** `toward`: closing on the target. `away`: moving the wrong way. `flat`: too slow to give a date. */
  trend: "toward" | "away" | "flat";
  /** When the trend reaches the target; null unless the trend is `toward`. */
  projectedAt: Date | null;
  /** Change per week in the value's own unit, signed. */
  perWeek: number;
};

/**
 * Null when there is too little recent data to call a trend. `direction` is
 * which way the goal aims: `down` for a target below the starting value.
 */
export function projectGoal(
  points: TrendPoint[],
  target: number,
  direction: "up" | "down",
  now: Date = new Date(),
): Projection | null {
  const t0 = now.getTime();
  // x in days relative to now (negative = past), so the intercept is the trend's value today.
  const recent = points
    .map((p) => ({ x: (p.at.getTime() - t0) / DAY, y: p.value }))
    .filter((p) => p.x <= 0 && p.x >= -WINDOW_DAYS);
  if (recent.length < MIN_POINTS) return null;
  const xs = recent.map((p) => p.x);
  if (Math.max(...xs) - Math.min(...xs) < MIN_SPAN_DAYS) return null;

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
  const slope = (sw * sxy - sx * sy) / denominator; // per day
  const today = (sy - slope * sx) / sw;

  const sign = direction === "up" ? 1 : -1;
  const remaining = (target - today) * sign;
  const pace = slope * sign; // positive = closing on the target
  const perWeek = slope * 7;

  // The trend line is already there; the next logged value should confirm it.
  if (remaining <= 0) return { trend: "toward", projectedAt: now, perWeek };
  if (pace <= 0) return { trend: pace * MAX_DAYS < -remaining ? "away" : "flat", projectedAt: null, perWeek };
  const days = remaining / pace;
  if (days > MAX_DAYS) return { trend: "flat", projectedAt: null, perWeek };
  return { trend: "toward", projectedAt: new Date(t0 + days * DAY), perWeek };
}
