/**
 * Strength levels. Shared by the server and the UI, so no server-only imports.
 *
 * Standards come from OpenPowerlifting's public-domain meet results (see
 * packages/db/scripts/strength-standards.ts): raw lifters aged 24 to 39,
 * fitted against bodyweight, with factors for other ages. Advanced starts at
 * the 25th percentile of those competitors and Elite at the 75th. Novice and
 * Intermediate are fractions of Advanced. Lifts other than squat, bench and
 * deadlift use 1stPlate's own ratios to one of those three.
 */
import data from "@1stplate/db/strength-standards";

export const LEVELS = ["beginner", "novice", "intermediate", "advanced", "elite"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = {
  beginner: "Beginner",
  novice: "Novice",
  intermediate: "Intermediate",
  advanced: "Advanced",
  elite: "Elite",
};

type Base = "squat" | "bench" | "deadlift";
export type Sex = "female" | "male";
export type LiftGroup = "squat" | "bench" | "deadlift" | "press";
export const GROUP_NAMES: Record<LiftGroup, string> = { squat: "Squat", bench: "Bench", deadlift: "Deadlift", press: "Overhead press" };

/** Built-in exercises (free-exercise-db ids) that have a standard, as a share of a base lift. */
export const STRENGTH_LIFTS: Record<string, { base: Base; ratio: number; group: LiftGroup }> = {
  Barbell_Squat: { base: "squat", ratio: 1, group: "squat" },
  Barbell_Full_Squat: { base: "squat", ratio: 1, group: "squat" },
  Front_Barbell_Squat: { base: "squat", ratio: 0.82, group: "squat" },
  Front_Squat_Clean_Grip: { base: "squat", ratio: 0.82, group: "squat" },
  "Barbell_Bench_Press_-_Medium_Grip": { base: "bench", ratio: 1, group: "bench" },
  "Bench_Press_-_Powerlifting": { base: "bench", ratio: 1, group: "bench" },
  "Barbell_Incline_Bench_Press_-_Medium_Grip": { base: "bench", ratio: 0.82, group: "bench" },
  "Close-Grip_Barbell_Bench_Press": { base: "bench", ratio: 0.9, group: "bench" },
  Barbell_Deadlift: { base: "deadlift", ratio: 1, group: "deadlift" },
  Sumo_Deadlift: { base: "deadlift", ratio: 1, group: "deadlift" },
  Romanian_Deadlift: { base: "deadlift", ratio: 0.72, group: "deadlift" },
  Standing_Military_Press: { base: "bench", ratio: 0.63, group: "press" },
  Barbell_Shoulder_Press: { base: "bench", ratio: 0.63, group: "press" },
  Seated_Barbell_Military_Press: { base: "bench", ratio: 0.65, group: "press" },
};

const NOVICE = 0.6;
const INTERMEDIATE = 0.8;

type Fit = number[];
type Standards = Record<Sex, Record<Base, { range: [number, number]; fits: Record<string, Fit> }>>;
type AgeFactors = Record<Sex, Record<Base, Record<string, number>>>;
const standards = data.standards as unknown as Standards;
const ageFactors = data.ageFactors as unknown as AgeFactors;

const AGE_BANDS: [number, string][] = [
  [20, "16-19"],
  [24, "20-23"],
  [40, "24-39"],
  [50, "40-49"],
  [60, "50-59"],
  [70, "60-69"],
  [Infinity, "70+"],
];
export const ageBand = (age: number) => AGE_BANDS.find(([below]) => age < below)![1];

/** Whole years between a YYYY-MM-DD birth date and now. */
export function ageFrom(birthDate: string, now = new Date()) {
  const [y, m, d] = birthDate.split("-").map(Number);
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}

export type Thresholds = Record<Exclude<Level, "beginner">, number> & { top: number };

/**
 * Where each level starts for this lift, in kg of estimated one-rep max.
 * With an age, against people that age; without, against adults 24 to 39.
 */
export function thresholds(sourceId: string, sex: Sex, bodyweightKg: number, age: number | null = null): Thresholds | null {
  const lift = STRENGTH_LIFTS[sourceId];
  if (!lift) return null;
  const { range, fits } = standards[sex][lift.base];
  const bw = Math.min(range[1], Math.max(range[0], bodyweightKg));
  const x = Math.log(bw);
  const factor = (age === null ? 1 : (ageFactors[sex][lift.base][ageBand(Math.max(16, age))] ?? 1)) * lift.ratio;
  const at = (p: string) => Math.exp(fits[p][0] + fits[p][1] * x + fits[p][2] * x * x) * factor;
  const advanced = at("p25");
  return { novice: advanced * NOVICE, intermediate: advanced * INTERMEDIATE, advanced, elite: at("p75"), top: at("p90") };
}

/**
 * A lift's level and score. The score runs 0 to 100: 20 at Novice, 40 at
 * Intermediate, 60 at Advanced, 80 at Elite, 100 at the 90th percentile of
 * competitors, straight lines between.
 */
export function assess(e1rmKg: number, t: Thresholds) {
  const anchors: [number, number][] = [
    [t.advanced * 0.4, 0],
    [t.novice, 20],
    [t.intermediate, 40],
    [t.advanced, 60],
    [t.elite, 80],
    [t.top, 100],
  ];
  let score = 100;
  if (e1rmKg <= anchors[0][0]) score = 0;
  else {
    for (let i = 1; i < anchors.length; i++) {
      const [kg, s] = anchors[i];
      if (e1rmKg < kg) {
        const [pk, ps] = anchors[i - 1];
        score = ps + ((e1rmKg - pk) / (kg - pk)) * (s - ps);
        break;
      }
    }
  }
  const level: Level =
    e1rmKg >= t.elite ? "elite" : e1rmKg >= t.advanced ? "advanced" : e1rmKg >= t.intermediate ? "intermediate" : e1rmKg >= t.novice ? "novice" : "beginner";
  const nextLevel = LEVELS[LEVELS.indexOf(level) + 1] as Exclude<Level, "beginner"> | undefined;
  return {
    level,
    score: Math.round(score),
    next: nextLevel ? { level: nextLevel, kg: t[nextLevel] } : null,
  };
}

/** One score from several lifts: the best lift in each group, averaged. */
export function overallScore(lifts: { group: LiftGroup; score: number }[]) {
  const best = new Map<LiftGroup, number>();
  for (const l of lifts) best.set(l.group, Math.max(best.get(l.group) ?? 0, l.score));
  if (best.size === 0) return null;
  return { score: Math.round([...best.values()].reduce((a, b) => a + b, 0) / best.size), groups: [...best.keys()] };
}
