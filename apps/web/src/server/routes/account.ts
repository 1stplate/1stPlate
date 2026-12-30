import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { accountState, audit, GRACE_DAYS, purgeDate } from "../account-deletion";
import { exportAccount } from "../account-export";
import { isAdmin } from "../admin";
import { auth } from "../auth";
import { deleteChatsAboutUser } from "../client-ai";
import { db } from "../db";
import { sendAccountDeletionEmail } from "../email";
import { type AuthEnv, requireSession, requireUser, sessionOnly } from "./_auth";

const { user, account, profile } = schema;

/** What an account without a password types to confirm. */
export const DELETE_CONFIRMATION = "DELETE";

/** Whether the account signs in with a password (Better Auth's "credential" account). */
async function hasPassword(userId: string) {
  const [row] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential"), isNotNull(account.password)));
  return Boolean(row);
}

const deleteBody = z.object({
  password: z.string().max(1024).optional(),
  confirm: z.string().max(100).optional(),
});

const signInUrl = () => new URL("/sign-in", process.env.BETTER_AUTH_URL).toString();

/**
 * Closing and restoring the signed-in account. The only part of the API a
 * closed account can use. See server/account-deletion.ts for the lifecycle.
 */
export const accountRoutes = new Hono<AuthEnv>()
  .get("/", requireSession, sessionOnly, async (c) => {
    const { id, deletionRequestedAt } = c.get("user");
    return c.json(
      {
        graceDays: GRACE_DAYS,
        deletionRequestedAt: deletionRequestedAt ? new Date(deletionRequestedAt).toISOString() : null,
        purgeAfter: deletionRequestedAt ? purgeDate(deletionRequestedAt).toISOString() : null,
        hasPassword: await hasPassword(id),
      },
      200,
    );
  })
  // Everything stored for the account, as a JSON download. Works while the account is closed, too.
  .get("/export", requireSession, sessionOnly, async (c) => {
    const data = await exportAccount(c.get("user").id, "owner");
    if (!data) return c.json({ error: "not_found" }, 404);
    return c.json(data, 200, {
      "Content-Disposition": `attachment; filename="1stplate-data-${data.exportedAt.slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    });
  })
  // Close the account now; it is purged after the grace period unless restored.
  .post("/delete", requireUser, sessionOnly, zValidator("json", deleteBody), async (c) => {
    const me = c.get("user");
    const body = c.req.valid("json");
    // Deleting the admin account would hand the instance to someone else (see server/admin.ts).
    if (await isAdmin(me)) return c.json({ error: "admin_account" }, 403);

    if (await hasPassword(me.id)) {
      if (!body.password) return c.json({ error: "wrong_password" }, 400);
      try {
        await auth.api.verifyPassword({ body: { password: body.password }, headers: c.req.raw.headers });
      } catch {
        return c.json({ error: "wrong_password" }, 400);
      }
    } else if (body.confirm?.trim().toUpperCase() !== DELETE_CONFIRMATION) {
      return c.json({ error: "confirmation_required" }, 400);
    }

    const requestedAt = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(user)
        .set({ deletionRequestedAt: new Date() })
        .where(and(eq(user.id, me.id), isNull(user.deletionRequestedAt)))
        .returning({ email: user.email, deletionRequestedAt: user.deletionRequestedAt });
      if (!row?.deletionRequestedAt) return null;
      await deleteChatsAboutUser(tx, me.id);
      await audit(
        { userId: me.id, userEmail: row.email, action: "deletion_requested", actor: { id: me.id, email: row.email } },
        tx,
      );
      return row.deletionRequestedAt;
    });
    if (!requestedAt) return c.json({ error: "account_closed" }, 409);

    // Signed out everywhere, this browser included.
    await (await auth.$context).internalAdapter.deleteUserSessions(me.id);

    const purgeAfter = purgeDate(requestedAt);
    const [prefs] = await db.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, me.id));
    const when = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "long",
      timeZone: prefs?.timezone ?? "UTC",
    }).format(purgeAfter);
    sendAccountDeletionEmail(me.email, me.name, when, signInUrl());

    return c.json({ purgeAfter: purgeAfter.toISOString() }, 200);
  })
  // Cancel the deletion. Doing it twice is harmless.
  .post("/restore", requireSession, sessionOnly, async (c) => {
    const me = c.get("user");
    if (accountState(me) === "closed") {
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(user)
          .set({ deletionRequestedAt: null })
          .where(and(eq(user.id, me.id), isNotNull(user.deletionRequestedAt)))
          .returning({ email: user.email });
        if (row) await audit({ userId: me.id, userEmail: row.email, action: "restored", actor: { id: me.id, email: row.email } }, tx);
      });
    }
    return c.json({ restored: true }, 200);
  });
