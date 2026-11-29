import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, max, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, CLOCK_TIME, DAY_KEY, dayKey, weekdayOf, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, checkExercises, excluded, type Tx } from "./_shared";

const { exercise, profile, routine, routineCheck, routineExercise, routineSet, routineTask } = schema;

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
  kind: z.literal("exercise"),
  id: z.uuid().optional(),
  exerciseId: z.uuid(),
  /** Consecutive exercises sharing a value are performed as a superset. */
  supersetGroup: count(1000),
  restSeconds: count(3600),
  notes: text(1000).nullable().default(null),
  sets: z.array(setBody).max(50).default([]),
});

const taskBody = z.object({
  kind: z.literal("task"),
  id: z.uuid().optional(),
  name: text(200),
  notes: text(1000).nullable().default(null),
});

const scheduleBody = z.object({
  /** 0 = Monday to 6 = Sunday. */
  days: z.array(z.int().min(0).max(6)).min(1).max(7),
  /** Local clock time, "07:00". */
  time: z.string().regex(CLOCK_TIME),
});

const contentBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  /** Exercises and tasks in order. Rows left out are deleted; array order sets position. */
  items: z
    .array(z.discriminatedUnion("kind", [exerciseBody, taskBody]))
    .max(100)
    .default([])
    .refine((items) => items.filter((i) => i.kind === "exercise").length <= 50, "at most 50 exercises"),
  /** Null: not scheduled. */
  schedule: scheduleBody.nullable().default(null),
});

const createBody = contentBody.extend({ id: z.uuid().optional() });
const orderBody = z.object({ ids: z.array(z.uuid()).max(500) });
const idParam = z.object({ id: z.uuid() });
const day = z.string().regex(DAY_KEY).refine((d) => !Number.isNaN(Date.parse(d)), "invalid date");
const dayParam = z.object({ id: z.uuid(), day });
const itemParam = dayParam.extend({ itemId: z.uuid() });
const checkBody = z.object({ checked: z.boolean() });
const rangeQuery = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to && r.to <= addDays(r.from, 62), "from must come before to, at most 62 days apart");

const scheduleColumns = (s: z.infer<typeof scheduleBody> | null) => ({
  scheduleDays: s ? [...new Set(s.days)].sort() : [],
  scheduleTime: s?.time ?? null,
});
const scheduleOf = (r: { scheduleDays: number[]; scheduleTime: string | null }) =>
  r.scheduleDays.length > 0 && r.scheduleTime ? { days: r.scheduleDays, time: r.scheduleTime } : null;

async function timeZoneOf(userId: string) {
  const [row] = await db.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  return row?.timezone ?? "UTC";
}

const ownedBy = (userId: string, id: string) =>
  and(eq(routine.id, id), eq(routine.userId, userId), isNull(routine.deletedAt));

/**
 * Replace a routine's tasks, exercises and sets with `items`. Rows keep their ids:
 * known ids are updated (and revived if soft-deleted), new ids are inserted,
 * and live rows that are missing are soft-deleted, so a sync client sees
 * every change as a row with a newer `updatedAt`.
 */
