import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, gte, isNull, lte, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, dayKey } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, day, timeZoneOf, type Tx } from "./_shared";
import { visibleTo } from "./foods";

const { food, foodLogEntry, foodServing, meal } = schema;

export const DEFAULT_MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"];

const text = (max: number) => z.string().trim().min(1).max(max);
const rangeQuery = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to && r.to <= addDays(r.from, 366), "from must come before to, at most 366 days apart");
const idParam = z.object({ id: z.uuid() });
const grams = z.number().min(0).max(5).nullable();

const when = {
  id: z.uuid().optional(),
  mealId: z.uuid(),
  /** The user's day. Defaults to the day of `loggedAt`. */
  day: day.optional(),
  /** Defaults to now. */
  loggedAt: z.iso.datetime({ offset: true }).optional(),
};
/** A food from the library: `quantity` of a serving, or a mass in kg (not for a food with `massUnknown`). */
const foodEntry = z
  .object({
    ...when,
    foodId: z.uuid(),
    servingId: z.uuid().optional(),
    quantity: z.number().positive().max(100).default(1),
    massKg: z.number().positive().max(10).optional(),
  })
  .refine((b) => (b.servingId === undefined) !== (b.massKg === undefined), { message: "give servingId or massKg", path: ["massKg"] });
/** A quick add: a name and calories, macros in kg optional. */
const quickEntry = z.object({
  ...when,
  name: text(140),
  energyKcal: z.number().min(0).max(20_000),
  proteinKg: grams.default(null),
  carbsKg: grams.default(null),
  fatKg: grams.default(null),
});
const createBody = z.union([foodEntry, quickEntry]);
/** Food entries change amount by `quantity` (same serving), `servingId` with `quantity`, or `massKg`; quick adds change their values. */
const patchBody = z
  .object({
    mealId: z.uuid(),
    day,
    servingId: z.uuid(),
    quantity: z.number().positive().max(100),
    massKg: z.number().positive().max(10),
    name: text(140),
    energyKcal: z.number().min(0).max(20_000),
    proteinKg: grams,
    carbsKg: grams,
    fatKg: grams,
  })
  .partial();
const mealsBody = z.object({
  /** Every meal in order. Ones left out are removed; entries already logged keep their meal's name. */
  meals: z
    .array(z.object({ id: z.uuid().optional(), name: text(40) }))
    .min(1)
    .max(10),
});

const NUTRIENTS = ["energyKcal", "proteinKg", "carbsKg", "fatKg", "fiberKg", "sugarKg", "saturatedFatKg", "sodiumKg"] as const;

const entryColumns = {
  id: foodLogEntry.id,
  mealId: foodLogEntry.mealId,
  mealName: meal.name,
  day: foodLogEntry.day,
  loggedAt: foodLogEntry.loggedAt,
  foodId: foodLogEntry.foodId,
  name: foodLogEntry.name,
  brand: foodLogEntry.brand,
  servingName: foodLogEntry.servingName,
  quantity: foodLogEntry.quantity,
  massKg: foodLogEntry.massKg,
  ...Object.fromEntries(NUTRIENTS.map((n) => [n, foodLogEntry[n]])) as { [K in (typeof NUTRIENTS)[number]]: (typeof foodLogEntry)[K] },
};

const meals = (tx: Tx | typeof db, userId: string) =>
  tx
    .select({ id: meal.id, name: meal.name })
    .from(meal)
    .where(and(eq(meal.userId, userId), isNull(meal.deletedAt)))
    .orderBy(asc(meal.position), asc(meal.createdAt));

/** The user's meals, creating the default four the first time. */
export async function mealsOf(userId: string) {
  const live = await meals(db, userId);
  if (live.length) return live;
  return db.transaction(async (tx) => {
    // One at a time, so two first visits at once don't make them twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`default-meals:${userId}`}))`);
    const [any] = await tx.select({ id: meal.id }).from(meal).where(eq(meal.userId, userId)).limit(1);
    if (!any) await tx.insert(meal).values(DEFAULT_MEALS.map((name, position) => ({ userId, name, position })));
    return meals(tx, userId);
  });
}

async function checkMeal(tx: Tx | typeof db, userId: string, id: string) {
  const [row] = await tx.select({ id: meal.id }).from(meal).where(and(eq(meal.id, id), eq(meal.userId, userId), isNull(meal.deletedAt)));
  if (!row) throw new ApiError(400, "unknown_meal");
}

async function entry(userId: string, id: string) {
  const [row] = await db
    .select(entryColumns)
    .from(foodLogEntry)
    .innerJoin(meal, eq(meal.id, foodLogEntry.mealId))
    .where(and(eq(foodLogEntry.id, id), eq(foodLogEntry.userId, userId)));
  return row && { ...row, loggedAt: row.loggedAt.toISOString() };
}

async function servingOf(userId: string, foodId: string, servingId: string) {
  const [s] = await db
    .select({ name: foodServing.name, massKg: foodServing.massKg, ownerId: foodServing.ownerId })
    .from(foodServing)
    .where(and(eq(foodServing.id, servingId), eq(foodServing.foodId, foodId), isNull(foodServing.deletedAt)));
  if (!s || (s.ownerId !== null && s.ownerId !== userId)) throw new ApiError(400, "unknown_serving");
  return s;
}

