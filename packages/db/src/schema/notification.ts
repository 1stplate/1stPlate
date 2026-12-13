import { boolean, date, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";
import { routine } from "./training.ts";

const ts = () => timestamp({ withTimezone: true });

/** When and what to notify a user about. No row means the defaults. Not synced. */
export const notificationSetting = pgTable("notification_setting", {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Remind at the time of each scheduled routine that has one. */
  routineReminders: boolean().notNull().default(true),
  /** Send the reminder this many minutes before the routine's time. */
  leadMinutes: integer().notNull().default(0),
  /** Remind on the weekly check-in day until it's done. */
  checkInReminders: boolean().notNull().default(true),
  /** Local clock times ("22:00", "07:00"). Nothing is sent between them; both null means no quiet hours. */
  quietFrom: text(),
  quietTo: text(),
  updatedAt: ts()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/**
 * A browser or installed app that can receive push notifications, as the
 * browser's Push API hands it over. Removed when the push service says it is gone.
 */
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    /** "iPhone", "Chrome on Mac", … so people can tell their devices apart. */
    label: text().notNull(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);

/** A routine reminder already sent for one day, so each goes out once. Kept a week. */
export const routineReminder = pgTable(
  "routine_reminder",
  {
    routineId: uuid()
      .notNull()
      .references(() => routine.id, { onDelete: "cascade" }),
    day: date({ mode: "string" }).notNull(),
    sentAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.routineId, t.day] })],
);

/** A weekly check-in reminder already sent for one day, so each goes out once. Kept a week. */
export const checkInReminder = pgTable(
  "check_in_reminder",
  {
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date({ mode: "string" }).notNull(),
    sentAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
