/**
 * VO2 max: where a value stands for someone's age and sex, the age it is
 * typical of, and ways to estimate it. No imports, so tests can load it.
 */
type Sex = "female" | "male";

export const VO2_PERCENTILES = [5, 10, 25, 50, 75, 90, 95] as const;

/**
 * Measured treadmill VO2 max by decade, 20s to 70s, in mL/kg/min: the
 * percentiles above. FRIEND registry, Kaminsky et al., Mayo Clin Proc 2015.
 */
const FRIEND: Record<Sex, number[][]> = {
  male: [
    [29.0, 32.1, 40.1, 48.0, 55.2, 61.8, 66.3],
    [27.2, 30.2, 35.9, 42.4, 49.2, 56.5, 59.8],
    [24.2, 26.8, 31.9, 37.8, 45.0, 52.1, 55.6],
    [20.9, 22.8, 27.1, 32.6, 39.7, 45.6, 50.7],
    [17.4, 19.8, 23.7, 28.2, 34.5, 40.3, 43.0],
    [16.3, 17.1, 20.4, 24.4, 30.4, 36.6, 39.7],
  ],
  female: [
    [21.7, 23.9, 30.5, 37.6, 44.7, 51.3, 56.0],
    [19.0, 20.9, 25.3, 30.2, 36.1, 41.4, 45.8],
    [17.0, 18.8, 22.1, 26.7, 32.4, 38.4, 41.7],
    [16.0, 17.3, 19.9, 23.4, 27.6, 32.0, 35.9],
    [13.4, 14.6, 17.2, 20.0, 23.8, 27.0, 29.4],
    [13.1, 13.6, 15.6, 18.3, 20.8, 23.1, 24.1],
  ],
};
/** The middle of the first decade; each row after is ten years on. */
const FIRST_MID = 25;
const MEDIAN = VO2_PERCENTILES.indexOf(50);

export const FITNESS_AGE_MIN = 20;
export const FITNESS_AGE_MAX = 80;

/** The percentile values for an exact age, blending the two nearest decades. */
function rowFor(sex: Sex, age: number) {
  const rows = FRIEND[sex];
  const at = Math.min(rows.length - 1, Math.max(0, (age - FIRST_MID) / 10));
  const i = Math.min(rows.length - 2, Math.floor(at));
  return rows[i]!.map((v, k) => v + (rows[i + 1]![k]! - v) * (at - i));
}

/** The share of people this age and sex with a lower VO2 max, 1 to 99. */
export function vo2Percentile(vo2: number, sex: Sex, age: number) {
  const row = rowFor(sex, age);
  const last = row.length - 1;
  let p: number;
  if (vo2 <= row[0]!) p = (vo2 / row[0]!) * VO2_PERCENTILES[0];
  else if (vo2 >= row[last]!) p = VO2_PERCENTILES[last]! + ((vo2 - row[last]!) / 10) * 4;
  else {
    const i = row.findIndex((v) => vo2 < v);
    const [lo, hi] = [row[i - 1]!, row[i]!];
    p = VO2_PERCENTILES[i - 1]! + ((vo2 - lo) / (hi - lo)) * (VO2_PERCENTILES[i]! - VO2_PERCENTILES[i - 1]!);
  }
  return Math.min(99, Math.max(1, Math.round(p)));
}

/** The age whose median VO2 max matches, 20 to 80. */
export function fitnessAge(vo2: number, sex: Sex) {
  const medians = FRIEND[sex].map((r) => r[MEDIAN]!);
  // The first and last lines carry on past the table, up to the limits.
  let i = medians.findIndex((m, k) => k > 0 && vo2 >= m) - 1;
  if (i < 0) i = medians.length - 2;
  const age = FIRST_MID + 10 * (i + (medians[i]! - vo2) / (medians[i]! - medians[i + 1]!));
  return Math.round(Math.min(FITNESS_AGE_MAX, Math.max(FITNESS_AGE_MIN, age)));
}

/** VO2 max from an all-out run (Daniels and Gilbert). Null outside 3.5 minutes to 4 hours, where it doesn't hold. */
export function vo2FromRun(distanceM: number, seconds: number) {
  const t = seconds / 60;
  if (!(distanceM > 0) || t < 3.5 || t > 240) return null;
  const v = distanceM / t;
  const cost = -4.6 + 0.182258 * v + 0.000104 * v * v;
  const share = 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  return Number((cost / share).toFixed(1));
}

/**
 * Exercise points for `vo2Estimate`, 0 to 10, after the HUNT study's index:
 * how often, times how long, times how hard. Logged workouts don't say how
 * hard, so they count as "hard enough to sweat".
 */
export function activityIndex(sessionsPerWeek: number, averageMinutes: number) {
  const often = sessionsPerWeek < 0.75 ? 0 : sessionsPerWeek < 1.5 ? 1 : sessionsPerWeek < 3.5 ? 2.5 : 5;
  const long = averageMinutes < 15 ? 0.1 : averageMinutes < 30 ? 0.38 : averageMinutes <= 60 ? 0.75 : 1;
  return often * long * 2;
}

/** VO2 max without a test, from waist, resting heart rate and exercise (Nes et al. 2011, the HUNT study). Good to about ±5. */
export function vo2Estimate(p: { sex: Sex; age: number; waistM: number; restingHr: number; activity: number }) {
  const waist = p.waistM * 100;
  const v =
    p.sex === "male"
      ? 100.27 - 0.296 * p.age - 0.369 * waist - 0.155 * p.restingHr + 0.226 * p.activity
      : 74.736 - 0.247 * p.age - 0.259 * waist - 0.114 * p.restingHr + 0.198 * p.activity;
  return Number(Math.max(10, v).toFixed(1));
}
