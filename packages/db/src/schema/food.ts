import { sql } from "drizzle-orm";
import { date, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/**
 * Food library. `ownerId` null = built-in food shared by everyone (seeded
 * from USDA and Open Food Facts); otherwise a user's custom food. Nutrients
 * are per 100 g of food: energy in kcal, everything else in kg.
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
