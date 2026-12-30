import { schema } from "@1stplate/db";
import { foodSearchText } from "@1stplate/db/schema";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { MAX_SOURCE_LENGTH } from "@/lib/recipe-source";
import { MAX_STEP_LENGTH, MAX_STEPS } from "@/lib/steps";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, type Tx } from "./_shared";
import { foodColumns, withServings } from "./foods";

const { food, foodServing, recipeIngredient } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);

const ingredientBody = z.object({
  foodId: z.uuid(),
  /** How much: a count of a named serving, or a mass alone when `servingName` is null. */
  servingName: text(60).nullable().default(null),
  quantity: z.number().positive().max(10_000).nullable().default(null),
  /** The amount in kg either way. */
  massKg: z.number().positive().max(50),
});

const recipeBody = z.object({
  name: text(140),
  /** How many servings it makes. */
  servings: z.int().min(1).max(100),
  /** Weight once cooked; null uses the ingredients' total weight. */
  cookedMassKg: z.number().positive().max(100).nullable().default(null),
  ingredients: z.array(ingredientBody).min(1).max(100),
  /** Left out: a new recipe has none, and an existing one keeps its own. */
  steps: z.array(text(MAX_STEP_LENGTH)).max(MAX_STEPS).optional().describe("How to make it, one step each, in order"),
  /** Left out: an existing recipe keeps its own. */
  source: text(MAX_SOURCE_LENGTH).nullable().optional().describe("Where it came from: a link, a cookbook, a person"),
  /** Left out: an existing recipe keeps its own. */
  freezerRating: z.int().min(1).max(5).nullable().optional().describe("How well it freezes for meal prep, 1 (badly) to 5 (very well)"),
});
const createBody = recipeBody.extend({ id: z.uuid().optional() });
const orderBody = z.object({ ids: z.array(z.uuid()).max(2000) });
const idParam = z.object({ id: z.uuid() });

/** The name of a recipe's own serving. */
export const RECIPE_SERVING = "serving";

/** Per 100 g. The last four are optional on a food. */
const nutrients = {
  energyKcal: food.energyKcal,
  proteinKg: food.proteinKg,
  carbsKg: food.carbsKg,
  fatKg: food.fatKg,
  fiberKg: food.fiberKg,
  sugarKg: food.sugarKg,
  saturatedFatKg: food.saturatedFatKg,
  sodiumKg: food.sodiumKg,
};
type Nutrients = { [K in keyof typeof nutrients]: (typeof food.$inferSelect)[K] };

const ownedRecipe = (userId: string, id: string) =>
  and(eq(food.id, id), eq(food.ownerId, userId), isNotNull(food.recipeServings), isNull(food.deletedAt));

/**
 * Per-100 g nutrients of a recipe from its ingredients. An optional nutrient
 * is left out (null) when any ingredient doesn't list it, rather than
 * undercounted. Ingredients may be built-in or the user's own foods, deleted
 * ones included, so a recipe still saves after one of its foods is deleted.
 */
async function nutrientsOf(tx: Tx, userId: string, body: z.infer<typeof recipeBody>, selfId?: string) {
  const ids = [...new Set(body.ingredients.map((i) => i.foodId))];
  if (selfId && ids.includes(selfId)) throw new ApiError(400, "recipe_in_itself");
  const rows = await tx
    .select({ id: food.id, ...nutrients })
    .from(food)
    .where(and(inArray(food.id, ids), or(isNull(food.ownerId), eq(food.ownerId, userId))));
  if (rows.length !== ids.length) throw new ApiError(400, "unknown_food");
  const byId = new Map(rows.map((r) => [r.id, r as Record<keyof Nutrients, number | null>]));

  const total = body.cookedMassKg ?? body.ingredients.reduce((n, i) => n + i.massKg, 0);
  const sum = (n: keyof Nutrients) => {
    let kg = 0;
    for (const i of body.ingredients) {
      const v = byId.get(i.foodId)![n];
      if (v === null) return null;
      kg += (v * i.massKg) / 0.1;
    }
    return (kg * 0.1) / total;
  };
  const per100g: Nutrients = {
    energyKcal: sum("energyKcal")!,
    proteinKg: sum("proteinKg")!,
    carbsKg: sum("carbsKg")!,
    fatKg: sum("fatKg")!,
    fiberKg: sum("fiberKg"),
    sugarKg: sum("sugarKg"),
    saturatedFatKg: sum("saturatedFatKg"),
    sodiumKg: sum("sodiumKg"),
  };
  return { per100g, total };
}

/** Write a recipe's food row fields, its one serving and its ingredients. */
async function write(tx: Tx, userId: string, id: string, body: z.infer<typeof recipeBody>) {
  const { per100g, total } = await nutrientsOf(tx, userId, body, id);
  await tx
    .update(food)
    .set({
      ...per100g,
      name: body.name,
      search: foodSearchText({ name: body.name }),
      recipeServings: body.servings,
      recipeMassKg: body.cookedMassKg,
      ...(body.steps && { recipeSteps: body.steps }),
      ...(body.source !== undefined && { recipeSource: body.source }),
      ...(body.freezerRating !== undefined && { recipeFreezerRating: body.freezerRating }),
    })
    .where(eq(food.id, id));
  await tx.delete(foodServing).where(eq(foodServing.foodId, id));
  await tx.insert(foodServing).values({ foodId: id, ownerId: userId, name: RECIPE_SERVING, massKg: total / body.servings, position: 0 });
  await tx.delete(recipeIngredient).where(eq(recipeIngredient.recipeId, id));
  await tx.insert(recipeIngredient).values(body.ingredients.map((i, position) => ({ ...i, recipeId: id, position })));
}

