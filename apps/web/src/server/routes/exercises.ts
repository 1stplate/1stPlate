import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, desc, eq, inArray, isNotNull, isNull, max, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";


import { measure, RECORD_KINDS, type RecordKind } from "@/lib/records";

const { exercise, exerciseNote, workout, workoutExercise, workoutSet } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);

const fields = {
  name: text(120),
  trackingType: z.enum(exercise.trackingType.enumValues),
  category: text(60).nullable(),
  primaryMuscle: text(60).nullable(),
  equipment: text(60).nullable(),
  instructions: text(5000).nullable(),
};

const createBody = z.object({
  /** Clients may supply the id so an exercise can be created offline. */
  id: z.uuid().optional(),
  name: fields.name,
  trackingType: fields.trackingType.default("weight_reps"),
  category: fields.category.default(null),
  primaryMuscle: fields.primaryMuscle.default(null),
  equipment: fields.equipment.default(null),
  instructions: fields.instructions.default(null),
});

const patchBody = z.object(fields).partial();
/** Null or blank clears the note. */
const noteBody = z.object({ note: z.string().trim().max(1000).nullable() });
const idParam = z.object({ id: z.uuid() });

const summary = {
  id: exercise.id,
  name: exercise.name,
  trackingType: exercise.trackingType,
  /** The built-in library's id; null for custom exercises. */
  sourceId: exercise.sourceId,
  category: exercise.category,
  primaryMuscle: exercise.primaryMuscle,
  equipment: exercise.equipment,
};

const detail = {
  ...summary,
  secondaryMuscles: exercise.secondaryMuscles,
  instructions: exercise.instructions,
};

/** Built-in exercises plus the user's own, excluding deleted ones. */
const visibleTo = (userId: string) =>
  and(isNull(exercise.deletedAt), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId)));

const ownedBy = (userId: string, id: string) =>
  and(eq(exercise.id, id), eq(exercise.ownerId, userId), isNull(exercise.deletedAt));

