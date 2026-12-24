import { schema } from "@1stplate/db";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { type Bests, E1RM_MAX_REPS, type RecordKind } from "@/lib/records";
import type { db } from "../db";
import type { Tx } from "./_shared";

const { workout, workoutExercise, workoutSet } = schema;

const best = (expr: ReturnType<typeof sql>) =>
  sql<number | null>`max(${expr})`.mapWith((v) => (v === null ? null : Number(v)));

const w = workoutSet.weightKg;
const r = workoutSet.reps;

/** What a set scores for each record kind, as SQL. Mirrors `measure` in `lib/records.ts`. */
const MEASURES: Record<RecordKind, ReturnType<typeof sql>> = {
  weight: sql`case when ${w} > 0 and ${r} > 0 then ${w} end`,
  e1rm: sql`case when ${w} > 0 and ${r} = 1 then ${w}
    when ${w} > 0 and ${r} between 2 and ${sql.raw(String(E1RM_MAX_REPS))} then ${w} * (1 + ${r} / 30.0) end`,
  volume: sql`case when ${w} > 0 and ${r} > 0 then ${w} * ${r} end`,
  reps: sql`case when ${r} > 0 then ${r} end`,
  duration: sql`case when ${workoutSet.durationS} > 0 then ${workoutSet.durationS} end`,
  distance: sql`case when ${workoutSet.distanceM} > 0 then ${workoutSet.distanceM} end`,
};

/**
 * The best mark of one kind in each finished workout since `since`, oldest
 * first: the series a trend is read from. Workouts where no set counts are
 * left out.
 */
export async function sessionBests(userId: string, exerciseId: string, kind: RecordKind, since: Date, tx: Tx | typeof db) {
  const value = best(MEASURES[kind]);
  const rows = await tx
    .select({ at: workout.startedAt, value })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        gte(workout.startedAt, since),
        eq(workoutExercise.exerciseId, exerciseId),
        isNull(workoutExercise.deletedAt),
        isNotNull(workoutSet.completedAt),
        isNull(workoutSet.deletedAt),
        ne(workoutSet.setType, "warmup"),
      ),
    )
    .groupBy(workout.id, workout.startedAt)
    .orderBy(asc(workout.startedAt));
  return rows.flatMap((row) => (row.value === null ? [] : [{ at: row.at, value: row.value }]));
}

/**
 * Each exercise's best marks from finished workouts that started before
 * `before` (null: ever), leaving out `excludeId` (null: none). Mirrors
 * `measure` in `lib/records.ts`. With `since`, older workouts don't count.
 */
export async function bestsBefore(
  tx: Tx | typeof db,
  userId: string,
  exerciseIds: string[],
  excludeId: string | null,
  before: Date | null,
  since: Date | null = null,
): Promise<Record<string, Bests>> {
  if (exerciseIds.length === 0) return {};
  const rows = await tx
    .select({
      exerciseId: workoutExercise.exerciseId,
      weight: best(MEASURES.weight),
      e1rm: best(MEASURES.e1rm),
      volume: best(MEASURES.volume),
      reps: best(MEASURES.reps),
      duration: best(MEASURES.duration),
      distance: best(MEASURES.distance),
    })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        excludeId === null ? undefined : ne(workout.id, excludeId),
        before === null ? undefined : lt(workout.startedAt, before),
        since === null ? undefined : gte(workout.startedAt, since),
        isNull(workoutExercise.deletedAt),
        inArray(workoutExercise.exerciseId, [...new Set(exerciseIds)]),
        isNotNull(workoutSet.completedAt),
        isNull(workoutSet.deletedAt),
        ne(workoutSet.setType, "warmup"),
      ),
    )
    .groupBy(workoutExercise.exerciseId);
  return Object.fromEntries(rows.map(({ exerciseId, ...b }) => [exerciseId, b]));
}
