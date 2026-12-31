import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, inArray, isNotNull, isNull, max, notInArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, checkExercises, checkSupersets, excluded, intervalPlan, liveSupersets, saveStickyNote, supersetPlans, type Tx } from "./_shared";

const { exercise, exerciseNote, routineItem, template, templateExercise, templateFolder, templateSet, workout } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);
const count = (max: number) => z.int().min(0).max(max).nullable().default(null);
const amount = (max: number) => z.number().min(0).max(max).nullable().default(null);

const setBody = z
  .object({
    /** Clients may supply ids for every row so templates can be built offline. */
    id: z.uuid().optional(),
    setType: z.enum(templateSet.setType.enumValues).default("working"),
    targetRepsMin: count(1000),
    targetRepsMax: count(1000),
    /** On a bodyweight set, weight added (+) or assistance (-). */
    targetWeightKg: z.number().min(-500).max(9999).nullable().default(null),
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
  /** Interval timer: work and rest in seconds, and rounds. Null = none set. */
  intervals: intervalPlan.nullable().default(null),
  /** Kilograms added to last time's weights when every working set hit its target reps. Null = off. */
  progressionKg: z.number().min(0).max(100).nullable().default(null),
  /** Copied into each workout as that workout's note. */
  notes: text(1000).nullable().default(null),
  stickyNote: z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .optional()
    .describe("The user's sticky note on this exercise, shown every time they do it, in any workout. Use this for cues. Null clears it; leave it out to keep it."),
  sets: z.array(setBody).max(50).default([]),
});

const contentBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  /** Null: not in a folder. */
  folderId: z.uuid().nullable().default(null),
  /** The full ordered list. Rows left out are deleted; array order sets position. */
  exercises: z.array(exerciseBody).max(50).default([]),
  supersets: supersetPlans,
});

const createBody = contentBody.extend({ id: z.uuid().optional() });
const orderBody = z.object({ ids: z.array(z.uuid()).max(500) });
const idParam = z.object({ id: z.uuid() });
const moveBody = z.object({ folderId: z.uuid().nullable() });
const folderBody = z.object({ id: z.uuid().optional(), name: text(80) });

const ownedBy = (userId: string, id: string) =>
  and(eq(template.id, id), eq(template.userId, userId), isNull(template.deletedAt));
const folderOwnedBy = (userId: string, id: string) =>
  and(eq(templateFolder.id, id), eq(templateFolder.userId, userId), isNull(templateFolder.deletedAt));

async function checkFolder(tx: Tx, userId: string, folderId: string | null) {
  if (!folderId) return;
  const [row] = await tx.select({ id: templateFolder.id }).from(templateFolder).where(folderOwnedBy(userId, folderId));
  if (!row) throw new ApiError(400, "unknown_folder");
}

/**
 * Replace a template's exercises and sets. Rows keep their ids: known ids are
 * updated (and revived if soft-deleted), new ids are inserted, and live rows
 * that are missing are soft-deleted, so a sync client sees every change.
 */
