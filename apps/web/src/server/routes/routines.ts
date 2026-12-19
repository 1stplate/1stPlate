import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, max, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { METRICS } from "@/lib/metrics";
import { addDays, CLOCK_TIME, DAY_KEY, dayKey, weekdayOf, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, excluded, timeZoneOf, type Tx } from "./_shared";
import { clearMood, moodOn, writeMood } from "./mood";
import { checkSupplements, logRoutineIntake, removeRoutineIntake } from "./supplements";
import { exerciseNamesOf } from "./templates";

const { measurement, routine, routineCheck, routineItem, supplement, template } = schema;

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

const supplementItemBody = z.object({
  kind: z.literal("supplement"),
  id: z.uuid().optional(),
  supplementId: z.uuid(),
});

const waterItemBody = z.object({
  kind: z.literal("water"),
  id: z.uuid().optional(),
  /** Litres logged when ticked. */
  amountL: z.number().min(METRICS.water.min).max(METRICS.water.max),
});

/** Mood and weight items take their value when ticked. */
const moodItemBody = z.object({ kind: z.literal("mood"), id: z.uuid().optional() });
const weightItemBody = z.object({ kind: z.literal("weight"), id: z.uuid().optional() });

const itemBody = z.discriminatedUnion("kind", [
  taskBody,
  templateItemBody,
  supplementItemBody,
  waterItemBody,
  moodItemBody,
  weightItemBody,
]);

const scheduleBody = z.object({
  /** 0 = Monday to 6 = Sunday. */
  days: z.array(z.int().min(0).max(6)).min(1).max(7),
  /** Local clock time, "07:00". */
  time: z.string().regex(CLOCK_TIME),
});

const contentBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  /** Items in order. Rows left out are deleted; array order sets position. */
  items: z.array(itemBody).max(100).default([]),
  /** Null: not scheduled. */
  schedule: scheduleBody.nullable().default(null),
});

const createBody = contentBody.extend({ id: z.uuid().optional() });
const orderBody = z.object({ ids: z.array(z.uuid()).max(500) });
const idParam = z.object({ id: z.uuid() });
const day = z.string().regex(DAY_KEY).refine((d) => !Number.isNaN(Date.parse(d)), "invalid date");
const dayParam = z.object({ id: z.uuid(), day });
const itemParam = dayParam.extend({ itemId: z.uuid() });
const checkBody = z.object({
  checked: z.boolean(),
  /** Needed to tick a mood item (-2 to 2) or a weight item (kg). */
  value: z.number().optional(),
});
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
  await checkSupplements(tx, userId, placed.flatMap((i) => (i.kind === "supplement" ? [i.supplementId] : [])));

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
          supplementId: i.kind === "supplement" ? i.supplementId : null,
          amountL: i.kind === "water" ? i.amountL : null,
        })),
      )
      .onConflictDoUpdate({
        target: routineItem.id,
        set: { ...excluded(["position", "kind", "name", "notes", "templateId", "supplementId", "amountL"]), updatedAt: now, deletedAt: null },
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

/**
 * A routine with its items in order. Template items carry the template's
 * name and exercises; supplement items the supplement's name and dose.
 */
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
      supplementId: routineItem.supplementId,
      supplementName: supplement.name,
      supplementKind: supplement.kind,
      dose: supplement.dose,
      unit: supplement.unit,
      amountL: routineItem.amountL,
    })
    .from(routineItem)
    .leftJoin(template, eq(template.id, routineItem.templateId))
    .leftJoin(supplement, eq(supplement.id, routineItem.supplementId))
    .where(and(eq(routineItem.routineId, id), isNull(routineItem.deletedAt)))
    .orderBy(asc(routineItem.position));
  const names = await exerciseNamesOf(rows.flatMap((r) => (r.templateId ? [r.templateId] : [])));

  const items = rows.map((r) => {
    switch (r.kind) {
      case "task":
        return { kind: "task" as const, id: r.id, name: r.name!, notes: r.notes };
      case "template":
        return {
          kind: "template" as const,
          id: r.id,
          templateId: r.templateId!,
          template: { name: r.templateName ?? "Template", exercises: names.get(r.templateId!) ?? [] },
        };
      case "supplement":
        return {
          kind: "supplement" as const,
          id: r.id,
          supplementId: r.supplementId!,
          supplement: { kind: r.supplementKind ?? "supplement", name: r.supplementName ?? "Supplement", dose: r.dose, unit: r.unit },
        };
      case "water":
        return { kind: "water" as const, id: r.id, amountL: r.amountL! };
      case "mood":
      case "weight":
        return { kind: r.kind, id: r.id };
    }
  });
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

/** Item ids of `routineId` ticked off on `day`, with the value logged by each ticked mood and weight item. */
async function checkedOn(userId: string, routineId: string, day: string) {
  const live = await db
    .select({ id: routineItem.id, kind: routineItem.kind })
    .from(routineItem)
    .where(and(eq(routineItem.routineId, routineId), isNull(routineItem.deletedAt)));
  const items = new Set(live.map((i) => i.id));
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
  const checked = rows.map((r) => r.itemId).filter((id) => items.has(id));
  const values: Record<string, number> = {};
  const ticked = live.filter((i) => checked.includes(i.id));
  if (ticked.some((i) => i.kind === "mood")) {
    const score = await moodOn(userId, day);
    for (const i of ticked) if (i.kind === "mood" && score !== undefined) values[i.id] = score;
  }
  const weights = ticked.filter((i) => i.kind === "weight");
  if (weights.length > 0) {
    const logged = await db
      .select({ sourceId: measurement.sourceId, value: measurement.value })
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, userId),
          eq(measurement.source, "routine"),
          inArray(measurement.sourceId, weights.map((i) => `${routineId}:${i.id}:${day}`)),
          isNull(measurement.deletedAt),
        ),
      );
    for (const l of logged) values[l.sourceId!.split(":")[1]] = l.value;
  }
  return { day, checked, values };
}

