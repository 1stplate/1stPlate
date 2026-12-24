import { Hono } from "hono";
import { healthSummary } from "../health";
import { type AuthEnv, requireUser } from "./_auth";

/** The health score and fitness age, worked out from everything logged. */
export const healthScoreRoutes = new Hono<AuthEnv>().use(requireUser).get("/", async (c) => c.json(await healthSummary(c.get("user").id), 200));
