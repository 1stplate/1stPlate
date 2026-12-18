import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { LIMITS } from "@/lib/nutrition";
import { DAY_KEY } from "@/lib/schedule";
import { db } from "../db";
import { burnedOn, energyBalance } from "../energy";
import { type AuthEnv, requireUser } from "./_auth";
import { timeZoneOf } from "./_shared";

const { nutritionTarget } = schema;

const kg = z.number().min(LIMITS.macroKg.min).max(LIMITS.macroKg.max).nullable();
const share = z.number().min(0).max(1);
const water = z.number().min(LIMITS.waterL.min).max(LIMITS.waterL.max).nullable();

const targetBody = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("grams"), proteinKg: kg, carbsKg: kg, fatKg: kg, waterL: water }),
  z
    .object({
      mode: z.literal("split"),
      energyKcal: z.number().min(LIMITS.energyKcal.min).max(LIMITS.energyKcal.max),
      proteinShare: share,
      carbsShare: share,
      fatShare: share,
      waterL: water,
    })
    .refine((b) => Math.abs(b.proteinShare + b.carbsShare + b.fatShare - 1) < 0.005, {
      message: "shares must add up to 100%",
      path: ["fatShare"],
    }),
]);

const columns = {
  mode: nutritionTarget.mode,
  energyKcal: nutritionTarget.energyKcal,
  proteinKg: nutritionTarget.proteinKg,
  carbsKg: nutritionTarget.carbsKg,
  fatKg: nutritionTarget.fatKg,
  proteinShare: nutritionTarget.proteinShare,
  carbsShare: nutritionTarget.carbsShare,
  fatShare: nutritionTarget.fatShare,
  waterL: nutritionTarget.waterL,
};

const none = {
  mode: "grams" as const,
  energyKcal: null,
  proteinKg: null,
  carbsKg: null,
  fatKg: null,
  proteinShare: null,
  carbsShare: null,
  fatShare: null,
  waterL: null,
};

export const nutritionRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Nothing set yet reads as every target empty.
  .get("/target", async (c) => {
    const [row] = await db.select(columns).from(nutritionTarget).where(eq(nutritionTarget.userId, c.get("user").id));
    return c.json(row ?? none, 200);
  })
  // Replaces the whole target. Only the chosen mode's fields are kept.
  .put("/target", zValidator("json", targetBody), async (c) => {
    const values = { ...none, ...c.req.valid("json") };
    const [row] = await db
      .insert(nutritionTarget)
      .values({ userId: c.get("user").id, ...values })
      .onConflictDoUpdate({ target: nutritionTarget.userId, set: { ...values, updatedAt: new Date() } })
      .returning(columns);
    return c.json(row, 200);
  })
  // Active calories burned in workouts finished that day; added to the calorie target.
  .get("/burned", zValidator("query", z.object({ day: z.string().regex(DAY_KEY) })), async (c) => {
    const userId = c.get("user").id;
    return c.json(await burnedOn(userId, c.req.valid("query").day, await timeZoneOf(userId)), 200);
  })
  // Trend weight and energy expenditure, from recent weigh-ins and food.
  .get("/expenditure", async (c) => {
    const userId = c.get("user").id;
    return c.json(await energyBalance(userId, await timeZoneOf(userId)), 200);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const nutritionInput = { target: targetBody, burned: z.object({ day: z.string().regex(DAY_KEY) }) };
