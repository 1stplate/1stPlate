// Account deletion: closing an account, the 30-day grace period, legal holds
// and the purge. No "server-only" here: the purge schedule is started from
// instrumentation, which is not bundled with the react-server condition.
import { schema } from "@1stplate/db";
import { and, eq, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { deleteChatsAboutUser } from "./client-ai";
import { db } from "./db";
import { mediaStorage } from "./media-storage";

const { user, session, verification, legalHold, accountAudit, food, goal, recipeIngredient, template, workout } = schema;

/** Days between closing an account and purging it. */
export const GRACE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

/**
 * `active`: in use. `closed`: deleted by its user and inside the grace period;
 * it can sign in only to restore. `gone`: past the grace period. Normally
 * purged by then; if a legal hold keeps the row, it behaves exactly as if it
 * had been purged, so the user never learns about the hold.
 */
export type AccountState = "active" | "closed" | "gone";

/** When a closed account is purged. */
export const purgeDate = (requestedAt: Date | string) => new Date(new Date(requestedAt).getTime() + GRACE_DAYS * DAY);

export function accountState(u: { deletionRequestedAt?: Date | string | null }, now = Date.now()): AccountState {
  if (!u.deletionRequestedAt) return "active";
  return purgeDate(u.deletionRequestedAt).getTime() > now ? "closed" : "gone";
}

/** Accounts closed before this moment are past their grace period. */
const graceCutoff = () => new Date(Date.now() - GRACE_DAYS * DAY);

/** The state of the account with this email, or null when there is none. */
export async function accountStateByEmail(email: string) {
  const [row] = await db
    .select({ deletionRequestedAt: user.deletionRequestedAt })
    .from(user)
    .where(eq(user.email, email.trim().toLowerCase()));
  return row ? accountState(row) : null;
}

export async function accountStateById(id: string) {
  const [row] = await db.select({ deletionRequestedAt: user.deletionRequestedAt }).from(user).where(eq(user.id, id));
  return row ? accountState(row) : null;
}

export type AuditAction = (typeof accountAudit.action.enumValues)[number];
type Executor = Pick<typeof db, "insert">;

/** Append to the account audit log. Pass a transaction to make it part of the change it records. */
export async function audit(
  entry: {
    userId: string;
    userEmail: string;
    action: AuditAction;
    actor?: { id: string; email: string } | null;
    reason?: string | null;
  },
  executor: Executor = db,
) {
  await executor.insert(accountAudit).values({
    userId: entry.userId,
    userEmail: entry.userEmail,
    action: entry.action,
    actorId: entry.actor?.id ?? null,
    actorEmail: entry.actor?.email ?? null,
    reason: entry.reason ?? null,
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deletes a user row, which cascades to everything it owns. What points at
 * the user's own exercises and foods goes first: those keys don't cascade, so
 * they would stop the delete.
 */
async function deleteUser(tx: Tx, id: string) {
  await deleteChatsAboutUser(tx, id);
  await tx.delete(workout).where(eq(workout.userId, id));
  await tx.delete(template).where(eq(template.userId, id));
  await tx.delete(goal).where(eq(goal.userId, id));
  await tx.delete(recipeIngredient).where(inArray(recipeIngredient.recipeId, tx.select({ id: food.id }).from(food).where(eq(food.ownerId, id))));
  await tx.delete(user).where(eq(user.id, id));
}

/** Arbitrary constant; one purge at a time across instances and triggers. */
const PURGE_LOCK_KEY = 1_764_288_000;

export type PurgeResult = {
  /** False when another purge was already running; nothing was done. */
  ran: boolean;
  purged: number;
  /** Past the grace period but kept by a legal hold. */
  held: number;
  /** Purges that failed and were rolled back; they are retried next run. */
  failed: number;
};

/**
 * Permanently delete every account whose grace period has passed and that is
 * not under a legal hold. Deleting the user row cascades to everything it
 * owns (see docs/data-model.md); its stored files are deleted after. Safe to run at any time and as often as you
 * like: an account is only ever purged once, and a failed purge is rolled
 * back and retried on the next run.
 */
export async function purgeClosedAccounts(): Promise<PurgeResult> {
  const purgedIds: string[] = [];
  const result = await db.transaction(async (tx) => {
    const [{ locked }] = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(${PURGE_LOCK_KEY}) as locked`,
    );
    if (!locked) return { ran: false, purged: 0, held: 0, failed: 0 };

    const cutoff = graceCutoff();
    const pastGrace = and(isNotNull(user.deletionRequestedAt), lte(user.deletionRequestedAt, cutoff));
    // Qualified by hand: Drizzle leaves columns bare in a single-table select.
    const notHeld = sql`not exists (select 1 from ${legalHold} where ${legalHold}.user_id = "user"."id")`;

    // Held accounts stay, but nobody may stay signed in to them.
    await tx.delete(session).where(
      sql`${session.userId} in (${tx.select({ id: user.id }).from(user).where(pastGrace)})`,
    );

    const due = await tx.select({ id: user.id }).from(user).where(and(pastGrace, notHeld));
    const [{ held }] = await tx
      .select({ held: sql<number>`count(*)`.mapWith(Number) })
      .from(user)
      .innerJoin(legalHold, eq(legalHold.userId, user.id))
      .where(pastGrace);

    let purged = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        // A savepoint per account, so one failure doesn't undo the others.
        const done = await tx.transaction(async (sp) => {
          // Lock the row and check again: it may have been restored or held since.
          const [row] = await sp
            .select({ id: user.id, email: user.email })
            .from(user)
            .where(and(eq(user.id, id), pastGrace, notHeld))
            .for("update");
          if (!row) return false;
          await audit({ userId: row.id, userEmail: row.email, action: "purged" }, sp);
          // Not linked by a foreign key: Better Auth's password-reset tokens
          // carry the user id as their value. They expire within the hour anyway.
          await sp.delete(verification).where(or(eq(verification.value, row.id), eq(verification.identifier, row.email)));
          // Cascades to every table that references the user. A legal hold's
          // `restrict` key makes this fail rather than delete a held account.
          await deleteUser(sp, row.id);
          return true;
        });
        if (done) {
          purged += 1;
          purgedIds.push(id);
        }
      } catch (err) {
        failed += 1;
        console.error(`[purge] account ${id} could not be purged:`, err);
      }
    }
    return { ran: true, purged, held, failed };
  });
  await deleteMedia(purgedIds);
  return result;
}

/**
 * Permanently delete one account now, skipping the grace period: the admin's
 * way to remove spam or an account its owner asked to be rid of. Refuses an
 * account under legal hold. Logged as a purge by the admin, with the reason.
 */
export async function deleteAccountNow(id: string, actor: { id: string; email: string }, reason: string) {
  const outcome = await db.transaction(async (tx) => {
    // Waits for a running purge rather than racing it.
    await tx.execute(sql`select pg_advisory_xact_lock(${PURGE_LOCK_KEY})`);
    const [row] = await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, id)).for("update");
    if (!row) return "not_found" as const;
    const [held] = await tx.select({ userId: legalHold.userId }).from(legalHold).where(eq(legalHold.userId, id));
    if (held) return "held" as const;
    await audit({ userId: row.id, userEmail: row.email, action: "purged", actor, reason }, tx);
    await tx.delete(verification).where(or(eq(verification.value, row.id), eq(verification.identifier, row.email)));
    await deleteUser(tx, row.id);
    return "deleted" as const;
  });
  if (outcome === "deleted") await deleteMedia([id]);
  return outcome;
}

/**
 * Delete the stored files (progress photos) of purged accounts, once their
 * rows are gone for good. Every file lives under `<userId>/`. A failure is
 * logged, not retried: the rows are already gone, so the files are orphans
 * that `docs/operations.md` says how to clear by hand.
 */
async function deleteMedia(userIds: string[]) {
  const storage = mediaStorage();
  if (!storage) return;
  for (const id of userIds) {
    try {
      await storage.deletePrefix(`${id}/`);
    } catch (err) {
      console.error(`[purge] files of account ${id} could not be deleted; remove ${id}/ from media storage by hand:`, err);
    }
  }
}

/** Run the purge now and log what it did. Never throws. */
export async function runPurge(trigger: string) {
  try {
    const result = await purgeClosedAccounts();
    if (!result.ran) console.info(`[purge] ${trigger}: another purge is running, skipped`);
    else console.info(`[purge] ${trigger}: purged ${result.purged}, held ${result.held}, failed ${result.failed}`);
    return result;
  } catch (err) {
    console.error(`[purge] ${trigger} failed:`, err);
    return null;
  }
}

const PURGE_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * Purge a minute after the server starts and every six hours while it runs.
 * Enough on its own for an always-on server; the hosted instance stops when
 * idle, so a daily GitHub Actions job also calls the purge endpoint (see
 * docs/operations.md). The timers don't keep the process alive.
 */
export function startPurgeSchedule() {
  setTimeout(() => void runPurge("on boot"), 60_000).unref();
  setInterval(() => void runPurge("scheduled"), PURGE_EVERY_MS).unref();
}
