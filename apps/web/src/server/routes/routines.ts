import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray, isNull, max, notInArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";

const { exercise, routine, routineExercise, routineSet } = schema;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Thrown inside a transaction to abort it and answer with an error status. */
class ApiError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: string,
  ) {
    super(code);
  }
}

const text = (max: number) => z.string().trim().min(1).max(max);
const count = (max: number) => z.int().min(0).max(max).nullable().default(null);
const amount = (max: number) => z.number().min(0).max(max).nullable().default(null);

const setBody = z
  .object({
    /** Clients may supply ids for every row so routines can be built offline. */
    id: z.uuid().optional(),
    setType: z.enum(routineSet.setType.enumValues).default("working"),
    targetRepsMin: count(1000),
    targetRepsMax: count(1000),
    targetWeightKg: amount(9999),
    targetRpe: z.number().min(1).max(10).nullable().default(null),
    targetDurationS: count(86_400),
    targetDistanceM: amount(1_000_000),
  })
  .refine(
    (s) => s.targetRepsMin === null || s.targetRepsMax === null || s.targetRepsMin <= s.targetRepsMax,
    { message: "targetRepsMin must not exceed targetRepsMax", path: ["targetRepsMax"] },
  );

const exerciseBody = z.object({
  id: z.uuid().optional(),
  exerciseId: z.uuid(),
  /** Consecutive exercises sharing a value are performed as a superset. */
  supersetGroup: count(1000),
  restSeconds: count(3600),
  notes: text(1000).nullable().default(null),
  sets: z.array(setBody).max(50).default([]),
});

const contentBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  /** The full ordered list. Rows left out are deleted; array order sets position. */
  exercises: z.array(exerciseBody).max(50).default([]),
});

const createBody = contentBody.extend({ id: z.uuid().optional() });
const orderBody = z.object({ ids: z.array(z.uuid()).max(500) });
const idParam = z.object({ id: z.uuid() });

const ownedBy = (userId: string, id: string) =>
  and(eq(routine.id, id), eq(routine.userId, userId), isNull(routine.deletedAt));

/** `excluded.<column>` for each key, so an upsert takes the incoming values. */
const excluded = (keys: string[]) =>
  Object.fromEntries(
    keys.map((k) => [k, sql.raw(`excluded.${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`)]),
  );

/**
 * Replace a routine's exercises and sets with `exercises`. Rows keep their ids:
 * known ids are updated (and revived if soft-deleted), new ids are inserted,
 * and live rows that are missing are soft-deleted, so a sync client sees
 * every change as a row with a newer `updatedAt`.
 */
async function writeContent(
  tx: Tx,
  userId: string,
  routineId: string,
  exercises: z.infer<typeof exerciseBody>[],
) {
  const rows = exercises.map((e) => ({ ...e, id: e.id ?? crypto.randomUUID() }));
  const sets = rows.flatMap((e) =>
    e.sets.map((s, position) => ({
      ...s,
      id: s.id ?? crypto.randomUUID(),
      routineExerciseId: e.id,
      position,
    })),
  );
  const exerciseIds = rows.map((r) => r.id);
  const setIds = sets.map((s) => s.id);
  if (new Set(exerciseIds).size !== exerciseIds.length || new Set(setIds).size !== setIds.length) {
    throw new ApiError(400, "duplicate_id");
  }

  // Referenced exercises must be built-in or the user's own. A deleted custom
  // exercise stays usable so routines that already contain it still save.
  const referenced = [...new Set(rows.map((r) => r.exerciseId))];
  if (referenced.length > 0) {
    const found = await tx
      .select({ id: exercise.id })
      .from(exercise)
      .where(
        and(
          inArray(exercise.id, referenced),
          or(isNull(exercise.ownerId), eq(exercise.ownerId, userId)),
        ),
      );
    if (found.length !== referenced.length) throw new ApiError(400, "unknown_exercise");
  }

  const now = new Date();
  const revive = { updatedAt: now, deletedAt: null };
  const inThisRoutine = tx
    .select({ id: routineExercise.id })
    .from(routineExercise)
    .where(eq(routineExercise.routineId, routineId));

  if (rows.length > 0) {
    // The conflict guard only lets an upsert touch rows already in this
    // routine; an id that belongs to anything else returns no row.
    const written = await tx
      .insert(routineExercise)
      .values(
        rows.map((r, position) => ({
          id: r.id,
          routineId,
          position,
          exerciseId: r.exerciseId,
          supersetGroup: r.supersetGroup,
          restSeconds: r.restSeconds,
          notes: r.notes,
        })),
      )
      .onConflictDoUpdate({
        target: routineExercise.id,
        set: { ...excluded(["exerciseId", "position", "supersetGroup", "restSeconds", "notes"]), ...revive },
        setWhere: eq(routineExercise.routineId, routineId),
      })
      .returning({ id: routineExercise.id });
    if (written.length !== rows.length) throw new ApiError(409, "id_conflict");
  }

  if (sets.length > 0) {
    const written = await tx
      .insert(routineSet)
      .values(sets)
      .onConflictDoUpdate({
        target: routineSet.id,
        set: {
          ...excluded([
            "routineExerciseId",
            "position",
            "setType",
            "targetRepsMin",
            "targetRepsMax",
            "targetWeightKg",
            "targetRpe",
            "targetDurationS",
            "targetDistanceM",
          ]),
          ...revive,
        },
        setWhere: inArray(routineSet.routineExerciseId, inThisRoutine),
      })
      .returning({ id: routineSet.id });
    if (written.length !== sets.length) throw new ApiError(409, "id_conflict");
  }

  await tx
    .update(routineSet)
    .set({ deletedAt: now })
    .where(
      and(
        isNull(routineSet.deletedAt),
        inArray(routineSet.routineExerciseId, inThisRoutine),
        setIds.length > 0 ? notInArray(routineSet.id, setIds) : undefined,
      ),
    );
  await tx
    .update(routineExercise)
    .set({ deletedAt: now })
    .where(
      and(
        eq(routineExercise.routineId, routineId),
        isNull(routineExercise.deletedAt),
        exerciseIds.length > 0 ? notInArray(routineExercise.id, exerciseIds) : undefined,
      ),
    );
}

