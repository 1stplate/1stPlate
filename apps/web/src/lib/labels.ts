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