async function writeContent(tx: Tx, userId: string, templateId: string, exercises: z.infer<typeof contentBody>["exercises"]) {
  const rows = exercises.map((e, position) => ({ ...e, id: e.id ?? crypto.randomUUID(), position }));
  const sets = rows.flatMap((e) =>
    e.sets.map((s, position) => ({ ...s, id: s.id ?? crypto.randomUUID(), templateExerciseId: e.id, position })),
  );
  const exerciseIds = rows.map((r) => r.id);
  const setIds = sets.map((s) => s.id);
  if (new Set(exerciseIds).size !== exerciseIds.length || new Set(setIds).size !== setIds.length) {
    throw new ApiError(400, "duplicate_id");
  }
  await checkExercises(tx, userId, rows.map((r) => r.exerciseId));
  const stickies = new Map(rows.flatMap((r) => (r.stickyNote === undefined ? [] : [[r.exerciseId, r.stickyNote] as const])));
  for (const [exerciseId, note] of stickies) await saveStickyNote(tx, userId, exerciseId, note);

  const now = new Date();
  const revive = { updatedAt: now, deletedAt: null };
  const inThisTemplate = tx
    .select({ id: templateExercise.id })
    .from(templateExercise)
    .where(eq(templateExercise.templateId, templateId));

  if (rows.length > 0) {
    // The conflict guard only lets an upsert touch rows already in this
    // template; an id that belongs to anything else returns no row.
    const written = await tx
      .insert(templateExercise)
      .values(
        rows.map((r) => ({
          id: r.id,
          templateId,
          position: r.position,
          exerciseId: r.exerciseId,
          supersetGroup: r.supersetGroup,
          restSeconds: r.restSeconds,
          intervals: r.intervals,
          progressionKg: r.progressionKg,
          notes: r.notes,
        })),
      )
      .onConflictDoUpdate({
        target: templateExercise.id,
        set: { ...excluded(["exerciseId", "position", "supersetGroup", "restSeconds", "intervals", "progressionKg", "notes"]), ...revive },
        setWhere: eq(templateExercise.templateId, templateId),
      })
      .returning({ id: templateExercise.id });
    if (written.length !== rows.length) throw new ApiError(409, "id_conflict");
  }

  if (sets.length > 0) {
    const written = await tx
      .insert(templateSet)
      .values(sets)
      .onConflictDoUpdate({
        target: templateSet.id,
        set: {
          ...excluded([
            "templateExerciseId",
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
        setWhere: inArray(templateSet.templateExerciseId, inThisTemplate),
      })
      .returning({ id: templateSet.id });
    if (written.length !== sets.length) throw new ApiError(409, "id_conflict");
  }

  await tx
    .update(templateSet)
    .set({ deletedAt: now })
    .where(
      and(
        isNull(templateSet.deletedAt),
        inArray(templateSet.templateExerciseId, inThisTemplate),
        setIds.length > 0 ? notInArray(templateSet.id, setIds) : undefined,
      ),
    );
  await tx
    .update(templateExercise)
    .set({ deletedAt: now })
    .where(
      and(
        eq(templateExercise.templateId, templateId),
        isNull(templateExercise.deletedAt),
        exerciseIds.length > 0 ? notInArray(templateExercise.id, exerciseIds) : undefined,
      ),
    );
}

/** A template with its exercises and sets, in order. Undefined if not found. */
export async function readTemplate(tx: Tx | typeof db, userId: string, id: string) {
  const [head] = await tx
    .select({
      id: template.id,
      name: template.name,
      notes: template.notes,
      folderId: template.folderId,
      supersets: template.supersets,
      updatedAt: template.updatedAt,
    })
    .from(template)
    .where(ownedBy(userId, id));
  if (!head) return undefined;

  const exercises = await tx
    .select({
      id: templateExercise.id,
      exerciseId: templateExercise.exerciseId,
      supersetGroup: templateExercise.supersetGroup,
      restSeconds: templateExercise.restSeconds,
      intervals: templateExercise.intervals,
      progressionKg: templateExercise.progressionKg,
      notes: templateExercise.notes,
      stickyNote: exerciseNote.note,
      exercise: {
        name: exercise.name,
        trackingType: exercise.trackingType,
        primaryMuscle: exercise.primaryMuscle,
        equipment: exercise.equipment,
      },
    })
    .from(templateExercise)
    .innerJoin(exercise, eq(exercise.id, templateExercise.exerciseId))
    .leftJoin(
      exerciseNote,
      and(eq(exerciseNote.exerciseId, templateExercise.exerciseId), eq(exerciseNote.userId, userId), isNull(exerciseNote.deletedAt)),
    )
    .where(and(eq(templateExercise.templateId, id), isNull(templateExercise.deletedAt)))
    .orderBy(asc(templateExercise.position));

  const sets =
    exercises.length === 0
      ? []
      : await tx
          .select({
            templateExerciseId: templateSet.templateExerciseId,
            set: {
              id: templateSet.id,
              setType: templateSet.setType,
              targetRepsMin: templateSet.targetRepsMin,
              targetRepsMax: templateSet.targetRepsMax,
              targetWeightKg: templateSet.targetWeightKg,
              targetRpe: templateSet.targetRpe,
              targetDurationS: templateSet.targetDurationS,
              targetDistanceM: templateSet.targetDistanceM,
            },
          })
          .from(templateSet)
          .where(and(inArray(templateSet.templateExerciseId, exercises.map((e) => e.id)), isNull(templateSet.deletedAt)))
          .orderBy(asc(templateSet.position));

  return {
    ...head,
    supersets: liveSupersets(head.supersets, exercises),
    exercises: exercises.map((e) => ({ ...e, sets: sets.filter((s) => s.templateExerciseId === e.id).map((s) => s.set) })),
  };
}

/** Exercise names of each template, in order. */
export async function exerciseNamesOf(templateIds: string[], tx: Tx | typeof db = db) {
  if (templateIds.length === 0) return new Map<string, string[]>();
  const rows = await tx
    .select({ templateId: templateExercise.templateId, name: exercise.name })
    .from(templateExercise)
    .innerJoin(exercise, eq(exercise.id, templateExercise.exerciseId))
    .where(and(inArray(templateExercise.templateId, templateIds), isNull(templateExercise.deletedAt)))
    .orderBy(asc(templateExercise.position));
  const map = new Map<string, string[]>();
  for (const r of rows) map.set(r.templateId, [...(map.get(r.templateId) ?? []), r.name]);
  return map;
}

async function nextPosition(tx: Tx, userId: string) {
  const [last] = await tx
    .select({ position: max(template.position) })
    .from(template)
    .where(and(eq(template.userId, userId), isNull(template.deletedAt)));
  return (last?.position ?? -1) + 1;
}

export async function createTemplate(tx: Tx, userId: string, { exercises, ...head }: z.infer<typeof createBody>) {
  await checkFolder(tx, userId, head.folderId);
  checkSupersets(head.supersets, exercises);
  const [created] = await tx
    .insert(template)
    .values({ ...head, userId, position: await nextPosition(tx, userId) })
    .onConflictDoNothing()
    .returning({ id: template.id });
  if (!created) throw new ApiError(409, "id_conflict");
  await writeContent(tx, userId, created.id, exercises);
  return (await readTemplate(tx, userId, created.id))!;
}

export const templateRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Folders, and template summaries in the user's order with exercise names and when each was last done.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const folders = await db
      .select({ id: templateFolder.id, name: templateFolder.name })
      .from(templateFolder)
      .where(and(eq(templateFolder.userId, userId), isNull(templateFolder.deletedAt)))
      .orderBy(asc(templateFolder.position), asc(templateFolder.createdAt));
    const rows = await db
      .select({ id: template.id, name: template.name, notes: template.notes, folderId: template.folderId })
      .from(template)
      .where(and(eq(template.userId, userId), isNull(template.deletedAt)))
      .orderBy(asc(template.position), asc(template.createdAt));
    const names = await exerciseNamesOf(rows.map((r) => r.id));
    const last =
      rows.length === 0
        ? []
        : await db
            .select({ templateId: workout.templateId, at: max(workout.startedAt) })
            .from(workout)
            .where(
              and(
                eq(workout.userId, userId),
                inArray(workout.templateId, rows.map((r) => r.id)),
                isNotNull(workout.endedAt),
                isNull(workout.deletedAt),
              ),
            )
            .groupBy(workout.templateId);
    const lastDone = new Map(last.map((l) => [l.templateId, l.at]));
    return c.json(
      {
        folders,
        templates: rows.map((r) => ({
          ...r,
          exercises: names.get(r.id) ?? [],
          lastDoneAt: lastDone.get(r.id)?.toISOString() ?? null,
        })),
      },
      200,
    );
  })
  // Set the order of the user's templates. Ids not listed keep their place after these.
  .put("/order", zValidator("json", orderBody), async (c) => {
    const userId = c.get("user").id;
    const { ids } = c.req.valid("json");
    await db.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx.update(template).set({ position }).where(ownedBy(userId, id));
      }
    });
    return c.body(null, 204);
  })
  // Set the order of the user's folders. Ids not listed keep their place after these.
  .put("/folders/order", zValidator("json", orderBody), async (c) => {
    const userId = c.get("user").id;
    const { ids } = c.req.valid("json");
    await db.transaction(async (tx) => {
      for (const [position, id] of ids.entries()) {
        await tx.update(templateFolder).set({ position }).where(folderOwnedBy(userId, id));
      }
    });
    return c.body(null, 204);
  })
  .post("/folders", zValidator("json", folderBody), async (c) => {
    const userId = c.get("user").id;
    const { id, name } = c.req.valid("json");
    const [last] = await db
      .select({ position: max(templateFolder.position) })
      .from(templateFolder)
      .where(and(eq(templateFolder.userId, userId), isNull(templateFolder.deletedAt)));
    const [row] = await db
      .insert(templateFolder)
      .values({ ...(id && { id }), userId, name, position: (last?.position ?? -1) + 1 })
      .onConflictDoNothing()
      .returning({ id: templateFolder.id, name: templateFolder.name });
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json(row, 201);
  })
  .put("/folders/:id", zValidator("param", idParam), zValidator("json", folderBody.omit({ id: true })), async (c) => {
    const [row] = await db
      .update(templateFolder)
      .set({ name: c.req.valid("json").name })
      .where(folderOwnedBy(c.get("user").id, c.req.valid("param").id))
      .returning({ id: templateFolder.id, name: templateFolder.name });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Delete a folder. Its templates stay, out of any folder.
  .delete("/folders/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const done = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(templateFolder)
        .set({ deletedAt: new Date() })
        .where(folderOwnedBy(userId, id))
        .returning({ id: templateFolder.id });
      if (!row) return false;
      await tx.update(template).set({ folderId: null }).where(and(eq(template.userId, userId), eq(template.folderId, id)));
      return true;
    });
    if (!done) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await readTemplate(db, c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    return c.json(await db.transaction((tx) => createTemplate(tx, userId, c.req.valid("json"))), 201);
  })
  // Copy a template as "<name> (copy)" in the same folder, at the end of the list.
  .post("/:id/copy", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const source = await readTemplate(db, userId, c.req.valid("param").id);
    if (!source) return c.json({ error: "not_found" }, 404);
    const row = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(template)
        .values({
          userId,
          name: `${source.name} (copy)`.slice(0, 120),
          notes: source.notes,
          folderId: source.folderId,
          supersets: source.supersets,
          position: await nextPosition(tx, userId),
        })
        .returning({ id: template.id });
      await writeContent(
        tx,
        userId,
        created.id,
        source.exercises.map((e) => ({
          exerciseId: e.exerciseId,
          supersetGroup: e.supersetGroup,
          restSeconds: e.restSeconds,
          intervals: e.intervals,
          progressionKg: e.progressionKg,
          notes: e.notes,
          sets: e.sets.map((s) => ({ ...s, id: undefined })),
        })),
      );
      return readTemplate(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Move a template into a folder, or out of one.
  .put("/:id/folder", zValidator("param", idParam), zValidator("json", moveBody), async (c) => {
    const userId = c.get("user").id;
    const { folderId } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      await checkFolder(tx, userId, folderId);
      const [updated] = await tx
        .update(template)
        .set({ folderId })
        .where(ownedBy(userId, c.req.valid("param").id))
        .returning({ id: template.id });
      return updated;
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  // Replace a template's name, notes, folder, exercises, sets and superset timers in one go.
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { exercises, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      await checkFolder(tx, userId, head.folderId);
      checkSupersets(head.supersets, exercises);
      const [updated] = await tx.update(template).set(head).where(ownedBy(userId, id)).returning({ id: template.id });
      if (!updated) return undefined;
      await writeContent(tx, userId, id, exercises);
      return readTemplate(tx, userId, id);
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Delete a template. Routines that include it lose that item.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const done = await db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx.update(template).set({ deletedAt: now }).where(ownedBy(userId, id)).returning({ id: template.id });
      if (!row) return false;
      await tx
        .update(routineItem)
        .set({ deletedAt: now })
        .where(and(eq(routineItem.templateId, id), isNull(routineItem.deletedAt)));
      return true;
    });
    if (!done) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const templateInput = { create: createBody, content: contentBody, folder: folderBody, move: moveBody };
