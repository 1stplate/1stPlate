import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, desc, eq, gt, gte, isNull, lte, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { BLOOD_PREFIX, isBloodMetric, type MarkerInfo } from "@/lib/blood";
import { GOAL_METRICS, inRange, type Metric } from "@/lib/metrics";
import { isPaceMetric, MAX_PACE, planFor } from "@/lib/pace";
import { projectGoal, WINDOW_DAYS } from "@/lib/projection";
import { RECORD_KINDS, type RecordKind } from "@/lib/records";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { goalStatus } from "@/lib/goal-status";
import { loadBloodMarkers, sexOf } from "./blood";
import { bestsBefore, sessionBests } from "./_records";
import { ApiError, type Tx } from "./_shared";

const { goal, exercise, measurement } = schema;

const RECORD_KIND_NAMES = ["weight", "e1rm", "volume", "reps", "duration", "distance"] as const satisfies RecordKind[];

/** Upper bounds for lift targets, in SI units: catches typos, not ambition. */
const LIFT_MAX: Record<RecordKind, number> = {
  weight: 1000,
  e1rm: 1000,
  volume: 100_000,
  reps: 1000,
  duration: 7 * 86_400,
  distance: 1_000_000,
};

// A day of slack either side of UTC, so "today" works in every time zone.
const targetDate = z.iso
  .date()
  .refine((d) => d >= new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) && d <= "2100-12-31", "out of range");

/** Planned change per week as a fraction of body weight; see lib/pace.ts. */
const pace = z.number().positive().max(MAX_PACE).nullable().optional();

const createBody = z.discriminatedUnion("kind", [
  z.object({
    id: z.uuid().optional(),
    kind: z.literal("measurement"),
    /** A body or size metric, or a blood marker ("blood:ldl", from /blood/markers). */
    metric: z.union([z.enum(GOAL_METRICS), z.string().startsWith(BLOOD_PREFIX).max(120)]),
    target: z.number(),
    targetDate: targetDate.nullable().optional(),
    pace,
  }),
  z.object({
    id: z.uuid().optional(),
    kind: z.literal("lift"),
    exerciseId: z.uuid(),
    recordKind: z.enum(RECORD_KIND_NAMES),
    target: z.number(),
    targetDate: targetDate.nullable().optional(),
  }),
]);

const patchBody = z.object({
  target: z.number().optional(),
  targetDate: targetDate.nullable().optional(),
  pace,
});

const idParam = z.object({ id: z.uuid() });

type GoalRow = typeof goal.$inferSelect;

/** The target must make sense for what the goal measures. */
function checkTarget(row: Pick<GoalRow, "kind" | "metric" | "recordKind">, target: number, marker?: MarkerInfo) {
  const ok =
    row.kind === "lift"
      ? target > 0 && target <= LIFT_MAX[row.recordKind as RecordKind]
      : isBloodMetric(row.metric)
        ? target >= 0 && target <= (marker?.max ?? Infinity)
        : inRange(row.metric as Metric, target);
  if (!ok) throw new ApiError(400, "target_out_of_range");
}

/** A pace only means something for body weight and body fat. */
function checkPace(row: Pick<GoalRow, "metric">, value: number | null | undefined) {
  if (value != null && !isPaceMetric(row.metric as Metric)) throw new ApiError(400, "pace_not_supported");
}

/** Measurement value as of `at`: the latest at or before it, else the first after it. */
async function valueAsOf(userId: string, metric: string, at: Date) {
  const live = and(eq(measurement.userId, userId), eq(measurement.metric, metric), isNull(measurement.deletedAt));
  const [before] = await db
    .select({ value: measurement.value })
    .from(measurement)
    .where(and(live, lte(measurement.recordedAt, at)))
    .orderBy(desc(measurement.recordedAt))
    .limit(1);
  if (before) return before.value;
  const [after] = await db
    .select({ value: measurement.value })
    .from(measurement)
    .where(and(live, gt(measurement.recordedAt, at)))
    .orderBy(asc(measurement.recordedAt))
    .limit(1);
  return after?.value ?? null;
}

async function latest(userId: string, metric: string) {
  const [row] = await db
    .select({ value: measurement.value, recordedAt: measurement.recordedAt })
    .from(measurement)
    .where(and(eq(measurement.userId, userId), eq(measurement.metric, metric), isNull(measurement.deletedAt)))
    .orderBy(desc(measurement.recordedAt))
    .limit(1);
  return row ?? null;
}

