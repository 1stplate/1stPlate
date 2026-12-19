import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, desc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  BLOOD_PREFIX,
  customInfo,
  customMetric,
  flagOf,
  MARKER_KEYS,
  type MarkerInfo,
  markerInfo,
  parseBloodMetric,
  type Sex,
  toStored,
} from "@/lib/blood";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, type Tx } from "./_shared";

const { bloodDraw, biomarker, measurement, profile } = schema;

/** What a result keeps beside its stored value. */
export type BloodMeta = {
  drawId: string;
  /** As typed, before conversion. */
  entered: { value: number; unit: string };
  /** The lab's printed range, in the stored unit; null when not entered. */
  labRange: [number | null, number | null] | null;
};

const idParam = z.object({ id: z.uuid() });
const bound = z.number().min(0).nullable().optional();

const markerBody = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(1).max(80),
    unit: z.string().trim().min(1).max(30),
    low: bound,
    high: bound,
  })
  .refine((b) => b.low == null || b.high == null || b.low <= b.high, { message: "low above high", path: ["low"] });

const markerPatch = z
  .object({ name: z.string().trim().min(1).max(80), low: bound, high: bound })
  .partial()
  .refine((b) => b.low == null || b.high == null || b.low <= b.high, { message: "low above high", path: ["low"] });

const resultBody = z
  .object({
    /** "blood:ldl" or "blood:custom:<id>". */
    metric: z.string().startsWith(BLOOD_PREFIX).max(120),
    value: z.number().min(0),
    /** One of the marker's units; the value and range are in it. */
    unit: z.string().max(30),
    /** The lab's range, when entered. */
    low: bound,
    high: bound,
  })
  .refine((b) => b.low == null || b.high == null || b.low <= b.high, { message: "low above high", path: ["low"] });

const drawBody = z.object({
  id: z.uuid().optional(),
  day: z.iso.date(),
  lab: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  results: z
    .array(resultBody)
    .min(1)
    .max(100)
    .refine((rs) => new Set(rs.map((r) => r.metric)).size === rs.length, "each marker once"),
});

async function sexOf(userId: string): Promise<Sex | null> {
  const [row] = await db.select({ sex: profile.sex }).from(profile).where(eq(profile.userId, userId));
  return (row?.sex as Sex | undefined) ?? null;
}

/** Built-in markers then the user's own, keyed by metric. */
async function loadMarkers(userId: string, sex: Sex | null, withDeleted = false) {
  const custom = await db
    .select()
    .from(biomarker)
    .where(and(eq(biomarker.userId, userId), withDeleted ? undefined : isNull(biomarker.deletedAt)))
    .orderBy(biomarker.name);
  const list: (MarkerInfo & { id?: string })[] = [
    ...MARKER_KEYS.map((k) => markerInfo(k, sex)),
    ...custom.filter((c) => !c.deletedAt).map((c) => ({ ...customInfo(c), id: c.id })),
  ];
  // Deleted custom markers still label old results.
  const byMetric = new Map<string, MarkerInfo>(list.map((m) => [m.metric, m]));
  for (const c of custom) if (c.deletedAt) byMetric.set(customMetric(c.id), customInfo(c));
  return { list, byMetric };
}

const drawColumns = {
  id: bloodDraw.id,
  day: bloodDraw.day,
  lab: bloodDraw.lab,
  notes: bloodDraw.notes,
  source: bloodDraw.source,
};

/** Draws newest first, each with its results in the order entered. */
async function loadDraws(userId: string, onlyId?: string) {
  const sex = await sexOf(userId);
  const { byMetric } = await loadMarkers(userId, sex, true);
  const draws = await db
    .select(drawColumns)
    .from(bloodDraw)
    .where(and(eq(bloodDraw.userId, userId), isNull(bloodDraw.deletedAt), onlyId ? eq(bloodDraw.id, onlyId) : undefined))
    .orderBy(desc(bloodDraw.day), desc(bloodDraw.createdAt));
  if (draws.length === 0) return [];
  const rows = await db
    .select({ id: measurement.id, metric: measurement.metric, value: measurement.value, unit: measurement.unit, metadata: measurement.metadata })
    .from(measurement)
    .where(
      and(
        eq(measurement.userId, userId),
        like(measurement.metric, `${BLOOD_PREFIX}%`),
        isNull(measurement.deletedAt),
        inArray(sql`${measurement.metadata}->>'drawId'`, draws.map((d) => d.id)),
      ),
    )
    .orderBy(measurement.createdAt);
  return draws.map((d) => ({
    ...d,
    results: rows
      .filter((r) => (r.metadata as BloodMeta).drawId === d.id)
      .map((r) => {
        const meta = r.metadata as BloodMeta;
        const marker = byMetric.get(r.metric);
        const range = meta.labRange ?? marker?.range ?? [null, null];
        return {
          id: r.id,
          metric: r.metric,
          label: marker?.label ?? "Unknown marker",
          value: r.value,
          unit: r.unit,
          entered: meta.entered,
          labRange: meta.labRange,
          range,
          flag: flagOf(r.value, range),
        };
      }),
  }));
}

