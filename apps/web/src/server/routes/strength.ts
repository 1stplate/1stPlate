import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { e1rm } from "@/lib/records";
import { liftLoadKg, STRENGTH_LIFTS } from "@/lib/strength";
import { db } from "../db";
import { mediaStorage } from "../media-storage";
import { newStorageKey, uploadsStatus } from "../photos";
import { getPlan } from "../plans";
import { eliteKg, MAX_VIDEO_BYTES, strengthProfile, strengthSummary, VIDEO_TYPES } from "../strength";
import { type AuthEnv, requireUser } from "./_auth";

const { liftReview, workoutSet, workoutExercise, workout, exercise } = schema;

const reviewQuery = z.object({ setId: z.uuid() });

/** Errors once a stream passes `max` bytes, so a body can't outgrow its declared length. */
function capped(max: number) {
  let seen = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      seen += chunk.byteLength;
      if (seen > max) controller.error(new Error("Body longer than its Content-Length"));
      else controller.enqueue(chunk);
    },
  });
}

export const strengthRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .get("/", async (c) => c.json(await strengthSummary(c.get("user").id), 200))
  /**
   * Submit video of an Elite set for review. The body is the video itself
   * (Content-Type video/mp4, video/quicktime or video/webm), streamed
   * straight to storage.
   */
  .post("/reviews", zValidator("query", reviewQuery), async (c) => {
    const user = c.get("user");
    const uploads = uploadsStatus();
    if (!uploads.available) return c.json({ error: "uploads_unavailable", reason: uploads.reason }, 503);
    const type = (c.req.header("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!VIDEO_TYPES.includes(type)) return c.json({ error: "not_a_video" }, 400);
    const bytes = Number(c.req.header("content-length") ?? 0);
    if (!bytes) return c.json({ error: "file_required" }, 400);
    if (bytes > MAX_VIDEO_BYTES) return c.json({ error: "body_too_large" }, 413);
    const body = c.req.raw.body;
    if (!body) return c.json({ error: "file_required" }, 400);

    const [set] = await db
      .select({
        id: workoutSet.id,
        weightKg: workoutSet.weightKg,
        reps: workoutSet.reps,
        exerciseId: workoutExercise.exerciseId,
        sourceId: exercise.sourceId,
        source: exercise.source,
      })
      .from(workoutSet)
      .innerJoin(workoutExercise, eq(workoutExercise.id, workoutSet.workoutExerciseId))
      .innerJoin(workout, eq(workout.id, workoutExercise.workoutId))
      .innerJoin(exercise, eq(exercise.id, workoutExercise.exerciseId))
      .where(
        and(
          eq(workoutSet.id, c.req.valid("query").setId),
          eq(workout.userId, user.id),
          isNotNull(workout.endedAt),
          isNull(workout.deletedAt),
          isNull(workoutExercise.deletedAt),
          isNull(workoutSet.deletedAt),
          isNotNull(workoutSet.completedAt),
        ),
      );
    if (!set) return c.json({ error: "not_found" }, 404);
    const lift = set.source === "free-exercise-db" && set.sourceId ? STRENGTH_LIFTS[set.sourceId] : undefined;
    if (!lift || !set.sourceId || set.reps === null || (set.weightKg === null && !lift.bodyweight)) {
      return c.json({ error: "not_a_strength_lift" }, 400);
    }
    const [who, plan] = await Promise.all([strengthProfile(user.id), getPlan(user.id)]);
    if (!who.sex || who.bodyweightKg === null) return c.json({ error: "profile_incomplete" }, 400);
    const estimate = e1rm(liftLoadKg(set.sourceId, set.weightKg, who.bodyweightKg), set.reps);
    if (estimate === null) return c.json({ error: "not_a_strength_lift" }, 400);
    const age = plan.limits.strengthInsights ? who.age : null;
    if (estimate < eliteKg(set.sourceId, who.sex, who.bodyweightKg, age)) return c.json({ error: "not_elite" }, 400);

    const [pending] = await db
      .select({ id: liftReview.id })
      .from(liftReview)
      .where(and(eq(liftReview.userId, user.id), eq(liftReview.exerciseId, set.exerciseId), eq(liftReview.status, "pending")));
    if (pending) return c.json({ error: "already_pending" }, 409);

    const storage = mediaStorage()!;
    const videoKey = `${newStorageKey(user.id)}.video`;
    await storage.putStream(videoKey, body.pipeThrough(capped(bytes)), bytes, type);
    const [row] = await db
      .insert(liftReview)
      .values({
        userId: user.id,
        exerciseId: set.exerciseId,
        workoutSetId: set.id,
        weightKg: set.weightKg ?? 0,
        reps: set.reps,
        e1rmKg: estimate,
        videoKey,
        videoType: type,
        videoBytes: bytes,
      })
      .returning({ id: liftReview.id, status: liftReview.status });
    return c.json(row, 201);
  })
  // Withdraw a review that hasn't been looked at yet.
  .delete("/reviews/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) => {
    const [row] = await db
      .delete(liftReview)
      .where(and(eq(liftReview.id, c.req.valid("param").id), eq(liftReview.userId, c.get("user").id), eq(liftReview.status, "pending")))
      .returning({ videoKey: liftReview.videoKey });
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.videoKey) await mediaStorage()?.delete(row.videoKey);
    return c.json({ deleted: true }, 200);
  });