/** Every value of a metric since `since`, oldest first: the series a trend is read from. */
function measurementsSince(userId: string, metric: string, since: Date) {
  return db
    .select({ at: measurement.recordedAt, value: measurement.value })
    .from(measurement)
    .where(
      and(
        eq(measurement.userId, userId),
        eq(measurement.metric, metric),
        isNull(measurement.deletedAt),
        gte(measurement.recordedAt, since),
      ),
    )
    .orderBy(asc(measurement.recordedAt));
}

/**
 * Goals with their progress, abandoned ones included. `projection` is when the recent trend
 * reaches the target (see `lib/projection.ts`); null once the goal is reached
 * or while too little is logged to call a trend. `plan` is the weekly change
 * the user means to make on a weight or body-fat goal, from its chosen pace or
 * its target date (see `lib/pace.ts`); the projection leans on it until the
 * trend has enough data. `start` is the value when the goal was
 * set (for a measurement with nothing logged before then, the first value
 * after); `current` is the latest measurement or the best set ever logged.
 * Lift goals always aim upwards; a measurement goal aims down when its target
 * is below where it started.
 */
async function loadGoals(userId: string, onlyId?: string) {
  const rows = await db
    .select({
      goal,
      exercise: { id: exercise.id, name: exercise.name, trackingType: exercise.trackingType },
    })
    .from(goal)
    .leftJoin(exercise, eq(exercise.id, goal.exerciseId))
    .where(and(eq(goal.userId, userId), isNull(goal.deletedAt), onlyId ? eq(goal.id, onlyId) : undefined))
    .orderBy(asc(goal.createdAt));

  const markers = rows.some((r) => isBloodMetric(r.goal.metric))
    ? (await loadBloodMarkers(userId, await sexOf(userId), true)).byMetric
    : null;
  const liftIds = rows.flatMap((r) => (r.goal.exerciseId ? [r.goal.exerciseId] : []));
  const bestsNow = await bestsBefore(db, userId, liftIds, null, null);
  const now = new Date();
  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000);

  return Promise.all(
    rows.map(async ({ goal: g, exercise: ex }) => {
      let start: number | null;
      let current: number | null;
      let currentAt: Date | null = null;
      if (g.kind === "measurement") {
        const now = await latest(userId, g.metric!);
        current = now?.value ?? null;
        currentAt = now?.recordedAt ?? null;
        start = await valueAsOf(userId, g.metric!, g.startedAt);
      } else {
        const kind = g.recordKind as RecordKind;
        const then = await bestsBefore(db, userId, [g.exerciseId!], null, g.startedAt);
        start = then[g.exerciseId!]?.[kind] ?? null;
        current = bestsNow[g.exerciseId!]?.[kind] ?? null;
      }
      const down = g.kind === "measurement" && start !== null && g.target < start;
      const achieved = current !== null && (down ? current <= g.target : current >= g.target);
      const direction = down ? ("down" as const) : ("up" as const);
      const metric = g.metric as Metric | null;
      const live = !g.abandonedAt && !achieved;
      const plan =
        isPaceMetric(metric) && current !== null && live
          ? planFor({ ...g, metric, start, current, direction })
          : null;
      const projection =
        !live || current === null
          ? null
          : projectGoal(
              g.kind === "measurement"
                ? await measurementsSince(userId, g.metric!, since)
                : await sessionBests(userId, g.exerciseId!, g.recordKind as RecordKind, since, db),
              g.target,
              direction,
              { now, planPerWeek: plan?.assumedPerWeek ?? null, latest: current },
            );
      return {
        id: g.id,
        kind: g.kind,
        metric: g.metric as Metric | null,
        /** For a blood marker goal: its label, units and range. */
        marker: (isBloodMetric(g.metric) && markers?.get(g.metric)) || null,
        exercise: ex,
        recordKind: g.recordKind as RecordKind | null,
        target: g.target,
        targetDate: g.targetDate,
        pace: g.pace,
        startedAt: g.startedAt,
        start,
        current,
        currentAt,
        direction,
        achieved,
        abandonedAt: g.abandonedAt,
        /** on_track, off_track, at_risk, abandoned or achieved; null with too little logged to tell. */
        status: goalStatus({ achieved, abandonedAt: g.abandonedAt, targetDate: g.targetDate, plan, projection }).status,
        plan,
        projection,
      };
    }),
  );
}

