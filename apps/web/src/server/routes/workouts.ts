import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { burnedFor } from "../energy";
import { emitEach } from "../webhooks";
import { type AuthEnv, requireUser } from "./_auth";
import { bestsBefore } from "./_records";
import { ApiError, checkExercises, checkSupersets, day, excluded, intervalPlan, liveSupersets, supersetPlans, timeZoneOf, type Tx } from "./_shared";

const { exercise, exerciseNote, profile, program, programSession, routine, routineCheck, routineItem, template, templateExercise, templateSet, workout, workoutExercise, workoutSet } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);
const count = (max: number) => z.int().min(0).max(max).nullable().default(null);
const amount = (max: number) => z.number().min(0).max(max).nullable().default(null);
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const setBody = z.object({
  /** Clients may supply ids for every row so workouts can be logged offline. */
  id: z.uuid().optional(),
  setType: z.enum(workoutSet.setType.enumValues).default("working"),
  /** On a bodyweight set, weight added (+) or assistance (-). On a ruck, the pack. */
  weightKg: z.number().min(-500).max(9999).nullable().default(null),
  reps: count(1000),
  durationS: count(86_400),
  distanceM: amount(1_000_000),
  rpe: z.number().min(1).max(10).nullable().default(null),
  /** When the set was done; null = planned but not done yet. */
  completedAt: instant.nullable().default(null),
});

const exerciseBody = z.object({
  id: z.uuid().optional(),
  exerciseId: z.uuid(),
  /** Consecutive exercises sharing a value are performed as a superset. */
  supersetGroup: count(1000),
  restSeconds: count(3600),
  /** Interval timer: work and rest in seconds, and rounds. Null = none set. */
  intervals: intervalPlan.nullable().default(null),
  notes: text(1000).nullable().default(null),
  sets: z.array(setBody).max(50).default([]),
});

/** Active calories from a watch; null goes back to the estimate. */
const activeKcal = z.number().min(0).max(20_000).nullable();

const contentBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  startedAt: instant.optional(),
  /** Left out = unchanged. */
  activeKcal: activeKcal.optional(),
  /** The `updatedAt` this change was made from: a 409 if the workout changed since. Left out = replace whatever is there. */
  updatedAt: instant.optional(),
  /** The full ordered list. Rows left out are deleted; array order sets position. */
  exercises: z.array(exerciseBody).max(50).default([]),
  supersets: supersetPlans,
});

const startBody = z
  .object({
  id: z.uuid().optional(),
  /** Copy this template's exercises and target sets into the new workout. */
  templateId: z.uuid().optional(),
  /** The routine and scheduled day this is for; finishing ticks off the template in that routine that day. */
  routineId: z.uuid().optional(),
  routineDay: day.optional(),
  /** Start this program session; finishing marks it done. Leave templateId out: the session says what to do. */
  programSessionId: z.uuid().optional(),
  /** Defaults to the template's name, or "Workout". */
  name: text(120).optional(),
  startedAt: instant.optional(),
  })
  .refine((b) => Boolean(b.routineId) === Boolean(b.routineDay), { message: "routineId and routineDay go together", path: ["routineDay"] })
  .refine((b) => !b.routineId || b.templateId, { message: "routineId needs templateId", path: ["templateId"] })
  .refine((b) => !(b.programSessionId && (b.templateId || b.routineId)), { message: "programSessionId goes alone", path: ["programSessionId"] });

const finishBody = z.object({ endedAt: instant.optional() });
const listQuery = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.uuid() });

const bulkIds = z.array(z.uuid()).min(1).max(1000);
const bulkEditBody = z
  .object({
    ids: bulkIds,
    /** Left out = unchanged. */
    name: text(120).optional(),
    /** Days to move by, negative for earlier. The local time of day stays. */
    moveDays: z.int().min(-3650).max(3650).optional(),
  })
  .refine((b) => b.name !== undefined || b.moveDays, { message: "nothing to change" });
/** `all` has to be spelled out, so a missing list can never clear the history. */
const bulkDeleteBody = z.union([z.strictObject({ ids: bulkIds }), z.strictObject({ all: z.literal(true) })]);

const ownedBy = (userId: string, id: string) =>
  and(eq(workout.id, id), eq(workout.userId, userId), isNull(workout.deletedAt));

