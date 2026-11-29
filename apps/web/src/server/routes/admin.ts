import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { accountState, audit, deleteAccountNow, purgeDate, runPurge } from "../account-deletion";
import { isAdmin } from "../admin";
import { exportAccount } from "../account-export";
import { MAX_KEY_DAYS, TIER_NAMES, TIERS } from "@/lib/plans";
import { db } from "../db";
import { canIssueLicenses, issueLicense } from "../license";
import { mediaStorage } from "../media-storage";
import { CONTENT_TYPE, fullKey, isHeld, uploadsStatus } from "../photos";
import { effectiveTier, plansEnforced } from "../plans";
import { strengthProfile } from "../strength";
import { type AuthEnv, requireAdmin, requireUser, sessionOnly } from "./_auth";

const { user, session, workout, legalHold, accountAudit, plan, progressPhoto, liftReview, exercise } = schema;

/** Instance administration. Only the admin account (see `server/admin.ts`) gets in. */
// Drizzle leaves columns unqualified in a single-table select, so inside the
// subqueries a bare user.id would resolve to session.id / workout.id instead.
const userId = sql.raw(`"user"."id"`);

const reasonBody = z.object({ reason: z.string().trim().min(3).max(2000) });
/** `email` must match the account's, typed by the admin to confirm. */
const deleteUserBody = z.object({ reason: z.string().trim().min(3).max(2000), email: z.string().trim().max(320) });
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

const photoAction = z.object({
  reason: z.string().trim().min(3).max(2000),
  /** Quarantine instead of remove: preserved, hidden from the owner, account held. For suspected illegal content. */
  quarantine: z.boolean().default(false),
});
const photoParam = z.object({ id: z.uuid() });

const reviewBody = z.object({
  approve: z.boolean(),
  /** Shown to the lifter. Required when rejecting. */
  note: z.string().trim().max(1000).optional(),
});

const DAY = 24 * 60 * 60 * 1000;
/** How a photo is named in the account log. */
const photoRef = (id: string, reason: string) => `Photo ${id.slice(0, 8)}: ${reason}`;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

