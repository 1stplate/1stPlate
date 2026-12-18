export const trackingTypeLabels = {
  weight_reps: "Weight and reps",
  bodyweight_reps: "Reps only",
  duration: "Time",
  distance_duration: "Distance and time",
} as const;

export const muscles = [
  "abdominals", "abductors", "adductors", "biceps", "calves", "chest", "forearms", "glutes",
  "hamstrings", "lats", "lower back", "middle back", "neck", "quadriceps", "shoulders",
  "traps", "triceps",
] as const;

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const setTypeLabels = {
  working: "Working",
  warmup: "Warm-up",
  drop: "Drop set",
  failure: "To failure",
} as const;

/** Order the set types are offered in. */
export const SET_TYPE_ORDER = ["working", "warmup", "drop", "failure"] as const;

/** One-letter marker for non-working sets, as most loggers show them. */
export const setTypeMarks = { working: null, warmup: "W", drop: "D", failure: "F" } as const;

/** Colours for non-working sets: yellow warm-up, purple drop, red failure. */
export const setTypeStyles = {
  working: { mark: "", row: "", stripe: "" },
  warmup: { mark: "bg-amber-500/15 text-amber-600", row: "bg-amber-500/10", stripe: "shadow-[inset_3px_0_0_var(--color-amber-500)]" },
  drop: { mark: "bg-purple-500/15 text-purple-500", row: "bg-purple-500/10", stripe: "shadow-[inset_3px_0_0_var(--color-purple-500)]" },
  failure: { mark: "bg-red-500/15 text-red-500", row: "bg-red-500/10", stripe: "shadow-[inset_3px_0_0_var(--color-red-500)]" },
} as const;

/** Rate of perceived exertion choices for a set. */
export const RPE_OPTIONS = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;
