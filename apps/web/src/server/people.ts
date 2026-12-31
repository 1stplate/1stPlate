import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { schema } from "@1stplate/db";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import type { ShareId, Shares } from "@/lib/people";
import { db } from "./db";
import { sendPush } from "./notifications";
import { ApiError, type Tx } from "./routes/_shared";
import { createProgram, type ProgramContent } from "./routes/programs";
import { createTemplate, readTemplate } from "./routes/templates";
import { emit } from "./webhooks";

const { exercise, personLink, template, templateFolder, user } = schema;

export const hashInvite = (token: string) => createHash("sha256").update(token).digest("hex");
export const newInviteToken = () => randomBytes(32).toString("base64url");

/** What the other person is to the viewer. */
export type Role = "buddy" | "coach" | "client";

/** The viewer's live links. People whose account is closed are left out. */
export async function linksOf(userId: string, linkId?: string) {
  const rows = await db
    .select({ id: personLink.id, kind: personLink.kind, aId: personLink.aId, shares: personLink.shares, since: personLink.createdAt, otherId: user.id, name: user.name })
    .from(personLink)
    .innerJoin(user, and(or(eq(user.id, personLink.aId), eq(user.id, personLink.bId)), ne(user.id, userId)))
    .where(
      and(
        or(eq(personLink.aId, userId), eq(personLink.bId, userId)),
        linkId ? eq(personLink.id, linkId) : undefined,
        isNull(personLink.deletedAt),
        isNull(user.deletionRequestedAt),
      ),
    )
    .orderBy(user.name);
  return rows.map(({ kind, aId, ...r }) => ({ ...r, role: (kind === "buddy" ? "buddy" : aId === userId ? "client" : "coach") as Role }));
}

/**
 * The other person, if the viewer may see this part of their data. Every read
 * of someone else's data goes through here. Buddies see workouts; a coach sees
 * what the client shares; a client sees nothing of their coach's.
 */
export async function personFor(viewerId: string, linkId: string, part: ShareId | "workouts") {
  const [link] = await linksOf(viewerId, linkId);
  const shares: Partial<Shares> = link?.shares ?? {};
  const allowed =
    link?.role === "buddy" ? part === "workouts" : link?.role === "client" && shares[part === "workouts" ? "training" : part] === true;
  if (!link || !allowed) throw new ApiError(404, "not_found");
  return { linkId: link.id, id: link.otherId, name: link.name, role: link.role, shares };
}

type Ids = { from: string; to: string };

/** Exercise ids `to` can use. Custom ones of `from` are matched by name, or copied. */
async function exercisesFor(tx: Tx, { from, to }: Ids, ids: string[]) {
  const map = new Map<string, string>();
  for (const id of new Set(ids)) {
    const [e] = await tx.select().from(exercise).where(eq(exercise.id, id));
    if (!e || (e.ownerId !== null && e.ownerId !== from && e.ownerId !== to)) throw new ApiError(400, "unknown_exercise");
    if (e.ownerId !== from) {
      map.set(id, id);
      continue;
    }
    const [same] = await tx
      .select({ id: exercise.id })
      .from(exercise)
      .where(and(eq(exercise.ownerId, to), eq(exercise.name, e.name), eq(exercise.trackingType, e.trackingType), isNull(exercise.deletedAt)));
    if (same) {
      map.set(id, same.id);
      continue;
    }
    const { name, trackingType, category, primaryMuscle, secondaryMuscles, equipment, instructions } = e;
    const [made] = await tx
      .insert(exercise)
      .values({ ownerId: to, name, trackingType, category, primaryMuscle, secondaryMuscles, equipment, instructions })
      .returning({ id: exercise.id });
    map.set(id, made.id);
  }
  return map;
}

/** The folder a coach's templates land in, named after them. */
async function folderFor(tx: Tx, userId: string, name: string) {
  const [found] = await tx
    .select({ id: templateFolder.id })
    .from(templateFolder)
    .where(and(eq(templateFolder.userId, userId), eq(templateFolder.name, name), isNull(templateFolder.deletedAt)));
  if (found) return found.id;
  const [made] = await tx.insert(templateFolder).values({ userId, name, position: 1000 }).returning({ id: templateFolder.id });
  return made.id;
}

/** Copies one of the coach's templates to the client. */
export async function giveTemplate(tx: Tx, ids: Ids, coachName: string, templateId: string) {
  const source = await readTemplate(tx, ids.from, templateId);
  if (!source) throw new ApiError(404, "not_found");
  const exercises = await exercisesFor(tx, ids, source.exercises.map((e) => e.exerciseId));
  return createTemplate(tx, ids.to, {
    name: source.name,
    notes: source.notes,
    folderId: await folderFor(tx, ids.to, coachName),
    supersets: source.supersets,
    exercises: source.exercises.map((e) => ({
      exerciseId: exercises.get(e.exerciseId)!,
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      intervals: e.intervals,
      progressionKg: e.progressionKg,
      notes: e.notes,
      sets: e.sets.map(({ setType, targetRepsMin, targetRepsMax, targetWeightKg, targetRpe, targetDurationS, targetDistanceM }) => ({
        setType,
        targetRepsMin,
        targetRepsMax,
        targetWeightKg,
        targetRpe,
        targetDurationS,
        targetDistanceM,
      })),
    })),
  });
}

/** A program written by a coach, with their templates and exercises copied to the client. */
export async function forClient(tx: Tx, ids: Ids, coachName: string, content: ProgramContent): Promise<ProgramContent> {
  const exercises = await exercisesFor(tx, ids, content.sessions.flatMap((s) => s.blocks.map((b) => b.exerciseId)));
  const templates = new Map<string, string>();
  for (const id of new Set(content.sessions.flatMap((s) => s.templateId ?? []))) {
    const [row] = await tx.select({ userId: template.userId }).from(template).where(eq(template.id, id));
    // Already the client's, from an earlier save. Saving checks it again.
    templates.set(id, row?.userId === ids.to ? id : (await giveTemplate(tx, ids, coachName, id)).id);
  }
  return {
    ...content,
    sessions: content.sessions.map((s) => ({
      ...s,
      templateId: s.templateId && templates.get(s.templateId)!,
      blocks: s.blocks.map((b) => ({ ...b, exerciseId: exercises.get(b.exerciseId)! })),
    })),
  };
}

/** Tells the client's devices and webhooks. Never holds up or fails the coach's request. */
export function tell(clientId: string, body: string, url: string, event: "program.created" | "program.updated" | "program.deleted" | "template.created", data: unknown) {
  sendPush(clientId, { title: "From your coach", body, url }).catch((e) => console.error("push failed", e));
  emit(clientId, event, data).catch((e) => console.error("webhook emit failed", e));
}

/** Gives a client a copy of a program and tells them. Only while they share training. */
export async function assignProgram(coach: { id: string; name: string }, linkId: string, content: ProgramContent) {
  const them = await personFor(coach.id, linkId, "training");
  const row = await db.transaction(async (tx) =>
    createProgram(tx, them.id, { ...(await forClient(tx, { from: coach.id, to: them.id }, coach.name, content)), coachLinkId: them.linkId }),
  );
  tell(them.id, `${coach.name} added a program: ${row.name}`, `/fitness/programs/${row.id}`, "program.created", row);
  return row;
}