/** The user's finished workouts, only those in `ids` when given. */
const finishedOf = (userId: string, ids?: string[]) =>
  and(eq(workout.userId, userId), isNotNull(workout.endedAt), isNull(workout.deletedAt), ids && inArray(workout.id, ids));

const inProgress = (userId: string) =>
  and(eq(workout.userId, userId), isNull(workout.endedAt), isNull(workout.deletedAt));

/**
 * Replace a workout's exercises and sets with `exercises`, keeping row ids the
 * same way templates do: known ids are updated (and revived if soft-deleted),
 * new ids are inserted, live rows that are missing are soft-deleted.
 */
async function writeContent(
  tx: Tx,
  userId: string,
  workoutId: string,
  exercises: z.infer<typeof exerciseBody>[],
) {
  const rows = exercises.map((e) => ({ ...e, id: e.id ?? crypto.randomUUID() }));
  const sets = rows.flatMap((e) =>
    e.sets.map((s, position) => ({
      ...s,
      id: s.id ?? crypto.randomUUID(),
      workoutExerciseId: e.id,
      position,
    })),
  );
  const exerciseIds = rows.map((r) => r.id);
  const setIds = sets.map((s) => s.id);
  if (new Set(exerciseIds).size !== exerciseIds.length || new Set(setIds).size !== setIds.length) {
    throw new ApiError(400, "duplicate_id");
  }
  await checkExercises(tx, userId, rows.map((r) => r.exerciseId));

  const now = new Date();
  const revive = { updatedAt: now, deletedAt: null };
  const inThisWorkout = tx
    .select({ id: workoutExercise.id })
    .from(workoutExercise)
    .where(eq(workoutExercise.workoutId, workoutId));

  if (rows.length > 0) {
    // The conflict guard only lets an upsert touch rows already in this
    // workout; an id that belongs to anything else returns no row.
    const written = await tx
      .insert(workoutExercise)
      .values(
        rows.map((r, position) => ({
          id: r.id,
          workoutId,
          position,
          exerciseId: r.exerciseId,
          supersetGroup: r.supersetGroup,
          restSeconds: r.restSeconds,
          intervals: r.intervals,
          notes: r.notes,
        })),
      )
      .onConflictDoUpdate({
        target: workoutExercise.id,
        set: { ...excluded(["exerciseId", "position", "supersetGroup", "restSeconds", "intervals", "notes"]), ...revive },
        setWhere: eq(workoutExercise.workoutId, workoutId),
      })
      .returning({ id: workoutExercise.id });
    if (written.length !== rows.length) throw new ApiError(409, "id_conflict");
  }

  if (sets.length > 0) {
    const written = await tx
      .insert(workoutSet)
      .values(sets)
      .onConflictDoUpdate({
        target: workoutSet.id,
        set: {
          ...excluded([
            "workoutExerciseId",
            "position",
            "setType",
            "weightKg",
            "reps",
            "durationS",
            "distanceM",
            "rpe",
            "completedAt",
          ]),
          ...revive,
        },
        setWhere: inArray(workoutSet.workoutExerciseId, inThisWorkout),
      })
      .returning({ id: workoutSet.id });
    if (written.length !== sets.length) throw new ApiError(409, "id_conflict");
  }

  await tx
    .update(workoutSet)
    .set({ deletedAt: now })
    .where(
      and(
        isNull(workoutSet.deletedAt),
        inArray(workoutSet.workoutExerciseId, inThisWorkout),
        setIds.length > 0 ? notInArray(workoutSet.id, setIds) : undefined,
      ),
    );
  await tx
    .update(workoutExercise)
    .set({ deletedAt: now })
    .where(
      and(
        eq(workoutExercise.workoutId, workoutId),
        isNull(workoutExercise.deletedAt),
        exerciseIds.length > 0 ? notInArray(workoutExercise.id, exerciseIds) : undefined,
      ),
    );
}

/** Tick off the routine's items for `templateId` on `day`, after finishing a workout from it. */
async function tickRoutineTemplate(tx: Tx, userId: string, routineId: string, templateId: string, day: string) {
  const items = await tx
    .select({ id: routineItem.id })
    .from(routineItem)
    .innerJoin(routine, eq(routine.id, routineItem.routineId))
    .where(
      and(
        eq(routineItem.routineId, routineId),
        eq(routineItem.templateId, templateId),
        eq(routine.userId, userId),
        isNull(routine.deletedAt),
        isNull(routineItem.deletedAt),
      ),
    );
  if (items.length === 0) return;
  await tx
    .insert(routineCheck)
    .values(items.map((i) => ({ userId, routineId, itemId: i.id, day, fromWorkout: true })))
    .onConflictDoUpdate({
      target: [routineCheck.routineId, routineCheck.itemId, routineCheck.day],
      set: { deletedAt: null, updatedAt: new Date() },
      setWhere: sql`${routineCheck.deletedAt} is not null`,
    });
}

