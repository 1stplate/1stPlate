import type { InferRequestType } from "hono/client";
import type { api } from "@/lib/api";
import { carriesLoad } from "@/lib/energy";
import type { setTypeLabels, trackingTypeLabels } from "@/lib/labels";
import { type IntervalPlan, supersetGroups } from "@/lib/intervals";
import { mergeRows, pick } from "@/lib/merge";
import { formatDistance, formatDuration, formatWeight, parseDuration, toKg, toMetres, type UnitSystem } from "@/lib/units";
import type { WorkoutDetail } from "@/lib/workouts";

export type Body = InferRequestType<(typeof api.workouts)[":id"]["$put"]>["json"];
export type SetType = keyof typeof setTypeLabels;
export type TrackingType = keyof typeof trackingTypeLabels;
export type Field = "weight" | "reps" | "duration" | "distance";

/** Form state: number fields stay as typed text; they convert on each save. */
export type DraftSet = {
  id: string;
  setType: SetType;
  weight: string;
  reps: string;
  duration: string;
  distance: string;
  /** Rate of perceived exertion, 1-10. */
  rpe: number | null;
  completedAt: string | null;
};

export type DraftExercise = {
  id: string;
  exerciseId: string;
  name: string;
  trackingType: TrackingType;
  /** Logged with the weight carried, like rucking. */
  loaded: boolean;
  supersetGroup: number | null;
  restSeconds: number | null;
  /** Interval timer set in the template, filled in when starting intervals. */
  intervals: IntervalPlan | null;
  notes: string | null;
  sets: DraftSet[];
};

export type Draft = {
  name: string;
  notes: string | null;
  /** Interval timers for supersets, set in the template. */
  supersets: { supersetGroup: number; intervals: IntervalPlan }[];
  exercises: DraftExercise[];
};

const FIELDS: Record<TrackingType, Field[]> = {
  weight_reps: ["weight", "reps"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

/** The fields shown for an exercise: a carried load adds weight. */
export const fieldsOf = (e: { trackingType: TrackingType; loaded: boolean }): Field[] =>
  e.loaded ? ["weight", ...FIELDS[e.trackingType]] : FIELDS[e.trackingType];

/** The fields a set needs before it can be ticked done. */
export const REQUIRED: Record<TrackingType, Field[]> = {
  weight_reps: ["reps"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

export const emptySet = (): DraftSet => ({
  id: crypto.randomUUID(),
  setType: "working",
  weight: "",
  reps: "",
  duration: "",
  distance: "",
  rpe: null,
  completedAt: null,
});

export type Values = {
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
};

export const fieldText = (v: Values, unit: UnitSystem): Record<Field, string> => ({
  weight: v.weightKg === null ? "" : formatWeight(v.weightKg, unit),
  reps: v.reps === null ? "" : String(v.reps),
  duration: v.durationS === null ? "" : formatDuration(v.durationS),
  distance: v.distanceM === null ? "" : formatDistance(v.distanceM, unit),
});

/** Parse one field; null when empty, undefined when it does not parse. */
export function parseField(field: Field, text: string, unit: UnitSystem): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (field === "duration") return parseDuration(t);
  const n = Number(t);
  // Weight may be negative: assistance on a bodyweight set.
  if (!Number.isFinite(n) || (n < 0 && field !== "weight")) return undefined;
  if (field === "reps") return Number.isInteger(n) && n <= 1000 ? n : undefined;
  if (field === "weight") return n <= 99_999 && n >= -1000 ? toKg(n, unit) : undefined;
  return n <= 9999 ? toMetres(n, unit) : undefined;
}

export function toDraft(w: WorkoutDetail, unit: UnitSystem): Draft {
  return {
    name: w.name,
    notes: w.notes,
    supersets: w.supersets,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      trackingType: e.exercise.trackingType,
      loaded: carriesLoad(e.exercise.sourceId),
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      intervals: e.intervals,
      notes: e.notes,
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        ...fieldText(s, unit),
        rpe: s.rpe,
        completedAt: s.completedAt,
      })),
    })),
  };
}

/** Request body from the form. Fields that do not parse are sent empty. */
export function toBody(d: Draft, unit: UnitSystem): Body {
  const groups = supersetGroups(d.exercises);
  const value = (f: Field, s: DraftSet) => parseField(f, s[f], unit) ?? null;
  return {
    name: d.name.trim() || "Workout",
    notes: d.notes?.trim() || null,
    supersets: d.supersets.filter((s) => groups.has(s.supersetGroup)),
    exercises: d.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      intervals: e.intervals,
      notes: e.notes?.trim() || null,
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        weightKg: value("weight", s),
        reps: value("reps", s),
        durationS: value("duration", s),
        distanceM: value("distance", s),
        rpe: s.rpe,
        completedAt: s.completedAt,
      })),
    })),
  };
}

/** Edits made here since `base`, put on top of the workout as it is on the server now. */
export const mergeDraft = (base: Draft, mine: Draft, theirs: Draft): Draft => ({
  name: pick(base.name, mine.name, theirs.name),
  notes: pick(base.notes, mine.notes, theirs.notes),
  supersets: pick(base.supersets, mine.supersets, theirs.supersets),
  exercises: mergeRows(base.exercises, mine.exercises, theirs.exercises, (b, m, t) => ({
    ...pick({ ...b, sets: [] }, { ...m, sets: [] }, { ...t, sets: [] }),
    sets: mergeRows(b.sets, m.sets, t.sets, pick),
  })),
});
