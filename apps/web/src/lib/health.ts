/**
 * The health score: one number from 0 to 100, built only from what someone
 * has logged. Each part is scored on its own, then averaged by weight; parts
 * with nothing logged are left out. Worked out when read, never stored. Pure,
 * so tests can load it.
 */
export type HealthPart = "cardio" | "activity" | "sleep" | "body" | "strength" | "mind";

export const HEALTH_PARTS: Record<HealthPart, { label: string; weight: number; add: string; href: string }> = {
  cardio: { label: "Cardio fitness", weight: 25, add: "Log your VO2 max, or your waist and resting heart rate", href: "/readiness/heart" },
  activity: { label: "Activity", weight: 20, add: "Log a workout", href: "/fitness/workout" },
  sleep: { label: "Sleep", weight: 20, add: "Log three nights of sleep", href: "/readiness/sleep" },
  body: { label: "Body", weight: 15, add: "Log your waist or weight, and set your height", href: "/readiness/body" },
  strength: { label: "Strength", weight: 10, add: "Log a main lift, like a squat or bench press", href: "/fitness/strength" },
  mind: { label: "Mood and stress", weight: 10, add: "Check in on your mood three times", href: "/readiness" },
};
export const HEALTH_PART_NAMES = Object.keys(HEALTH_PARTS) as HealthPart[];

/** Fewer parts than this say too little for one number. */
export const MIN_PARTS = 3;

const ramp = (v: number, zero: number, full: number) => Math.min(100, Math.max(0, ((v - zero) / (full - zero)) * 100));

/** The middle of the pack scores 70. */
export const cardioScore = (percentile: number) => 40 + percentile * 0.6;

/** Against the usual advice of 150 minutes a week, spread over at least three days. */
export const activityScore = (minutesPerWeek: number, daysPerWeek: number) => ramp(minutesPerWeek, 0, 150) * 0.7 + ramp(daysPerWeek, 0, 3) * 0.3;

/** Waist against height when there is one (healthy is under half), else body fat, else BMI, which can't tell muscle from fat. */
export function bodyScore(p: { sex: "female" | "male" | null; heightM: number | null; waistM: number | null; bodyFat: number | null; weightKg: number | null }) {
  if (p.waistM && p.heightM) return { by: "waist" as const, value: p.waistM / p.heightM, score: ramp(p.waistM / p.heightM, 0.65, 0.5) };
  if (p.bodyFat && p.sex) {
    const [zero, full] = p.sex === "male" ? [0.38, 0.2] : [0.46, 0.3];
    return { by: "bodyFat" as const, value: p.bodyFat, score: ramp(p.bodyFat, zero, full) };
  }
  if (p.weightKg && p.heightM) {
    const bmi = p.weightKg / p.heightM ** 2;
    return { by: "bmi" as const, value: bmi, score: bmi < 18.5 ? ramp(bmi, 14, 18.5) : ramp(bmi, 40, 25) };
  }
  return null;
}

/** Strength is judged against competitive lifters, so Intermediate (40) already scores 70. */
export const strengthScore = (score: number) => Math.min(100, 40 + score * 0.75);

/** Average mood (−2 to 2, higher is better) and stress (−2 to 2, lower is better); either may be missing. */
export function mindScore(mood: number | null, stress: number | null) {
  const parts = [...(mood === null ? [] : [ramp(mood, -2, 1)]), ...(stress === null ? [] : [ramp(stress, 2, -1)])];
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export function healthScore(parts: Partial<Record<HealthPart, number>>) {
  const given = (Object.entries(parts) as [HealthPart, number][]).filter(([, s]) => s !== undefined);
  if (given.length < MIN_PARTS) return null;
  const weight = given.reduce((n, [p]) => n + HEALTH_PARTS[p].weight, 0);
  return Math.round(given.reduce((n, [p, s]) => n + s * HEALTH_PARTS[p].weight, 0) / weight);
}

export const healthLabel = (score: number) => (score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 55 ? "Fair" : "Needs work");

/** "7 years younger", "2 years older", "same as your age". */
export function ageGap(fitness: number, actual: number) {
  const by = Math.abs(actual - fitness);
  if (by === 0) return "Same as your age";
  return `${by} ${by === 1 ? "year" : "years"} ${fitness < actual ? "younger" : "older"}`;
}

/** One line on where the score stands: "Sleep is your strongest part. Activity has the most room." */
export function healthHeadline(parts: { part: HealthPart; score: number }[]) {
  const sorted = [...parts].sort((a, b) => b.score - a.score);
  const [best, worst] = [sorted[0], sorted.at(-1)];
  if (!best || !worst || best === worst) return null;
  if (worst.score >= 85) return "Everything is on track.";
  return `${HEALTH_PARTS[best.part].label} is your strongest part. ${HEALTH_PARTS[worst.part].label} has the most room.`;
}
