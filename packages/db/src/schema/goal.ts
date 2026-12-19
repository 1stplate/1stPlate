import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";
import { exercise } from "./training.ts";

/**
 * `measurement`: reach a value of a measurement metric (body mass, body fat,
 * a tape measurement). `lift`: reach a personal record on an exercise.
 */
export const goalKind = pgEnum("goal_kind", ["measurement", "lift"]);

/**
 * A target the user is working towards. Progress (starting value, current
 * value, whether it is reached) is derived from measurements and logged sets,
 * never stored. Changing what a goal measures means a new goal: the old row is
 * soft-deleted, which keeps a history of past goals.
 */
export const goal = pgTable(
  "goal",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: goalKind().notNull(),
    /** Measurement goals: the metric, e.g. "body_mass", "waist_circumference". */
    metric: text(),
    /** Lift goals: the exercise and the record kind ("weight", "e1rm", "reps", ...). */
    exerciseId: uuid().references(() => exercise.id),
    recordKind: text(),
    /** In the metric's or record's SI unit: kg, ratio, m, s, or a count. */
    target: numeric({ mode: "number" }).notNull(),
    targetDate: date({ mode: "string" }),
    /**
     * Body mass and body fat goals: the planned change per week as a fraction
     * of body weight (0.005 = 0.5% a week). Null: no chosen pace, so the
     * target date (if any) sets it. See apps/web/src/lib/pace.ts.
     */
    pace: numeric({ mode: "number" }),
    /** When the goal was set; the starting value is read as of this moment. */
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** When the user gave up on it. An abandoned goal stays as history and no longer blocks a new one. */
    abandonedAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [
    index().on(t.userId),
    // One active goal per thing being measured; abandoned ones don't count.
    uniqueIndex("goal_one_per_metric")
      .on(t.userId, t.metric)
      .where(sql`${t.kind} = 'measurement' and ${t.deletedAt} is null and ${t.abandonedAt} is null`),
    uniqueIndex("goal_one_per_lift")
      .on(t.userId, t.exerciseId, t.recordKind)
      .where(sql`${t.kind} = 'lift' and ${t.deletedAt} is null and ${t.abandonedAt} is null`),
    check(
      "goal_shape",
      sql`(${t.kind} = 'measurement' and ${t.metric} is not null and ${t.exerciseId} is null and ${t.recordKind} is null)
        or (${t.kind} = 'lift' and ${t.metric} is null and ${t.exerciseId} is not null and ${t.recordKind} is not null)`,
    ),
    check(
      "goal_pace",
      sql`${t.pace} is null or (${t.metric} in ('body_mass', 'body_fat') and ${t.pace} > 0 and ${t.pace} <= 0.02)`,
    ),
  ],
);