export const adminRoutes = new Hono<AuthEnv>()
  .use(requireUser, sessionOnly, requireAdmin)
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
        photos: sql<number>`(select count(*) from ${progressPhoto} where ${progressPhoto.userId} = ${userId}
          and ${progressPhoto.deletedAt} is null)`.mapWith(Number),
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
    return c.json(
      { users, plans: { enforced: plansEnforced(), canIssueLicenses: canIssueLicenses() }, photoUploads: uploadsStatus() },
      200,
    );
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
  // Permanently delete an account now, without the 30-day grace period.
  .post("/users/:id/delete", zValidator("json", deleteUserBody), async (c) => {
    const admin = c.get("user");
    const { reason, email } = c.req.valid("json");
    const [target] = await db.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, c.req.param("id")));
    if (!target) return c.json({ error: "not_found" }, 404);
    if (email.toLowerCase() !== target.email.toLowerCase()) return c.json({ error: "email_mismatch" }, 400);
    // Deleting the admin account would hand the instance to someone else (see server/admin.ts).
    if (await isAdmin(target)) return c.json({ error: "admin_account" }, 403);
    const outcome = await deleteAccountNow(target.id, admin, reason);
    if (outcome === "not_found") return c.json({ error: "not_found" }, 404);
    if (outcome === "held") return c.json({ error: "held" }, 409);
    return c.json({ deleted: true }, 200);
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
  // An account's photos for moderation: details only, never the images. Includes deleted and quarantined ones.
  .get("/users/:id/photos", async (c) => {
    const photos = await db
      .select({
        id: progressPhoto.id,
        takenAt: progressPhoto.takenAt,
        pose: progressPhoto.pose,
        status: progressPhoto.status,
        statusReason: progressPhoto.statusReason,
        statusByEmail: progressPhoto.statusByEmail,
        statusAt: progressPhoto.statusAt,
        bytes: progressPhoto.bytes,
        createdAt: progressPhoto.createdAt,
        deletedAt: progressPhoto.deletedAt,
      })
      .from(progressPhoto)
      .where(eq(progressPhoto.userId, c.req.param("id")))
      .orderBy(desc(progressPhoto.createdAt))
      .limit(2000);
    return c.json({ photos }, 200);
  })
  // Look at one photo to review a report. Every view is logged. Quarantined photos are never shown, not even here.
  .get("/photos/:id/image", zValidator("param", photoParam), async (c) => {
    const admin = c.get("user");
    const [row] = await db
      .select({ storageKey: progressPhoto.storageKey, status: progressPhoto.status, userId: user.id, email: user.email })
      .from(progressPhoto)
      .innerJoin(user, eq(user.id, progressPhoto.userId))
      .where(eq(progressPhoto.id, c.req.valid("param").id));
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.status === "quarantined") return c.json({ error: "quarantined" }, 403);
    const bytes = await mediaStorage()?.get(fullKey(row.storageKey));
    if (!bytes) return c.json({ error: "file_missing" }, 404);
    await audit({
      userId: row.userId,
      userEmail: row.email,
      action: "photo_viewed",
      actor: admin,
      reason: photoRef(c.req.valid("param").id, "viewed for review"),
    });
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { "Content-Type": CONTENT_TYPE, "Cache-Control": "no-store" });
  })
  // Take a photo down. Quarantine also puts the account under legal hold so nothing is purged.
  .post("/photos/:id/remove", zValidator("param", photoParam), zValidator("json", photoAction), async (c) => {
    const admin = c.get("user");
    const { id } = c.req.valid("param");
    const { reason, quarantine } = c.req.valid("json");
    const status = quarantine ? ("quarantined" as const) : ("removed" as const);
    const done = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(progressPhoto)
        .set({ status, statusReason: reason, statusById: admin.id, statusByEmail: admin.email, statusAt: new Date() })
        .where(eq(progressPhoto.id, id))
        .returning({ userId: progressPhoto.userId });
      if (!row) return false;
      const [owner] = await tx.select({ email: user.email }).from(user).where(eq(user.id, row.userId));
      const entry = { userId: row.userId, userEmail: owner.email, actor: admin };
      await audit({ ...entry, action: quarantine ? "photo_quarantined" : "photo_removed", reason: photoRef(id, reason) }, tx);
      if (quarantine) {
        const placed = await tx
          .insert(legalHold)
          .values({ userId: row.userId, reason: photoRef(id, `quarantined: ${reason}`), placedById: admin.id, placedByEmail: admin.email })
          .onConflictDoNothing()
          .returning({ userId: legalHold.userId });
        if (placed.length) await audit({ ...entry, action: "hold_placed", reason: photoRef(id, `quarantined: ${reason}`) }, tx);
      }
      return true;
    });
    if (!done) return c.json({ error: "not_found" }, 404);
    return c.json({ status }, 200);
  })
  // Undo a takedown made in error. A hold placed with a quarantine stays until lifted on its own.
  .post("/photos/:id/restore", zValidator("param", photoParam), zValidator("json", reasonBody), async (c) => {
    const admin = c.get("user");
    const { id } = c.req.valid("param");
    const { reason } = c.req.valid("json");
    const done = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(progressPhoto)
        .set({ status: "ready", statusReason: null, statusById: admin.id, statusByEmail: admin.email, statusAt: new Date() })
        .where(and(eq(progressPhoto.id, id), isNull(progressPhoto.deletedAt), sql`${progressPhoto.status} <> 'ready'`))
        .returning({ userId: progressPhoto.userId });
      if (!row) return false;
      const [owner] = await tx.select({ email: user.email }).from(user).where(eq(user.id, row.userId));
      await audit(
        { userId: row.userId, userEmail: owner.email, action: "photo_restored", actor: admin, reason: photoRef(id, reason) },
        tx,
      );
      return true;
    });
    if (!done) return c.json({ error: "not_found" }, 404);
    return c.json({ status: "ready" }, 200);
  })
  // Lift videos waiting for a verdict, oldest first, with what the lifter weighs and how old they are.
  .get("/lift-reviews", async (c) => {
    const rows = await db
      .select({
        id: liftReview.id,
        userId: liftReview.userId,
        name: user.name,
        email: user.email,
        exercise: exercise.name,
        weightKg: liftReview.weightKg,
        reps: liftReview.reps,
        e1rmKg: liftReview.e1rmKg,
        videoBytes: liftReview.videoBytes,
        createdAt: liftReview.createdAt,
      })
      .from(liftReview)
      .innerJoin(user, eq(user.id, liftReview.userId))
      .innerJoin(exercise, eq(exercise.id, liftReview.exerciseId))
      .where(eq(liftReview.status, "pending"))
      .orderBy(liftReview.createdAt);
    const reviews = await Promise.all(rows.map(async (r) => ({ ...r, lifter: await strengthProfile(r.userId) })));
    return c.json({ reviews }, 200);
  })
  .get("/lift-reviews/:id/video", zValidator("param", photoParam), async (c) => {
    const [row] = await db
      .select({ videoKey: liftReview.videoKey, videoType: liftReview.videoType })
      .from(liftReview)
      .where(eq(liftReview.id, c.req.valid("param").id));
    const file = row?.videoKey ? await mediaStorage()?.getStream(row.videoKey) : null;
    if (!row || !file) return c.json({ error: "not_found" }, 404);
    return c.body(file.body, 200, {
      "Content-Type": row.videoType ?? "application/octet-stream",
      "Content-Length": String(file.bytes),
      "Cache-Control": "no-store",
    });
  })
  // Approve or reject. The video is deleted either way, unless the account is held.
  .post("/lift-reviews/:id", zValidator("param", photoParam), zValidator("json", reviewBody), async (c) => {
    const admin = c.get("user");
    const { approve, note } = c.req.valid("json");
    if (!approve && !note) return c.json({ error: "note_required" }, 400);
    const row = await db.transaction(async (tx) => {
      const [done] = await tx
        .update(liftReview)
        .set({
          status: approve ? "approved" : "rejected",
          note: note || null,
          reviewedById: admin.id,
          reviewedByEmail: admin.email,
          reviewedAt: new Date(),
        })
        .where(and(eq(liftReview.id, c.req.valid("param").id), eq(liftReview.status, "pending")))
        .returning({ userId: liftReview.userId, videoKey: liftReview.videoKey, exerciseId: liftReview.exerciseId, e1rmKg: liftReview.e1rmKg });
      if (!done) return null;
      const [owner] = await tx.select({ email: user.email }).from(user).where(eq(user.id, done.userId));
      const [ex] = await tx.select({ name: exercise.name }).from(exercise).where(eq(exercise.id, done.exerciseId));
      await audit(
        {
          userId: done.userId,
          userEmail: owner.email,
          action: approve ? "lift_approved" : "lift_rejected",
          actor: admin,
          reason: `${ex.name}, ${Math.round(done.e1rmKg)} kg estimated 1RM${note ? `: ${note}` : ""}`,
        },
        tx,
      );
      return done;
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.videoKey && !(await isHeld(row.userId))) {
      await mediaStorage()?.delete(row.videoKey);
      await db.update(liftReview).set({ videoKey: null }).where(eq(liftReview.id, c.req.valid("param").id));
    }
    return c.json({ status: approve ? "approved" : "rejected" }, 200);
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
