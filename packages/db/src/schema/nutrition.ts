import { date, index, integer, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/** `grams`: macros set in grams, calories follow. `split`: calories set, macros as shares of them. */
export const macroMode = pgEnum("macro_mode", ["grams", "split"]);

/**
 * Daily nutrition targets, one row per user. Only what the user entered is
 * stored: grams in `grams` mode, calories and shares in `split` mode. The
 * other side is derived (4 kcal per gram of protein or carbs, 9 of fat).
 */
export const nutritionTarget = pgTable("nutrition_target", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  mode: macroMode().notNull().default("grams"),
  /** `split` mode only. */
  energyKcal: numeric({ mode: "number" }),
  /** `grams` mode only, in kg. */
  proteinKg: numeric({ mode: "number" }),
  carbsKg: numeric({ mode: "number" }),
  fatKg: numeric({ mode: "number" }),
  /** `split` mode only, fractions of calories that add up to 1. */
  proteinShare: numeric({ mode: "number" }),
  carbsShare: numeric({ mode: "number" }),
  fatShare: numeric({ mode: "number" }),
  /** Litres a day. */
  waterL: numeric({ mode: "number" }),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const supplementKind = pgEnum("supplement_kind", ["supplement", "medication"]);

/** A supplement or medication the user takes. It is scheduled by adding it to a routine. */
export const supplement = pgTable(
  "supplement",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: supplementKind().notNull().default("supplement"),
    name: text().notNull(),
    /** Amount per serving, in `unit`. Both null when not given. */
    dose: numeric({ mode: "number" }),
    /** Free text: "mg", "g", "IU", "capsules". */
    unit: text(),
    notes: text(),
    position: integer().notNull().default(0),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);

/**
 * One serving taken. Dose and unit are copied from the supplement at the
 * time. `source` is "manual" or "routine"; a routine tick's `sourceId` is
 * "<routineId>:<itemId>:<day>", so ticking again revives the same row.
 */
export const supplementIntake = pgTable(
  "supplement_intake",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    supplementId: uuid()
      .notNull()
      .references(() => supplement.id, { onDelete: "cascade" }),
    takenAt: timestamp({ withTimezone: true }).notNull(),
    /** The calendar day in the user's time zone. */
    day: date({ mode: "string" }).notNull(),
    dose: numeric({ mode: "number" }),
    unit: text(),
    source: text().notNull().default("manual"),
    sourceId: text(),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.day), uniqueIndex().on(t.userId, t.source, t.sourceId)],
);
