import "server-only";
import { schema } from "@1stplate/db";
import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { E1RM_MAX_REPS } from "@/lib/records";
import { ageFrom, assess, overallScore, type Sex, STRENGTH_LIFTS, thresholds } from "@/lib/strength";
import { db } from "./db";
import { getPlan } from "./plans";

const { exercise, workout, workoutExercise, workoutSet, profile, measurement, liftReview } = schema;

/** Largest evidence video accepted. A minute of 1080p from a phone is about 100 MB. */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

const e1rmSql = sql<number>`case when ${workoutSet.reps} = 1 then ${workoutSet.weightKg}
  else ${workoutSet.weightKg} * (1 + ${workoutSet.reps} / 30.0) end`.mapWith(Number);

/** Sex, age and latest bodyweight: what the standards need. */
export async function strengthProfile(userId: string) {
  const [[prefs], [weight]] = await Promise.all([
    db.select({ sex: profile.sex, birthDate: profile.birthDate }).from(profile).where(eq(profile.userId, userId)),
    db
      .select({ value: measurement.value })
      .from(measurement)
      .where(and(eq(measurement.userId, userId), eq(measurement.metric, "body_mass"), isNull(measurement.deletedAt)))
      .orderBy(desc(measurement.recordedAt))
      .limit(1),
  ]);
  return {
    sex: (prefs?.sex ?? null) as Sex | null,
    age: prefs?.birthDate ? ageFrom(prefs.birthDate) : null,
    bodyweightKg: weight?.value ?? null,
  };
}

/** Each strength lift's best set by estimated one-rep max, from finished workouts. */
async function bestSets(userId: string) {
  return db
    .selectDistinctOn([workoutExercise.exerciseId], {
      exerciseId: workoutExercise.exerciseId,
      name: exercise.name,
      sourceId: exercise.sourceId,
      setId: workoutSet.id,
      weightKg: workoutSet.weightKg,
      reps: workoutSet.reps,
      e1rmKg: e1rmSql,
      workoutId: workout.id,
      at: workout.startedAt,
    })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        isNull(workoutExercise.deletedAt),
        isNotNull(workoutSet.completedAt),
        isNull(workoutSet.deletedAt),
        ne(workoutSet.setType, "warmup"),
        sql`${workoutSet.weightKg} > 0 and ${workoutSet.reps} between 1 and ${sql.raw(String(E1RM_MAX_REPS))}`,
        eq(exercise.source, "free-exercise-db"),
        inArray(exercise.sourceId, Object.keys(STRENGTH_LIFTS)),
      ),
    )
    .orderBy(workoutExercise.exerciseId, desc(e1rmSql), workout.startedAt);
}

/** The thresholds an Elite lift is checked against: the lower of the open and age standards, when age applies. */
export function eliteKg(sourceId: string, sex: Sex, bodyweightKg: number, age: number | null) {
  const open = thresholds(sourceId, sex, bodyweightKg)!;
  const forAge = age === null ? null : thresholds(sourceId, sex, bodyweightKg, age);
  return Math.min(open.elite, forAge?.elite ?? Infinity);
}

/** Everything the Strength page shows. */
export async function strengthSummary(userId: string) {
  const [who, plan, sets, reviews] = await Promise.all([
    strengthProfile(userId),
    getPlan(userId),
    bestSets(userId),
    db
      .select({
        id: liftReview.id,
        exerciseId: liftReview.exerciseId,
        status: liftReview.status,
        e1rmKg: liftReview.e1rmKg,
        note: liftReview.note,
        createdAt: liftReview.createdAt,
        reviewedAt: liftReview.reviewedAt,
      })
      .from(liftReview)
      .where(eq(liftReview.userId, userId))
      .orderBy(desc(liftReview.createdAt)),
  ]);
  const insights = plan.limits.strengthInsights;
  const { sex, age, bodyweightKg } = who;
  const missing = [!sex && "sex", age === null && "birthDate", bodyweightKg === null && "bodyweight"].filter(Boolean) as string[];

  const lifts = sets.map((s) => {
    const lift = STRENGTH_LIFTS[s.sourceId!];
    const base = { exerciseId: s.exerciseId, name: s.name, group: lift.group, e1rmKg: s.e1rmKg, set: { id: s.setId, weightKg: s.weightKg!, reps: s.reps!, workoutId: s.workoutId, at: s.at } };
    if (!sex || bodyweightKg === null) return { ...base, open: null, forAge: null, review: null, needsReview: false, verified: false };
    const open = assess(s.e1rmKg, thresholds(s.sourceId!, sex, bodyweightKg)!);
    const forAge = insights && age !== null ? assess(s.e1rmKg, thresholds(s.sourceId!, sex, bodyweightKg, age)!) : null;
    const elite = eliteKg(s.sourceId!, sex, bodyweightKg, insights ? age : null);
    const mine = reviews.filter((r) => r.exerciseId === s.exerciseId);
    const verified = mine.some((r) => r.status === "approved" && r.e1rmKg >= elite);
    return {
      ...base,
      open,
      forAge,
      // Latest review of this lift, if any.
      review: mine[0] ?? null,
      needsReview: s.e1rmKg >= elite,
      verified,
    };
  });

  const overall = insights ? overallScore(lifts.flatMap((l) => (l.open ? [{ group: l.group, score: l.open.score }] : []))) : null;
  const overallForAge = insights ? overallScore(lifts.flatMap((l) => (l.forAge ? [{ group: l.group, score: l.forAge.score }] : []))) : null;
  return {
    profile: { sex, age, bodyweightKg, missing },
    insights,
    lifts,
    score: overall,
    scoreForAge: overallForAge,
  };
}
