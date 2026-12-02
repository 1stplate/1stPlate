import { parseDuration } from "./time.ts";
import type { DistanceUnit, Tracking, WeightUnit } from "./types.ts";

export const KG_PER_LB = 0.45359237;
export const METRES: Record<DistanceUnit, number> = { km: 1000, mi: 1609.344, m: 1 };

export const toKg = (n: number, unit: WeightUnit) => round(unit === "lb" ? n * KG_PER_LB : n, 3);
export const toMetres = (n: number, unit: DistanceUnit) => round(n * METRES[unit], 2);
export const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * What a set line measures. `load` is weight × reps, `added` is a bodyweight
 * set with weight added or taken off (+10 × 6), `reps` is reps alone.
 */
export type Shape = "load" | "added" | "reps" | "time" | "distance";

export type Measure = {
  shape: Shape;
  weightKg: number | null;
  repsMin: number | null;
  repsMax: number | null;
  durationS: number | null;
  distanceM: number | null;
};

const NUM = String.raw`\d+(?:\.\d+)?`;
const REPS = String.raw`(\d+)(?:\s*-\s*(\d+))?`;
const weightUnit = (u: string | undefined, fallback: WeightUnit): WeightUnit => (u ? (u.startsWith("lb") ? "lb" : "kg") : fallback);
const distanceUnit = (u: string | undefined, fallback: DistanceUnit): DistanceUnit => (u ? (u as DistanceUnit) : fallback);

const LOAD = new RegExp(String.raw`^([+-]?${NUM})\s*(kg|lbs?)?\s*[×xX]\s*${REPS}$`);
const REPS_ONLY = new RegExp(String.raw`^(?:${REPS}\s*reps?|[×xX]\s*${REPS})$`);
const DISTANCE = new RegExp(String.raw`^(${NUM})\s*(km|mi|m)?(?:\s+in\s+(.+))?$`);
const TIME = /^(?:\d+:\d{2}(?::\d{2})?|\d+(?:\.\d+)?\s*s(?:ec)?|\d+(?:\.\d+)?\s*min)$/;

/**
 * Reads a set's measure: "80 × 5", "+10 kg × 6", "12 reps", "1:30", "5 km in 25:00".
 * Rep ranges ("8-12") only where `ranges` is set, for templates. Null if it doesn't parse.
 */
export function parseMeasure(text: string, units: { weight: WeightUnit; distance: DistanceUnit }, ranges = false): Measure | null {
  const t = text.trim();
  const empty = { weightKg: null, repsMin: null, repsMax: null, durationS: null, distanceM: null };
  const reps = (a: string | undefined, b: string | undefined) => {
    if (a === undefined) return null;
    const min = Number(a);
    const max = b === undefined ? min : Number(b);
    if ((b !== undefined && !ranges) || max < min || max > 1000) return null;
    return { repsMin: min, repsMax: max };
  };

  let m = t.match(LOAD);
  if (m) {
    const r = reps(m[3], m[4]);
    if (!r) return null;
    const signed = /^[+-]/.test(m[1]!);
    return { ...empty, ...r, shape: signed ? "added" : "load", weightKg: toKg(Number(m[1]), weightUnit(m[2], units.weight)) };
  }
  m = t.match(REPS_ONLY);
  if (m) {
    const r = reps(m[1] ?? m[3], m[2] ?? m[4]);
    return r ? { ...empty, ...r, shape: "reps" } : null;
  }
  if (TIME.test(t)) {
    const s = parseDuration(t.replace(/sec$/, "s").replace(/min$/, "m"));
    return s === null ? null : { ...empty, shape: "time", durationS: s };
  }
  m = t.match(DISTANCE);
  // A bare number is ambiguous: say "5 km", "80 × 5" or "12 reps".
  if (m && (m[2] || m[3])) {
    const durationS = m[3] === undefined ? null : parseDuration(m[3]);
    if (m[3] !== undefined && durationS === null) return null;
    return { ...empty, shape: "distance", distanceM: toMetres(Number(m[1]), distanceUnit(m[2], units.distance)), durationS };
  }
  return null;
}

/** The tracking an exercise's sets add up to, or null when they don't fit together. */
export function trackingOf(shapes: Shape[]): Tracking | null {
  const kinds = new Set(shapes);
  if (kinds.size === 0) return "weight_reps";
  const only = (...allowed: Shape[]) => [...kinds].every((k) => allowed.includes(k));
  if (only("time")) return "duration";
  if (only("distance")) return "distance_duration";
  if (only("reps", "added")) return "bodyweight_reps";
  if (only("reps", "load")) return "weight_reps";
  return null;
}
