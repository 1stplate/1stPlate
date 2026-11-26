import { timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Columns every syncable row carries. Clients may generate `id` themselves
 * (UUIDv7 recommended) so records can be created offline; `updatedAt` and
 * `deletedAt` (soft delete) are what a sync protocol needs to ship changes.
 */
export const id = () => uuid().primaryKey().defaultRandom();

export const syncColumns = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp({ withTimezone: true }),
};
