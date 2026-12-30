import { sql } from "drizzle-orm";
import { boolean, date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/**
 * Food library. `ownerId` null = built-in food shared by everyone (seeded
 * from USDA and Open Food Facts); otherwise a user's custom food. Nutrients
 * are per 100 g of food: energy in kcal, everything else in kg.
 *
 * A recipe is a custom food with `recipeServings` set and its ingredients in
 * `recipe_ingredient`. Its nutrients are worked out from the ingredients when
 * it is saved, so it logs like any other food.
 */
export const food = pgTable(
  "food",
  {
    id: id(),
    ownerId: text().references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    brand: text(),
    /** Other names it is known by, from merged duplicates. Searched, not shown. */
    aliases: text().array().notNull().default([]),
    /** 13-digit GTINs (UPC codes padded with zeros). */
    barcodes: text().array().notNull().default([]),
    energyKcal: numeric({ mode: "number" }).notNull(),
    proteinKg: numeric({ mode: "number" }).notNull(),
    carbsKg: numeric({ mode: "number" }).notNull(),
    fatKg: numeric({ mode: "number" }).notNull(),
    fiberKg: numeric({ mode: "number" }),
    sugarKg: numeric({ mode: "number" }),
    saturatedFatKg: numeric({ mode: "number" }),
    sodiumKg: numeric({ mode: "number" }),
    /** Popularity of built-in foods, 1 = most popular. Null for custom foods. */
    rank: integer(),
    /** Lowercase name, brand and aliases, for trigram search. Set by the API and the seed. */
    search: text().notNull(),
    /** Provenance of built-in rows, e.g. "usda-fndds", plus that dataset's id. */
    source: text(),
    sourceId: text(),
    /** How many servings a recipe makes. Null: not a recipe. */
    recipeServings: integer(),
    /** A recipe's weight once cooked. Null: the ingredients' total weight. */
    recipeMassKg: numeric({ mode: "number" }),
    /** How to make a recipe, one step each, in order. */
    recipeSteps: text().array().notNull().default([]),
    /** Where a recipe came from: a link, a cookbook, a person. */
    recipeSource: text(),
    /** How well a recipe freezes, 1 (badly) to 5 (very well). Null: not rated. */
    recipeFreezerRating: integer(),
    /** Where the user put a recipe in their list. Null: not placed, so after the rest, by name. */
    recipePosition: integer(),
    /**
     * The serving's weight isn't known (a label with no grams or ml). The one
     * serving stands in as 100 g, so the per-100 g values are per serving, and
     * the food is logged by servings only.
     */
    massUnknown: boolean().notNull().default(false),
    ...syncColumns,
  },
  (t) => [
    index().on(t.ownerId),
    uniqueIndex().on(t.source, t.sourceId),
    index("food_search_trgm").using("gin", sql`${t.search} gin_trgm_ops`),
    index("food_barcodes").using("gin", t.barcodes),
  ],
);

/** A named amount of a food, like "1 cup". `ownerId` null = came with the food; otherwise a user added it. */
export const foodServing = pgTable(
  "food_serving",
  {
    id: id(),
    foodId: uuid()
      .notNull()
      .references(() => food.id, { onDelete: "cascade" }),
    ownerId: text().references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    massKg: numeric({ mode: "number" }).notNull(),
    position: integer().notNull().default(0),
    ...syncColumns,
  },
  (t) => [index().on(t.foodId)],
);

/** One ingredient of a recipe (a `food` with `recipeServings`), in order. */
export const recipeIngredient = pgTable(
  "recipe_ingredient",
  {
    id: id(),
    recipeId: uuid()
      .notNull()
      .references(() => food.id, { onDelete: "cascade" }),
    foodId: uuid()
      .notNull()
      .references(() => food.id),
    /** How much, as a count of `servingName`, or by mass alone when that is null. */
    servingName: text(),
    quantity: numeric({ mode: "number" }),
    massKg: numeric({ mode: "number" }).notNull(),
    position: integer().notNull(),
    ...syncColumns,
  },
  (t) => [index().on(t.recipeId)],
);

/** A meal the user logs food under. Each user starts with breakfast, lunch, dinner and snacks. */
export const meal = pgTable(
  "meal",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull().default(0),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);

/**
 * Food eaten. Name and nutrients are copied in when it is logged, so editing
 * the food later leaves history alone. `foodId` null = a quick add: just a
 * name and calories, macros optional. Nutrients here are totals, not per 100 g.
 */
export const foodLogEntry = pgTable(
  "food_log_entry",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mealId: uuid()
      .notNull()
      .references(() => meal.id, { onDelete: "cascade" }),
    /** The calendar day in the user's time zone. */
    day: date({ mode: "string" }).notNull(),
    loggedAt: timestamp({ withTimezone: true }).notNull(),
    foodId: uuid().references(() => food.id, { onDelete: "set null" }),
    name: text().notNull(),
    brand: text(),
    /** How much, as a count of `servingName`, or by mass alone when that is null. */
    servingName: text(),
    quantity: numeric({ mode: "number" }),
    massKg: numeric({ mode: "number" }),
    energyKcal: numeric({ mode: "number" }).notNull(),
    proteinKg: numeric({ mode: "number" }),
    carbsKg: numeric({ mode: "number" }),
    fatKg: numeric({ mode: "number" }),
    fiberKg: numeric({ mode: "number" }),
    sugarKg: numeric({ mode: "number" }),
    saturatedFatKg: numeric({ mode: "number" }),
    sodiumKg: numeric({ mode: "number" }),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.day), index().on(t.userId, t.foodId)],
);

/** The text a food is searched by: name, brand and aliases, lowercase. */
export const foodSearchText = (f: { name: string; brand?: string | null; aliases?: string[] }) =>
  [f.name, f.brand, ...(f.aliases ?? [])].filter(Boolean).join(" ").toLowerCase();
