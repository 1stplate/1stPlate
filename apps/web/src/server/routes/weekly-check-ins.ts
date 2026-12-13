import { schema } from "@1stplate/db";
import { and, asc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  LIFE_AREA_NAMES,
  LIFE_AREAS,
  LIFE_SCORE_MAX,
  LIFE_SCORE_MIN,
  type LifeArea,
  areaScore,
  lifeMetric,
  partsOf,
} from "@/lib/life-areas";
import { addDays, dayKey, zonedInstant } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { day } from "./_daily-score";
import { timeZoneOf } from "./_shared";
import { validate as zValidator } from "./_validate";

const { measurement } = schema;

/*
 * A weekly check-in is one `measurement` row per score given, metric
 * "life_<area>" or "life_<area>_<part>", keyed "life:<day>:<metric>". An
 * area scored through its sub-areas has no row of its own: its score is the
 * average, computed when read.
 */
const PREFIX = "life:";
const METRICS = LIFE_AREA_NAMES.flatMap((a) => [lifeMetric(a), ...partsOf(a).map((p) => lifeMetric(a, p))]);

const score = z.number().int().min(LIFE_SCORE_MIN).max(LIFE_SCORE_MAX);
const areaInput = (area: LifeArea) =>
  z
    .object({
      score: score.optional(),
      parts: z.object(Object.fromEntries(partsOf(area).map((p) => [p, score.optional()]))).strict().optional(),
    })
    .strict()
    .refine((a) => (a.score === undefined) !== (Object.keys(a.parts ?? {}).length === 0), {
      message: "give a score or sub-area scores, not both",
    });

const checkIn = z
  .object({
    health: areaInput("health").optional(),
    finance: areaInput("finance").optional(),
    connection: areaInput("connection").optional(),
    pursuit: areaInput("pursuit").optional(),
  })
  .strict()
  .refine((b) => Object.values(b).some(Boolean), { message: "score at least one area" });

const rangeQuery = z
  .object({ from: day, to: day })
  .refine((q) => q.from <= q.to && q.to <= addDays(q.from, 366), { message: "bad range" });
const dayParam = z.object({ day });

type Area = { score: number | null; parts: Record<string, number> | null };

/** Rows of one or more days, as check-ins oldest first. */
function toCheckIns(rows: { sourceId: string | null; metric: string; value: number }[]) {
  const byDay = new Map<string, Record<string, number>>();
  for (const r of rows) {
    const d = r.sourceId!.slice(PREFIX.length, PREFIX.length + 10);
    byDay.set(d, { ...byDay.get(d), [r.metric]: r.value });
  }
  return [...byDay].map(([d, values]) => ({
    day: d,
    areas: Object.fromEntries(
      LIFE_AREA_NAMES.map((a) => {
        const parts = Object.fromEntries(
          partsOf(a)
            .filter((p) => values[lifeMetric(a, p)] !== undefined)
            .map((p) => [p, values[lifeMetric(a, p)]]),
        );
        const given = { score: values[lifeMetric(a)] ?? null, parts: Object.keys(parts).length ? parts : null };
        const area: Area | null = given.score === null && !given.parts ? null : { ...given, score: areaScore(given) };
        return [a, area];
      }),
    ) as Record<LifeArea, Area | null>,
  }));
}

const ofDays = (userId: string, from: string, to: string) =>
  and(
    eq(measurement.userId, userId),
    eq(measurement.source, "manual"),
    inArray(measurement.metric, METRICS),
    like(measurement.sourceId, `${PREFIX}%`),
    // The key's day; "C" so punctuation isn't skipped by the locale's collation.
    sql`substr(${measurement.sourceId}, ${PREFIX.length + 1}, 10) collate "C" between ${from} and ${to}`,
    isNull(measurement.deletedAt),
  );

async function read(userId: string, from: string, to: string) {
  const rows = await db
    .select({ sourceId: measurement.sourceId, metric: measurement.metric, value: measurement.value })
    .from(measurement)
    .where(ofDays(userId, from, to))
    .orderBy(asc(measurement.sourceId));
  return toCheckIns(rows);
}

/** Weekly check-ins: Health, Finance, Connection and Pursuit, scored 1 to 10. */
export const weeklyCheckInRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Oldest first.
  .get("/", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    return c.json(await read(c.get("user").id, from, to), 200);
  })
  // Replaces the day's check-in with the scores given.
  .put("/:day", zValidator("param", dayParam), zValidator("json", checkIn), async (c) => {
    const userId = c.get("user").id;
    const { day: d } = c.req.valid("param");
    const body = c.req.valid("json");
    const timeZone = await timeZoneOf(userId);
    if (d > dayKey(new Date(), timeZone)) return c.json({ error: "future_day" }, 400);
    const recordedAt = d === dayKey(new Date(), timeZone) ? new Date() : zonedInstant(d, "12:00", timeZone);
    const values: { metric: string; value: number }[] = [];
    for (const a of LIFE_AREA_NAMES) {
      const given = body[a];
      if (!given) continue;
      if (given.score !== undefined) values.push({ metric: lifeMetric(a), value: given.score });
      for (const [p, v] of Object.entries(given.parts ?? {})) if (v !== undefined) values.push({ metric: lifeMetric(a, p), value: v });
    }
    await db.transaction(async (tx) => {
      await tx.update(measurement).set({ deletedAt: new Date() }).where(ofDays(userId, d, d));
      for (const v of values) {
        await tx
          .insert(measurement)
          .values({ userId, ...v, unit: "score", recordedAt, source: "manual", sourceId: `${PREFIX}${d}:${v.metric}` })
          .onConflictDoUpdate({
            target: [measurement.userId, measurement.source, measurement.sourceId],
            set: { value: v.value, recordedAt, deletedAt: null, updatedAt: new Date() },
          });
      }
    });
    const [saved] = await read(userId, d, d);
    return c.json(saved, 200);
  })
  .delete("/:day", zValidator("param", dayParam), async (c) => {
    const { day: d } = c.req.valid("param");
    await db.update(measurement).set({ deletedAt: new Date() }).where(ofDays(c.get("user").id, d, d));
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const weeklyCheckInInput = { day, checkIn };
/** For descriptions: "Health (Body, Mind, Soul), ...". */
export const LIFE_AREAS_TEXT = LIFE_AREA_NAMES.map(
  (a) => `${a} (${Object.keys(LIFE_AREAS[a].parts).join(", ")})`,
).join(", ");
