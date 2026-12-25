import { schema } from "@1stplate/db";
import { and, desc, eq, inArray, isNotNull, isNull, like, lt, sql } from "drizzle-orm";
import { sendNotification, WebPushError } from "web-push";
import { checkInDue } from "@/lib/life-areas";
import { addDays, dayKey, weekdayOf, zonedInstant } from "@/lib/schedule";
import { db } from "./db";

const { checkInReminder, measurement, notificationSetting, profile, pushSubscription, routine, routineCheck, routineItem, routineReminder, user } = schema;

/**
 * Push notifications through the browser Push API. Off unless the server has
 * a VAPID key pair (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`); make one with
 * `npx web-push generate-vapid-keys`.
 */
function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  // Push services want a way to reach whoever runs the server.
  const site = process.env.BETTER_AUTH_URL?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || (site?.startsWith("https://") ? site : "mailto:admin@localhost");
  return { subject, publicKey, privateKey };
}

/** The public key browsers subscribe with, or null when notifications are off. */
export const pushPublicKey = () => vapid()?.publicKey ?? null;

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/** Sends to every device the user turned notifications on for. Returns how many got it. */
export async function sendPush(userId: string, message: PushMessage, ttlSeconds = 3600) {
  const keys = vapid();
  if (!keys) return 0;
  const subs = await db.select().from(pushSubscription).where(eq(pushSubscription.userId, userId));
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
          vapidDetails: keys,
          TTL: ttlSeconds,
          timeout: 10_000,
        });
        sent++;
      } catch (e) {
        // Gone: the person turned notifications off or removed the app.
        if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) {
          console.info("push device gone, removed", e.statusCode);
          await db.delete(pushSubscription).where(eq(pushSubscription.id, s.id));
        } else {
          console.error("push failed", e instanceof WebPushError ? e.statusCode : e);
        }
      }
    }),
  );
  return sent;
}

/** Reminders more than this late are dropped rather than sent, e.g. after the server was down. */
const LATE_MS = 30 * 60_000;

const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** True when local `time` falls in quiet hours, which may run past midnight. */
export function inQuietHours(time: string, from: string | null, to: string | null) {
  if (!from || !to || from === to) return false;
  const t = minutesOf(time);
  const f = minutesOf(from);
  const e = minutesOf(to);
  return f < e ? t >= f && t < e : t >= f || t < e;
}

const clock = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

type Schedule = { days: number[]; time: string; timeZone: string; lead: number; quietFrom: string | null; quietTo: string | null };

/** The routine days whose reminder is due at `now`: past its send time, not too late, outside quiet hours. */
export function dueDays(r: Schedule, now: Date) {
  const today = dayKey(now, r.timeZone);
  // A reminder sent early can belong to tomorrow; one just missed can belong to yesterday.
  return [addDays(today, -1), today, addDays(today, 1)].filter((day) => {
    if (!r.days.includes(weekdayOf(day))) return false;
    const at = new Date(zonedInstant(day, r.time, r.timeZone).getTime() - r.lead * 60_000);
    const late = now.getTime() - at.getTime();
    return late >= 0 && late <= LATE_MS && !inQuietHours(clock(at, r.timeZone), r.quietFrom, r.quietTo);
  });
}

/** True when every item of the routine is ticked off for `day`. */
async function isDone(routineId: string, day: string) {
  const items = await db
    .select({ id: routineItem.id })
    .from(routineItem)
    .where(and(eq(routineItem.routineId, routineId), isNull(routineItem.deletedAt)));
  if (items.length === 0) return false;
  const checks = await db
    .select({ itemId: routineCheck.itemId })
    .from(routineCheck)
    .where(and(eq(routineCheck.routineId, routineId), eq(routineCheck.day, day), isNull(routineCheck.deletedAt)));
  const ticked = new Set(checks.map((c) => c.itemId));
  return items.every((i) => ticked.has(i.id));
}

