import { createMiddleware } from "hono/factory";
import type { WebhookEvent } from "@/lib/webhooks";
import { emit } from "../webhooks";
import type { AuthEnv } from "./_auth";

const ID = "([0-9a-f-]{36})";
const DAY = "(\\d{4}-\\d{2}-\\d{2})";

/** Which successful API writes are which events. Matched against the path under /api/v1. */
const RULES: [method: string, path: RegExp, event: WebhookEvent, key?: "id" | "day"][] = [
  ["POST", /^\/workouts$/, "workout.started"],
  ["PUT", new RegExp(`^/workouts/${ID}$`), "workout.updated"],
  ["POST", new RegExp(`^/workouts/${ID}/finish$`), "workout.finished"],
  ["DELETE", new RegExp(`^/workouts/${ID}$`), "workout.deleted", "id"],
  ["POST", /^\/templates$/, "template.created"],
  ["POST", new RegExp(`^/templates/${ID}/copy$`), "template.created"],
  ["PUT", new RegExp(`^/templates/${ID}$`), "template.updated"],
  ["PUT", new RegExp(`^/templates/${ID}/folder$`), "template.updated"],
  ["DELETE", new RegExp(`^/templates/${ID}$`), "template.deleted", "id"],
  ["POST", /^\/programs$/, "program.created"],
  ["POST", /^\/programs\/starters\/[a-z0-9-]+$/, "program.created"],
  ["PUT", new RegExp(`^/programs/${ID}$`), "program.updated"],
  ["PATCH", new RegExp(`^/programs/${ID}$`), "program.updated"],
  ["PUT", new RegExp(`^/programs/${ID}/sessions/${ID}/done$`), "program.updated"],
  ["DELETE", new RegExp(`^/programs/${ID}$`), "program.deleted", "id"],
  ["POST", /^\/events$/, "event.created"],
  ["PATCH", new RegExp(`^/events/${ID}$`), "event.updated"],
  ["DELETE", new RegExp(`^/events/${ID}$`), "event.deleted", "id"],
  ["POST", /^\/routines$/, "routine.created"],
  ["POST", new RegExp(`^/routines/${ID}/copy$`), "routine.created"],
  ["PUT", new RegExp(`^/routines/${ID}$`), "routine.updated"],
  ["DELETE", new RegExp(`^/routines/${ID}$`), "routine.deleted", "id"],
  ["PUT", new RegExp(`^/routines/${ID}/days/${DAY}/items/${ID}$`), "routine.item_checked"],
  ["POST", /^\/measurements$/, "measurement.created"],
  ["DELETE", new RegExp(`^/measurements/${ID}$`), "measurement.deleted", "id"],
  ["POST", /^\/goals$/, "goal.created"],
  ["PATCH", new RegExp(`^/goals/${ID}$`), "goal.updated"],
  ["DELETE", new RegExp(`^/goals/${ID}$`), "goal.deleted", "id"],
  ["PUT", /^\/nutrition\/target$/, "nutrition_target.updated"],
  ["POST", /^\/recipes$/, "recipe.created"],
  ["PUT", new RegExp(`^/recipes/${ID}$`), "recipe.updated"],
  ["DELETE", new RegExp(`^/recipes/${ID}$`), "recipe.deleted", "id"],
  ["PUT", new RegExp(`^/mood/${DAY}$`), "mood.logged"],
  ["DELETE", new RegExp(`^/mood/${DAY}$`), "mood.deleted", "day"],
  ["PUT", new RegExp(`^/stress/${DAY}$`), "stress.logged"],
  ["DELETE", new RegExp(`^/stress/${DAY}$`), "stress.deleted", "day"],
  ["PUT", new RegExp(`^/sleep/${DAY}$`), "sleep.logged"],
  ["DELETE", new RegExp(`^/sleep/${DAY}$`), "sleep.deleted", "day"],
  ["PUT", new RegExp(`^/weekly-check-ins/${DAY}$`), "weekly_check_in.logged"],
  ["DELETE", new RegExp(`^/weekly-check-ins/${DAY}$`), "weekly_check_in.deleted", "day"],
  ["POST", /^\/exercises$/, "exercise.created"],
  ["PATCH", new RegExp(`^/exercises/${ID}$`), "exercise.updated"],
  ["DELETE", new RegExp(`^/exercises/${ID}$`), "exercise.deleted", "id"],
  ["PATCH", /^\/profile$/, "profile.updated"],
];

/**
 * After a successful write, tells the user's webhooks about it. Runs around
 * every API request, so changes from the app, scripts and AI coaches all
 * count. Delivery happens in the background and never slows the response.
 */
export const webhookEvents = createMiddleware<AuthEnv>(async (c, next) => {
  await next();
  if (c.req.method === "GET" || c.res.status < 200 || c.res.status >= 300) return;
  const path = c.req.path.replace(/^\/api\/v1/, "");
  const rule = RULES.find(([method, re]) => method === c.req.method && re.test(path));
  const user = c.get("user");
  if (!rule || !user) return;
  const [, re, event, key] = rule;
  const match = path.match(re);
  const data = key ? { [key]: match?.[1] } : await c.res.clone().json().catch(() => null);
  emit(user.id, event, data).catch((e) => console.error("webhook emit failed", e));
});
