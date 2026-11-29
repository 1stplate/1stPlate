import { numeric, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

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
