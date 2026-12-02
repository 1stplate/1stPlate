/** Everything in SI units: kilograms, metres, seconds. Times are UTC `Date`s. */

export type SetType = "warmup" | "working" | "drop" | "failure";

/** Which fields an exercise's sets record. */
export type Tracking = "weight_reps" | "bodyweight_reps" | "duration" | "distance_duration";

export type WeightUnit = "kg" | "lb";
export type DistanceUnit = "km" | "mi" | "m";

export type Set = {
  type: SetType;
  /** False for `- [ ]`: planned but not done. */
  done: boolean;
  /** On a bodyweight set, the weight added (+) or the assistance (-). */
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  rpe: number | null;
};

export type Exercise = {
  /** As the source wrote it. */
  name: string;
  tracking: Tracking;
  restS: number | null;
  /** Consecutive exercises with the same label are one superset. */
  superset: string | null;
  notes: string | null;
  sets: Set[];
  line: number;
};

export type Workout = {
  name: string;
  start: Date;
  /** Null when the source gave neither a duration nor an end. */
  end: Date | null;
  notes: string | null;
  exercises: Exercise[];
  line: number;
};

export type TargetSet = {
  type: SetType;
  weightKg: number | null;
  repsMin: number | null;
  repsMax: number | null;
  durationS: number | null;
  distanceM: number | null;
  rpe: number | null;
};

export type TemplateExercise = Omit<Exercise, "sets"> & {
  /** Kilograms added when every working set hit its reps. */
  progressionKg: number | null;
  sets: TargetSet[];
};

export type Template = {
  name: string;
  folder: string | null;
  notes: string | null;
  exercises: TemplateExercise[];
  line: number;
};

export type Measurement = {
  metric: "body_mass" | "body_fat";
  /** Kilograms for body mass, a ratio (0.185) for body fat. */
  value: number;
  unit: "kg" | "ratio";
  at: Date;
  line: number;
};

export type Problem = {
  line: number;
  /** Errors stop an import; warnings don't. */
  level: "error" | "warning";
  message: string;
};

export type Document = {
  /** Where the data came from, e.g. "Strong". */
  source: string | null;
  workouts: Workout[];
  templates: Template[];
  measurements: Measurement[];
  problems: Problem[];
};

export type Options = {
  /** Used when the file doesn't say. Defaults to UTC. */
  timeZone?: string;
  /** For files whose weights carry no unit, such as Strong exports. Defaults to kg. */
  weightUnit?: WeightUnit;
  distanceUnit?: DistanceUnit;
};
