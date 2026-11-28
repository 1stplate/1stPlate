import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { inRange, METRIC_NAMES, METRICS } from "@/lib/metrics";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";

const { measurement } = schema;

const listQuery = z.object({
  metric: z.enum(METRIC_NAMES),
  limit: z.coerce.number().int().min(1).max(500).default(30),
});

const createBody = z
  .object({
    /** Clients may supply the id so entries can be made offline. */
    id: z.uuid().optional(),
    metric: z.enum(METRIC_NAMES),
    value: z.number(),
    recordedAt: z.iso.datetime({ offset: true }).optional(),
  })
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

export const measurementRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Newest first.
  .get("/", zValidator("query", listQuery), async (c) => {
    const { metric, limit } = c.req.valid("query");
    const rows = await db
      .select(columns)
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, c.get("user").id),
          eq(measurement.metric, metric),
          isNull(measurement.deletedAt),
        ),
      )
      .orderBy(desc(measurement.recordedAt))
      .limit(limit);
    return c.json(rows, 200);
  })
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
      .returning(columns);
    return c.json(row, 201);
  });