/** A recipe with its ingredients, each with the totals it adds. Undefined if not found. */
async function readRecipe(tx: Tx | typeof db, userId: string, id: string) {
  const [head] = await tx
    .select({
      id: food.id,
      name: food.name,
      servings: food.recipeServings,
      cookedMassKg: food.recipeMassKg,
      steps: food.recipeSteps,
      source: food.recipeSource,
      freezerRating: food.recipeFreezerRating,
      /** Its own serving, to log it by. */
      servingId: foodServing.id,
      ...nutrients,
      updatedAt: food.updatedAt,
    })
    .from(food)
    .innerJoin(foodServing, and(eq(foodServing.foodId, food.id), eq(foodServing.name, RECIPE_SERVING), isNull(foodServing.deletedAt)))
    .where(ownedRecipe(userId, id));
  if (!head) return undefined;
  const rows = await tx
    .select({
      id: recipeIngredient.id,
      foodId: recipeIngredient.foodId,
      servingName: recipeIngredient.servingName,
      quantity: recipeIngredient.quantity,
      massKg: recipeIngredient.massKg,
    })
    .from(recipeIngredient)
    .where(and(eq(recipeIngredient.recipeId, id), isNull(recipeIngredient.deletedAt)))
    .orderBy(asc(recipeIngredient.position));
  // Each ingredient's food as food search returns it, deleted ones included.
  const ids = [...new Set(rows.map((r) => r.foodId))];
  const foods = ids.length ? await withServings(tx, userId, await tx.select(foodColumns).from(food).where(inArray(food.id, ids))) : [];
  const byId = new Map(foods.map((f) => [f.id, f]));
  const ingredientMassKg = rows.reduce((n, r) => n + r.massKg, 0);
  const servings = head.servings!;
  return {
    ...head,
    servings,
    ingredientMassKg,
    servingMassKg: (head.cookedMassKg ?? ingredientMassKg) / servings,
    ingredients: rows.map(({ foodId, ...r }) => ({ ...r, food: byId.get(foodId)! })),
  };
}

export const recipeRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // The user's recipes, in their order and then by name, with what a serving holds.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const rows = await db
      .select({
        id: food.id,
        name: food.name,
        servings: food.recipeServings,
        energyKcal: food.energyKcal,
        proteinKg: food.proteinKg,
        carbsKg: food.carbsKg,
        fatKg: food.fatKg,
        servingMassKg: foodServing.massKg,
        freezerRating: food.recipeFreezerRating,
      })
      .from(food)
      .leftJoin(foodServing, and(eq(foodServing.foodId, food.id), eq(foodServing.name, RECIPE_SERVING), isNull(foodServing.deletedAt)))
      .where(and(eq(food.ownerId, userId), isNotNull(food.recipeServings), isNull(food.deletedAt)))
      .orderBy(asc(food.recipePosition), asc(food.name));
    return c.json(
      rows.map((r) => ({ ...r, servings: r.servings!, servingMassKg: r.servingMassKg ?? 0 })),
      200,
    );
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await readRecipe(db, c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const { id, ...body } = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(food)
        .values({
          ...(id && { id }),
          ownerId: userId,
          name: body.name,
          search: foodSearchText({ name: body.name }),
          energyKcal: 0,
          proteinKg: 0,
          carbsKg: 0,
          fatKg: 0,
          recipeServings: body.servings,
        })
        .onConflictDoNothing()
        .returning({ id: food.id });
      if (!created) throw new ApiError(409, "id_conflict");
      await write(tx, userId, created.id, body);
      return readRecipe(tx, userId, created.id);
    });
    return c.json(row!, 201);
  })
  // Set the order of the user's recipes. Ids not listed keep their place.
  .put("/order", zValidator("json", orderBody), async (c) => {
    const userId = c.get("user").id;
    const { ids } = c.req.valid("json");
    await db.transaction(async (tx) => {
      for (const [recipePosition, id] of ids.entries()) {
        await tx.update(food).set({ recipePosition }).where(ownedRecipe(userId, id));
      }
    });
    return c.body(null, 204);
  })
  // Replace a recipe: name, servings, cooked weight, ingredients, steps, source and freezer rating.
  .put("/:id", zValidator("param", idParam), zValidator("json", recipeBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const row = await db.transaction(async (tx) => {
      const [found] = await tx.select({ id: food.id }).from(food).where(ownedRecipe(userId, id));
      if (!found) return undefined;
      await write(tx, userId, id, c.req.valid("json"));
      return readRecipe(tx, userId, id);
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Delete a recipe. Entries already logged keep their copy.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(food)
      .set({ deletedAt: new Date() })
      .where(ownedRecipe(c.get("user").id, c.req.valid("param").id))
      .returning({ id: food.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const recipeInput = { create: createBody, content: recipeBody, order: orderBody };
