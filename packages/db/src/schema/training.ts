import { sql } from "drizzle-orm";

/** A named stretch of a program, such as "Base", in weeks. */
export type ProgramPhase = { name: string; weeks: number };

/**
 * One exercise in a program session. `percent` is of the best estimated
 * one-rep max (0.8 = 80%); starting the session turns it into a weight.
 */
export type ProgramBlock = {
  exerciseId: string;
  sets: number;
  reps: number | null;
  percent: number | null;
  durationS: number | null;
  distanceM: number | null;
  notes: string | null;
};

/** An interval timer: work and rest in seconds, and how many rounds. */
export type IntervalPlan = { work: number; rest: number; rounds: number };

/** An interval timer that steps through a superset's exercises each round. `supersetGroup` is theirs. */
export type SupersetPlan = { supersetGroup: number; intervals: IntervalPlan };
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { supplement } from "./nutrition.ts";
import { personLink } from "./people.ts";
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
 * An exercise name from another app, matched to an exercise once so the next
 * import from that app needs no matching. `name` is lowercased.
 */
export const exerciseAlias = pgTable(
  "exercise_alias",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: "cascade" }),
    ...syncColumns,
  },
  (t) => [uniqueIndex().on(t.userId, t.name)],
);

/** A user's sticky note on an exercise, shown every time they do it. */
export const exerciseNote = pgTable(
  "exercise_note",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: "cascade" }),
    note: text().notNull(),
    ...syncColumns,
  },
  (t) => [uniqueIndex().on(t.userId, t.exerciseId)],
);

/**
 * Something the user repeats: a workout, a morning checklist, or a mix. Its
 * items are exercises (`routine_exercise`) and tasks (`routine_task`), which
 * share one `position` order. With days and a time it is scheduled.
 */
/** A named group of templates, such as a coach's programme. */
export const templateFolder = pgTable(
  "template_folder",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull().default(0),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);

/** A saved workout: exercises and target sets to start a workout from. */
export const template = pgTable(
  "template",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Null: not in a folder. */
    folderId: uuid().references(() => templateFolder.id, { onDelete: "set null" }),
    name: text().notNull(),
    notes: text(),
    position: integer().notNull().default(0),
    /** Interval timers for its supersets, at most one each. */
    supersets: jsonb().$type<SupersetPlan[]>().notNull().default([]),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);

export const templateExercise = pgTable(
  "template_exercise",
  {
    id: id(),
    templateId: uuid()
      .notNull()
      .references(() => template.id, { onDelete: "cascade" }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id),
    position: integer().notNull(),
    /** Exercises sharing a value within a template are performed as a superset. */
    supersetGroup: integer(),
    restSeconds: integer(),
    /** Auto progression: kilograms added to last time's weights when every working set hit its reps. Null = off. */
    progressionKg: numeric({ precision: 6, scale: 3, mode: "number" }),
    /** Interval timer for this exercise: work and rest in seconds, and rounds. Null = none set. */
    intervals: jsonb().$type<IntervalPlan>(),
    notes: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.templateId)],
);

export const templateSet = pgTable(
  "template_set",
  {
    id: id(),
    templateExerciseId: uuid()
      .notNull()
      .references(() => templateExercise.id, { onDelete: "cascade" }),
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
  (t) => [index().on(t.templateExerciseId)],
);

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

export const routineItemKind = pgEnum("routine_item_kind", ["task", "template", "supplement", "water", "mood", "weight"]);

/**
 * One entry in a routine's checklist: a task such as "Brush teeth", a workout
 * template, a supplement, an amount of water, a mood check-in or a weigh-in.
 * Ticking any of the last four logs it; mood and weight take a value then.
 */
export const routineItem = pgTable(
  "routine_item",
  {
    id: id(),
    routineId: uuid()
      .notNull()
      .references(() => routine.id, { onDelete: "cascade" }),
    position: integer().notNull(),
    kind: routineItemKind().notNull(),
    /** Tasks only. */
    name: text(),
    notes: text(),
    /** Templates only. */
    templateId: uuid().references(() => template.id, { onDelete: "cascade" }),
    /** Supplements only. */
    supplementId: uuid().references(() => supplement.id, { onDelete: "cascade" }),
    /** Water only, in litres. */
    amountL: numeric({ mode: "number" }),
    ...syncColumns,
  },
  (t) => [
    index().on(t.routineId),
    index().on(t.templateId),
    index().on(t.supplementId),
    // Newer kinds compare as text: a migration can't use an enum value it just added.
    check(
      "routine_item_shape",
      sql`(${t.kind} = 'task' and ${t.name} is not null and ${t.templateId} is null)
        or (${t.kind} = 'template' and ${t.templateId} is not null)
        or (${t.kind}::text = 'supplement' and ${t.supplementId} is not null)
        or (${t.kind}::text = 'water' and ${t.amountL} is not null and ${t.amountL} > 0)
        or ${t.kind}::text in ('mood', 'weight')`,
    ),
  ],
);

/**
 * An item of a routine (task or template) ticked off for one day. Unticking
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
    /** A `routine_item` id. */
    itemId: uuid().notNull(),
    /** The calendar day in the user's time zone. */
    day: date({ mode: "string" }).notNull(),
    /** True when ticked by finishing a workout rather than by hand. */
    fromWorkout: boolean().notNull().default(false),
    ...syncColumns,
  },
  (t) => [uniqueIndex().on(t.routineId, t.itemId, t.day), index().on(t.userId, t.day)],
);

