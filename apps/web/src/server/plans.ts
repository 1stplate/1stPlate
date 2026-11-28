import "server-only";
import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { LIMITS, type Limits, NO_LIMITS, type Tier } from "@/lib/plans";
import { db } from "./db";
import { readLicense } from "./license";

const { plan } = schema;

/**
 * Whether this instance enforces plan limits: `HOSTED_PLANS=1`, set only on
 * the hosted instance, where photos and other stored media cost money. Off
 * everywhere else, so the desktop app and self-hosted servers have no limits.
 */
export const plansEnforced = () => process.env.HOSTED_PLANS?.trim() === "1";

export type PlanRow = Pick<typeof plan.$inferSelect, "tier" | "source" | "expiresAt" | "note" | "licenseKey">;

/**
 * The tier a stored row is worth right now: Free when there is no row, when
 * it has expired, or when its licence key no longer checks out.
 */
export function effectiveTier(row: PlanRow | null | undefined, now = new Date()): Tier {
  if (!row) return "free";
  if (row.expiresAt && row.expiresAt <= now) return "free";
  if (row.source === "key" && !(row.licenseKey && readLicense(row.licenseKey, now).ok)) return "free";
  return row.tier;
}

/**
 * The one place features ask what an account may do. Billing, when it comes,
 * writes the `plan` row and nothing that reads this changes.
 */
export async function getPlan(userId: string) {
  const [row] = await db
    .select({
      tier: plan.tier,
      source: plan.source,
      expiresAt: plan.expiresAt,
      note: plan.note,
      licenseKey: plan.licenseKey,
    })
    .from(plan)
    .where(eq(plan.userId, userId));
  const tier = effectiveTier(row);
  const active = tier !== "free" && row ? row : null;
  const enforced = plansEnforced();
  const limits: Limits = enforced ? LIMITS[tier] : NO_LIMITS;
  return {
    tier,
    /** Where the current tier came from; null on Free. */
    source: active?.source ?? null,
    expiresAt: active?.expiresAt ?? null,
    enforced,
    limits,
  };
}

/**
 * Whether one more of something fits under a daily limit. `used` is how many
 * the user already has today. For features to call before they store anything:
 *
 *   const { limits } = await getPlan(userId);
 *   if (!withinLimit(limits.progressPhotosPerDay, usedToday)) return c.json({ error: "limit_reached", ... }, 403);
 */
export const withinLimit = (limit: number | null, used: number) => limit === null || used < limit;
