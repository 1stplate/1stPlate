import { schema } from "@1stplate/db";
import { and, eq, inArray, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { type Bests, E1RM_MAX_REPS } from "@/lib/records";
import type { db } from "../db";
import type { Tx } from "./_shared";

const { workout, workoutExercise, workoutSet } = schema;

const best = (expr: ReturnType<typeof sql>) =>
  sql<number | null>`max(${expr})`.mapWith((v) => (v === null ? null : Number(v)));

/**
 * Each exercise's best marks from finished workouts that started before
 * `before` (null: ever), leaving out `excludeId` (null: none). Mirrors
 * `measure` in `lib/records.ts`.
 */
export async function bestsBefore(
  tx: Tx | typeof db,
  userId: string,
  exerciseIds: string[],
  excludeId: string | null,
  before: Date | null,
): Promise<Record<string, Bests>> {
  if (exerciseIds.length === 0) return {};
  const w = workoutSet.weightKg;
  const r = workoutSet.reps;
  const rows = await tx
    .select({
      exerciseId: workoutExercise.exerciseId,
      weight: best(sql`case when ${w} > 0 and ${r} > 0 then ${w} end`),
      e1rm: best(sql`case when ${w} > 0 and ${r} = 1 then ${w}
        when ${w} > 0 and ${r} between 2 and ${sql.raw(String(E1RM_MAX_REPS))} then ${w} * (1 + ${r} / 30.0) end`),
      volume: best(sql`case when ${w} > 0 and ${r} > 0 then ${w} * ${r} end`),
      reps: best(sql`case when ${r} > 0 then ${r} end`),
      duration: best(sql`case when ${workoutSet.durationS} > 0 then ${workoutSet.durationS} end`),
      distance: best(sql`case when ${workoutSet.distanceM} > 0 then ${workoutSet.distanceM} end`),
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
