import "server-only";
import { schema } from "@1stplate/db";
import { and, desc, eq, gte, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { E1RM_MAX_REPS } from "@/lib/records";
import { ageFrom, assess, overallScore, type Sex, STRENGTH_LIFTS, thresholds } from "@/lib/strength";
import { db } from "./db";
import { getPlan } from "./plans";

const { exercise, workout, workoutExercise, workoutSet, profile, measurement, liftReview } = schema;

/** Largest evidence video accepted. A minute of 1080p from a phone is about 100 MB. */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

const BODYWEIGHT_LIFTS = Object.keys(STRENGTH_LIFTS).filter((id) => STRENGTH_LIFTS[id].bodyweight);

/** The set's load, with bodyweight added for pull-ups. */
const loadSql = (bodyweightKg: number) =>
  sql`(coalesce(${workoutSet.weightKg}, 0) + case when ${inArray(exercise.sourceId, BODYWEIGHT_LIFTS)} then ${bodyweightKg}::double precision else 0 end)`;

const e1rmSql = (bodyweightKg: number) => {
  const load = loadSql(bodyweightKg);
  return sql<number>`case when ${workoutSet.reps} = 1 then ${load} else ${load} * (1 + ${workoutSet.reps} / 30.0) end`.mapWith(Number);
};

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

/** Finished sets of the strength lifts that an estimated one-rep max can come from. */
const countedSets = (userId: string) =>
  and(
    eq(workout.userId, userId),
    isNotNull(workout.endedAt),
    isNull(workout.deletedAt),
    isNull(workoutExercise.deletedAt),
    isNotNull(workoutSet.completedAt),
    isNull(workoutSet.deletedAt),
    ne(workoutSet.setType, "warmup"),
    sql`${workoutSet.reps} between 1 and ${sql.raw(String(E1RM_MAX_REPS))}`,
    // Pull-ups may be logged with no weight; everything else needs some.
    sql`(${workoutSet.weightKg} > 0 or (${inArray(exercise.sourceId, BODYWEIGHT_LIFTS)} and coalesce(${workoutSet.weightKg}, 0) >= 0))`,
    eq(exercise.source, "free-exercise-db"),
    inArray(exercise.sourceId, Object.keys(STRENGTH_LIFTS)),
  );

/** Each strength lift's best set by estimated one-rep max, from finished workouts. */
async function bestSets(userId: string, bodyweightKg: number) {
  const e1rm = e1rmSql(bodyweightKg);
  return db
    .selectDistinctOn([workoutExercise.exerciseId], {
      exerciseId: workoutExercise.exerciseId,
      name: exercise.name,
      sourceId: exercise.sourceId,
      setId: workoutSet.id,
      weightKg: workoutSet.weightKg,
      reps: workoutSet.reps,
      e1rmKg: e1rm,
      workoutId: workout.id,
      at: workout.startedAt,
    })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
    .where(countedSets(userId))
    .orderBy(workoutExercise.exerciseId, desc(e1rm), workout.startedAt);
}

/**
 * The strongest set of each strength lift in each workout since `since`, scored
 * against the open standards. For the health score, which looks back in time.
 */
export async function liftScores(userId: string, sex: Sex, bodyweightKg: number, since: Date) {
  const e1rm = e1rmSql(bodyweightKg);
  const rows = await db
    .select({ sourceId: exercise.sourceId, at: workout.startedAt, e1rmKg: sql<number>`max(${e1rm})`.mapWith(Number) })
    .from(workoutSet)
    .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
    .where(and(countedSets(userId), gte(workout.startedAt, since)))
    .groupBy(exercise.sourceId, workout.id);
  return rows.map((r) => ({
    at: r.at,
    group: STRENGTH_LIFTS[r.sourceId!].group,
    score: assess(r.e1rmKg, thresholds(r.sourceId!, sex, bodyweightKg)!).score,
  }));
}

/** The thresholds an Elite lift is checked against: the lower of the open and age standards, when age applies. */
export function eliteKg(sourceId: string, sex: Sex, bodyweightKg: number, age: number | null) {
  const open = thresholds(sourceId, sex, bodyweightKg)!;
  const forAge = age === null ? null : thresholds(sourceId, sex, bodyweightKg, age);
  return Math.min(open.elite, forAge?.elite ?? Infinity);
}

/** Everything the Strength page shows. */
export async function strengthSummary(userId: string) {
  const who = await strengthProfile(userId);
  const [plan, sets, reviews] = await Promise.all([
    getPlan(userId),
    // Without a bodyweight, pull-ups count only the weight added.
    bestSets(userId, who.bodyweightKg ?? 0),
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
    const base = {
      exerciseId: s.exerciseId,
      name: s.name,
      group: lift.group,
      bodyweight: lift.bodyweight ?? false,
      e1rmKg: s.e1rmKg,
      set: { id: s.setId, weightKg: s.weightKg ?? 0, reps: s.reps!, workoutId: s.workoutId, at: s.at },
    };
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
