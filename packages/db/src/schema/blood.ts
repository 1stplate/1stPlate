import { date, index, numeric, pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/**
 * One blood test: when it was drawn and where. Its results are `measurement`
 * rows with a `blood:` metric whose metadata names this draw (see
 * apps/web/src/lib/blood.ts and docs/data-model.md).
 */
export const bloodDraw = pgTable(
  "blood_draw",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The day the blood was drawn. */
    day: date({ mode: "string" }).notNull(),
    lab: text(),
    notes: text(),
    /** "manual", later "scan". */
    source: text().notNull().default("manual"),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.day)],
);

/** A marker the user added that isn't built in. Its results use the metric `blood:custom:<id>`. */
export const biomarker = pgTable(
  "biomarker",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    /** Free text, e.g. "mg/dL". Values are stored as entered. */
    unit: text().notNull(),
    /** The normal range, in `unit`. Either end may be open. */
    low: numeric({ mode: "number" }),
    high: numeric({ mode: "number" }),
    ...syncColumns,
  },
  (t) => [index().on(t.userId)],
);