/** A template's exercises and target sets as workout content, targets filled in as values. */
async function fromTemplate(tx: Tx, userId: string, templateId: string) {
  const [head] = await tx
    .select({ name: template.name, supersets: template.supersets })
    .from(template)
    .where(and(eq(template.id, templateId), eq(template.userId, userId), isNull(template.deletedAt)));
  if (!head) throw new ApiError(404, "template_not_found");

  const exercises = await tx
    .select({
      id: templateExercise.id,
      exerciseId: templateExercise.exerciseId,
      supersetGroup: templateExercise.supersetGroup,
      restSeconds: templateExercise.restSeconds,
      intervals: templateExercise.intervals,
      progressionKg: templateExercise.progressionKg,
      notes: templateExercise.notes,
    })
    .from(templateExercise)
    .where(and(eq(templateExercise.templateId, templateId), isNull(templateExercise.deletedAt)))
    .orderBy(asc(templateExercise.position));
  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select()
          .from(templateSet)
          .where(and(inArray(templateSet.templateExerciseId, exercises.map((e) => e.id)), isNull(templateSet.deletedAt)))
          .orderBy(asc(templateSet.position));

  // Exercises with auto progression start from last time's weights instead of the template's.
  const progressing = exercises.filter((e) => e.progressionKg !== null).map((e) => e.exerciseId);
  const last = await previousPerformance(tx, userId, progressing, crypto.randomUUID(), new Date());

  return {
    name: head.name,
    supersets: liveSupersets(head.supersets, exercises),
    exercises: exercises.map(({ id, progressionKg, ...e }) => {
      const own = sets.filter((s) => s.templateExerciseId === id);
      const weights = progressionKg === null ? null : progressedWeights(own, last[e.exerciseId]?.sets ?? [], progressionKg);
      return {
        ...e,
        sets: own.map((s, n) => ({
          setType: s.setType,
          // The template keeps its own targets; only this workout starts heavier.
          weightKg: weights?.[n] ?? s.targetWeightKg,
          // A range like 8-12 starts at its low end; the lifter adds reps from there.
          reps: s.targetRepsMin ?? s.targetRepsMax,
          durationS: s.targetDurationS,
          distanceM: s.targetDistanceM,
          rpe: s.targetRpe,
          completedAt: null,
        })),
      };
    }),
  };
}

/** Lifts within this many days count toward the max a program's percentages are of. */
const MAX_AGE_DAYS = 180;

/**
 * A program session as workout content: its template's, or its own blocks.
 * Percentages become weights, rounded to a plate jump; with no recent lift to
 * go on, the weight is left empty.
 */
async function fromProgramSession(tx: Tx, userId: string, sessionId: string) {
  const [session] = await tx
    .select({ name: programSession.name, notes: programSession.notes, templateId: programSession.templateId, blocks: programSession.blocks, templateDeletedAt: template.deletedAt })
    .from(programSession)
    .leftJoin(template, eq(template.id, programSession.templateId))
    .innerJoin(program, eq(program.id, programSession.programId))
    .where(and(eq(programSession.id, sessionId), eq(program.userId, userId), isNull(program.deletedAt), isNull(programSession.deletedAt)));
  if (!session) throw new ApiError(404, "session_not_found");
  // With its template deleted, the session starts empty.
  const templateId = session.templateDeletedAt ? null : session.templateId;
  const head = { name: session.name, notes: session.notes, templateId };
  if (templateId) return { ...(await fromTemplate(tx, userId, templateId)), ...head };

  const lifts = session.blocks.filter((b) => b.percent !== null).map((b) => b.exerciseId);
  const [bests, [prefs]] = await Promise.all([
    bestsBefore(tx, userId, lifts, null, null, new Date(Date.now() - MAX_AGE_DAYS * 86_400_000)),
    tx.select({ unitSystem: profile.unitSystem }).from(profile).where(eq(profile.userId, userId)),
  ]);
  const step = prefs?.unitSystem === "imperial" ? 5 / 2.204_622_621_8 : 2.5;
  return {
    ...head,
    supersets: [],
    exercises: session.blocks.map((b) => {
      const max = b.percent === null ? null : bests[b.exerciseId]?.e1rm;
      const weightKg = max ? Math.round(Math.round((max * b.percent!) / step) * step * 1000) / 1000 : null;
      return {
        exerciseId: b.exerciseId,
        supersetGroup: null,
        restSeconds: null,
        intervals: null,
        notes: b.notes,
        sets: Array.from({ length: b.sets }, () => ({
          setType: "working" as const,
          weightKg,
          reps: b.reps,
          durationS: b.durationS,
          distanceM: b.distanceM,
          rpe: null,
          completedAt: null,
        })),
      };
    }),
  };
}

