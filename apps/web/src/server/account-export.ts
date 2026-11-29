import "server-only";
import { schema } from "@1stplate/db";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";

const {
  user,
  session,
  account,
  profile,
  measurement,
  goal,
  exercise,
  routine,
  routineCheck,
  routineExercise,
  routineSet,
  routineTask,
  workout,
  workoutExercise,
  workoutSet,
  legalHold,
  accountAudit,
  plan,
  progressPhoto,
  liftReview,
} = schema;

/** Group rows under the key they belong to. */
function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>();
  for (const row of rows) map.set(key(row), [...(map.get(key(row)) ?? []), row]);
  return (k: K) => map.get(k) ?? [];
}

/**
 * Everything stored for one account, as one JSON-ready object, for an admin
 * to preserve or hand over. Soft-deleted rows are included (with their
 * `deletedAt`), since a legal hold is about what exists, not what the app
 * shows. Secrets are left out: no password hashes, OAuth tokens or session
 * tokens. Null when the account doesn't exist (never existed, or purged).
 */
export async function exportAccount(userId: string) {
  const [owner] = await db.select().from(user).where(eq(user.id, userId));
  if (!owner) return null;

  const [
    accounts,
    sessions,
    [prefs],
    measurements,
    goals,
    customExercises,
    routines,
    workouts,
    [hold],
    auditLog,
    [currentPlan],
    photos,
    liftReviews,
  ] = await Promise.all([
    db
      .select({
        id: account.id,
        providerId: account.providerId,
        accountId: account.accountId,
        scope: account.scope,
        // Whether there is one, computed in SQL so the hash never leaves the database.
        hasPassword: sql<boolean>`${account.password} is not null`,
        accessTokenExpiresAt: account.accessTokenExpiresAt,
        refreshTokenExpiresAt: account.refreshTokenExpiresAt,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({
        id: session.id,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt)),
    db.select().from(profile).where(eq(profile.userId, userId)),
    db.select().from(measurement).where(eq(measurement.userId, userId)).orderBy(asc(measurement.recordedAt)),
    db.select().from(goal).where(eq(goal.userId, userId)).orderBy(asc(goal.startedAt)),
    db.select().from(exercise).where(eq(exercise.ownerId, userId)).orderBy(asc(exercise.createdAt)),
    db.select().from(routine).where(eq(routine.userId, userId)).orderBy(asc(routine.position)),
    db.select().from(workout).where(eq(workout.userId, userId)).orderBy(asc(workout.startedAt)),
    db.select().from(legalHold).where(eq(legalHold.userId, userId)),
    db.select().from(accountAudit).where(eq(accountAudit.userId, userId)).orderBy(asc(accountAudit.createdAt)),
    // The licence key itself is left out: it works like a credential.
    db
      .select({
        tier: plan.tier,
        source: plan.source,
        expiresAt: plan.expiresAt,
        note: plan.note,
        grantedByEmail: plan.grantedByEmail,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      })
      .from(plan)
      .where(eq(plan.userId, userId)),
    // Metadata only; the images stay in media storage under `storageKey`, preserved by a legal hold.
    db.select().from(progressPhoto).where(eq(progressPhoto.userId, userId)).orderBy(asc(progressPhoto.takenAt)),
    db.select().from(liftReview).where(eq(liftReview.userId, userId)).orderBy(asc(liftReview.createdAt)),
  ]);

  const routineIds = routines.map((r) => r.id);
  const routineExercises = routineIds.length
    ? await db
        .select()
        .from(routineExercise)
        .where(inArray(routineExercise.routineId, routineIds))
        .orderBy(asc(routineExercise.position))
    : [];
  const routineTasks = routineIds.length
    ? await db
        .select()
        .from(routineTask)
        .where(inArray(routineTask.routineId, routineIds))
        .orderBy(asc(routineTask.position))
    : [];
  const routineChecks = await db
    .select()
    .from(routineCheck)
    .where(eq(routineCheck.userId, userId))
    .orderBy(asc(routineCheck.day));
  const routineSets = routineExercises.length
    ? await db
        .select()
        .from(routineSet)
        .where(inArray(routineSet.routineExerciseId, routineExercises.map((e) => e.id)))
        .orderBy(asc(routineSet.position))
    : [];

  const workoutIds = workouts.map((w) => w.id);
  const workoutExercises = workoutIds.length
    ? await db
        .select()
        .from(workoutExercise)
        .where(inArray(workoutExercise.workoutId, workoutIds))
        .orderBy(asc(workoutExercise.position))
    : [];
  const workoutSets = workoutExercises.length
    ? await db
        .select()
        .from(workoutSet)
        .where(inArray(workoutSet.workoutExerciseId, workoutExercises.map((e) => e.id)))
        .orderBy(asc(workoutSet.position))
    : [];

  // Names of every exercise referenced, built-in or custom, so the file reads on its own.
  const exerciseIds = [...new Set([...routineExercises, ...workoutExercises].map((e) => e.exerciseId))];
  const names = new Map(
    (exerciseIds.length
      ? await db.select({ id: exercise.id, name: exercise.name }).from(exercise).where(inArray(exercise.id, exerciseIds))
      : []
    ).map((e) => [e.id, e.name]),
  );

  const setsOfRoutineExercise = groupBy(routineSets, (s) => s.routineExerciseId);
  const exercisesOfRoutine = groupBy(routineExercises, (e) => e.routineId);
  const tasksOfRoutine = groupBy(routineTasks, (t) => t.routineId);
  const checksOfRoutine = groupBy(routineChecks, (k) => k.routineId);
  const setsOfWorkoutExercise = groupBy(workoutSets, (s) => s.workoutExerciseId);
  const exercisesOfWorkout = groupBy(workoutExercises, (e) => e.workoutId);

  return {
    format: "1stplate-account-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    units: "SI: kilograms, metres, seconds; body fat as a ratio 0 to 1; timestamps in UTC",
    user: owner,
    legalHold: hold ?? null,
    plan: currentPlan ?? null,
    authAccounts: accounts,
    sessions,
    profile: prefs ?? null,
    measurements,
    goals,
    customExercises,
    routines: routines.map((r) => ({
      ...r,
      exercises: exercisesOfRoutine(r.id).map((e) => ({
        ...e,
        exerciseName: names.get(e.exerciseId) ?? null,
        sets: setsOfRoutineExercise(e.id),
      })),
      tasks: tasksOfRoutine(r.id),
      checks: checksOfRoutine(r.id),
    })),
    workouts: workouts.map((w) => ({
      ...w,
      exercises: exercisesOfWorkout(w.id).map((e) => ({
        ...e,
        exerciseName: names.get(e.exerciseId) ?? null,
        sets: setsOfWorkoutExercise(e.id),
      })),
    })),
    progressPhotos: photos,
    liftReviews,
    auditLog,
  };
}