export const mealRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .get("/", async (c) => c.json(await mealsOf(c.get("user").id), 200))
  // Replace the list of meals: add, rename, reorder and remove in one go.
  .put("/", zValidator("json", mealsBody), async (c) => {
    const userId = c.get("user").id;
    const list = c.req.valid("json").meals;
    await mealsOf(userId);
    const result = await db.transaction(async (tx) => {
      const current = new Set((await meals(tx, userId)).map((m) => m.id));
      const keep = list.flatMap((m) => (m.id ? [m.id] : []));
      if (keep.some((id) => !current.has(id))) return null;
      await tx
        .update(meal)
        .set({ deletedAt: new Date() })
        .where(and(eq(meal.userId, userId), isNull(meal.deletedAt), keep.length ? notInArray(meal.id, keep) : undefined));
      for (const [position, m] of list.entries()) {
        if (m.id) await tx.update(meal).set({ name: m.name, position }).where(eq(meal.id, m.id));
        else await tx.insert(meal).values({ userId, name: m.name, position });
      }
      return meals(tx, userId);
    });
    if (!result) return c.json({ error: "unknown_meal" }, 400);
    return c.json(result, 200);
  });

export const foodLogRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Food eaten from `from` to `to` (the user's days), in the order it was logged.
  .get("/", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    const rows = await db
      .select(entryColumns)
      .from(foodLogEntry)
      .innerJoin(meal, eq(meal.id, foodLogEntry.mealId))
      .where(
        and(
          eq(foodLogEntry.userId, c.get("user").id),
          gte(foodLogEntry.day, from),
          lte(foodLogEntry.day, to),
          isNull(foodLogEntry.deletedAt),
        ),
      )
      .orderBy(asc(foodLogEntry.day), asc(foodLogEntry.loggedAt));
    return c.json(
      rows.map((r) => ({ ...r, loggedAt: r.loggedAt.toISOString() })),
      200,
    );
  })
  // Log a food from the library, or a quick add.
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    await mealsOf(userId);
    await checkMeal(db, userId, body.mealId);
    const loggedAt = body.loggedAt ? new Date(body.loggedAt) : new Date();
    const base = { id: body.id, userId, mealId: body.mealId, loggedAt, day: body.day ?? dayKey(loggedAt, await timeZoneOf(userId)) };
    let values: typeof foodLogEntry.$inferInsert;
    if ("foodId" in body) {
      const [f] = await db.select().from(food).where(and(eq(food.id, body.foodId), visibleTo(userId)));
      if (!f) throw new ApiError(400, "unknown_food");
      if (f.massUnknown && !body.servingId) throw new ApiError(400, "mass_unknown");
      const serving = body.servingId ? await servingOf(userId, f.id, body.servingId) : null;
      const massKg = serving ? serving.massKg * body.quantity : body.massKg!;
      const factor = massKg / 0.1;
      values = {
        ...base,
        foodId: f.id,
        name: f.name,
        brand: f.brand,
        servingName: serving?.name ?? null,
        quantity: serving ? body.quantity : null,
        massKg,
        ...Object.fromEntries(NUTRIENTS.map((n) => [n, f[n] === null ? null : f[n] * factor])),
        energyKcal: f.energyKcal * factor,
      };
    } else {
      const { name, energyKcal, proteinKg, carbsKg, fatKg } = body;
      values = { ...base, name, energyKcal, proteinKg, carbsKg, fatKg };
    }
    const [row] = await db.insert(foodLogEntry).values(values).onConflictDoNothing().returning({ id: foodLogEntry.id });
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json((await entry(userId, row.id))!, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const [old] = await db
      .select()
      .from(foodLogEntry)
      .where(and(eq(foodLogEntry.id, id), eq(foodLogEntry.userId, userId), isNull(foodLogEntry.deletedAt)));
    if (!old) return c.json({ error: "not_found" }, 404);
    if (body.mealId) await checkMeal(db, userId, body.mealId);
    const set: Partial<typeof foodLogEntry.$inferInsert> = { mealId: body.mealId, day: body.day };
    const amount = body.servingId !== undefined || body.quantity !== undefined || body.massKg !== undefined;
    if (old.massKg !== null && amount) {
      // A library food: scale what was copied in by the new amount.
      let massKg: number;
      if (body.servingId) {
        if (!old.foodId) throw new ApiError(400, "unknown_serving");
        const s = await servingOf(userId, old.foodId, body.servingId);
        const quantity = body.quantity ?? 1;
        massKg = s.massKg * quantity;
        Object.assign(set, { servingName: s.name, quantity });
      } else if (body.massKg !== undefined) {
        if (old.foodId && (await db.select({ id: food.id }).from(food).where(and(eq(food.id, old.foodId), eq(food.massUnknown, true)))).length) {
          throw new ApiError(400, "mass_unknown");
        }
        massKg = body.massKg;
        Object.assign(set, { servingName: null, quantity: null });
      } else {
        if (old.quantity === null) throw new ApiError(400, "give_mass");
        massKg = (old.massKg / old.quantity) * body.quantity!;
        set.quantity = body.quantity;
      }
      const factor = massKg / old.massKg;
      set.massKg = massKg;
      for (const n of NUTRIENTS) (set as Record<string, number | null>)[n] = old[n] === null ? null : old[n] * factor;
    } else if (old.massKg === null) {
      Object.assign(set, { name: body.name, energyKcal: body.energyKcal, proteinKg: body.proteinKg, carbsKg: body.carbsKg, fatKg: body.fatKg });
    }
    await db.update(foodLogEntry).set(set).where(eq(foodLogEntry.id, id));
    return c.json((await entry(userId, id))!, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(foodLogEntry)
      .set({ deletedAt: new Date() })
      .where(and(eq(foodLogEntry.id, c.req.valid("param").id), eq(foodLogEntry.userId, c.get("user").id), isNull(foodLogEntry.deletedAt)))
      .returning({ id: foodLogEntry.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const foodLogInput = { food: foodEntry, quick: quickEntry, patch: patchBody, range: rangeQuery, meals: mealsBody };
