import { schema } from "@1stplate/db";
import { foodSearchText } from "@1stplate/db/schema";
import { validate as zValidator } from "./_validate";
import { and, arrayContains, asc, desc, eq, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, type Tx } from "./_shared";

const { food, foodLogEntry, foodServing } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);
/** Kilograms of a nutrient per 100 g of food; more only when that stands in for a serving of unknown weight. */
const per100g = z.number().min(0).max(1);
const optional100g = per100g.nullable().default(null);

/** UPC-A, EAN-8 and EAN-13 codes, stored as 13 digits. */
const barcode = z
  .string()
  .trim()
  .regex(/^\d{8,14}$/, "8 to 14 digits")
  .transform((code) => gtin(code));
export const gtin = (code: string) => code.replace(/^0+(?=\d{13})/, "").padStart(13, "0");

const servingBody = z.object({ name: text(60), massKg: z.number().positive().max(5) });

const foodBody = z.object({
  name: text(140),
  brand: text(80).nullable().default(null),
  barcodes: z.array(barcode).max(20).default([]),
  /** Per 100 g. */
  energyKcal: z.number().min(0).max(5000),
  proteinKg: per100g,
  carbsKg: per100g,
  fatKg: per100g,
  fiberKg: optional100g,
  sugarKg: optional100g,
  saturatedFatKg: optional100g,
  sodiumKg: optional100g,
  servings: z.array(servingBody).max(20).default([]),
  /** The serving's weight isn't known: give exactly one serving; it stands in as 100 g, so the per-100 g values are per serving. Logged by servings only. */
  massUnknown: z.boolean().default(false),
});
const createBody = foodBody.extend({ id: z.uuid().optional() });
const idParam = z.object({ id: z.uuid() });
const servingParam = z.object({ id: z.uuid(), servingId: z.uuid() });
const searchQuery = z.object({
  /** Words to search for. Leave out q and barcode for recently logged foods. */
  q: z.string().trim().max(100).optional(),
  barcode: barcode.optional(),
  /** "true": only the user's own foods, without recipes. All of them, by name, when there are no words. */
  mine: z.literal("true").optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const foodColumns = {
  id: food.id,
  name: food.name,
  brand: food.brand,
  barcodes: food.barcodes,
  ownerId: food.ownerId,
  energyKcal: food.energyKcal,
  proteinKg: food.proteinKg,
  carbsKg: food.carbsKg,
  fatKg: food.fatKg,
  fiberKg: food.fiberKg,
  sugarKg: food.sugarKg,
  saturatedFatKg: food.saturatedFatKg,
  sodiumKg: food.sodiumKg,
  recipeServings: food.recipeServings,
  massUnknown: food.massUnknown,
};
type Row = Pick<typeof food.$inferSelect, keyof typeof foodColumns>;

/** Built-in foods plus the user's own, excluding deleted ones. */
export const visibleTo = (userId: string) => and(isNull(food.deletedAt), or(isNull(food.ownerId), eq(food.ownerId, userId)));
/** The user's own foods, without recipes. */
const customOf = (userId: string) => and(eq(food.ownerId, userId), isNull(food.recipeServings), isNull(food.deletedAt));
const ownedBy = (userId: string, id: string) => and(eq(food.id, id), eq(food.ownerId, userId), isNull(food.deletedAt));

/** Foods with their servings: the food's own, then the user's. */
export async function withServings(tx: Tx | typeof db, userId: string, rows: Row[]) {
  const ids = rows.map((r) => r.id);
  const servings = ids.length
    ? await tx
        .select({ id: foodServing.id, foodId: foodServing.foodId, name: foodServing.name, massKg: foodServing.massKg, ownerId: foodServing.ownerId })
        .from(foodServing)
        .where(
          and(
            inArray(foodServing.foodId, ids),
            isNull(foodServing.deletedAt),
            or(isNull(foodServing.ownerId), eq(foodServing.ownerId, userId)),
          ),
        )
        .orderBy(asc(foodServing.position), asc(foodServing.createdAt))
    : [];
  return rows.map(({ ownerId, recipeServings, ...f }) => ({
    ...f,
    custom: ownerId !== null,
    /** Made from other foods; edit it through /recipes. */
    recipe: recipeServings !== null,
    servings: servings
      .filter((s) => s.foodId === f.id)
      .map((s) => ({ id: s.id, name: s.name, massKg: s.massKg, custom: s.ownerId !== null })),
  }));
}

/** Foods matching words. Word similarity forgives typos and word order; popular and custom foods rank higher. */
function searchRows(userId: string, q: string, limit: number, mine = false) {
  const query = q.toLowerCase();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('pg_trgm.word_similarity_threshold', '0.5', true)`);
    return tx
      .select(foodColumns)
      .from(food)
      .where(and(mine ? customOf(userId) : visibleTo(userId), sql`${query} <% ${food.search}`))
      .orderBy(desc(sql`word_similarity(${query}, ${food.search}) - coalesce(${food.rank}, 0) / 10000.0 * 0.3`))
      .limit(limit);
  });
}

/** Foods matching words, with their servings. */
export const searchFoods = async (userId: string, q: string, limit: number) => withServings(db, userId, await searchRows(userId, q, limit));

async function one(userId: string, id: string) {
  const [row] = await db.select(foodColumns).from(food).where(and(eq(food.id, id), visibleTo(userId)));
  return row ? (await withServings(db, userId, [row]))[0]! : null;
}

function values(body: z.infer<typeof foodBody>) {
  const { energyKcal: kcal, proteinKg: protein, carbsKg: carbs, fatKg: fat, fiberKg: fiber, sugarKg: sugar, saturatedFatKg: saturated, sodiumKg: sodium } = body;
  if (!body.massUnknown && (kcal > 900 || [protein, carbs, fat, fiber, sugar, saturated, sodium].some((n) => (n ?? 0) > 0.1))) throw new ApiError(400, "out_of_range");
  const { name, brand, energyKcal, proteinKg, carbsKg, fatKg, fiberKg, sugarKg, saturatedFatKg, sodiumKg, massUnknown } = body;
  const rest = { name, brand, energyKcal, proteinKg, carbsKg, fatKg, fiberKg, sugarKg, saturatedFatKg, sodiumKg, massUnknown };
  return { ...rest, barcodes: [...new Set(body.barcodes)], search: foodSearchText(body) };
}

/** The servings to store: as given, or the one stand-in 100 g serving of a food whose weight isn't known. */
function servingsOf(body: z.infer<typeof foodBody>) {
  if (!body.massUnknown) return body.servings;
  if (body.servings.length !== 1) throw new ApiError(400, "one_serving");
  return [{ name: body.servings[0]!.name, massKg: 0.1 }];
}

async function replaceServings(tx: Tx, userId: string, foodId: string, servings: z.infer<typeof servingBody>[]) {
  await tx.delete(foodServing).where(eq(foodServing.foodId, foodId));
  if (servings.length) {
    await tx.insert(foodServing).values(servings.map((s, position) => ({ ...s, foodId, ownerId: userId, position })));
  }
}

export const foodRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Search by words or barcode. With neither, the foods the user logged most recently.
  .get("/", zValidator("query", searchQuery), async (c) => {
    const userId = c.get("user").id;
    const { q, barcode, mine, limit } = c.req.valid("query");
    let rows: Row[];
    if (barcode) {
      rows = await db
        .select(foodColumns)
        .from(food)
        .where(and(visibleTo(userId), arrayContains(food.barcodes, [barcode])))
        .orderBy(sql`${food.ownerId} is null`, asc(food.rank))
        .limit(limit);
    } else if (q) {
      rows = await searchRows(userId, q, limit, mine === "true");
    } else if (mine) {
      rows = await db.select(foodColumns).from(food).where(customOf(userId)).orderBy(asc(food.name));
    } else {
      const recent = db
        .select({ foodId: foodLogEntry.foodId, last: max(foodLogEntry.loggedAt).as("last") })
        .from(foodLogEntry)
        .where(and(eq(foodLogEntry.userId, userId), isNotNull(foodLogEntry.foodId), isNull(foodLogEntry.deletedAt)))
        .groupBy(foodLogEntry.foodId)
        .as("recent");
      rows = await db
        .select(foodColumns)
        .from(food)
        .innerJoin(recent, eq(recent.foodId, food.id))
        .where(visibleTo(userId))
        .orderBy(desc(recent.last))
        .limit(limit);
    }
    return c.json(await withServings(db, userId, rows), 200);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await one(c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(food)
        .values({ ...values(body), id: body.id, ownerId: userId })
        .onConflictDoNothing()
        .returning({ id: food.id });
      if (!row) throw new ApiError(409, "id_conflict");
      await replaceServings(tx, userId, row.id, servingsOf(body));
      return row.id;
    });
    return c.json((await one(userId, id))!, 201);
  })
  // Replace a custom food, servings included. A recipe changes through /recipes.
  .put("/:id", zValidator("param", idParam), zValidator("json", foodBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(food)
        .set(values(body))
        .where(and(ownedBy(userId, id), isNull(food.recipeServings)))
        .returning({ id: food.id });
      if (!row) throw new ApiError(404, "not_found");
      await replaceServings(tx, userId, id, servingsOf(body));
    });
    return c.json((await one(userId, id))!, 200);
  })
  // Delete a custom food. Entries already logged keep their copy.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(food)
      .set({ deletedAt: new Date() })
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning({ id: food.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  // Add a serving of your own to any food.
  .post("/:id/servings", zValidator("param", idParam), zValidator("json", servingBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const [visible] = await db.select({ id: food.id, massUnknown: food.massUnknown }).from(food).where(and(eq(food.id, id), visibleTo(userId)));
    if (!visible) return c.json({ error: "not_found" }, 404);
    // Its one serving is a stand-in weight; a serving by weight wouldn't mean anything beside it.
    if (visible.massUnknown) return c.json({ error: "mass_unknown" }, 409);
    const [row] = await db
      .insert(foodServing)
      .values({ ...c.req.valid("json"), foodId: id, ownerId: userId, position: 1000 })
      .returning({ id: foodServing.id, name: foodServing.name, massKg: foodServing.massKg });
    return c.json({ ...row!, custom: true }, 201);
  })
  .delete("/:id/servings/:servingId", zValidator("param", servingParam), async (c) => {
    const { id, servingId } = c.req.valid("param");
    const [row] = await db
      .update(foodServing)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(foodServing.id, servingId),
          eq(foodServing.foodId, id),
          eq(foodServing.ownerId, c.get("user").id),
          isNull(foodServing.deletedAt),
        ),
      )
      .returning({ id: foodServing.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const foodInput = { create: createBody, content: foodBody, search: searchQuery, serving: servingBody };
