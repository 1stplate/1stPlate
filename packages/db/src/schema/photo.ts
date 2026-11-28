import { index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { id, syncColumns } from "./_shared.ts";

/** Which way the person faces in a progress photo. */
export const photoPose = pgEnum("photo_pose", ["front", "side", "back", "other"]);

/**
 * `ready`: shown to its owner. `removed`: taken down by an admin; the owner
 * sees that it was removed, not the image. `quarantined`: matched a known
 * abuse hash or was quarantined by an admin; preserved, served to nobody, and
 * hidden from the owner (they must not learn of it).
 */
export const photoStatus = pgEnum("photo_status", ["ready", "removed", "quarantined"]);

/**
 * A progress photo. The image lives in object storage (or a folder on desktop
 * and self-hosted copies) under `storageKey`; the row is everything else.
 * Photos belong to a day, like a weigh-in, through `takenAt` and the user's
 * time zone, rather than to one measurement row.
 *
 * Cascades from `user`, so the purge and legal hold cover photos. The purge
 * also deletes the stored files (`apps/web/src/server/photos.ts`).
 */
export const progressPhoto = pgTable(
  "progress_photo",
  {
    id: id(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    takenAt: timestamp({ withTimezone: true }).notNull(),
    pose: photoPose().notNull().default("front"),
    note: text(),
    /**
     * Prefix of the stored files: `<key>.webp` (full size) and
     * `<key>.thumb.webp`. `<userId>/<random>`, never guessable.
     */
    storageKey: text().notNull().unique(),
    width: integer().notNull(),
    height: integer().notNull(),
    /** Size of the full-size file, bytes. */
    bytes: integer().notNull(),
    status: photoStatus().notNull().default("ready"),
    /** Why it was removed or quarantined, and by whom (plain text, to outlive their account). */
    statusReason: text(),
    statusById: text(),
    statusByEmail: text(),
    statusAt: timestamp({ withTimezone: true }),
    ...syncColumns,
  },
  (t) => [index().on(t.userId, t.takenAt), index().on(t.userId, t.createdAt)],
);
