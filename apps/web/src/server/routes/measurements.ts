import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, desc, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { BLOOD_PREFIX } from "@/lib/blood";
import { GOAL_METRICS, inRange, METRIC_NAMES, METRICS, type Metric } from "@/lib/metrics";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";

const { measurement } = schema;

const listQuery = z.object({
  /** A metric, or a blood marker ("blood:ldl"). */
  metric: z.union([z.enum(METRIC_NAMES), z.string().startsWith(BLOOD_PREFIX).max(120)]),
  limit: z.coerce.number().int().min(1).max(500).default(30),
  /** Optional window: from (inclusive) to (exclusive). */
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

const idParam = z.object({ id: z.uuid() });

const createBody = z
  .object({
    /** Clients may supply the id so entries can be made offline. */
    id: z.uuid().optional(),
    metric: z.enum(METRIC_NAMES),
    value: z.number(),
    recordedAt: z.iso.datetime({ offset: true }).optional(),
  })
  // Mood and stress are one a day, so they go through /mood and /stress.
  .refine((b) => b.metric !== "mood" && b.metric !== "stress", { message: "use /mood or /stress", path: ["metric"] })
  .refine((b) => inRange(b.metric, b.value), {
    message: "value out of range",
    path: ["value"],
  });

const columns = {
  id: measurement.id,
  metric: measurement.metric,
  value: measurement.value,
  unit: measurement.unit,
  recordedAt: measurement.recordedAt,
  source: measurement.source,
};

/** The latest value of each metric with anything logged, and the one before. */
export async function latestMeasurements(userId: string, metrics: readonly Metric[]) {
  const ranked = db.$with("ranked").as(
    db
      .select({ ...columns, n: sql<number>`row_number() over (partition by ${measurement.metric} order by ${measurement.recordedAt} desc)`.as("n") })
      .from(measurement)
      .where(and(eq(measurement.userId, userId), inArray(measurement.metric, [...metrics]), isNull(measurement.deletedAt))),
  );
  const rows = await db.with(ranked).select().from(ranked).where(lte(ranked.n, 2)).orderBy(ranked.metric, ranked.n);
  return rows
    .filter((r) => Number(r.n) === 1)
    .map((r) => {
      const before = rows.find((p) => p.metric === r.metric && Number(p.n) === 2);
      return {
        metric: r.metric as Metric,
        value: r.value,
        recordedAt: r.recordedAt,
        previous: before ? { value: before.value, recordedAt: before.recordedAt } : null,
      };
    });
}

export const measurementRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Newest first.
  .get("/", zValidator("query", listQuery), async (c) => {
    const { metric, limit, from, to } = c.req.valid("query");
    const rows = await db
      .select(columns)
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, c.get("user").id),
          eq(measurement.metric, metric),
          isNull(measurement.deletedAt),
          from ? gte(measurement.recordedAt, new Date(from)) : undefined,
          to ? lt(measurement.recordedAt, new Date(to)) : undefined,
        ),
      )
      .orderBy(desc(measurement.recordedAt))
      .limit(limit);
    return c.json(rows, 200);
  })
  // Body, size and heart metrics with anything logged: the latest value and the one before.
  .get("/latest", async (c) => c.json(await latestMeasurements(c.get("user").id, GOAL_METRICS), 200))
  .post("/", zValidator("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const [row] = await db
      .insert(measurement)
      .values({
        ...(body.id && { id: body.id }),
        userId: c.get("user").id,
        metric: body.metric,
        value: body.value,
        unit: METRICS[body.metric].unit,
        recordedAt: body.recordedAt ? new Date(body.recordedAt) : new Date(),
        source: "manual",
      })
      .onConflictDoNothing()
      .returning(columns);
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json(row, 201);
  })
  // Soft delete, e.g. to undo a drink logged by mistake.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(measurement)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(measurement.id, c.req.valid("param").id),
          eq(measurement.userId, c.get("user").id),
          isNull(measurement.deletedAt),
        ),
      )
      .returning({ id: measurement.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const measurementInput = { create: createBody, list: listQuery };