/** Something to train for: a race, a meet, a match. */
export const trainingEvent = pgTable(
  "training_event",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** The calendar day it is on. */
    day: date({ mode: "string" }).notNull(),
    notes: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.day)],
);

/** A training program: weeks of sessions, put on the calendar by its start day. */
export const program = pgTable(
  "program",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    notes: text(),
    weeks: integer().notNull(),
    /** The Monday of week 1. Null = not on the calendar. */
    startDay: date({ mode: "string" }),
    eventId: uuid().references(() => trainingEvent.id, { onDelete: "set null" }),
    phases: jsonb().$type<ProgramPhase[]>().notNull().default([]),
    /** The coaching link it was assigned through. That coach can change it while the link lasts. */
    coachLinkId: uuid().references(() => personLink.id, { onDelete: "set null" }),
    ...syncColumns,
  },
  (t) => [index().on(t.userId), index().on(t.eventId), index().on(t.coachLinkId)],
);

/** One session of a program: a template, or its own short list of exercises, or just a note. */
export const programSession = pgTable(
  "program_session",
  {
    id: id(),
    programId: uuid()
      .notNull()
      .references(() => program.id, { onDelete: "cascade" }),
    /** From 0. */
    week: integer().notNull(),
    /** 0 = Monday to 6 = Sunday. */
    weekday: integer().notNull(),
    position: integer().notNull(),
    name: text().notNull(),
    notes: text(),
    templateId: uuid().references(() => template.id, { onDelete: "set null" }),
    blocks: jsonb().$type<ProgramBlock[]>().notNull().default([]),
    /** Ticked off by hand. A finished workout started from the session also counts as done. */
    doneAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [index().on(t.programId, t.week), index().on(t.templateId)],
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
    /** The template it was started from; its exercises and sets were copied in. */
    templateId: uuid().references(() => template.id, { onDelete: "set null" }),
    /** The scheduled day of the routine this was started for; finishing ticks its exercises. */
    routineDay: date({ mode: "string" }),
    /** The program session it was started from; finishing it marks that done. */
    programSessionId: uuid().references(() => programSession.id, { onDelete: "set null" }),
    name: text().notNull(),
    notes: text(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    /** Active calories the user entered, e.g. from a watch. Null = estimated (`lib/energy.ts`). */
    activeKcal: numeric({ mode: "number" }),
    /** Copied from the template; fills in the interval timers of its supersets. */
    supersets: jsonb().$type<SupersetPlan[]>().notNull().default([]),
    /** Null when logged in 1stPlate; "import:strong", "import:fitness.md", ... when imported. */
    source: text(),
    /** The import's own key for the workout: its start time and name. */
    sourceId: text(),
    ...syncColumns,
  },
  (t) => [
    index().on(t.userId, t.startedAt),
    index().on(t.programSessionId),
    uniqueIndex().on(t.userId, t.source, t.sourceId),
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
    /** Copied from the template; drives the rest timer. */
    restSeconds: integer(),
    /** Copied from the template; fills in the interval timer. */
    intervals: jsonb().$type<IntervalPlan>(),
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