export const exerciseRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // The whole library in one response (about 900 small rows), so clients can
  // search it locally and keep working offline.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const rows = await db
      .select({ ...summary, ownerId: exercise.ownerId })
      .from(exercise)
      .where(visibleTo(userId))
      .orderBy(asc(exercise.name));
    return c.json(rows.map(({ ownerId, ...row }) => ({ ...row, custom: ownerId !== null })), 200);
  })
  // Ids of the exercises in the user's latest workouts, most recent first.
  .get("/recent", async (c) => {
    const userId = c.get("user").id;
    const last = max(workout.startedAt);
    const rows = await db
      .select({ id: workoutExercise.exerciseId })
      .from(workoutExercise)
      .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
      .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
      .where(and(eq(workout.userId, userId), isNull(workout.deletedAt), isNull(workoutExercise.deletedAt), visibleTo(userId)))
      .groupBy(workoutExercise.exerciseId)
      .orderBy(desc(last))
      .limit(10);
    return c.json(rows.map((r) => r.id), 200);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .select({ ...detail, ownerId: exercise.ownerId })
      .from(exercise)
      .where(and(eq(exercise.id, c.req.valid("param").id), visibleTo(userId)));
    if (!row) return c.json({ error: "not_found" }, 404);
    const [sticky] = await db
      .select({ note: exerciseNote.note })
      .from(exerciseNote)
      .where(and(eq(exerciseNote.userId, userId), eq(exerciseNote.exerciseId, row.id), isNull(exerciseNote.deletedAt)));
    const { ownerId, ...rest } = row;
    return c.json({ ...rest, custom: ownerId !== null, stickyNote: sticky?.note ?? null }, 200);
  })
  // Every finished session of this exercise (newest first) with its completed
  // sets, plus all-time records. Works for deleted custom exercises too, so
  // their history stays reachable.
  .get("/:id/history", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const [row] = await db
      .select({ ...detail, ownerId: exercise.ownerId, deletedAt: exercise.deletedAt })
      .from(exercise)
      .where(and(eq(exercise.id, id), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId))));
    if (!row) return c.json({ error: "not_found" }, 404);
    const { ownerId, deletedAt, ...rest } = row;

    const rows = await db
      .select({
        workoutId: workout.id,
        workoutName: workout.name,
        startedAt: workout.startedAt,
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
      .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
      .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
      .where(
        and(
          eq(workout.userId, userId),
          isNotNull(workout.endedAt),
          isNull(workout.deletedAt),
          eq(workoutExercise.exerciseId, id),
          isNull(workoutExercise.deletedAt),
          isNotNull(workoutSet.completedAt),
          isNull(workoutSet.deletedAt),
        ),
      )
      .orderBy(desc(workout.startedAt), asc(workoutExercise.position), asc(workoutSet.position));

    type Session = { workoutId: string; workoutName: string; startedAt: Date; sets: (typeof rows)[number]["set"][] };
    const sessions: Session[] = [];
    for (const r of rows) {
      const last = sessions.at(-1);
      if (last?.workoutId === r.workoutId) last.sets.push(r.set);
      else sessions.push({ workoutId: r.workoutId, workoutName: r.workoutName, startedAt: r.startedAt, sets: [r.set] });
    }

    // Oldest first, so a tie goes to the session that set the mark first.
    const records: Partial<Record<RecordKind, { value: number; workoutId: string; startedAt: Date; set: Session["sets"][number] }>> = {};
    for (const session of [...sessions].reverse()) {
      for (const set of session.sets) {
        for (const kind of RECORD_KINDS[rest.trackingType]) {
          const value = measure(kind, set);
          if (value !== null && value > (records[kind]?.value ?? -Infinity)) {
            records[kind] = { value, workoutId: session.workoutId, startedAt: session.startedAt, set };
          }
        }
      }
    }

    return c.json({ exercise: { ...rest, custom: ownerId !== null, deleted: deletedAt !== null }, sessions, records }, 200);
  })
  // Reset: removes this exercise from every finished workout, with its sets.
  // Workouts left with no exercises go too. The workout in progress is left alone.
  .delete("/:id/history", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const [row] = await db
      .select({ id: exercise.id })
      .from(exercise)
      .where(and(eq(exercise.id, id), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId))));
    if (!row) return c.json({ error: "not_found" }, 404);

    const result = await db.transaction(async (tx) => {
      const now = new Date();
      const removed = await tx
        .update(workoutExercise)
        .set({ deletedAt: now })
        .where(
          and(
            eq(workoutExercise.exerciseId, id),
            isNull(workoutExercise.deletedAt),
            inArray(
              workoutExercise.workoutId,
              tx
                .select({ id: workout.id })
                .from(workout)
                .where(and(eq(workout.userId, userId), isNotNull(workout.endedAt), isNull(workout.deletedAt))),
            ),
          ),
        )
        .returning({ id: workoutExercise.id, workoutId: workoutExercise.workoutId });
      if (removed.length === 0) return { workouts: 0, emptied: 0 };
      await tx
        .update(workoutSet)
        .set({ deletedAt: now })
        .where(and(inArray(workoutSet.workoutExerciseId, removed.map((r) => r.id)), isNull(workoutSet.deletedAt)));
      const touched = [...new Set(removed.map((r) => r.workoutId))];
      const left = await tx
        .selectDistinct({ workoutId: workoutExercise.workoutId })
        .from(workoutExercise)
        .where(and(inArray(workoutExercise.workoutId, touched), isNull(workoutExercise.deletedAt)));
      const empty = touched.filter((w) => !left.some((l) => l.workoutId === w));
      if (empty.length > 0) await tx.update(workout).set({ deletedAt: now }).where(inArray(workout.id, empty));
      return { workouts: touched.length, emptied: empty.length };
    });
    return c.json(result, 200);
  })
  // The user's sticky note on any visible exercise, shown every time they do it.
  .put("/:id/note", zValidator("param", idParam), zValidator("json", noteBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const note = c.req.valid("json").note || null;
    const [row] = await db.select({ id: exercise.id }).from(exercise).where(and(eq(exercise.id, id), visibleTo(userId)));
    if (!row) return c.json({ error: "not_found" }, 404);
    await db
      .insert(exerciseNote)
      .values({ userId, exerciseId: id, note: note ?? "", deletedAt: note ? null : new Date() })
      .onConflictDoUpdate({
        target: [exerciseNote.userId, exerciseNote.exerciseId],
        set: { note: note ?? "", deletedAt: note ? null : new Date(), updatedAt: new Date() },
      });
    return c.json({ note }, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .insert(exercise)
      .values({ ...c.req.valid("json"), ownerId: userId })
      .onConflictDoNothing()
      .returning(detail);
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json({ ...row, custom: true }, 201);
  })
  // What it tracks is fixed once sets are logged: old sets would stop making sense.
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    if (body.trackingType) {
      const [current] = await db.select({ trackingType: exercise.trackingType }).from(exercise).where(ownedBy(userId, id));
      if (current && current.trackingType !== body.trackingType) {
        const [used] = await db
          .select({ id: workoutExercise.id })
          .from(workoutExercise)
          .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
          .where(and(eq(workoutExercise.exerciseId, id), eq(workout.userId, userId)))
          .limit(1);
        if (used) return c.json({ error: "tracking_type_locked" }, 409);
      }
    }
    const [row] = await db.update(exercise).set(body).where(ownedBy(userId, id)).returning(detail);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ ...row, custom: true }, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .update(exercise)
      .set({ deletedAt: new Date() })
      .where(ownedBy(userId, c.req.valid("param").id))
      .returning({ id: exercise.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const exerciseInput = { create: createBody, patch: patchBody, note: noteBody };
