import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";

const { profile } = schema;

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const patchBody = z.object({
  unitSystem: z.enum(["metric", "imperial"]).optional(),
  timezone: z.string().refine(isTimeZone, "unknown time zone").optional(),
  theme: z.enum(profile.theme.enumValues).optional(),
});

const columns = { unitSystem: profile.unitSystem, timezone: profile.timezone, theme: profile.theme };

export const profileRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .get("/", async (c) => {
    const userId = c.get("user").id;
    // A profile is created lazily with defaults the first time it is read.
    await db.insert(profile).values({ userId }).onConflictDoNothing();
    const [row] = await db.select(columns).from(profile).where(eq(profile.userId, userId));
    return c.json(row, 200);
  })
  .patch("/", zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const [row] = await db
      .insert(profile)
      .values({ userId, ...body })
      .onConflictDoUpdate({ target: profile.userId, set: { ...body, updatedAt: new Date() } })
      .returning(columns);
    return c.json(row, 200);
  });
