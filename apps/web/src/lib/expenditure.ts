/**
 * Trend weight and energy expenditure, worked out from weigh-ins and the food
 * log. Derived on request, never stored. Pure, so the server and tests share it.
 *
 * Trend weight is an exponentially smoothed average of daily weights: each
 * weigh-in moves the trend a tenth of the way toward it (more after a gap), so
 * day-to-day water swings don't hide the real direction.
 *
 * Expenditure is what you'd have to eat to hold your weight: average intake
 * over the window, less the energy the trend says was stored (or plus what
 * was lost), at 7,700 kcal per kg.
 */

export const KCAL_PER_KG = 7700;
/** How much each day's weigh-in moves the trend. */
export const SMOOTHING = 0.1;
/** Days of food and weight the estimate looks back over, ending yesterday. */
export const WINDOW_DAYS = 28;
/** Logged food days and weigh-ins the estimate needs inside the window. */
export const MIN_FOOD_DAYS = 10;
export const MIN_WEIGH_INS = 4;
/** The weigh-ins must span at least this many days. */
export const MIN_SPAN_DAYS = 14;

const DAY_MS = 86_400_000;
const toNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const fromNumber = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const shiftDay = (day: string, n: number) => fromNumber(toNumber(day) + n);
const between = (a: string, b: string) => toNumber(b) - toNumber(a);

export type DayWeight = { day: string; kg: number };

/** One weight per day (the mean of that day's weigh-ins), oldest first. */
export function dailyWeights(weighIns: DayWeight[]): DayWeight[] {
  const byDay = new Map<string, number[]>();
  for (const w of weighIns) byDay.set(w.day, [...(byDay.get(w.day) ?? []), w.kg]);
  return [...byDay]
    .map(([day, kgs]) => ({ day, kg: kgs.reduce((a, b) => a + b, 0) / kgs.length }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** The trend on each weigh-in day, oldest first. A gap of n days counts as n days of smoothing. */
export function trend(days: DayWeight[]): DayWeight[] {
  const out: DayWeight[] = [];
  for (const d of days) {
    const last = out.at(-1);
    if (!last) {
      out.push({ ...d });
      continue;
    }
    const k = 1 - (1 - SMOOTHING) ** Math.max(1, between(last.day, d.day));
    out.push({ day: d.day, kg: last.kg + k * (d.kg - last.kg) });
  }
  return out;
}

/** The trend as of `day`: the last value on or before it, or null before the first weigh-in. */
export function trendOn(points: DayWeight[], day: string) {
  let value: number | null = null;
  for (const p of points) {
    if (p.day > day) break;
    value = p.kg;
  }
  return value;
}

export type Expenditure =
  | { kcal: number; from: string; to: string; foodDays: number; weighIns: number; intakeKcal: number; changeKg: number }
  | { kcal: null; from: string; to: string; foodDays: number; weighIns: number; moreFoodDays: number; moreWeighIns: number; moreSpanDays: number };

/**
 * Expenditure over the `WINDOW_DAYS` ending yesterday (`today` isn't over).
 * `intake` holds each day's logged kcal; days with nothing logged are left
 * out rather than counted as zero. `weighIns` should reach back before the
 * window so the trend has settled by its start.
 */
export function expenditure(today: string, intake: Map<string, number>, weighIns: DayWeight[]): Expenditure {
  const to = shiftDay(today, -1);
  const from = shiftDay(to, -(WINDOW_DAYS - 1));
  const inWindow = (day: string) => day >= from && day <= to;

  const eaten = [...intake].filter(([day, kcal]) => inWindow(day) && kcal > 0).map(([, kcal]) => kcal);
  const days = dailyWeights(weighIns);
  const weighed = days.filter((d) => inWindow(d.day));
  const points = trend(days);

  // From the last weigh-in before the window if it was in the week before, else the first one in it.
  const before = points.filter((p) => p.day < from).at(-1)?.day;
  const startDay = before && between(before, from) <= 7 ? before : weighed[0]?.day;
  const lastDay = weighed.at(-1)?.day;
  const span = startDay && lastDay ? between(startDay, lastDay) : 0;

  const base = { from, to, foodDays: eaten.length, weighIns: weighed.length };
  if (eaten.length < MIN_FOOD_DAYS || weighed.length < MIN_WEIGH_INS || span < MIN_SPAN_DAYS) {
    return {
      ...base,
      kcal: null,
      moreFoodDays: Math.max(0, MIN_FOOD_DAYS - eaten.length),
      moreWeighIns: Math.max(0, MIN_WEIGH_INS - weighed.length),
      moreSpanDays: Math.max(0, MIN_SPAN_DAYS - span),
    };
  }
  const changeKg = trendOn(points, lastDay!)! - trendOn(points, startDay!)!;
  const intakeKcal = eaten.reduce((a, b) => a + b, 0) / eaten.length;
  const kcal = intakeKcal - (changeKg * KCAL_PER_KG) / span;
  return { ...base, kcal: Math.round(kcal / 10) * 10, intakeKcal: Math.round(intakeKcal), changeKg };
}

/** The latest trend and how fast it is moving: kg a week over the last two weeks, or null with too little data. */
export function currentTrend(weighIns: DayWeight[]) {
  const points = trend(dailyWeights(weighIns));
  const last = points.at(-1);
  if (!last) return null;
  const back = shiftDay(last.day, -14);
  const before = trendOn(points, back);
  return { day: last.day, kg: last.kg, weeklyKg: before === null ? null : (last.kg - before) / 2 };
}
