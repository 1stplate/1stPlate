import "server-only";
import { schema } from "@1stplate/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { mondayOf } from "@/lib/programs";
import { openClient } from "./client-ai";
import { db } from "./db";
import { assignProgram, forClient, linksOf, personFor } from "./people";
import { ApiError } from "./routes/_shared";
import { complete, createProgram, type ProgramContent } from "./routes/programs";

const { coachChange, template } = schema;

/**
 * Programs the AI coach drafts for a client. A draft is a `coach_change`
 * waiting for a yes: `apply` holds it, only the coach sees it, and it goes to
 * the client when the coach assigns it. Deleting the chat deletes it.
 */
export const DRAFT_TOOL = "draft_client_program";

type Change = typeof coachChange.$inferSelect;
type Coach = { id: string; name: string };
type Draft = { clientId: string; program: ProgramContent };
const draftOf = (change: Change) => (change.apply as { args: Draft }).args;
const isOpen = (chatId: string) => and(eq(coachChange.chatId, chatId), eq(coachChange.tool, DRAFT_TOOL), eq(coachChange.status, "confirm"));

class Rollback extends Error {}

/** Checks a draft by assigning it for real and undoing that, so a problem shows now and not when the coach assigns it. */
async function check(coach: Coach, clientId: string, program: ProgramContent) {
  const them = await personFor(coach.id, clientId, "training");
  try {
    await db.transaction(async (tx) => {
      await createProgram(tx, them.id, { ...(await forClient(tx, { from: coach.id, to: them.id }, coach.name, fresh(program))), coachLinkId: them.linkId });
      throw new Rollback();
    });
  } catch (err) {
    if (!(err instanceof Rollback)) throw err;
  }
  return them;
}

/** For the client: new session ids, and no event, as theirs isn't the coach's to pick. */
const fresh = (p: ProgramContent): ProgramContent => ({ ...p, eventId: null, sessions: p.sessions.map((s) => ({ ...s, id: undefined })) });
/** For the draft: session ids that stay put while it's edited. */
const tidy = (p: ProgramContent): ProgramContent => ({
  ...p,
  eventId: null,
  startDay: p.startDay && mondayOf(p.startDay),
  sessions: p.sessions
    .map((s) => ({ ...s, id: crypto.randomUUID() }))
    .sort((a, b) => a.week - b.week || a.weekday - b.weekday),
});

/** Saves the AI's draft. It takes the place of an earlier one in this chat for the same client that is still waiting. */
export async function createDraft(coach: Coach, chatId: string, toolUseId: string, { clientId, program }: Draft) {
  if (!(await db.transaction((tx) => openClient(tx, coach.id, chatId, clientId)))) throw new ApiError(404, "client_not_found");
  const them = await check(coach, clientId, program);
  return db.transaction(async (tx) => {
    const waiting = await tx.select().from(coachChange).where(isOpen(chatId)).for("update");
    const old = waiting.filter((c) => draftOf(c).clientId === clientId).map((c) => c.id);
    if (old.length) await tx.update(coachChange).set({ status: "declined" }).where(inArray(coachChange.id, old));
    const [change] = await tx
      .insert(coachChange)
      .values({
        chatId,
        userId: coach.id,
        toolUseId,
        tool: DRAFT_TOOL,
        summary: `Program for ${them.name}: ${program.name}`,
        status: "confirm",
        apply: { tool: DRAFT_TOOL, args: { clientId, program: tidy(program) } },
      })
      .returning();
    return change;
  });
}

/** The latest draft in a chat that is still waiting, for the AI to read before changing it. */
export async function waitingDraft(chatId: string) {
  const [change] = await db.select().from(coachChange).where(isOpen(chatId)).orderBy(desc(coachChange.createdAt)).limit(1);
  if (!change) return null;
  // With exercise names, as the coach may have picked other ones.
  const { program } = await readDraft(change);
  return { clientId: draftOf(change).clientId, program };
}

/** A draft as the app shows it, in the shape of a program. */
export async function readDraft(change: Change) {
  const { clientId, program } = draftOf(change);
  const [client] = await linksOf(change.userId, clientId);
  if (!client) throw new ApiError(404, "not_found");
  const templateIds = [...new Set(program.sessions.flatMap((s) => s.templateId ?? []))];
  const templates = templateIds.length ? await db.select({ id: template.id, name: template.name }).from(template).where(inArray(template.id, templateIds)) : [];
  const sessions = await complete(
    db,
    program.sessions.map((s) => ({
      ...s,
      id: s.id!,
      programId: change.id,
      templateName: templates.find((t) => t.id === s.templateId)?.name ?? null,
      doneAt: null,
      workoutId: null,
    })),
  );
  return {
    chatId: change.chatId,
    status: change.status,
    client: { id: client.id, name: client.name },
    program: { ...program, id: change.id, eventId: null, event: null, coach: null, updatedAt: change.updatedAt, sessions },
  };
}

/** Saves the coach's own edits. Undefined when it was already assigned or discarded. */
export async function saveDraft(coach: Coach, change: Change, program: ProgramContent) {
  const { clientId } = draftOf(change);
  const them = await check(coach, clientId, program);
  const [row] = await db
    .update(coachChange)
    .set({
      summary: `Program for ${them.name}: ${program.name}`,
      apply: { tool: DRAFT_TOOL, args: { clientId, program: { ...program, eventId: null, sessions: program.sessions.map((s) => ({ ...s, id: s.id ?? crypto.randomUUID() })) } } },
      told: false,
    })
    .where(and(eq(coachChange.id, change.id), eq(coachChange.status, "confirm")))
    .returning();
  return row;
}

/** Gives the draft to the client. */
export async function assignDraft(coach: Coach, change: Change) {
  const { clientId, program } = draftOf(change);
  return assignProgram(coach, clientId, fresh(program));
}

export const draftInput = (content: z.ZodType<ProgramContent>) => z.object({ clientId: z.uuid().describe("From list_clients"), program: content });
