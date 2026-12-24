import { schema } from "@1stplate/db";
import { and, asc, eq, isNull, like, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, dayKey } from "@/lib/schedule";
import { asleepS, bedtimeShift, minutesAfterNoon, scoreSleep } from "@/lib/sleep";
import { ageFrom } from "@/lib/strength";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { day } from "./_daily-score";
import { validate as zValidator } from "./_validate";

const { measurement, profile } = schema;

/*
 * A night is one `sleep_duration` measurement: `value` is seconds asleep,
 * `recorded_at` to `ended_at` the time in bed, the rest in `metadata`. Nights
 * logged by hand are keyed "sleep:<day woken up>", so each day has one.
 */
const PREFIX = "sleep:";
const METRIC = "sleep_duration";
/** Nights before a night that set its usual bedtime. */
const USUAL_DAYS = 14;

const instant = z.iso.datetime({ offset: true });
const seconds = z.number().int().min(0).max(86_400).nullable().default(null);
const night = z
  .object({
    /** Went to bed and got up. */
    bedAt: instant,
    wakeAt: instant,
    /** Seconds awake in bed. */
    awakeS: seconds,
    /** How it felt, 1 (awful) to 5 (great). */
    quality: z.number().int().min(1).max(5).nullable().default(null),
    /** Seconds of deep and REM sleep, from a watch or ring. */
    deepS: seconds,
    remS: seconds,
    note: z.string().trim().max(500).nullable().default(null),
  })
  .refine((n) => Date.parse(n.wakeAt) > Date.parse(n.bedAt) && Date.parse(n.wakeAt) - Date.parse(n.bedAt) <= 86_400_000, {
    message: "wakeAt must be after bedAt, within a day",
    path: ["wakeAt"],
  })
  .refine((n) => (n.awakeS ?? 0) < (Date.parse(n.wakeAt) - Date.parse(n.bedAt)) / 1000, {
    message: "awake longer than in bed",
    path: ["awakeS"],
  })
  .refine((n) => (n.awakeS ?? 0) + (n.deepS ?? 0) + (n.remS ?? 0) <= (Date.parse(n.wakeAt) - Date.parse(n.bedAt)) / 1000, {
    message: "stages longer than the night",
    path: ["deepS"],
  });

const rangeQuery = z
  .object({ from: day, to: day })
  .refine((q) => q.from <= q.to && q.to <= addDays(q.from, 366), { message: "bad range" });
const dayParam = z.object({ day });

type Details = Partial<Pick<z.infer<typeof night>, "awakeS" | "quality" | "deepS" | "remS" | "note">>;

const clockIn = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

async function whoIs(userId: string) {
  const [row] = await db
    .select({ timezone: profile.timezone, birthDate: profile.birthDate })
    .from(profile)
    .where(eq(profile.userId, userId));
  return { timeZone: row?.timezone ?? "UTC", age: row?.birthDate ? ageFrom(row.birthDate) : null };
}

/** Nights woken from between two days, oldest first, scored. */
export async function readNights(userId: string, from: string, to: string) {
  const [{ timeZone, age }, rows] = await Promise.all([
    whoIs(userId),
    db
      .select()
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, userId),
          eq(measurement.metric, METRIC),
          like(measurement.sourceId, `${PREFIX}%`),
          sql`substr(${measurement.sourceId}, ${PREFIX.length + 1}, 10) collate "C" between ${addDays(from, -USUAL_DAYS)} and ${to}`,
          isNull(measurement.deletedAt),
        ),
      )
      .orderBy(asc(measurement.sourceId)),
  ]);
  const nights = rows.map((r) => ({
    row: r,
    day: r.sourceId!.slice(PREFIX.length),
    bedtime: minutesAfterNoon(clockIn(r.recordedAt, timeZone)),
  }));
  return nights
    .filter((n) => n.day >= from)
    .map(({ row, day: d, bedtime }) => {
      const m = (row.metadata ?? {}) as Details;
      const earlier = nights.filter((n) => n.day < d && n.day >= addDays(d, -USUAL_DAYS)).map((n) => n.bedtime);
      const input = {
        inBedS: Math.round((row.endedAt!.getTime() - row.recordedAt.getTime()) / 1000),
        awakeS: m.awakeS ?? null,
        quality: m.quality ?? null,
        deepS: m.deepS ?? null,
        remS: m.remS ?? null,
        bedtimeShiftMin: bedtimeShift(bedtime, earlier),
      };
      return {
        day: d,
        bedAt: row.recordedAt.toISOString(),
        wakeAt: row.endedAt!.toISOString(),
        asleepS: asleepS(input),
        ...input,
        note: m.note ?? null,
        source: row.source,
        ...scoreSleep(input, age),
      };
    });
}

/** Nights of sleep, each with a score from 0 to 100. */
export const sleepRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Oldest first.
  .get("/", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    return c.json(await readNights(c.get("user").id, from, to), 200);
  })
  // The day is the one the person woke up on. Replaces that day's night.
  .put("/:day", zValidator("param", dayParam), zValidator("json", night), async (c) => {
    const userId = c.get("user").id;
    const { day: d } = c.req.valid("param");
    const { bedAt, wakeAt, ...metadata } = c.req.valid("json");
    const { timeZone } = await whoIs(userId);
    const [recordedAt, endedAt] = [new Date(bedAt), new Date(wakeAt)];
    if (endedAt.getTime() > Date.now() + 5 * 60_000) return c.json({ error: "future_day" }, 400);
    if (dayKey(endedAt, timeZone) !== d) return c.json({ error: "wrong_day" }, 400);
    const inBedS = Math.round((endedAt.getTime() - recordedAt.getTime()) / 1000);
    const values = { value: asleepS({ inBedS, awakeS: metadata.awakeS }), recordedAt, endedAt, metadata };
    await db
      .insert(measurement)
      .values({ userId, metric: METRIC, unit: "s", source: "manual", sourceId: `${PREFIX}${d}`, ...values })
      .onConflictDoUpdate({
        target: [measurement.userId, measurement.source, measurement.sourceId],
        set: { ...values, deletedAt: null, updatedAt: new Date() },
      });
    const [saved] = await readNights(userId, d, d);
    return c.json(saved!, 200);
  })
  .delete("/:day", zValidator("param", dayParam), async (c) => {
    await db
      .update(measurement)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(measurement.userId, c.get("user").id),
          eq(measurement.source, "manual"),
          eq(measurement.sourceId, `${PREFIX}${c.req.valid("param").day}`),
          isNull(measurement.deletedAt),
        ),
      );
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const sleepInput = { day, night };
