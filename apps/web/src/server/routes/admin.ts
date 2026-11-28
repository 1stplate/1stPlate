import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { accountState, audit, purgeDate, runPurge } from "../account-deletion";
import { exportAccount } from "../account-export";
import { MAX_KEY_DAYS, TIER_NAMES, TIERS } from "@/lib/plans";
import { db } from "../db";
import { canIssueLicenses, issueLicense } from "../license";
import { effectiveTier, plansEnforced } from "../plans";
import { type AuthEnv, requireAdmin, requireUser } from "./_auth";

const { user, session, workout, legalHold, accountAudit, plan } = schema;

/** Instance administration. Only the admin account (see `server/admin.ts`) gets in. */
// Drizzle leaves columns unqualified in a single-table select, so inside the
// subqueries a bare user.id would resolve to session.id / workout.id instead.
const userId = sql.raw(`"user"."id"`);

const reasonBody = z.object({ reason: z.string().trim().min(3).max(2000) });
const auditQuery = z.object({ userId: z.string().max(200).optional() });
const planBody = z.object({
  tier: z.enum(TIERS),
  /** End of the grant; null for no end date. Ignored for Free. */
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
  note: z.string().trim().max(500).nullable(),
});
const licenseBody = z.object({
  tier: z.enum(["pro", "athlete"]),
  days: z.number().int().min(1).max(MAX_KEY_DAYS),
});

const DAY = 24 * 60 * 60 * 1000;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

