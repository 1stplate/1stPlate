import { index, integer, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id } from "./_shared.ts";
import { exercise, workoutSet } from "./training.ts";

export const liftReviewStatus = pgEnum("lift_review_status", ["pending", "approved", "rejected"]);

/**
 * Video evidence for an Elite lift, and an admin's verdict on it. Elite
 * levels show as unverified until one is approved. The video is deleted once
 * reviewed; the row keeps what was lifted and the verdict.
 *
 * Weight and reps are copied from the set, so editing or deleting the set
 * later doesn't change what was approved.
 */
export const liftReview = pgTable(
  "lift_review",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    exerciseId: uuid()
      .notNull()
      .references(() => exercise.id, { onDelete: "cascade" }),
    workoutSetId: uuid().references(() => workoutSet.id, { onDelete: "set null" }),
    weightKg: numeric({ precision: 7, scale: 3, mode: "number" }).notNull(),
    reps: integer().notNull(),
    /** Estimated one-rep max of the set, kg. */
    e1rmKg: numeric({ precision: 7, scale: 3, mode: "number" }).notNull(),
    status: liftReviewStatus().notNull().default("pending"),
    /** Stored video; null once reviewed and deleted. */
    videoKey: text().unique(),
    videoType: text(),
    videoBytes: integer(),
    /** The reviewer's note, shown to the owner. */
    note: text(),
    reviewedById: text(),
    reviewedByEmail: text(),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId, t.exerciseId), index().on(t.status, t.createdAt)],
);