type TargetSet = { setType: string; targetRepsMin: number | null; targetRepsMax: number | null };
type DoneSet = { setType: string; weightKg: number | null; reps: number | null };

/**
 * Starting weights for each template set from last time's sets of the same
 * type, in order. When every working set last time reached the top of its rep
 * target, working sets go up by `step`. Null where there is nothing to go on.
 */
function progressedWeights(targets: TargetSet[], before: DoneSet[], step: number): (number | null)[] {
  const byType = (type: string, list: DoneSet[]) => list.filter((s) => s.setType === type);
  const working = targets.filter((t) => t.setType === "working");
  const lastWorking = byType("working", before);
  const hit =
    working.length > 0 &&
    lastWorking.length >= working.length &&
    working.every((t, i) => {
      const goal = t.targetRepsMax ?? t.targetRepsMin;
      const done = lastWorking[i];
      return goal !== null && done.reps !== null && done.reps >= goal;
    });
  const seen: Record<string, number> = {};
  return targets.map((t) => {
    const i = (seen[t.setType] = (seen[t.setType] ?? -1) + 1);
    const weight = byType(t.setType, before)[i]?.weightKg ?? null;
    if (weight === null) return null;
    return t.setType === "working" && hit ? Math.round((weight + step) * 1000) / 1000 : weight;
  });
}

/**
 * For each exercise, the completed sets from the latest finished workout
 * that started before `before` and is not `excludeId`.
 */
async function previousPerformance(
  tx: Tx | typeof db,
  userId: string,
  exerciseIds: string[],
  excludeId: string,
  before: Date,
) {
  if (exerciseIds.length === 0) return {};
  const latest = await tx
    .selectDistinctOn([workoutExercise.exerciseId], {
      id: workoutExercise.id,
      exerciseId: workoutExercise.exerciseId,
      startedAt: workout.startedAt,
    })
    .from(workoutExercise)
    .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        ne(workout.id, excludeId),
        lt(workout.startedAt, before),
        isNull(workoutExercise.deletedAt),
        inArray(workoutExercise.exerciseId, [...new Set(exerciseIds)]),
        sql`exists (select 1 from ${workoutSet} where ${workoutSet.workoutExerciseId} = ${workoutExercise.id}
          and ${workoutSet.completedAt} is not null and ${workoutSet.deletedAt} is null)`,
      ),
    )
    .orderBy(workoutExercise.exerciseId, desc(workout.startedAt), asc(workoutExercise.position));
  if (latest.length === 0) return {};

  const sets = await tx
    .select({
      workoutExerciseId: workoutSet.workoutExerciseId,
      set: {
        setType: workoutSet.setType,
        weightKg: workoutSet.weightKg,
        reps: workoutSet.reps,
        durationS: workoutSet.durationS,
        distanceM: workoutSet.distanceM,
        rpe: workoutSet.rpe,
      },
    })
    .from(workoutSet)
    .where(
      and(
        inArray(workoutSet.workoutExerciseId, latest.map((l) => l.id)),
        isNotNull(workoutSet.completedAt),
        isNull(workoutSet.deletedAt),
      ),
    )
    .orderBy(asc(workoutSet.position));

  return Object.fromEntries(
    latest.map((l) => [
      l.exerciseId,
      {
        startedAt: l.startedAt,
        sets: sets.filter((s) => s.workoutExerciseId === l.id).map((s) => s.set),
      },
    ]),
  );
}

