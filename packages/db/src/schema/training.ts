import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/** Which fields a set of this exercise records. */
export const trackingType = pgEnum("tracking_type", [
  "weight_reps",
  "bodyweight_reps",
  "duration",
  "distance_duration",
]);

export const setType = pgEnum("set_type", ["warmup", "working", "drop", "failure"]);

/**
 * Exercise library. `ownerId` null = built-in exercise shared by everyone
 * (seeded from an open dataset); otherwise a user's custom exercise.
 */
export const exercise = pgTable(
  "exercise",
  {
    id: id(),
    ownerId: text().references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    trackingType: trackingType().notNull().default("weight_reps"),
    /** "strength", "stretching", "cardio", ... Free text; used for filtering. */
    category: text(),
    primaryMuscle: text(),
    secondaryMuscles: text().array().notNull().default([]),
    equipment: text(),
    instructions: text(),
    /** Provenance of built-in rows, e.g. "free-exercise-db", plus that dataset's id. */
    source: text(),
    sourceId: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.ownerId), uniqueIndex().on(t.source, t.sourceId)],
);

/**
 * Something the user repeats: a workout, a morning checklist, or a mix. Its
 * items are exercises (`routine_exercise`) and tasks (`routine_task`), which
 * share one `position` order. With days and a time it is scheduled.
 */
export const routine = pgTable(
  "routine",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    notes: text(),
    position: integer().notNull().default(0),
    /** Weekdays it is scheduled on, 0 = Monday to 6 = Sunday. Empty = not scheduled. */
    scheduleDays: integer().array().notNull().default([]),
    /** Local clock time on those days, "07:00", in the user's time zone. */
    scheduleTime: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);

/** A checklist item in a routine, such as "Brush teeth". */
export const routineTask = pgTable(
  "routine_task",
  {
    id: id(),
    routineId: uuid()
      .notNull()
      .references(() => routine.id, { onDelete: "cascade" }),
    /** Shares one order with the routine's exercises. */
    position: integer().notNull(),
    name: text().notNull(),
    notes: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.routineId)],
);

/**
 * An item of a routine (task or exercise) ticked off for one day. Unticking
 * soft-deletes the row; ticking again revives it.
 */
export const routineCheck = pgTable(
  "routine_check",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    routineId: uuid()
      .notNull()
      .references(() => routine.id, { onDelete: "cascade" }),
    /** A `routine_task` or `routine_exercise` id. */
    itemId: uuid().notNull(),
    /** The calendar day in the user's time zone. */
    day: date({ mode: "string" }).notNull(),
    /** True when ticked by finishing a workout rather than by hand. */
    fromWorkout: boolean().notNull().default(false),
    ...syncColumns,
  },
  (t) => [uniqueIndex().on(t.routineId, t.itemId, t.day), index().on(t.userId, t.day)],
);

export const routineExercise = pgTable(
  "routine_exercise",
  {
    id: id(),
    routineId: uuid()
      .notNull()
      .references(() => routine.id, { onDelete: "cascade" }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    position: integer().notNull(),
    /** Exercises sharing a value within a routine are performed as a superset. */
    supersetGroup: integer(),
    restSeconds: integer(),
    notes: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.routineId)],
);

export const routineSet = pgTable(
  "routine_set",
  {
    id: id(),
    routineExerciseId: uuid()
      .notNull()
      .references(() => routineExercise.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    setType: setType().notNull().default("working"),
    targetRepsMin: integer(),
    targetRepsMax: integer(),
    targetWeightKg: numeric({ precision: 7, scale: 3, mode: "number" }),
    targetRpe: numeric({ precision: 3, scale: 1, mode: "number" }),
    targetDurationS: integer(),
    targetDistanceM: numeric({ precision: 9, scale: 2, mode: "number" }),
    ...syncColumns,
  },
  (t) => [index().on(t.routineExerciseId)],
);

/** A performed session. `endedAt` null = in progress; a user has at most one. */
export const workout = pgTable(
  "workout",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    routineId: uuid().references(() => routine.id, { onDelete: "set null" }),
    /** The scheduled day of the routine this was started for; finishing ticks its exercises. */
    routineDay: date({ mode: "string" }),
    name: text().notNull(),
    notes: text(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [
    index().on(t.userId, t.startedAt),
    uniqueIndex("workout_one_in_progress")
      .on(t.userId)
      .where(sql`${t.endedAt} is null and ${t.deletedAt} is null`),
  ],
);

export const workoutExercise = pgTable(
  "workout_exercise",
  {
    id: id(),
    workoutId: uuid()
      .notNull()
      .references(() => workout.id, { onDelete: "cascade" }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    position: integer().notNull(),
    supersetGroup: integer(),
    /** Copied from the routine; drives the rest timer. */
    restSeconds: integer(),
    notes: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.workoutId), index().on(t.exerciseId)],
);

/**
 * One logged set. Personal records, volume and estimated 1RM are derived
 * from these rows, never stored.
 */
export const workoutSet = pgTable(
  "workout_set",
  {
    id: id(),
    workoutExerciseId: uuid()
      .notNull()
      .references(() => workoutExercise.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    setType: setType().notNull().default("working"),
    weightKg: numeric({ precision: 7, scale: 3, mode: "number" }),
    reps: integer(),
    durationS: integer(),
    distanceM: numeric({ precision: 9, scale: 2, mode: "number" }),
    rpe: numeric({ precision: 3, scale: 1, mode: "number" }),
    /** Null = planned but not yet done. */
    completedAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [index().on(t.workoutExerciseId)],
);
