/**
 * Personal records. Derived from logged sets, never stored. Warm-up sets do
 * not count. The server computes the same measures in SQL (see
 * `server/routes/_records.ts`); keep the two in step.
 */

export type TrackingType = "weight_reps" | "bodyweight_reps" | "duration" | "distance_duration";

export type RecordKind = "weight" | "e1rm" | "volume" | "reps" | "duration" | "distance";

export type SetValues = {
  setType: string;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
};

/** Best value of each record kind; null = never done. */
export type Bests = Partial<Record<RecordKind, number | null>>;

/** Which records count for each kind of exercise, in display order. */
export const RECORD_KINDS: Record<TrackingType, RecordKind[]> = {
  weight_reps: ["e1rm", "weight", "volume"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

export const RECORD_LABELS: Record<RecordKind, string> = {
  weight: "Heaviest weight",
  e1rm: "Best estimated 1RM",
  volume: "Best set volume",
  reps: "Most reps",
  duration: "Longest time",
  distance: "Longest distance",
};

/** Reps above this make a one-rep-max estimate too loose to be worth showing. */
export const E1RM_MAX_REPS = 12;

/** Estimated one-rep max (Epley). A single is its own max. */
export function e1rm(weightKg: number, reps: number) {
  if (reps < 1 || reps > E1RM_MAX_REPS || weightKg <= 0) return null;
  return reps === 1 ? weightKg : weightKg * (1 + reps / 30);
}

/** The value this set scores for a record kind, or null if it does not count. */
export function measure(kind: RecordKind, s: SetValues): number | null {
  if (s.setType === "warmup") return null;
  const { weightKg: w, reps: r } = s;
  switch (kind) {
    case "weight":
      return w !== null && w > 0 && r !== null && r > 0 ? w : null;
    case "e1rm":
      return w !== null && r !== null ? e1rm(w, r) : null;
    case "volume":
      return w !== null && r !== null && w > 0 && r > 0 ? w * r : null;
    case "reps":
      return r !== null && r > 0 ? r : null;
    case "duration":
      return s.durationS !== null && s.durationS > 0 ? s.durationS : null;
    case "distance":
      return s.distanceM !== null && s.distanceM > 0 ? s.distanceM : null;
  }
}

/** Values within this of each other count as equal (numeric columns round). */
const EPSILON = 1e-6;

/**
 * For one workout's sets of an exercise (in the order done), which records each
 * set broke. A record needs an earlier best to beat; the first time an exercise
 * is done sets the baseline without a badge. Only the first set to reach the
 * workout's best for a kind gets the badge for it.
 */
export function recordsBroken(
  tracking: TrackingType,
  bests: Bests | undefined,
  sets: { id: string; values: SetValues }[],
): Map<string, RecordKind[]> {
  const broken = new Map<string, RecordKind[]>();
  for (const kind of RECORD_KINDS[tracking]) {
    const before = bests?.[kind];
    if (before === null || before === undefined) continue;
    let top: { id: string; value: number } | undefined;
    for (const s of sets) {
      const value = measure(kind, s.values);
      if (value !== null && (!top || value > top.value + EPSILON)) top = { id: s.id, value };
    }
    if (top && top.value > before + EPSILON) broken.set(top.id, [...(broken.get(top.id) ?? []), kind]);
  }
  return broken;
}