/** Check each result against its marker and turn it into a measurement row. */
async function toRows(userId: string, drawId: string, day: string, results: z.infer<typeof resultBody>[]) {
  const { byMetric } = await loadMarkers(userId, null);
  return results.map((r) => {
    if (!parseBloodMetric(r.metric) || !byMetric.has(r.metric)) throw new ApiError(400, "unknown_marker");
    const marker = byMetric.get(r.metric)!;
    const unit = marker.units.find((x) => x.name === r.unit);
    if (!unit) throw new ApiError(400, "unknown_unit");
    const value = toStored(r.value, unit);
    if (value < 0 || value > marker.max) throw new ApiError(400, "value_out_of_range");
    const conv = (v: number | null | undefined) => (v == null ? null : toStored(v, unit));
    const labRange: BloodMeta["labRange"] = r.low == null && r.high == null ? null : [conv(r.low), conv(r.high)];
    const metadata: BloodMeta = { drawId, entered: { value: r.value, unit: r.unit }, labRange };
    return {
      userId,
      metric: r.metric,
      value,
      unit: marker.unit,
      recordedAt: new Date(`${day}T12:00:00Z`),
      source: "manual",
      metadata,
    };
  });
}

async function dropResults(tx: Tx, userId: string, drawIds: string[]) {
  await tx
    .update(measurement)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(measurement.userId, userId),
        like(measurement.metric, `${BLOOD_PREFIX}%`),
        isNull(measurement.deletedAt),
        inArray(sql`${measurement.metadata}->>'drawId'`, drawIds),
      ),
    );
}

export const bloodRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Every marker a result can use: built-in, then the user's own.
  .get("/markers", async (c) => {
    const userId = c.get("user").id;
    return c.json((await loadMarkers(userId, await sexOf(userId))).list, 200);
  })
  .post("/markers", zValidator("json", markerBody), async (c) => {
    const body = c.req.valid("json");
    const [row] = await db
      .insert(biomarker)
      .values({ ...(body.id && { id: body.id }), userId: c.get("user").id, name: body.name, unit: body.unit, low: body.low ?? null, high: body.high ?? null })
      .onConflictDoNothing()
      .returning();
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json({ ...customInfo(row), id: row.id }, 201);
  })
  // Name and range only: the unit is fixed, since past values were entered in it.
  .patch("/markers/:id", zValidator("param", idParam), zValidator("json", markerPatch), async (c) => {
    const [row] = await db
      .update(biomarker)
      .set({ ...c.req.valid("json"), updatedAt: new Date() })
      .where(and(eq(biomarker.id, c.req.valid("param").id), eq(biomarker.userId, c.get("user").id), isNull(biomarker.deletedAt)))
      .returning();
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ ...customInfo(row), id: row.id }, 200);
  })
  // Removes the marker and its results.
  .delete("/markers/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const found = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(biomarker)
        .set({ deletedAt: new Date() })
        .where(and(eq(biomarker.id, id), eq(biomarker.userId, userId), isNull(biomarker.deletedAt)))
        .returning({ id: biomarker.id });
      if (!row) return false;
      await tx
        .update(measurement)
        .set({ deletedAt: new Date() })
        .where(and(eq(measurement.userId, userId), eq(measurement.metric, customMetric(id)), isNull(measurement.deletedAt)));
      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  .get("/draws", async (c) => c.json(await loadDraws(c.get("user").id), 200))
  .get("/draws/:id", zValidator("param", idParam), async (c) => {
    const [draw] = await loadDraws(c.get("user").id, c.req.valid("param").id);
    if (!draw) return c.json({ error: "not_found" }, 404);
    return c.json(draw, 200);
  })
  .post("/draws", zValidator("json", drawBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const drawId = body.id ?? crypto.randomUUID();
    const rows = await toRows(userId, drawId, body.day, body.results);
    await db.transaction(async (tx) => {
      const [draw] = await tx
        .insert(bloodDraw)
        .values({ id: drawId, userId, day: body.day, lab: body.lab || null, notes: body.notes || null })
        .onConflictDoNothing()
        .returning({ id: bloodDraw.id });
      if (!draw) throw new ApiError(409, "id_conflict");
      await tx.insert(measurement).values(rows);
    });
    const [draw] = await loadDraws(userId, drawId);
    return c.json(draw!, 201);
  })
  // Replaces the draw's details and all its results.
  .put("/draws/:id", zValidator("param", idParam), zValidator("json", drawBody.omit({ id: true })), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const rows = await toRows(userId, id, body.day, body.results);
    await db.transaction(async (tx) => {
      const [draw] = await tx
        .update(bloodDraw)
        .set({ day: body.day, lab: body.lab || null, notes: body.notes || null, updatedAt: new Date() })
        .where(and(eq(bloodDraw.id, id), eq(bloodDraw.userId, userId), isNull(bloodDraw.deletedAt)))
        .returning({ id: bloodDraw.id });
      if (!draw) throw new ApiError(404, "not_found");
      await dropResults(tx, userId, [id]);
      await tx.insert(measurement).values(rows);
    });
    const [draw] = await loadDraws(userId, id);
    return c.json(draw!, 200);
  })
  .delete("/draws/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const found = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(bloodDraw)
        .set({ deletedAt: new Date() })
        .where(and(eq(bloodDraw.id, id), eq(bloodDraw.userId, userId), isNull(bloodDraw.deletedAt)))
        .returning({ id: bloodDraw.id });
      if (!row) return false;
      await dropResults(tx, userId, [id]);
      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const bloodInput = { draw: drawBody, marker: markerBody };
export { loadDraws as loadBloodDraws, loadMarkers as loadBloodMarkers, sexOf };
