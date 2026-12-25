import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { schema } from "@1stplate/db";
import { and, eq, gt, isNull, lt, or } from "drizzle-orm";
import { db } from "./db";

const { aiKey, apiToken, oauthAccessToken, oauthConsent, oauthRefreshToken, user, webhook } = schema;

/**
 * Cut off every personal access token, connected app, webhook and AI key of an
 * account, e.g. after a password reset, when whoever had the old password may
 * have made some. Webhooks are switched off, not deleted.
 */
export async function revokeAllAccess(userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(apiToken).where(eq(apiToken.userId, userId));
    await tx.delete(oauthAccessToken).where(eq(oauthAccessToken.userId, userId));
    await tx.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId));
    await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId));
    await tx.delete(aiKey).where(eq(aiKey.userId, userId));
    await tx.update(webhook).set({ disabledAt: new Date() }).where(and(eq(webhook.userId, userId), isNull(webhook.disabledAt)));
  });
}

/** Every personal access token starts with this, so secret scanners and our middleware can spot one. */
export const TOKEN_PREFIX = "1sp_";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new token: the secret to show once, and what to store. */
export function newToken() {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return { token, tokenHash: hash(token), hint: token.slice(-4) };
}

/** Writing `lastUsedAt` on every request would be a write per call; once a minute is plenty. */
const TOUCH_MS = 60_000;

/** The account a personal access token belongs to, or null when it is unknown or expired. */
export async function userForToken(token: string) {
  if (!token.startsWith(TOKEN_PREFIX) || token.length > 200) return null;
  const now = new Date();
  const [row] = await db
    .select({ tokenId: apiToken.id, lastUsedAt: apiToken.lastUsedAt, user })
    .from(apiToken)
    .innerJoin(user, eq(user.id, apiToken.userId))
    .where(and(eq(apiToken.tokenHash, hash(token)), or(isNull(apiToken.expiresAt), gt(apiToken.expiresAt, now))));
  if (!row) return null;
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_MS) {
    await db
      .update(apiToken)
      .set({ lastUsedAt: now })
      .where(and(eq(apiToken.id, row.tokenId), or(isNull(apiToken.lastUsedAt), lt(apiToken.lastUsedAt, new Date(now.getTime() - TOUCH_MS)))));
  }
  return row.user;
}

/** The bearer token on a request, if any. */
export function bearerOf(headers: Headers) {
  const value = headers.get("authorization");
  const match = value?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1];
}