/** A workout with its exercises, sets and previous performance. Undefined if not found. */
export async function readWorkout(tx: Tx | typeof db, userId: string, id: string) {
  const [head] = await tx
    .select({
      id: workout.id,
      routineId: workout.routineId,
      templateId: workout.templateId,
      name: workout.name,
      notes: workout.notes,
      startedAt: workout.startedAt,
      endedAt: workout.endedAt,
      activeKcal: workout.activeKcal,
      supersets: workout.supersets,
      updatedAt: workout.updatedAt,
    })
    .from(workout)
    .where(ownedBy(userId, id));
  if (!head) return undefined;

  const exercises = await tx
    .select({
      id: workoutExercise.id,
      exerciseId: workoutExercise.exerciseId,
      supersetGroup: workoutExercise.supersetGroup,
      restSeconds: workoutExercise.restSeconds,
      intervals: workoutExercise.intervals,
      notes: workoutExercise.notes,
      exercise: {
        name: exercise.name,
        trackingType: exercise.trackingType,
        sourceId: exercise.sourceId,
        primaryMuscle: exercise.primaryMuscle,
        equipment: exercise.equipment,
      },
    })
    .from(workoutExercise)
    .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
    .where(and(eq(workoutExercise.workoutId, id), isNull(workoutExercise.deletedAt)))
    .orderBy(asc(workoutExercise.position));

  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select({
            workoutExerciseId: workoutSet.workoutExerciseId,
            set: {
              id: workoutSet.id,
              setType: workoutSet.setType,
              weightKg: workoutSet.weightKg,
              reps: workoutSet.reps,
              durationS: workoutSet.durationS,
              distanceM: workoutSet.distanceM,
              rpe: workoutSet.rpe,
              completedAt: workoutSet.completedAt,
            },
          })
          .from(workoutSet)
          .where(
            and(
              inArray(workoutSet.workoutExerciseId, exercises.map((e) => e.id)),
              isNull(workoutSet.deletedAt),
            ),
          )
          .orderBy(asc(workoutSet.position));

  const exerciseIds = exercises.map((e) => e.exerciseId);
  const [previous, bests, notes] = await Promise.all([
    previousPerformance(tx, userId, exerciseIds, id, head.startedAt),
    bestsBefore(tx, userId, exerciseIds, id, head.startedAt),
    exerciseIds.length === 0
      ? []
      : tx
          .select({ exerciseId: exerciseNote.exerciseId, note: exerciseNote.note })
          .from(exerciseNote)
          .where(
            and(
              eq(exerciseNote.userId, userId),
              inArray(exerciseNote.exerciseId, exerciseIds),
              isNull(exerciseNote.deletedAt),
            ),
          ),
  ]);

  const burned = (await burnedFor(tx, userId, [head])).get(id);

  return {
    ...head,
    supersets: liveSupersets(head.supersets, exercises),
    /** Active kcal, entered or estimated; null while in progress or with no weight logged. */
    burned: burned ?? { kcal: null, estimated: true },
    exercises: exercises.map((e) => ({
      ...e,
      sets: sets.filter((s) => s.workoutExerciseId === e.id).map((s) => s.set),
    })),
    /** Keyed by exercise id: what the user did last time. */
    previous,
    /** Keyed by exercise id: the user's sticky notes, shown every time. */
    stickyNotes: Object.fromEntries(notes.map((n) => [n.exerciseId, n.note])) as Record<string, string>,
    /** Keyed by exercise id: best marks from before this workout, for record badges. */
    bests,
  };
}

/** Finished workouts, newest first, with exercise names and how many sets were done. */
export async function listWorkouts(userId: string, before: string | undefined, limit: number) {
  const workouts = await db
    .select({
      id: workout.id,
      name: workout.name,
      startedAt: workout.startedAt,
      endedAt: workout.endedAt,
      /** Set when started from a routine: the routine and the day it was for. */
      routineId: workout.routineId,
      routineDay: workout.routineDay,
    })
    .from(workout)
    .where(
      and(
        eq(workout.userId, userId),
        isNotNull(workout.endedAt),
        isNull(workout.deletedAt),
        before ? lt(workout.startedAt, new Date(before)) : undefined,
      ),
    )
    .orderBy(desc(workout.startedAt))
    .limit(limit);
  const exercises =
    workouts.length === 0
      ? []
      : await db
          .select({
            workoutId: workoutExercise.workoutId,
            name: exercise.name,
            sets: sql<number>`(select count(*) from ${workoutSet} where ${workoutSet.workoutExerciseId} = ${workoutExercise.id}
              and ${workoutSet.completedAt} is not null and ${workoutSet.deletedAt} is null)`.mapWith(Number),
          })
          .from(workoutExercise)
          .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
          .where(
            and(
              inArray(workoutExercise.workoutId, workouts.map((w) => w.id)),
              isNull(workoutExercise.deletedAt),
            ),
          )
          .orderBy(asc(workoutExercise.position));
  return workouts.map((w) => {
    const own = exercises.filter((e) => e.workoutId === w.id);
    return {
      ...w,
      exercises: own.map((e) => e.name),
      setCount: own.reduce((n, e) => n + e.sets, 0),
    };
  });
}