export const adminRoutes = new Hono<AuthEnv>()
  .use(requireUser, requireAdmin)
  // Every account on the instance, newest first.
  .get("/users", async (c) => {
    const rows = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
        deletionRequestedAt: user.deletionRequestedAt,
        // Sessions are refreshed as they are used, so the latest one is the last visit.
        lastActiveAt: sql<Date | null>`(select max(${session.updatedAt}) from ${session}
          where ${session.userId} = ${userId})`.mapWith(session.updatedAt),
        workouts: sql<number>`(select count(*) from ${workout} where ${workout.userId} = ${userId}
          and ${workout.endedAt} is not null and ${workout.deletedAt} is null)`.mapWith(Number),
        holdReason: legalHold.reason,
        holdPlacedAt: legalHold.placedAt,
        holdPlacedByEmail: legalHold.placedByEmail,
        planTier: plan.tier,
        planSource: plan.source,
        planExpiresAt: plan.expiresAt,
        planNote: plan.note,
        planLicenseKey: plan.licenseKey,
      })
      .from(user)
      .leftJoin(legalHold, eq(legalHold.userId, user.id))
      .leftJoin(plan, eq(plan.userId, user.id))
      .orderBy(desc(user.createdAt), desc(user.id));
    const now = new Date();
    const users = rows.map(({ holdReason, holdPlacedAt, holdPlacedByEmail, planTier, planSource, planExpiresAt, planNote, planLicenseKey, ...u }) => ({
      ...u,
      plan: {
        tier: effectiveTier(
          planTier && planSource
            ? { tier: planTier, source: planSource, expiresAt: planExpiresAt, note: planNote, licenseKey: planLicenseKey }
            : null,
          now,
        ),
        // What is stored, which may have lapsed.
        stored: planTier && planSource ? { tier: planTier, source: planSource, expiresAt: planExpiresAt, note: planNote } : null,
      },
      state: accountState(u),
      purgeAfter: u.deletionRequestedAt ? purgeDate(u.deletionRequestedAt) : null,
      hold: holdReason === null ? null : { reason: holdReason, placedAt: holdPlacedAt, placedByEmail: holdPlacedByEmail },
    }));
    return c.json({ users, plans: { enforced: plansEnforced(), canIssueLicenses: canIssueLicenses() } }, 200);
  })
  // Set an account's plan by hand: alpha and beta testers until billing exists. Free removes the grant.
  .put("/users/:id/plan", zValidator("json", planBody), async (c) => {
    if (!plansEnforced()) return c.json({ error: "plans_not_enforced" }, 409);
    const admin = c.get("user");
    const { tier, expiresAt, note } = c.req.valid("json");
    const ends = tier === "free" || !expiresAt ? null : new Date(expiresAt);
    if (ends && ends <= new Date()) return c.json({ error: "expiry_in_past" }, 400);
    const found = await db.transaction(async (tx) => {
      const [target] = await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, c.req.param("id")));
      if (!target) return false;
      if (tier === "free") {
        await tx.delete(plan).where(eq(plan.userId, target.id));
      } else {
        const values = {
          tier,
          source: "manual" as const,
          expiresAt: ends,
          note: note || null,
          licenseKey: null,
          grantedById: admin.id,
          grantedByEmail: admin.email,
        };
        await tx
          .insert(plan)
          .values({ userId: target.id, ...values })
          .onConflictDoUpdate({ target: plan.userId, set: { ...values, updatedAt: new Date() } });
      }
      const reason = [TIER_NAMES[tier], ends ? `until ${dateOnly(ends)}` : null, note || null].filter(Boolean).join(", ");
      await audit({ userId: target.id, userEmail: target.email, action: "plan_changed", actor: admin, reason }, tx);
      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    return c.json({ tier }, 200);
  })
  // Issue a licence key for a desktop or self-hosted copy. Hosted instance only (it holds the signing key).
  .post("/users/:id/license", zValidator("json", licenseBody), async (c) => {
    if (!canIssueLicenses()) return c.json({ error: "cannot_issue" }, 409);
    const admin = c.get("user");
    const { tier, days } = c.req.valid("json");
    const [target] = await db.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, c.req.param("id")));
    if (!target) return c.json({ error: "not_found" }, 404);
    const expiresAt = new Date(Date.now() + days * DAY);
    const key = issueLicense({ tier, email: target.email, sub: target.id, expiresAt });
    await audit({
      userId: target.id,
      userEmail: target.email,
      action: "license_issued",
      actor: admin,
      reason: `${TIER_NAMES[tier]} key, expires ${dateOnly(expiresAt)}`,
    });
    return c.json({ key, expiresAt: expiresAt.toISOString() }, 200);
  })
  // Put an account under legal hold: it is never purged while held.
  .post("/users/:id/hold", zValidator("json", reasonBody), async (c) => {
    const admin = c.get("user");
    const { reason } = c.req.valid("json");
    const outcome = await db.transaction(async (tx) => {
      const [target] = await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, c.req.param("id")));
      if (!target) return "not_found" as const;
      const placed = await tx
        .insert(legalHold)
        .values({ userId: target.id, reason, placedById: admin.id, placedByEmail: admin.email })
        .onConflictDoNothing()
        .returning({ userId: legalHold.userId });
      if (placed.length === 0) return "already_held" as const;
      await audit({ userId: target.id, userEmail: target.email, action: "hold_placed", actor: admin, reason }, tx);
      return "ok" as const;
    });
    if (outcome === "not_found") return c.json({ error: "not_found" }, 404);
    if (outcome === "already_held") return c.json({ error: "already_held" }, 409);
    return c.json({ held: true }, 200);
  })
  // Lift a hold. If the account was deleted and its grace period is over, the next purge removes it.
  .post("/users/:id/hold/lift", zValidator("json", reasonBody), async (c) => {
    const admin = c.get("user");
    const { reason } = c.req.valid("json");
    const lifted = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ id: user.id, email: user.email })
        .from(user)
        .innerJoin(legalHold, eq(legalHold.userId, user.id))
        .where(eq(user.id, c.req.param("id")));
      if (!target) return false;
      await tx.delete(legalHold).where(eq(legalHold.userId, target.id));
      await audit({ userId: target.id, userEmail: target.email, action: "hold_lifted", actor: admin, reason }, tx);
      return true;
    });
    if (!lifted) return c.json({ error: "not_held" }, 404);
    return c.json({ held: false }, 200);
  })
  // Everything stored for one account, as a JSON download. Each export is logged.
  .get("/users/:id/export", async (c) => {
    const admin = c.get("user");
    const data = await exportAccount(c.req.param("id"));
    if (!data) return c.json({ error: "not_found" }, 404);
    await audit({ userId: data.user.id, userEmail: data.user.email, action: "exported", actor: admin });
    const filename = `1stplate-account-${data.user.id}-${data.exportedAt.slice(0, 10)}.json`;
    return c.json(data, 200, {
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "no-store",
    });
  })
  // The account audit log, newest first: the latest 200 entries, or every entry for one account.
  .get("/audit", zValidator("query", auditQuery), async (c) => {
    const { userId: forUser } = c.req.valid("query");
    const base = db.select().from(accountAudit);
    const entries = await (forUser ? base.where(eq(accountAudit.userId, forUser)) : base)
      .orderBy(desc(accountAudit.createdAt))
      .limit(forUser ? 1000 : 200);
    return c.json({ entries }, 200);
  })
  // Run the purge now instead of waiting for the schedule.
  .post("/purge", async (c) => {
    const result = await runPurge(`requested by ${c.get("user").email}`);
    if (!result) return c.json({ error: "purge_failed" }, 500);
    return c.json(result, 200);
  });