async function writeContent(
  tx: Tx,
  userId: string,
  routineId: string,
  items: z.infer<typeof contentBody>["items"],
) {
  const placed = items.map((item, position) => ({ ...item, id: item.id ?? crypto.randomUUID(), position }));
  const rows = placed.filter((i) => i.kind === "exercise");
  const tasks = placed.filter((i) => i.kind === "task");
  const sets = rows.flatMap((e) =>
    e.sets.map((s, position) => ({
      ...s,
      id: s.id ?? crypto.randomUUID(),
      routineExerciseId: e.id,
      position,
    })),
  );
  const exerciseIds = rows.map((r) => r.id);
  const taskIds = tasks.map((t) => t.id);
  const setIds = sets.map((s) => s.id);
  const itemIds = [...exerciseIds, ...taskIds];
  if (new Set(itemIds).size !== itemIds.length || new Set(setIds).size !== setIds.length) {
    throw new ApiError(400, "duplicate_id");
  }

  await checkExercises(tx, userId, rows.map((r) => r.exerciseId));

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
        rows.map((r) => ({
          id: r.id,
          routineId,
          position: r.position,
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

  if (tasks.length > 0) {
    const written = await tx
      .insert(routineTask)
      .values(tasks.map((t) => ({ id: t.id, routineId, position: t.position, name: t.name, notes: t.notes })))
      .onConflictDoUpdate({
        target: routineTask.id,
        set: { ...excluded(["position", "name", "notes"]), ...revive },
        setWhere: eq(routineTask.routineId, routineId),
      })
      .returning({ id: routineTask.id });
    if (written.length !== tasks.length) throw new ApiError(409, "id_conflict");
  }

  await tx
    .update(routineTask)
    .set({ deletedAt: now })
    .where(
      and(
        eq(routineTask.routineId, routineId),
        isNull(routineTask.deletedAt),
        taskIds.length > 0 ? notInArray(routineTask.id, taskIds) : undefined,
      ),
    );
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

/** A routine with its tasks, exercises and sets, in order. Undefined if not found. */
async function readRoutine(tx: Tx | typeof db, userId: string, id: string) {
  const [row] = await tx
    .select({
      id: routine.id,
      name: routine.name,
      notes: routine.notes,
      scheduleDays: routine.scheduleDays,
      scheduleTime: routine.scheduleTime,
      updatedAt: routine.updatedAt,
    })
    .from(routine)
    .where(ownedBy(userId, id));
  if (!row) return undefined;
  const { scheduleDays, scheduleTime, ...head } = row;

  const tasks = await tx
    .select({ id: routineTask.id, position: routineTask.position, name: routineTask.name, notes: routineTask.notes })
    .from(routineTask)
    .where(and(eq(routineTask.routineId, id), isNull(routineTask.deletedAt)));

  const exercises = await tx
    .select({
      id: routineExercise.id,
      position: routineExercise.position,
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

  const items = [
    ...exercises.map(({ position, ...e }) => ({
      position,
      item: {
        kind: "exercise" as const,
        ...e,
        sets: sets.filter((s) => s.routineExerciseId === e.id).map((s) => s.set),
      },
    })),
    ...tasks.map(({ position, ...t }) => ({ position, item: { kind: "task" as const, ...t } })),
  ]
    .sort((a, b) => a.position - b.position)
    .map((i) => i.item);

  return { ...head, schedule: scheduleOf({ scheduleDays, scheduleTime }), items };
}

/** Ids of a routine's live tasks and exercises. */
async function itemIdsOf(routineIds: string[]) {
  if (routineIds.length === 0) return [];
  return [
    ...(await db
      .select({ routineId: routineTask.routineId, id: routineTask.id })
      .from(routineTask)
      .where(and(inArray(routineTask.routineId, routineIds), isNull(routineTask.deletedAt)))),
    ...(await db
      .select({ routineId: routineExercise.routineId, id: routineExercise.id })
      .from(routineExercise)
      .where(and(inArray(routineExercise.routineId, routineIds), isNull(routineExercise.deletedAt)))),
  ];
}

/** Item ids of `routineId` ticked off on `day`. */
async function checkedOn(userId: string, routineId: string, day: string) {
  const items = new Set((await itemIdsOf([routineId])).map((i) => i.id));
  const rows = await db
    .select({ itemId: routineCheck.itemId })
    .from(routineCheck)
    .where(
      and(
        eq(routineCheck.userId, userId),
        eq(routineCheck.routineId, routineId),
        eq(routineCheck.day, day),
        isNull(routineCheck.deletedAt),
      ),
    );
  return { day, checked: rows.map((r) => r.itemId).filter((id) => items.has(id)) };
}

export const routineRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Summaries in the user's order, each with its schedule and item names.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const rows = await db
      .select({
        id: routine.id,
        name: routine.name,
        notes: routine.notes,
        scheduleDays: routine.scheduleDays,
        scheduleTime: routine.scheduleTime,
      })
      .from(routine)
      .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)))
      .orderBy(asc(routine.position), asc(routine.createdAt));
    const routines = rows.map(({ scheduleDays, scheduleTime, ...r }) => ({
      ...r,
      schedule: scheduleOf({ scheduleDays, scheduleTime }),
    }));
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
    const tasks =
      routines.length === 0
        ? []
        : await db
            .select({ routineId: routineTask.routineId, name: routineTask.name })
            .from(routineTask)
            .where(and(inArray(routineTask.routineId, routines.map((r) => r.id)), isNull(routineTask.deletedAt)))
            .orderBy(asc(routineTask.position));
    return c.json(
      routines.map((r) => ({
        ...r,
        exercises: exercises.filter((e) => e.routineId === r.id).map((e) => e.name),
        tasks: tasks.filter((t) => t.routineId === r.id).map((t) => t.name),
      })),
      200,
    );
  })
  // Each scheduled routine on each day from `from` to `to` (the user's days), with how much is ticked off.
  .get("/schedule", zValidator("query", rangeQuery), async (c) => {
    const userId = c.get("user").id;
    const { from, to } = c.req.valid("query");
    const timeZone = await timeZoneOf(userId);
    const scheduled = await db
      .select({
        id: routine.id,
        name: routine.name,
        days: routine.scheduleDays,
        time: routine.scheduleTime,
        createdAt: routine.createdAt,
      })
      .from(routine)
      .where(
        and(
          eq(routine.userId, userId),
          isNull(routine.deletedAt),
          isNotNull(routine.scheduleTime),
          sql`cardinality(${routine.scheduleDays}) > 0`,
        ),
      )
      .orderBy(asc(routine.scheduleTime), asc(routine.position));
    const ids = scheduled.map((r) => r.id);
    const items = await itemIdsOf(ids);
    const checks =
      ids.length === 0
        ? []
        : await db
            .select({ routineId: routineCheck.routineId, itemId: routineCheck.itemId, day: routineCheck.day })
            .from(routineCheck)
            .where(
              and(
                eq(routineCheck.userId, userId),
                inArray(routineCheck.routineId, ids),
                gte(routineCheck.day, from),
                lte(routineCheck.day, to),
                isNull(routineCheck.deletedAt),
              ),
            );

    const occurrences = [];
    for (const r of scheduled) {
      const live = new Set(items.filter((i) => i.routineId === r.id).map((i) => i.id));
      // Nothing is due before the routine existed.
      const first = dayKey(r.createdAt, timeZone);
      for (let d = from > first ? from : first; d <= to; d = addDays(d, 1)) {
        if (!r.days.includes(weekdayOf(d))) continue;
        const checked = checks.filter((k) => k.routineId === r.id && k.day === d && live.has(k.itemId)).length;
        occurrences.push({
          routineId: r.id,
          name: r.name,
          day: d,
          time: r.time!,
          dueAt: zonedInstant(d, r.time!, timeZone).toISOString(),
          total: live.size,
          checked,
          done: live.size > 0 && checked >= live.size,
        });
      }
    }
    occurrences.sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return c.json(occurrences, 200);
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
    const { items, schedule, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [last] = await tx
        .select({ position: max(routine.position) })
        .from(routine)
        .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)));
      const [created] = await tx
        .insert(routine)
        .values({ ...head, ...scheduleColumns(schedule), userId, position: (last?.position ?? -1) + 1 })
        .onConflictDoNothing()
        .returning({ id: routine.id });
      if (!created) throw new ApiError(409, "id_conflict");
      await writeContent(tx, userId, created.id, items);
      return readRoutine(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Copy a routine, schedule included, as "<name> (copy)" at the end of the list.
  .post("/:id/copy", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const source = await readRoutine(db, userId, c.req.valid("param").id);
    if (!source) return c.json({ error: "not_found" }, 404);
    const items = source.items.map((i) =>
      i.kind === "task"
        ? { kind: i.kind, name: i.name, notes: i.notes }
        : {
            kind: i.kind,
            exerciseId: i.exerciseId,
            supersetGroup: i.supersetGroup,
            restSeconds: i.restSeconds,
            notes: i.notes,
            sets: i.sets.map((s) => ({ ...s, id: undefined })),
          },
    );
    const row = await db.transaction(async (tx) => {
      const [last] = await tx
        .select({ position: max(routine.position) })
        .from(routine)
        .where(and(eq(routine.userId, userId), isNull(routine.deletedAt)));
      const [created] = await tx
        .insert(routine)
        .values({
          userId,
          name: `${source.name} (copy)`.slice(0, 120),
          notes: source.notes,
          ...scheduleColumns(source.schedule),
          position: (last?.position ?? -1) + 1,
        })
        .returning({ id: routine.id });
      await writeContent(tx, userId, created.id, items);
      return readRoutine(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Which items were ticked off on a day.
  .get("/:id/days/:day", zValidator("param", dayParam), async (c) => {
    const userId = c.get("user").id;
    const { id, day } = c.req.valid("param");
    const [owned] = await db.select({ id: routine.id }).from(routine).where(ownedBy(userId, id));
    if (!owned) return c.json({ error: "not_found" }, 404);
    return c.json(await checkedOn(userId, id, day), 200);
  })
  // Tick an item off for a day, or untick it.
  .put("/:id/days/:day/items/:itemId", zValidator("param", itemParam), zValidator("json", checkBody), async (c) => {
    const userId = c.get("user").id;
    const { id, day, itemId } = c.req.valid("param");
    const [owned] = await db.select({ id: routine.id }).from(routine).where(ownedBy(userId, id));
    if (!owned) return c.json({ error: "not_found" }, 404);
    if (!(await itemIdsOf([id])).some((i) => i.id === itemId)) return c.json({ error: "unknown_item" }, 404);
    const now = new Date();
    if (c.req.valid("json").checked) {
      await db
        .insert(routineCheck)
        .values({ userId, routineId: id, itemId, day })
        .onConflictDoUpdate({
          target: [routineCheck.routineId, routineCheck.itemId, routineCheck.day],
          set: { deletedAt: null, fromWorkout: false, updatedAt: now },
        });
    } else {
      await db
        .update(routineCheck)
        .set({ deletedAt: now })
        .where(
          and(
            eq(routineCheck.routineId, id),
            eq(routineCheck.itemId, itemId),
            eq(routineCheck.day, day),
            isNull(routineCheck.deletedAt),
          ),
        );
    }
    return c.json(await checkedOn(userId, id, day), 200);
  })
  // Replace a routine's name, notes, schedule, tasks, exercises and sets in one go.
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { items, schedule, ...head } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(routine)
        .set({ ...head, ...scheduleColumns(schedule) })
        .where(ownedBy(userId, id))
        .returning({ id: routine.id });
      if (!updated) return undefined;
      await writeContent(tx, userId, id, items);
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
