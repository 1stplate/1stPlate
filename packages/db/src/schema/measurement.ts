import {
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/**
 * Generic time-series observation: body weight, steps, sleep, resting heart
 * rate, HRV, mood, stress... New kinds of data are new `metric` values, not
 * new tables. Metric names and their canonical units are listed in
 * docs/data-model.md.
 */
export const measurement = pgTable(
  "measurement",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** e.g. "body_mass", "steps", "sleep_duration", "mood". */
    metric: text().notNull(),
    value: numeric({ mode: "number" }).notNull(),
    /** Canonical SI unit for the metric, e.g. "kg", "count", "s". */
    unit: text().notNull(),
    recordedAt: timestamp({ withTimezone: true }).notNull(),
    /** Set for interval samples (sleep, a step-count window); null for point samples. */
    endedAt: timestamp({ withTimezone: true }),
    /** "manual", "healthkit", "health_connect", "import:<name>", ... */
    source: text().notNull().default("manual"),
    /** The source's own id for the sample; makes re-syncs idempotent. */
    sourceId: text(),
    metadata: jsonb().$type<Record<string, unknown>>(),
    ...syncColumns,
  },
  (t) => [
    index().on(t.userId, t.metric, t.recordedAt),
    uniqueIndex().on(t.userId, t.source, t.sourceId),
  ],
);