/** Soft-delete the active (not abandoned) goal on the same metric or lift, if there is one. */
async function retireMatching(tx: Tx, userId: string, body: z.infer<typeof createBody>) {
  await tx
    .update(goal)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(goal.userId, userId),
        isNull(goal.deletedAt),
        isNull(goal.abandonedAt),
        body.kind === "measurement"
          ? and(eq(goal.kind, "measurement"), eq(goal.metric, body.metric))
          : and(eq(goal.kind, "lift"), eq(goal.exerciseId, body.exerciseId), eq(goal.recordKind, body.recordKind)),
      ),
    );
}

export const goalRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  .get("/", async (c) => c.json(await loadGoals(c.get("user").id), 200))
  // Setting a goal on something that already has one replaces it.
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    if (body.kind === "lift") {
      const [ex] = await db
        .select({ trackingType: exercise.trackingType })
        .from(exercise)
        .where(and(eq(exercise.id, body.exerciseId), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId))));
      if (!ex) throw new ApiError(400, "unknown_exercise");
      if (!RECORD_KINDS[ex.trackingType].includes(body.recordKind)) throw new ApiError(400, "record_kind_mismatch");
      checkTarget({ kind: "lift", metric: null, recordKind: body.recordKind }, body.target);
    } else if (isBloodMetric(body.metric)) {
      const marker = (await loadBloodMarkers(userId, null)).byMetric.get(body.metric);
      if (!marker) throw new ApiError(400, "unknown_marker");
      if (body.pace != null) throw new ApiError(400, "pace_not_supported");
      checkTarget({ kind: "measurement", metric: body.metric, recordKind: null }, body.target, marker);
    } else {
      checkTarget({ kind: "measurement", metric: body.metric, recordKind: null }, body.target);
      checkPace({ metric: body.metric }, body.pace);
    }
    const id = await db.transaction(async (tx) => {
      // One at a time, so two at once can't both become the active goal.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`goal:${userId}`}))`);
      await retireMatching(tx, userId, body);
      const [row] = await tx
        .insert(goal)
        .values({
          ...(body.id && { id: body.id }),
          userId,
          kind: body.kind,
          metric: body.kind === "measurement" ? body.metric : null,
          exerciseId: body.kind === "lift" ? body.exerciseId : null,
          recordKind: body.kind === "lift" ? body.recordKind : null,
          target: body.target,
          targetDate: body.targetDate ?? null,
          pace: body.kind === "measurement" ? (body.pace ?? null) : null,
        })
        .onConflictDoNothing({ target: goal.id })
        .returning({ id: goal.id });
      if (!row) throw new ApiError(409, "id_conflict");
      return row.id;
    });
    const [created] = await loadGoals(userId, id);
    return c.json(created, 201);
  })
  // Change the target, date or pace of an active goal. What a goal measures is fixed: set a new goal instead.
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const mine = and(eq(goal.id, id), eq(goal.userId, userId), isNull(goal.deletedAt), isNull(goal.abandonedAt));
    const [row] = await db.select().from(goal).where(mine);
    if (!row) return c.json({ error: "not_found" }, 404);
    if (body.target !== undefined)
      checkTarget(row, body.target, isBloodMetric(row.metric) ? (await loadBloodMarkers(userId, null, true)).byMetric.get(row.metric) : undefined);
    checkPace(row, body.pace);
    await db
      .update(goal)
      .set({ ...body, updatedAt: new Date() })
      .where(mine);
    const [updated] = await loadGoals(userId, id);
    return c.json(updated, 200);
  })
  // Give up on a goal. It stays listed, and a new goal can be set on the same thing.
  .post("/:id/abandon", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const done = await db
      .update(goal)
      .set({ abandonedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(goal.id, id), eq(goal.userId, userId), isNull(goal.deletedAt), isNull(goal.abandonedAt)))
      .returning({ id: goal.id });
    if (done.length === 0) return c.json({ error: "not_found" }, 404);
    const [abandoned] = await loadGoals(userId, id);
    return c.json(abandoned, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const deleted = await db
      .update(goal)
      .set({ deletedAt: new Date() })
      .where(and(eq(goal.id, c.req.valid("param").id), eq(goal.userId, c.get("user").id), isNull(goal.deletedAt)))
      .returning({ id: goal.id });
    if (deleted.length === 0) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const goalInput = { create: createBody, patch: patchBody };
