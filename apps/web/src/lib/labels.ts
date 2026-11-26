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

/** One-letter marker for non-working sets, as most loggers show them. */
export const setTypeMarks = { working: null, warmup: "W", drop: "D", failure: "F" } as const;
