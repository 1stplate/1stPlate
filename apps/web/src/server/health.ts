import "server-only";
import { schema } from "@1stplate/db";
import { and, asc, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { activityIndex, fitnessAge, vo2Estimate, vo2Percentile } from "@/lib/cardio";
import { activityScore, bodyScore, cardioScore, HEALTH_PART_NAMES, healthScore, type HealthPart, mindScore, strengthScore } from "@/lib/health";
import { addDays, dayKey, zonedInstant } from "@/lib/schedule";
import { ageFrom, overallScore } from "@/lib/strength";
import { db } from "./db";
import { readNights } from "./routes/sleep";
import { getPlan } from "./plans";
import { liftScores } from "./strength";

const { measurement, profile, workout } = schema;

/** Weekly points in the trend, today included. */
const WEEKS = 12;
/** Workouts count over this many days. */
const ACTIVITY_DAYS = 28;
/** Sleep, mood and stress count over this many days, with at least `MIN_CHECKS` logged. */
const RECENT_DAYS = 14;
const MIN_CHECKS = 3;
/** How long a reading stays current. VO2 max tests are rare; weight and waist change faster. */
const VO2_DAYS = 180;
const READING_DAYS = 90;
/** Lifts count toward strength for this long. */
const STRENGTH_DAYS = 180;
/** With no workout for this long, activity is left out: they may just not log it. */
const QUIET_DAYS = 90;
/** A workout left running overnight doesn't count for more than this. */
const MAX_WORKOUT_MIN = 240;

const LATEST = ["vo2_max", "resting_heart_rate", "waist_circumference", "body_fat", "body_mass"] as const;
const DAY = 86_400_000;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** The health score, what made it up, fitness age, and both over the last weeks. */
export async function healthSummary(userId: string) {
  const [who] = await db.select().from(profile).where(eq(profile.userId, userId));
  const timeZone = who?.timezone ?? "UTC";
  const now = new Date();
  const today = dayKey(now, timeZone);
  const first = addDays(today, -7 * (WEEKS - 1));
  const since = (days: number) => zonedInstant(addDays(first, -days), "00:00", timeZone);

  const [plan, readings, workouts, nights] = await Promise.all([
    getPlan(userId),
    db
      .select({ metric: measurement.metric, value: measurement.value, at: measurement.recordedAt })
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, userId),
          inArray(measurement.metric, [...LATEST, "mood", "stress"]),
          gte(measurement.recordedAt, since(VO2_DAYS)),
          isNull(measurement.deletedAt),
        ),
      )
      .orderBy(asc(measurement.recordedAt)),
    db
      .select({ startedAt: workout.startedAt, endedAt: workout.endedAt })
      .from(workout)
      .where(and(eq(workout.userId, userId), isNotNull(workout.endedAt), isNull(workout.deletedAt)))
      .orderBy(asc(workout.startedAt)),
    readNights(userId, addDays(first, -RECENT_DAYS), today),
  ]);

  const age = who?.birthDate ? ageFrom(who.birthDate) : null;
  const sex = who?.sex ?? null;
  // The overall strength score is part of a paid plan on the hosted app.
  const insights = plan.limits.strengthInsights;
  const weightNow = readings.findLast((r) => r.metric === "body_mass")?.value;
  const lifts = insights && sex && weightNow ? await liftScores(userId, sex, weightNow, since(STRENGTH_DAYS)) : [];

  function on(day: string) {
    const at = day === today ? now : zonedInstant(addDays(day, 1), "00:00", timeZone);
    const within = (days: number) => at.getTime() - days * DAY;
    const latest = (metric: (typeof LATEST)[number], days: number) =>
      readings.findLast((r) => r.metric === metric && r.at <= at && r.at.getTime() >= within(days))?.value ?? null;
    const average = (metric: "mood" | "stress") => {
      const values = readings.filter((r) => r.metric === metric && r.at <= at && r.at.getTime() >= within(RECENT_DAYS)).map((r) => r.value);
      return values.length >= MIN_CHECKS ? mean(values) : null;
    };

    // Someone new is judged on the weeks they've been logging, not the four before.
    const done = workouts.filter((w) => w.endedAt! <= at);
    const active = done.some((w) => w.startedAt.getTime() >= within(QUIET_DAYS));
    const span = done[0] && active ? Math.min(ACTIVITY_DAYS, Math.max(7, (at.getTime() - done[0].startedAt.getTime()) / DAY)) : null;
    const recent = done.filter((w) => w.startedAt.getTime() >= within(ACTIVITY_DAYS));
    const minutes = recent.map((w) => Math.min(MAX_WORKOUT_MIN, (w.endedAt!.getTime() - w.startedAt.getTime()) / 60_000));
    const weeks = (span ?? 7) / 7;
    const activity = {
      minutesPerWeek: Math.round(minutes.reduce((a, b) => a + b, 0) / weeks),
      daysPerWeek: Number((new Set(recent.map((w) => dayKey(w.startedAt, timeZone))).size / weeks).toFixed(1)),
    };

    const [measured, restingHr, waistM, weightKg] = [
      latest("vo2_max", VO2_DAYS),
      latest("resting_heart_rate", READING_DAYS),
      latest("waist_circumference", READING_DAYS),
      latest("body_mass", READING_DAYS),
    ];
    const ageThen = who?.birthDate ? ageFrom(who.birthDate, at) : null;
    const vo2 =
      measured ??
      (sex && ageThen !== null && restingHr !== null && waistM !== null
        ? vo2Estimate({ sex, age: ageThen, restingHr, waistM, activity: activityIndex(recent.length / weeks, minutes.length ? mean(minutes) : 0) })
        : null);
    const percentile = vo2 !== null && sex && ageThen !== null ? vo2Percentile(vo2, sex, ageThen) : null;

    const slept = nights.filter((n) => n.day <= day && n.day > addDays(day, -RECENT_DAYS));
    const [mood, stress] = [average("mood"), average("stress")];
    const mind = mindScore(mood, stress);
    const body = bodyScore({ sex, heightM: who?.heightM ?? null, waistM, bodyFat: latest("body_fat", READING_DAYS), weightKg });
    const strength = overallScore(lifts.filter((l) => l.at <= at && l.at.getTime() >= within(STRENGTH_DAYS)))?.score ?? null;

    const parts: Partial<Record<HealthPart, number>> = {
      ...(percentile !== null && { cardio: cardioScore(percentile) }),
      ...(span !== null && { activity: activityScore(activity.minutesPerWeek, activity.daysPerWeek) }),
      ...(slept.length >= MIN_CHECKS && { sleep: mean(slept.map((n) => n.score)) }),
      ...(body && { body: body.score }),
      ...(strength !== null && { strength: strengthScore(strength) }),
      ...(mind !== null && { mind }),
    };
    return {
      score: healthScore(parts),
      parts,
      fitnessAge: vo2 !== null && sex ? fitnessAge(vo2, sex) : null,
      details: {
        cardio: vo2 !== null && percentile !== null ? { vo2, percentile, estimated: measured === null } : null,
        activity: span === null ? null : activity,
        sleep: slept.length ? { nights: slept.length, asleepS: Math.round(mean(slept.map((n) => n.asleepS))) } : null,
        body: body && { by: body.by, value: body.value },
        strength,
        mind: mind === null ? null : { mood, stress },
      },
    };
  }

  const days = Array.from({ length: WEEKS }, (_, i) => addDays(first, i * 7));
  const points = days.map(on);
  const { score, parts, fitnessAge: fit, details } = points.at(-1)!;
  return {
    score,
    parts: Object.entries(parts).map(([part, s]) => ({ part: part as HealthPart, score: Math.round(s) })),
    details,
    /** Parts with nothing to go on yet. */
    missingParts: HEALTH_PART_NAMES.filter((p) => parts[p] === undefined && (p !== "strength" || insights)),
    age,
    fitnessAge: fit,
    /** Profile facts still needed for fitness age. */
    missing: [!sex && ("sex" as const), age === null && ("birthDate" as const), !who?.heightM && ("height" as const)].filter((m) => m !== false),
    /** One point a week, oldest first, ending today. */
    history: points.map((p, i) => ({ day: days[i]!, score: p.score, fitnessAge: p.fitnessAge })),
  };
}