/** A measurement logged by a routine tick, revived if an earlier tick logged it. */
async function logMeasurement(tx: Tx, userId: string, metric: "water" | "body_mass", value: number, at: Date, sourceId: string) {
  await tx
    .insert(measurement)
    .values({ userId, metric, value, unit: METRICS[metric].unit, recordedAt: at, source: "routine", sourceId })
    .onConflictDoUpdate({
      target: [measurement.userId, measurement.source, measurement.sourceId],
      set: { value, recordedAt: at, deletedAt: null, updatedAt: new Date() },
    });
}

async function removeMeasurement(tx: Tx, userId: string, sourceId: string) {
  await tx
    .update(measurement)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(measurement.userId, userId),
        eq(measurement.source, "routine"),
        eq(measurement.sourceId, sourceId),
        isNull(measurement.deletedAt),
      ),
    );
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
            .select({
              routineId: routineItem.routineId,
              kind: routineItem.kind,
              name: routineItem.name,
              templateName: template.name,
              supplementName: supplement.name,
            })
            .from(routineItem)
            .leftJoin(template, eq(template.id, routineItem.templateId))
            .leftJoin(supplement, eq(supplement.id, routineItem.supplementId))
            .where(and(inArray(routineItem.routineId, routines.map((r) => r.id)), isNull(routineItem.deletedAt)))
            .orderBy(asc(routineItem.position));
    return c.json(
      routines.map((r) => ({
        ...r,
        items: items
          .filter((i) => i.routineId === r.id)
          .map((i) => ({
            kind: i.kind,
            name:
              {
                task: i.name,
                template: i.templateName,
                supplement: i.supplementName,
                water: "Water",
                mood: "Mood",
                weight: "Weigh-in",
              }[i.kind] ?? "",
          })),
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
    const items = source.items.map((i) => {
      switch (i.kind) {
        case "task":
          return { kind: i.kind, name: i.name, notes: i.notes };
        case "template":
          return { kind: i.kind, templateId: i.templateId };
        case "supplement":
          return { kind: i.kind, supplementId: i.supplementId };
        case "water":
          return { kind: i.kind, amountL: i.amountL };
        case "mood":
        case "weight":
          return { kind: i.kind };
      }
    });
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
  // Tick an item off for a day, or untick it. Supplement, water, mood and
  // weight items log what they track when ticked, and remove it when unticked.
  .put("/:id/days/:day/items/:itemId", zValidator("param", itemParam), zValidator("json", checkBody), async (c) => {
    const userId = c.get("user").id;
    const { id, day, itemId } = c.req.valid("param");
    const [owned] = await db.select({ id: routine.id }).from(routine).where(ownedBy(userId, id));
    if (!owned) return c.json({ error: "not_found" }, 404);
    const [item] = await db
      .select({ kind: routineItem.kind, supplementId: routineItem.supplementId, amountL: routineItem.amountL })
      .from(routineItem)
      .where(and(eq(routineItem.id, itemId), eq(routineItem.routineId, id), isNull(routineItem.deletedAt)));
    if (!item) return c.json({ error: "unknown_item" }, 404);
    const { checked, value } = c.req.valid("json");
    if (checked && item.kind === "mood" && !(value !== undefined && Number.isInteger(value) && value >= -2 && value <= 2)) {
      return c.json({ error: "value_required", message: "A mood item needs a value from -2 to 2." }, 400);
    }
    if (checked && item.kind === "weight" && !(value !== undefined && value >= METRICS.body_mass.min && value <= METRICS.body_mass.max)) {
      return c.json({ error: "value_required", message: "A weight item needs a value in kg." }, 400);
    }
    const now = new Date();
    if (checked && (item.kind === "mood" || item.kind === "weight") && day > dayKey(now, await timeZoneOf(userId))) {
      return c.json({ error: "future_day" }, 400);
    }
    const sourceId = `${id}:${itemId}:${day}`;
    await db.transaction(async (tx) => {
      if (checked) {
        await tx
          .insert(routineCheck)
          .values({ userId, routineId: id, itemId, day })
          .onConflictDoUpdate({
            target: [routineCheck.routineId, routineCheck.itemId, routineCheck.day],
            set: { deletedAt: null, fromWorkout: false, updatedAt: now },
          });
      } else {
        await tx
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
      if (item.kind === "task" || item.kind === "template") return;
      const timeZone = await timeZoneOf(userId);
      // Today's tick is stamped now; another day's at its midday.
      const at = day === dayKey(now, timeZone) ? now : zonedInstant(day, "12:00", timeZone);
      switch (item.kind) {
        case "supplement":
          if (checked) await logRoutineIntake(tx, userId, item.supplementId!, sourceId, at, day);
          else await removeRoutineIntake(tx, userId, sourceId);
          break;
        case "water":
          if (checked) await logMeasurement(tx, userId, "water", item.amountL!, at, sourceId);
          else await removeMeasurement(tx, userId, sourceId);
          break;
        case "weight":
          if (checked) await logMeasurement(tx, userId, "body_mass", value!, at, sourceId);
          else await removeMeasurement(tx, userId, sourceId);
          break;
        case "mood":
          // The day's one mood check-in, the same one the Readiness page shows.
          if (checked) await writeMood(tx, userId, day, value!, timeZone);
          else await clearMood(tx, userId, day);
          break;
      }
    });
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