/** Sends each routine reminder that has come due and isn't done yet, once. Safe to run as often as you like. */
export async function sendDueReminders(now = new Date()) {
  if (!vapid()) return;
  const rows = await db
    .select({
      id: routine.id,
      userId: routine.userId,
      name: routine.name,
      days: routine.scheduleDays,
      time: routine.scheduleTime,
      timeZone: profile.timezone,
      on: notificationSetting.routineReminders,
      lead: notificationSetting.leadMinutes,
      quietFrom: notificationSetting.quietFrom,
      quietTo: notificationSetting.quietTo,
    })
    .from(routine)
    .innerJoin(user, and(eq(user.id, routine.userId), isNull(user.deletionRequestedAt)))
    .leftJoin(profile, eq(profile.userId, routine.userId))
    .leftJoin(notificationSetting, eq(notificationSetting.userId, routine.userId))
    .where(
      and(
        isNull(routine.deletedAt),
        isNotNull(routine.scheduleTime),
        sql`cardinality(${routine.scheduleDays}) > 0`,
        inArray(routine.userId, db.selectDistinct({ userId: pushSubscription.userId }).from(pushSubscription)),
      ),
    );

  for (const r of rows) {
    if (r.on === false || !r.time) continue;
    const lead = r.lead ?? 0;
    const due = dueDays(
      { days: r.days, time: r.time, timeZone: r.timeZone ?? "UTC", lead, quietFrom: r.quietFrom ?? null, quietTo: r.quietTo ?? null },
      now,
    );
    for (const day of due) {
      // Already done, e.g. ticked off early: no need to remind.
      if (await isDone(r.id, day)) continue;
      // Claim it first, so two runs never both send it.
      const claimed = await db.insert(routineReminder).values({ routineId: r.id, day }).onConflictDoNothing().returning();
      if (claimed.length === 0) continue;
      await sendPush(
        r.userId,
        {
          title: r.name,
          body: lead === 0 ? "Time for your routine." : `Starts in ${lead} minutes.`,
          url: `/dashboard/routines/${r.id}/${day}`,
          tag: `routine-${r.id}`,
        },
        LATE_MS / 1000,
      );
    }
  }
}

/** Local time the weekly check-in reminder goes out. */
const CHECK_IN_TIME = "09:00";

/** The day of the user's latest weekly check-in, if any. */
async function latestCheckIn(userId: string) {
  const [row] = await db
    .select({ sourceId: measurement.sourceId })
    .from(measurement)
    .where(and(eq(measurement.userId, userId), eq(measurement.source, "manual"), like(measurement.sourceId, "life:%"), isNull(measurement.deletedAt)))
    .orderBy(desc(measurement.sourceId))
    .limit(1);
  return row?.sourceId?.slice(5, 15) ?? null;
}

/** Sends each weekly check-in reminder that has come due and isn't done yet, once. */
export async function sendDueCheckInReminders(now = new Date()) {
  if (!vapid()) return;
  const rows = await db
    .select({
      userId: pushSubscription.userId,
      checkInDay: profile.checkInDay,
      timeZone: profile.timezone,
      on: notificationSetting.checkInReminders,
      quietFrom: notificationSetting.quietFrom,
      quietTo: notificationSetting.quietTo,
    })
    .from(pushSubscription)
    .innerJoin(user, and(eq(user.id, pushSubscription.userId), isNull(user.deletionRequestedAt)))
    .innerJoin(profile, eq(profile.userId, pushSubscription.userId))
    .leftJoin(notificationSetting, eq(notificationSetting.userId, pushSubscription.userId))
    .groupBy(pushSubscription.userId, profile.userId, notificationSetting.userId);

  for (const r of rows) {
    if (r.on === false) continue;
    // Quiet hours over the usual time: send when they end.
    const time = r.quietTo && inQuietHours(CHECK_IN_TIME, r.quietFrom, r.quietTo) ? r.quietTo : CHECK_IN_TIME;
    const due = dueDays(
      { days: [r.checkInDay], time, timeZone: r.timeZone, lead: 0, quietFrom: r.quietFrom ?? null, quietTo: r.quietTo ?? null },
      now,
    );
    for (const day of due) {
      if (!checkInDue(day, r.checkInDay, await latestCheckIn(r.userId)).due) continue;
      const claimed = await db.insert(checkInReminder).values({ userId: r.userId, day }).onConflictDoNothing().returning();
      if (claimed.length === 0) continue;
      await sendPush(
        r.userId,
        { title: "Weekly check-in", body: "How did this week go?", url: "/readiness/weekly", tag: "weekly-check-in" },
        LATE_MS / 1000,
      );
    }
  }
}

/** Checks for due reminders every minute while the server runs. */
export function startReminderSchedule() {
  if (!vapid()) return;
  const run = () => {
    void sendDueReminders().catch((e) => console.error("reminders failed", e));
    void sendDueCheckInReminders().catch((e) => console.error("check-in reminders failed", e));
  };
  const prune = () =>
    Promise.all([
      db.delete(routineReminder).where(lt(routineReminder.sentAt, new Date(Date.now() - 7 * 86_400_000))),
      db.delete(checkInReminder).where(lt(checkInReminder.sentAt, new Date(Date.now() - 7 * 86_400_000))),
    ]).catch((e) => console.error("reminder prune failed", e));
  setInterval(run, 60_000).unref();
  setInterval(prune, 86_400_000).unref();
  run();
  void prune();
}
