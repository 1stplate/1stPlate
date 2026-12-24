import { distanceUnit, formatDistance, formatDuration, type UnitSystem } from "./units.ts";

type TargetSet = {
  setType: "working" | "warmup" | "drop" | "failure";
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetDurationS: number | null;
  targetDistanceM: number | null;
};

const PREFIX = { working: "", warmup: "Warm-up ", drop: "Drop set ", failure: "To failure " };

function target(s: TargetSet, unit: UnitSystem) {
  const min = s.targetRepsMin ?? s.targetRepsMax;
  const max = s.targetRepsMax ?? min;
  return [
    min !== null && `${min === max ? min : `${min}-${max}`} ${max === 1 ? "rep" : "reps"}`,
    s.targetDistanceM !== null && `${formatDistance(s.targetDistanceM, unit)} ${distanceUnit(unit)}`,
    s.targetDurationS !== null && formatDuration(s.targetDurationS),
  ]
    .filter(Boolean)
    .join(" in ");
}

/** A template exercise's sets in short, like sets in a row together: "Warm-up 1 × 10 reps, 3 × 8-12 reps". */
export function setsLabel(sets: TargetSet[], unit: UnitSystem) {
  const groups: { type: TargetSet["setType"]; target: string; count: number }[] = [];
  for (const s of sets) {
    const t = target(s, unit);
    const last = groups.at(-1);
    if (last && last.type === s.setType && last.target === t) last.count += 1;
    else groups.push({ type: s.setType, target: t, count: 1 });
  }
  if (groups.length === 0) return "No sets";
  return groups
    .map((g) => `${PREFIX[g.type]}${g.target ? `${g.count} × ${g.target}` : `${g.count} ${g.count === 1 ? "set" : "sets"}`}`)
    .join(", ");
}
