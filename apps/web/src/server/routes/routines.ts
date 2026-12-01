import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, max, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, CLOCK_TIME, DAY_KEY, dayKey, weekdayOf, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, excluded, timeZoneOf, type Tx } from "./_shared";
import { exerciseNamesOf } from "./templates";

const { routine, routineCheck, routineItem, template } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);

const taskBody = z.object({
  kind: z.literal("task"),
  id: z.uuid().optional(),
  name: text(200),
  notes: text(1000).nullable().default(null),
});

const templateItemBody = z.object({
  kind: z.literal("template"),
  id: z.uuid().optional(),
  templateId: z.uuid(),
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
  /** Tasks and templates in order. Rows left out are deleted; array order sets position. */
  items: z.array(z.discriminatedUnion("kind", [taskBody, templateItemBody])).max(100).default([]),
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

const ownedBy = (userId: string, id: string) =>
  and(eq(routine.id, id), eq(routine.userId, userId), isNull(routine.deletedAt));

/**
 * Replace a routine's items. Rows keep their ids: known ids are updated (and
 * revived if soft-deleted), new ids are inserted, and live rows that are
 * missing are soft-deleted, so a sync client sees every change.
 */
async function writeContent(tx: Tx, userId: string, routineId: string, items: z.infer<typeof contentBody>["items"]) {
  const placed = items.map((item, position) => ({ ...item, id: item.id ?? crypto.randomUUID(), position }));
  const ids = placed.map((i) => i.id);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "duplicate_id");

  const templateIds = [...new Set(placed.flatMap((i) => (i.kind === "template" ? [i.templateId] : [])))];
  if (templateIds.length > 0) {
    const found = await tx
      .select({ id: template.id })
      .from(template)
      .where(and(inArray(template.id, templateIds), eq(template.userId, userId), isNull(template.deletedAt)));
    if (found.length !== templateIds.length) throw new ApiError(400, "unknown_template");
  }

  const now = new Date();
  if (placed.length > 0) {
    // The conflict guard only lets an upsert touch rows already in this
    // routine; an id that belongs to anything else returns no row.
    const written = await tx
      .insert(routineItem)
      .values(
        placed.map((i) => ({
          id: i.id,
          routineId,
          position: i.position,
          kind: i.kind,
          name: i.kind === "task" ? i.name : null,
          notes: i.kind === "task" ? i.notes : null,
          templateId: i.kind === "template" ? i.templateId : null,
        })),
      )
      .onConflictDoUpdate({
        target: routineItem.id,
        set: { ...excluded(["position", "kind", "name", "notes", "templateId"]), updatedAt: now, deletedAt: null },
        setWhere: eq(routineItem.routineId, routineId),
      })
      .returning({ id: routineItem.id });
    if (written.length !== placed.length) throw new ApiError(409, "id_conflict");
  }
  await tx
    .update(routineItem)
    .set({ deletedAt: now })
    .where(
      and(
        eq(routineItem.routineId, routineId),
        isNull(routineItem.deletedAt),
        ids.length > 0 ? notInArray(routineItem.id, ids) : undefined,
      ),
    );
}

/** A routine with its items in order; template items carry the template's name and exercises. */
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

  const rows = await tx
    .select({
      id: routineItem.id,
      kind: routineItem.kind,
      name: routineItem.name,
      notes: routineItem.notes,
      templateId: routineItem.templateId,
      templateName: template.name,
    })
    .from(routineItem)
    .leftJoin(template, eq(template.id, routineItem.templateId))
    .where(and(eq(routineItem.routineId, id), isNull(routineItem.deletedAt)))
    .orderBy(asc(routineItem.position));
  const names = await exerciseNamesOf(rows.flatMap((r) => (r.templateId ? [r.templateId] : [])));

  const items = rows.map((r) =>
    r.kind === "task"
      ? { kind: "task" as const, id: r.id, name: r.name!, notes: r.notes }
      : {
          kind: "template" as const,
          id: r.id,
          templateId: r.templateId!,
          template: { name: r.templateName ?? "Template", exercises: names.get(r.templateId!) ?? [] },
        },
  );
  return { ...head, schedule: scheduleOf({ scheduleDays, scheduleTime }), items };
}

/** Ids of the live items of each routine. */
async function itemIdsOf(routineIds: string[]) {
  if (routineIds.length === 0) return [];
  return db
    .select({ routineId: routineItem.routineId, id: routineItem.id })
    .from(routineItem)
    .where(and(inArray(routineItem.routineId, routineIds), isNull(routineItem.deletedAt)));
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
  // Summaries in the user's order, each with its schedule and items.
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
    const items =
      routines.length === 0
        ? []
        : await db
            .select({ routineId: routineItem.routineId, kind: routineItem.kind, name: routineItem.name, templateName: template.name })
            .from(routineItem)
            .leftJoin(template, eq(template.id, routineItem.templateId))
            .where(and(inArray(routineItem.routineId, routines.map((r) => r.id)), isNull(routineItem.deletedAt)))
            .orderBy(asc(routineItem.position));
    return c.json(
      routines.map((r) => ({
        ...r,
        items: items
          .filter((i) => i.routineId === r.id)
          .map((i) => ({ kind: i.kind, name: (i.kind === "task" ? i.name : i.templateName) ?? "" })),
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
            .select({
              routineId: routineCheck.routineId,
              itemId: routineCheck.itemId,
              day: routineCheck.day,
              at: routineCheck.updatedAt,
            })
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
        const ticked = checks.filter((k) => k.routineId === r.id && k.day === d && live.has(k.itemId));
        const checked = ticked.length;
        const done = live.size > 0 && checked >= live.size;
        occurrences.push({
          routineId: r.id,
          name: r.name,
          day: d,
          time: r.time!,
          dueAt: zonedInstant(d, r.time!, timeZone).toISOString(),
          total: live.size,
          checked,
          done,
          /** When the last item was ticked off; null until done. */
          doneAt: done ? new Date(Math.max(...ticked.map((k) => k.at.getTime()))).toISOString() : null,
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
        : { kind: i.kind, templateId: i.templateId },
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
  // Replace a routine's name, notes, schedule and items in one go.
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

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const routineInput = { create: createBody, content: contentBody, day, check: checkBody };
