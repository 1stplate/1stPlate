/**
 * Metrics a person can log by hand and set goals on, with their canonical
 * unit and allowed range (see docs/data-model.md). Shared by the API, which
 * validates against it, and the UI, which labels and formats with it.
 */
export const METRICS = {
  body_mass: { label: "Weight", group: "body", unit: "kg", min: 1, max: 700 },
  /** A fraction, 0.18 = 18%. */
  body_fat: { label: "Body fat", group: "body", unit: "ratio", min: 0.01, max: 0.75 },
  // Tape measurements, in metres.
  neck_circumference: { label: "Neck", group: "size", unit: "m", min: 0.1, max: 1 },
  shoulder_circumference: { label: "Shoulders", group: "size", unit: "m", min: 0.3, max: 2.5 },
  chest_circumference: { label: "Chest", group: "size", unit: "m", min: 0.3, max: 2.5 },
  waist_circumference: { label: "Waist", group: "size", unit: "m", min: 0.3, max: 2.5 },
  hip_circumference: { label: "Hips", group: "size", unit: "m", min: 0.3, max: 2.5 },
  bicep_circumference: { label: "Bicep", group: "size", unit: "m", min: 0.1, max: 1 },
  forearm_circumference: { label: "Forearm", group: "size", unit: "m", min: 0.1, max: 1 },
  thigh_circumference: { label: "Thigh", group: "size", unit: "m", min: 0.2, max: 1.5 },
  calf_circumference: { label: "Calf", group: "size", unit: "m", min: 0.1, max: 1 },
  /** One drink, in litres. */
  water: { label: "Water", group: "intake", unit: "L", min: 0.01, max: 5 },
  /** -2 (awful) to 2 (great); one a day, through /mood. */
  mood: { label: "Mood", group: "mind", unit: "score", min: -2, max: 2 },
  /** -2 (very low) to 2 (very high); one a day, through /stress. */
  stress: { label: "Stress", group: "mind", unit: "score", min: -2, max: 2 },
} as const;

export type Metric = keyof typeof METRICS;
export const METRIC_NAMES = Object.keys(METRICS) as [Metric, ...Metric[]];
export const SIZE_METRICS = METRIC_NAMES.filter((m) => METRICS[m].group === "size");
/** Goals can be set on body and size metrics only. */
export const GOAL_METRICS = METRIC_NAMES.filter((m) => METRICS[m].group === "body" || METRICS[m].group === "size") as [
  Metric,
  ...Metric[],
];

export const inRange = (metric: Metric, value: number) =>
  value >= METRICS[metric].min && value <= METRICS[metric].max;