export const workoutRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Finished workouts, newest first. Page with `before` = the last `startedAt` seen.
  .get("/", zValidator("query", listQuery), async (c) => {
    const { before, limit } = c.req.valid("query");
    return c.json(await listWorkouts(c.get("user").id, before, limit), 200);
  })
  // The workout in progress, or null.
  .get("/current", async (c) => {
    const userId = c.get("user").id;
    const [row] = await db.select({ id: workout.id }).from(workout).where(inProgress(userId));
    return c.json(row ? ((await readWorkout(db, userId, row.id)) ?? null) : null, 200);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await readWorkout(db, c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Start a workout, empty or from a template. Only one can be in progress.
  .post("/", zValidator("json", startBody), async (c) => {
    const userId = c.get("user").id;
    const { templateId, routineId, programSessionId, name, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [current] = await tx.select({ id: workout.id }).from(workout).where(inProgress(userId));
      if (current) throw new ApiError(409, "workout_in_progress");
      if (routineId) {
        const [owned] = await tx
          .select({ id: routine.id })
          .from(routine)
          .where(and(eq(routine.id, routineId), eq(routine.userId, userId), isNull(routine.deletedAt)));
        if (!owned) throw new ApiError(404, "routine_not_found");
      }
      const content = programSessionId
        ? await fromProgramSession(tx, userId, programSessionId)
        : { ...(templateId ? await fromTemplate(tx, userId, templateId) : { name: "Workout", supersets: [], exercises: [] }), notes: null, templateId: templateId ?? null };
      const [created] = await tx
        .insert(workout)
        .values({
          ...head,
          userId,
          routineId: routineId ?? null,
          templateId: content.templateId,
          programSessionId: programSessionId ?? null,
          name: name ?? content.name,
          notes: content.notes,
          supersets: content.supersets,
          startedAt: head.startedAt ?? new Date(),
        })
        .onConflictDoNothing()
        .returning({ id: workout.id });
      // A conflict here is either a reused id or a start racing this one past the
      // check above; the partial unique index on in-progress workouts catches that.
      if (!created) throw new ApiError(409, "id_conflict");
      await writeContent(tx, userId, created.id, content.exercises);
      return readWorkout(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Replace a workout's name, notes, start time, exercises and sets in one go.
  // Works on finished workouts too, so history can be corrected.
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { exercises, updatedAt, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      checkSupersets(head.supersets, exercises);
      if (updatedAt) {
        const [now] = await tx.select({ updatedAt: workout.updatedAt }).from(workout).where(ownedBy(userId, id)).for("update");
        if (now && now.updatedAt.getTime() !== updatedAt.getTime()) throw new ApiError(409, "changed_since");
      }
      const [updated] = await tx
        .update(workout)
        .set(head)
        .where(ownedBy(userId, id))
        .returning({ id: workout.id, startedAt: workout.startedAt, endedAt: workout.endedAt });
      if (!updated) return undefined;
      if (updated.endedAt && updated.endedAt < updated.startedAt) {
        throw new ApiError(400, "starts_after_end");
      }
      await writeContent(tx, userId, id, exercises);
      return readWorkout(tx, userId, id);
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Finish: drop sets that were never done and exercises left empty, then
  // record the end time. Finishing a finished workout returns it unchanged.
  .post("/:id/finish", zValidator("param", idParam), zValidator("json", finishBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { endedAt } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [head] = await tx
        .select({
          startedAt: workout.startedAt,
          endedAt: workout.endedAt,
          routineId: workout.routineId,
          routineDay: workout.routineDay,
          templateId: workout.templateId,
        })
        .from(workout)
        .where(ownedBy(userId, id))
        .for("update");
      if (!head) return undefined;
      if (!head.endedAt) {
        const end = endedAt ?? new Date();
        if (end < head.startedAt) throw new ApiError(400, "starts_after_end");
        const now = new Date();
        const exercisesHere = tx
          .select({ id: workoutExercise.id })
          .from(workoutExercise)
          .where(eq(workoutExercise.workoutId, id));
        await tx
          .update(workoutSet)
          .set({ deletedAt: now })
          .where(
            and(
              inArray(workoutSet.workoutExerciseId, exercisesHere),
              isNull(workoutSet.completedAt),
              isNull(workoutSet.deletedAt),
            ),
          );
        await tx
          .update(workoutExercise)
          .set({ deletedAt: now })
          .where(
            and(
              eq(workoutExercise.workoutId, id),
              isNull(workoutExercise.deletedAt),
              sql`not exists (select 1 from ${workoutSet} where ${workoutSet.workoutExerciseId} = ${workoutExercise.id}
                and ${workoutSet.deletedAt} is null)`,
            ),
          );
        await tx.update(workout).set({ endedAt: end }).where(eq(workout.id, id));
        if (head.routineId && head.routineDay && head.templateId) {
          await tickRoutineTemplate(tx, userId, head.routineId, head.templateId, head.routineDay);
        }
      }
      return readWorkout(tx, userId, id);
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Set the active calories from a watch, or null to use the estimate.
  .put("/:id/energy", zValidator("param", idParam), zValidator("json", z.object({ activeKcal })), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const [row] = await db.update(workout).set(c.req.valid("json")).where(ownedBy(userId, id)).returning({ id: workout.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json((await readWorkout(db, userId, id))!, 200);
  })
  // Rename or move many finished workouts at once. Ids that aren't the user's are skipped.
  .post("/edit", zValidator("json", bulkEditBody), async (c) => {
    const userId = c.get("user").id;
    const { ids, name, moveDays } = c.req.valid("json");
    const rows = await db.transaction(async (tx) => {
      const timeZone = await timeZoneOf(userId, tx);
      // Moved on the local clock, so 07:00 stays 07:00 when the clocks change in between.
      // In seconds, since adding days would go by the database's own time zone.
      const moved = sql`(((${workout.startedAt} at time zone ${timeZone}::text) + make_interval(days => ${moveDays ?? 0}::int)) at time zone ${timeZone}::text)`;
      const shift = sql`make_interval(secs => extract(epoch from (${moved} - ${workout.startedAt}))::double precision)`;
      if (moveDays) {
        // Sets first: the shift is worked out from the workout's old start.
        await tx
          .update(workoutSet)
          .set({ completedAt: sql`${workoutSet.completedAt} + ${shift}` })
          .from(workoutExercise)
          .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
          .where(and(eq(workoutSet.workoutExerciseId, workoutExercise.id), isNotNull(workoutSet.completedAt), finishedOf(userId, ids)));
      }
      const updated = await tx
        .update(workout)
        .set({
          name,
          ...(moveDays && { startedAt: sql`${workout.startedAt} + ${shift}`, endedAt: sql`${workout.endedAt} + ${shift}` }),
        })
        .where(finishedOf(userId, ids))
        .returning({ id: workout.id, endedAt: workout.endedAt });
      const now = new Date();
      if (moveDays && moveDays > 0 && updated.some((w) => w.endedAt! > now)) throw new ApiError(400, "in_future");
      return updated;
    });
    emitEach(userId, "workout.updated", rows.map((r) => r.id), (id) => readWorkout(db, userId, id)).catch((e) => console.error("webhook emit failed", e));
    return c.json({ updated: rows.length }, 200);
  })
  // Delete many finished workouts, or the whole history. The workout in progress is left alone.
  .post("/delete", zValidator("json", bulkDeleteBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const rows = await db
      .update(workout)
      .set({ deletedAt: new Date() })
      .where(finishedOf(userId, "ids" in body ? body.ids : undefined))
      .returning({ id: workout.id });
    emitEach(userId, "workout.deleted", rows.map((r) => r.id), (id) => ({ id })).catch((e) => console.error("webhook emit failed", e));
    return c.json({ deleted: rows.length }, 200);
  })
  // Discard an in-progress workout, or delete a finished one.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(workout)
      .set({ deletedAt: new Date() })
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning({ id: workout.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const workoutInput = { start: startBody, content: contentBody, finish: finishBody };
