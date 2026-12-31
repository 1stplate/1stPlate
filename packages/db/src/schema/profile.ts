import { boolean, date, integer, numeric, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

export const unitSystem = pgEnum("unit_system", ["metric", "imperial"]);
/** Unit for weighing food, whatever the unit system. */
export const foodUnit = pgEnum("food_unit", ["g", "oz"]);
/** Colour finish for the UI. Light or dark follows the device; this picks the palette. */
export const theme = pgEnum("theme", ["steel", "graphite", "patina", "notebook", "glass"]);
/** What sits behind the Glass finish. */
export const glassScene = pgEnum("glass_scene", ["lake", "blossom", "lavender"]);
/** Used only for energy-expenditure estimates. */
export const sex = pgEnum("sex", ["female", "male"]);

/** Per-user preferences. Data is always stored in SI units; this drives display only. */
export const profile = pgTable("profile", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  unitSystem: unitSystem().notNull().default("metric"),
  foodUnit: foodUnit().notNull().default("g"),
  /** IANA zone, e.g. "Australia/Perth". Decides which calendar day a record belongs to. */
  timezone: text().notNull().default("UTC"),
  theme: theme().notNull().default("steel"),
  glassScene: glassScene().notNull().default("lake"),
  /** Whether collapsible sections, like dashboard routines, start open or closed. */
  sectionsOpen: boolean().notNull().default(true),
  /** Metres. Body weight is a time series, so it lives in `measurement` as `body_mass`. */
  heightM: numeric({ mode: "number" }),
  birthDate: date({ mode: "string" }),
  sex: sex(),
  /** Weekday of the weekly check-in, 0 = Monday. Sunday by default. */
  checkInDay: integer().notNull().default(6),
  /** Dashboard widgets the user turned off. New widgets show until turned off, unless a migration hides them. */
  dashboardHidden: text().array().notNull().default(["mood", "stress", "calendar"]),
  /** Whether the user agreed to send food photos to a vision model (label and meal scans). */
  aiPhotos: boolean().notNull().default(false),
  /** Whether the user turned on the in-app AI coach, which sends their data to a model. */
  coachEnabled: boolean().notNull().default(false),
  /** Ticking a set of the last exercise in a superset ticks the same set of the others. */
  supersetTickAll: boolean().notNull().default(false),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});
