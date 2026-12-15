import { schema } from "@1stplate/db";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { estimateKcal } from "@/lib/energy";
import { addDays, zonedInstant } from "@/lib/schedule";
import { db } from "./db";
import type { Tx } from "./routes/_shared";

const { exercise, measurement, workout, workoutExercise, workoutSet } = schema;
type Db = Tx | typeof db;

/** The weight logged closest before `at`, or failing that the first one after. Null if none. */
export async function bodyweightAt(tx: Db, userId: string, at: Date) {
  const mine = and(eq(measurement.userId, userId), eq(measurement.metric, "body_mass"), isNull(measurement.deletedAt));
  const [before] = await tx
    .select({ kg: measurement.value })
    .from(measurement)
    .where(and(mine, lte(measurement.recordedAt, at)))
    .orderBy(desc(measurement.recordedAt))
    .limit(1);
  if (before) return before.kg;
  const [after] = await tx
    .select({ kg: measurement.value })
    .from(measurement)
    .where(and(mine, gt(measurement.recordedAt, at)))
    .orderBy(asc(measurement.recordedAt))
    .limit(1);
  return after?.kg ?? null;
}

type Head = { id: string; startedAt: Date; endedAt: Date | null; activeKcal: number | null };
export type Burned = { kcal: number | null; estimated: boolean };

/**
 * Active kcal for each finished workout: what the user entered, or an
 * estimate. The estimate is null when no weight has been logged.
 */
export async function burnedFor(tx: Db, userId: string, heads: Head[], bodyweightKg?: number | null) {
  const out = new Map<string, Burned>();
  const toEstimate = heads.filter((h) => h.endedAt && h.activeKcal === null);
  for (const h of heads) if (h.endedAt && h.activeKcal !== null) out.set(h.id, { kcal: Math.round(h.activeKcal), estimated: false });
  if (toEstimate.length === 0) return out;

  const rows = await tx
    .select({
      workoutId: workoutExercise.workoutId,
      id: workoutExercise.id,
      sourceId: exercise.sourceId,
      category: exercise.category,
      trackingType: exercise.trackingType,
    })
    .from(workoutExercise)
    .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
    .where(and(inArray(workoutExercise.workoutId, toEstimate.map((h) => h.id)), isNull(workoutExercise.deletedAt)));
  const sets =
    rows.length === 0
      ? []
      : await tx
          .select({ workoutExerciseId: workoutSet.workoutExerciseId, durationS: workoutSet.durationS, distanceM: workoutSet.distanceM, weightKg: workoutSet.weightKg })
          .from(workoutSet)
          .where(and(inArray(workoutSet.workoutExerciseId, rows.map((r) => r.id)), isNull(workoutSet.deletedAt)));

  for (const h of toEstimate) {
    const kg = bodyweightKg !== undefined ? bodyweightKg : await bodyweightAt(tx, userId, h.endedAt!);
    const exercises = rows.filter((r) => r.workoutId === h.id).map((r) => ({ ...r, sets: sets.filter((s) => s.workoutExerciseId === r.id) }));
    out.set(h.id, { kcal: kg === null ? null : estimateKcal({ startedAt: h.startedAt, endedAt: h.endedAt!, exercises }, kg), estimated: true });
  }
  return out;
}

/** Workouts finished on `day` in the user's time zone, with the active kcal of each and in total. */
export async function burnedOn(userId: string, day: string, timeZone: string) {
  const from = zonedInstant(day, "00:00", timeZone);
  const to = zonedInstant(addDays(day, 1), "00:00", timeZone);
  const heads = await db
    .select({ id: workout.id, name: workout.name, startedAt: workout.startedAt, endedAt: workout.endedAt, activeKcal: workout.activeKcal })
    .from(workout)
    .where(and(eq(workout.userId, userId), isNull(workout.deletedAt), isNotNull(workout.endedAt), gte(workout.endedAt, from), lt(workout.endedAt, to)))
    .orderBy(asc(workout.endedAt));
  const kg = heads.length === 0 ? null : await bodyweightAt(db, userId, to);
  const burned = await burnedFor(db, userId, heads, kg);
  const workouts = heads.map((h) => ({ id: h.id, name: h.name, ...burned.get(h.id)! }));
  return {
    kcal: workouts.reduce((n, w) => n + (w.kcal ?? 0), 0),
    workouts,
    /** True when some workout couldn't be estimated for lack of a logged weight. */
    needsWeight: workouts.some((w) => w.kcal === null),
  };
}
