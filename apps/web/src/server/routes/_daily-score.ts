import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, gte, isNull, like, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, DAY_KEY, dayKey, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { timeZoneOf, type Tx } from "./_shared";

const { measurement } = schema;

/** A real calendar day: "2026-02-30" matches the pattern but isn't one. */
export const day = z
  .string()
  .regex(DAY_KEY)
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
  }, "invalid date");

const rangeQuery = z
  .object({ from: day, to: day })
  .refine((q) => q.from <= q.to && q.to <= addDays(q.from, 366), { message: "bad range" });
const dayParam = z.object({ day });

/**
 * A daily check-in such as mood or stress: a `metric` measurement whose
 * `sourceId` is "<prefix><YYYY-MM-DD>", so checking in again the same day
 * replaces it. Each metric needs its own prefix: `sourceId` is unique per user.
 */
export function dailyScore({ metric, prefix, min, max }: { metric: string; prefix: string; min: number; max: number }) {
  const checkIn = z.object({
    score: z.number().int().min(min).max(max),
    note: z.string().trim().max(500).nullable().optional(),
  });

  const owned = (userId: string, d: string) =>
    and(
      eq(measurement.userId, userId),
      eq(measurement.metric, metric),
      eq(measurement.source, "manual"),
      eq(measurement.sourceId, `${prefix}${d}`),
    );

  /** Record a day's score. Leaves an existing note alone when `note` is undefined. */
  async function write(tx: Tx | typeof db, userId: string, d: string, score: number, timeZone: string, note?: string | null) {
    // Today's check-in is stamped now; a past day's at its midday.
    const recordedAt = d === dayKey(new Date(), timeZone) ? new Date() : zonedInstant(d, "12:00", timeZone);
    const metadata = note ? { note } : null;
    await tx
      .insert(measurement)
      .values({ userId, metric, value: score, unit: "score", recordedAt, source: "manual", sourceId: `${prefix}${d}`, metadata })
      .onConflictDoUpdate({
        target: [measurement.userId, measurement.source, measurement.sourceId],
        set: { value: score, recordedAt, deletedAt: null, updatedAt: new Date(), ...(note === undefined ? {} : { metadata }) },
      });
  }

  async function clear(tx: Tx | typeof db, userId: string, d: string) {
    await tx.update(measurement).set({ deletedAt: new Date() }).where(and(owned(userId, d), isNull(measurement.deletedAt)));
  }

  /** A day's score, or undefined with no check-in. */
  async function on(userId: string, d: string) {
    const [row] = await db
      .select({ value: measurement.value })
      .from(measurement)
      .where(and(owned(userId, d), isNull(measurement.deletedAt)));
    return row?.value;
  }

  const routes = new Hono<AuthEnv>()
    .use(requireUser)
    // Oldest first.
    .get("/", zValidator("query", rangeQuery), async (c) => {
      const { from, to } = c.req.valid("query");
      const rows = await db
        .select({ sourceId: measurement.sourceId, value: measurement.value, metadata: measurement.metadata })
        .from(measurement)
        .where(
          and(
            eq(measurement.userId, c.get("user").id),
            eq(measurement.metric, metric),
            like(measurement.sourceId, `${prefix}%`),
            gte(measurement.sourceId, `${prefix}${from}`),
            lte(measurement.sourceId, `${prefix}${to}`),
            isNull(measurement.deletedAt),
          ),
        )
        .orderBy(asc(measurement.sourceId));
      return c.json(
        rows.map((r) => ({
          day: r.sourceId!.slice(prefix.length),
          score: r.value,
          note: typeof r.metadata?.note === "string" ? r.metadata.note : null,
        })),
        200,
      );
    })
    .put("/:day", zValidator("param", dayParam), zValidator("json", checkIn), async (c) => {
      const userId = c.get("user").id;
      const { day: d } = c.req.valid("param");
      const { score, note } = c.req.valid("json");
      const timeZone = await timeZoneOf(userId);
      if (d > dayKey(new Date(), timeZone)) return c.json({ error: "future_day" }, 400);
      await write(db, userId, d, score, timeZone, note ?? null);
      return c.json({ day: d, score, note: note || null }, 200);
    })
    .delete("/:day", zValidator("param", dayParam), async (c) => {
      await clear(db, c.get("user").id, c.req.valid("param").day);
      return c.body(null, 204);
    });

  return { write, clear, on, routes, input: { day, checkIn } };
}