/** A routine with its exercises and sets, in order. Undefined if not found. */
async function readRoutine(tx: Tx | typeof db, userId: string, id: string) {
  const [head] = await tx
    .select({ id: routine.id, name: routine.name, notes: routine.notes, updatedAt: routine.updatedAt })
    .from(routine)
    .where(ownedBy(userId, id));
  if (!head) return undefined;

  const exercises = await tx
    .select({
      id: routineExercise.id,
      exerciseId: routineExercise.exerciseId,
      supersetGroup: routineExercise.supersetGroup,
      restSeconds: routineExercise.restSeconds,
      notes: routineExercise.notes,
      exercise: {
        name: exercise.name,
        trackingType: exercise.trackingType,
        primaryMuscle: exercise.primaryMuscle,
        equipment: exercise.equipment,
      },
    })
    .from(routineExercise)
    .innerJoin(exercise, eq(exercise.id, routineExercise.exerciseId))
    .where(and(eq(routineExercise.routineId, id), isNull(routineExercise.deletedAt)))
    .orderBy(asc(routineExercise.position));

  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select({
            routineExerciseId: routineSet.routineExerciseId,
            set: {
              id: routineSet.id,
              setType: routineSet.setType,
              targetRepsMin: routineSet.targetRepsMin,
              targetRepsMax: routineSet.targetRepsMax,
              targetWeightKg: routineSet.targetWeightKg,
              targetRpe: routineSet.targetRpe,
              targetDurationS: routineSet.targetDurationS,
              targetDistanceM: routineSet.targetDistanceM,
            },
          })
          .from(routineSet)
          .where(
            and(
              inArray(routineSet.routineExerciseId, exercises.map((e) => e.id)),
              isNull(routineSet.deletedAt),
            ),
          )
          .orderBy(asc(routineSet.position));

  return {
    ...head,
    exercises: exercises.map((e) => ({
      ...e,
      sets: sets.filter((s) => s.routineExerciseId === e.id).map((s) => s.set),
    })),
  };
}

export const routineRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Summaries in the user's order, each with its exercise names.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const routines = await db
      .select({ id: routine.id, name: routine.name, notes: routine.notes })
      .from(routine)
      .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)))
      .orderBy(asc(routine.position), asc(routine.createdAt));
    const exercises =
      routines.length === 0
        ? []
        : await db
            .select({ routineId: routineExercise.routineId, name: exercise.name })
            .from(routineExercise)
            .innerJoin(exercise, eq(exercise.id, routineExercise.exerciseId))
            .where(
              and(
                inArray(routineExercise.routineId, routines.map((r) => r.id)),
                isNull(routineExercise.deletedAt),
              ),
            )
            .orderBy(asc(routineExercise.position));
    return c.json(
      routines.map((r) => ({
        ...r,
        exercises: exercises.filter((e) => e.routineId === r.id).map((e) => e.name),
      })),
      200,
    );
  })
  // Set the order of the user's routines. Ids not listed keep their place after these.
  .put("/order", zValidator("json", orderBody), async (c) => {
    const userId = c.get("user").id;
    const { ids } = c.req.valid("json");
    await db.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx.update(routine).set({ position }).where(ownedBy(userId, id));
      }
    });
    return c.body(null, 204);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await readRoutine(db, c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const { exercises, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [last] = await tx
        .select({ position: max(routine.position) })
        .from(routine)
        .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)));
      const [created] = await tx
        .insert(routine)
        .values({ ...head, userId, position: (last?.position ?? -1) + 1 })
        .onConflictDoNothing()
        .returning({ id: routine.id });
      if (!created) throw new ApiError(409, "id_conflict");
      await writeContent(tx, userId, created.id, exercises);
      return readRoutine(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Replace a routine's name, notes, exercises and sets in one go.
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { exercises, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(routine)
        .set(head)
        .where(ownedBy(userId, id))
        .returning({ id: routine.id });
      if (!updated) return undefined;
      await writeContent(tx, userId, id, exercises);
      return readRoutine(tx, userId, id);
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(routine)
      .set({ deletedAt: new Date() })
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning({ id: routine.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });
