import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { hostAllowed } from "@/lib/allowed-hosts";
import { db } from "./db";
import { MAX_UPLOAD_BYTES } from "./photos";
import { MAX_VIDEO_BYTES } from "./strength";
import { requireUser } from "./routes/_auth";
import { limitBody, sameOriginWrites } from "./routes/_guard";
import { accountRoutes } from "./routes/account";
import { bloodRoutes } from "./routes/blood";
import { adminRoutes } from "./routes/admin";
import { connectionRoutes } from "./routes/connections";
import { coachRoutes } from "./routes/coach";
import { aiKeyRoutes } from "./routes/ai-key";
import { cronRoutes } from "./routes/cron";
import { exerciseRoutes } from "./routes/exercises";
import { foodLogRoutes, mealRoutes } from "./routes/food-log";
import { foodRoutes } from "./routes/foods";
import { goalRoutes } from "./routes/goals";
import { eventRoutes } from "./routes/events";
import { programRoutes } from "./routes/programs";
import { healthScoreRoutes } from "./routes/health-score";
import { importRoutes, MAX_IMPORT_BYTES } from "./routes/import";
import { limitByAddress } from "./routes/_rate-limit";
import { measurementRoutes } from "./routes/measurements";
import { moodRoutes } from "./routes/mood";
import { sleepRoutes } from "./routes/sleep";
import { stressRoutes } from "./routes/stress";
import { weeklyCheckInRoutes } from "./routes/weekly-check-ins";
import { recipeRoutes } from "./routes/recipes";
import { notificationRoutes } from "./routes/notifications";
import { nutritionRoutes } from "./routes/nutrition";
import { planRoutes } from "./routes/plan";
import { peopleRoutes } from "./routes/people";
import { photoRoutes } from "./routes/photos";
import { profileRoutes } from "./routes/profile";
import { routineRoutes } from "./routes/routines";
import { scanRoutes } from "./routes/scan";
import { supplementRoutes } from "./routes/supplements";
import { strengthRoutes } from "./routes/strength";
import { templateRoutes } from "./routes/templates";
import { webhookEvents } from "./routes/_events";
import { webhookRoutes } from "./routes/webhooks";
import { workoutRoutes } from "./routes/workouts";

const jsonLimit = limitBody(2 * 1024 * 1024);
const uploadLimit = limitBody(MAX_UPLOAD_BYTES + 64 * 1024);
const videoLimit = limitBody(MAX_VIDEO_BYTES);
const importLimit = limitBody(2 * MAX_IMPORT_BYTES);

/**
 * The public HTTP API. Everything the web UI does goes through here, so
 * third-party clients and the future mobile app get the same capabilities.
 *
 * Always pass an explicit status to `c.json`; the typed client uses it to tell
 * success responses from error responses.
 */
export const api = new Hono()
  .basePath("/api/v1")
  // Before anything reads a body or looks at the session.
  .use(async (c, next) => (hostAllowed(c.req.header("host")) ? next() : c.text("Unknown host", 421)))
  .use(sameOriginWrites)
  // The largest legitimate JSON request (a workout of 50 exercises with 50 sets each) is well under
  // 2 MB. Photo uploads and scans get room for a phone photo plus the form around it; lift videos are streamed.
  // Imports get room for a 10 MB file once JSON has escaped it.
  .use((c, next) => {
    const post = c.req.method === "POST";
    const path = post ? c.req.path : "";
    const limit = path === "/api/v1/photos" || path.startsWith("/api/v1/scan/") ? uploadLimit : path === "/api/v1/strength/reviews" ? videoLimit : path === "/api/v1/import" ? importLimit : jsonLimit;
    return limit(c, next);
  })
  // Per address here; per account in `requireUser`.
  .use(limitByAddress)
  // Tells webhooks about successful writes, once the response is ready.
  .use(webhookEvents)
  .get("/health", async (c) => {
    await db.execute(sql`select 1`);
    return c.json({ status: "ok" }, 200);
  })
  .get("/me", requireUser, (c) => {
    const { id, name, email } = c.get("user");
    return c.json({ id, name, email }, 200);
  })
  .route("/account", accountRoutes)
  .route("/profile", profileRoutes)
  .route("/exercises", exerciseRoutes)
  .route("/templates", templateRoutes)
  .route("/routines", routineRoutes)
  .route("/workouts", workoutRoutes)
  .route("/import", importRoutes)
  .route("/measurements", measurementRoutes)
  .route("/goals", goalRoutes)
  .route("/blood", bloodRoutes)
  .route("/nutrition", nutritionRoutes)
  .route("/foods", foodRoutes)
  .route("/recipes", recipeRoutes)
  .route("/meals", mealRoutes)
  .route("/food-log", foodLogRoutes)
  .route("/supplements", supplementRoutes)
  .route("/mood", moodRoutes)
  .route("/stress", stressRoutes)
  .route("/sleep", sleepRoutes)
  .route("/health-score", healthScoreRoutes)
  .route("/events", eventRoutes)
  .route("/programs", programRoutes)
  .route("/weekly-check-ins", weeklyCheckInRoutes)
  .route("/people", peopleRoutes)
  .route("/photos", photoRoutes)
  .route("/scan", scanRoutes)
  .route("/strength", strengthRoutes)
  .route("/plan", planRoutes)
  .route("/coach", coachRoutes)
  .route("/ai-key", aiKeyRoutes)
  .route("/connections", connectionRoutes)
  .route("/webhooks", webhookRoutes)
  .route("/notifications", notificationRoutes)
  .route("/admin", adminRoutes)
  .route("/cron", cronRoutes);

export type Api = typeof api;
