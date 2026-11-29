import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, eq, gte, isNull, like, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, DAY_KEY, dayKey, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { timeZoneOf } from "./_shared";

const { measurement } = schema;

/**
 * Daily mood check-ins. Each is a `mood` measurement whose `sourceId` is
 * "day:<YYYY-MM-DD>", so checking in again the same day replaces it.
 */
const PREFIX = "day:";

/** A real calendar day: "2026-02-30" matches the pattern but isn't one. */
const day = z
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
const checkInBody = z.object({
  score: z.number().int().min(-2).max(2),
  note: z.string().trim().max(500).nullable().optional(),
});

const owned = (userId: string, day: string) =>
  and(
    eq(measurement.userId, userId),
    eq(measurement.metric, "mood"),
    eq(measurement.source, "manual"),
    eq(measurement.sourceId, `${PREFIX}${day}`),
  );

export const moodRoutes = new Hono<AuthEnv>()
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
          eq(measurement.metric, "mood"),
          like(measurement.sourceId, `${PREFIX}%`),
          gte(measurement.sourceId, `${PREFIX}${from}`),
          lte(measurement.sourceId, `${PREFIX}${to}`),
          isNull(measurement.deletedAt),
        ),
      )
      .orderBy(asc(measurement.sourceId));
    return c.json(
      rows.map((r) => ({
        day: r.sourceId!.slice(PREFIX.length),
        score: r.value,
        note: typeof r.metadata?.note === "string" ? r.metadata.note : null,
      })),
      200,
    );
  })
  .put("/:day", zValidator("param", dayParam), zValidator("json", checkInBody), async (c) => {
    const userId = c.get("user").id;
    const { day } = c.req.valid("param");
    const { score, note } = c.req.valid("json");
    const timeZone = await timeZoneOf(userId);
    const today = dayKey(new Date(), timeZone);
    if (day > today) return c.json({ error: "future_day" }, 400);
    // Today's check-in is stamped now; a past day's at its midday.
    const recordedAt = day === today ? new Date() : zonedInstant(day, "12:00", timeZone);
    const metadata = note ? { note } : null;
    await db
      .insert(measurement)
      .values({
        userId,
        metric: "mood",
        value: score,
        unit: "score",
        recordedAt,
        source: "manual",
        sourceId: `${PREFIX}${day}`,
        metadata,
      })
      .onConflictDoUpdate({
        target: [measurement.userId, measurement.source, measurement.sourceId],
        set: { value: score, metadata, recordedAt, deletedAt: null, updatedAt: new Date() },
      });
    return c.json({ day, score, note: note || null }, 200);
  })
  .delete("/:day", zValidator("param", dayParam), async (c) => {
    await db
      .update(measurement)
      .set({ deletedAt: new Date() })
      .where(and(owned(c.get("user").id, c.req.valid("param").day), isNull(measurement.deletedAt)));
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const moodInput = { day, checkIn: checkInBody };
