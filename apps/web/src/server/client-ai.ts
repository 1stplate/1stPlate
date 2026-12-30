import { schema } from "@1stplate/db";
import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { db } from "./db";
import type { Tx } from "./routes/_shared";

const { coachChat, coachChatClient, personLink, user } = schema;

/**
 * No "server-only" here: account-deletion.ts uses it outside the bundle.
 *
 * Letting a coach's AI read a client's data. The client turns it on
 * (`shares.ai`), and it covers only what they already share, without photos.
 * Every chat that reads a client is recorded, and deleted when they stop.
 */
export const AI_PARTS = ["training", "body", "sleep", "food", "mood"] as const;

const coaches = (coachId: string) => and(eq(personLink.kind, "coaching"), eq(personLink.aId, coachId), isNull(personLink.deletedAt), isNull(user.deletionRequestedAt));
const aiOn = sql`${personLink.shares} ->> 'ai' = 'true'`;

/** The person coaches someone, whether or not they let the AI in. */
export async function hasClients(coachId: string) {
  const [row] = await db.select({ id: personLink.id }).from(personLink).innerJoin(user, eq(user.id, personLink.bId)).where(coaches(coachId)).limit(1);
  return row !== undefined;
}

/** Clients who let this coach's AI read what they share. */
export function aiClients(coachId: string) {
  return db
    .select({ id: personLink.id, name: user.name, shares: personLink.shares })
    .from(personLink)
    .innerJoin(user, eq(user.id, personLink.bId))
    .where(and(coaches(coachId), aiOn))
    .orderBy(user.name);
}

/** The clients a chat has read. */
export function chatClients(chatId: string, executor: Pick<typeof db, "select"> = db) {
  return executor
    .select({ id: personLink.id, name: user.name })
    .from(coachChatClient)
    .innerJoin(personLink, eq(personLink.id, coachChatClient.linkId))
    .innerJoin(user, eq(user.id, personLink.bId))
    .where(eq(coachChatClient.chatId, chatId))
    .orderBy(user.name);
}

/**
 * Records that a chat is about to read a client. False when the client
 * doesn't allow it. The lock makes this wait for a change to sharing, or the
 * other way round, so no chat is missed when they turn it off.
 */
export async function openClient(tx: Tx, coachId: string, chatId: string, linkId: string) {
  const [link] = await tx
    .select({ id: personLink.id })
    .from(personLink)
    .innerJoin(user, eq(user.id, personLink.bId))
    .where(and(eq(personLink.id, linkId), coaches(coachId), aiOn))
    .for("share", { of: personLink });
  if (!link) return false;
  await tx.insert(coachChatClient).values({ chatId, linkId }).onConflictDoNothing();
  return true;
}

/** Deletes the coach's chats that read these clients. Lock or change the link first. */
export async function deleteChatsAbout(tx: Tx, links: SQL) {
  await tx.delete(coachChat).where(
    inArray(
      coachChat.id,
      tx.select({ id: coachChatClient.chatId }).from(coachChatClient).innerJoin(personLink, eq(personLink.id, coachChatClient.linkId)).where(links),
    ),
  );
}

/** For a client whose account closes. */
export async function deleteChatsAboutUser(tx: Tx, userId: string) {
  await tx.select({ id: personLink.id }).from(personLink).where(eq(personLink.bId, userId)).for("update");
  await deleteChatsAbout(tx, eq(personLink.bId, userId));
}
