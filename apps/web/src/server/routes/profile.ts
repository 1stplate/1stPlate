import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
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

/** Widgets the dashboard can show or hide. */
export const DASHBOARD_WIDGETS = [
  "health",
  "check-in",
  "program",
  "routines",
  "goals",
  "training",
  "body",
  "calories",
  "water",
  "mood",
  "stress",
  "recovery",
  "sleep",
  "blood",
  "timeline",
  "calendar",
] as const;

const patchBody = z.object({
  unitSystem: z.enum(["metric", "imperial"]).optional(),
  /** Unit for weighing food: grams or ounces. */
  foodUnit: z.enum(profile.foodUnit.enumValues).optional(),
  timezone: z.string().refine(isTimeZone, "unknown time zone").optional(),
  theme: z.enum(profile.theme.enumValues).optional(),
  /** Background of the Glass finish. */
  glassScene: z.enum(profile.glassScene.enumValues).optional(),
  sectionsOpen: z.boolean().optional(),
  /** Agree to send food photos to a vision model for label and meal scans. */
  aiPhotos: z.boolean().optional(),
  supersetTickAll: z.boolean().optional(),
  heightM: z.number().min(0.5).max(2.75).nullable().optional(),
  birthDate: z.iso
    .date()
    .refine((d) => d >= "1900-01-01" && d <= new Date().toISOString().slice(0, 10), "out of range")
    .nullable()
    .optional(),
  sex: z.enum(profile.sex.enumValues).nullable().optional(),
  /** Weekly check-in day, 0 = Monday. */
  checkInDay: z.number().int().min(0).max(6).optional(),
  /** Dashboard widgets to hide. */
  dashboardHidden: z.array(z.enum(DASHBOARD_WIDGETS)).max(DASHBOARD_WIDGETS.length).optional(),
});

const columns = {
  unitSystem: profile.unitSystem,
  foodUnit: profile.foodUnit,
  timezone: profile.timezone,
  theme: profile.theme,
  glassScene: profile.glassScene,
  sectionsOpen: profile.sectionsOpen,
  aiPhotos: profile.aiPhotos,
  supersetTickAll: profile.supersetTickAll,
  heightM: profile.heightM,
  birthDate: profile.birthDate,
  sex: profile.sex,
  checkInDay: profile.checkInDay,
  dashboardHidden: profile.dashboardHidden,
};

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
    const { dashboardHidden, ...rest } = c.req.valid("json");
    const body = { ...rest, ...(dashboardHidden && { dashboardHidden: [...new Set(dashboardHidden)] }) };
    const [row] = await db
      .insert(profile)
      .values({ userId, ...body })
      .onConflictDoUpdate({ target: profile.userId, set: { ...body, updatedAt: new Date() } })
      .returning(columns);
    return c.json(row, 200);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). Agreeing to photo scans is the person's own choice, so not for a coach. */
export const profileInput = { patch: patchBody.omit({ aiPhotos: true }) };
