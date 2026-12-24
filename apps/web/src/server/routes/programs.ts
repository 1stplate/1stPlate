import { schema } from "@1stplate/db";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, notInArray, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { buildStarter, fitToEvent, MAX_WEEKS, mondayOf, nextMonday, STARTER_IDS, STARTERS } from "@/lib/programs";
import { DAY_KEY, dayKey, weekdayOf } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { checkEvent } from "./events";
import { ApiError, checkExercises, excluded, type Tx } from "./_shared";
import { validate as zValidator } from "./_validate";

const { exercise, personLink, profile, program, programSession, template, trainingEvent, user, workout } = schema;
type Db = Tx | typeof db;

const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.string().regex(DAY_KEY).refine((d) => !Number.isNaN(Date.parse(d)), "Not a real day");

const blockBody = z.object({
  exerciseId: z.uuid(),
  sets: z.int().min(1).max(20).default(1),
  reps: z.int().min(1).max(1000).nullable().default(null),
  /** Share of their best estimated one-rep max: 0.8 is 80%. Sets the weight when the session starts. */
  percent: z.number().min(0.2).max(1.1).nullable().default(null),
  durationS: z.int().min(1).max(86_400).nullable().default(null),
  distanceM: z.number().min(1).max(1_000_000).nullable().default(null),
  notes: text(500).nullable().default(null),
});

const sessionBody = z
  .object({
    /** Keep the id of a session that already exists, or it loses its done mark. */
    id: z.uuid().optional(),
    /** From 0. */
    week: z.int().min(0).max(MAX_WEEKS - 1),
    /** 0 = Monday to 6 = Sunday. */
    weekday: z.int().min(0).max(6),
    name: text(120),
    notes: text(1000).nullable().default(null),
    /** A template to do, or `blocks`, or neither for something like a rest day. */
    templateId: z.uuid().nullable().default(null),
    blocks: z.array(blockBody).max(30).default([]),
  })
  .refine((s) => !(s.templateId && s.blocks.length > 0), { message: "Use templateId or blocks, not both", path: ["blocks"] });

const headBody = z.object({
  name: text(120),
  notes: text(2000).nullable().default(null),
  weeks: z.int().min(1).max(MAX_WEEKS),
  /** The day week 1 starts; moved back to its Monday. Null = not on the calendar. */
  startDay: day.nullable().default(null),
  /** What it leads up to. */
  eventId: z.uuid().nullable().default(null),
  /** Named stretches in order. Their weeks add up to `weeks`, or leave empty. */
  phases: z.array(z.object({ name: text(40), weeks: z.int().min(1).max(MAX_WEEKS) })).max(12).default([]),
  /** Every session, in any order. Ones left out are deleted. */
  sessions: z.array(sessionBody).max(MAX_WEEKS * 14).default([]),
});
export type ProgramContent = z.infer<typeof headBody>;

const whole = (p: Pick<ProgramContent, "weeks" | "phases" | "sessions">, ctx: z.RefinementCtx) => {
  if (p.phases.length > 0 && p.phases.reduce((n, x) => n + x.weeks, 0) !== p.weeks)
    ctx.addIssue({ code: "custom", path: ["phases"], message: "The phases' weeks must add up to weeks" });
  if (p.sessions.some((s) => s.week >= p.weeks)) ctx.addIssue({ code: "custom", path: ["sessions"], message: "A session's week is past the end" });
};
const contentBody = headBody.superRefine(whole);
const createBody = headBody.extend({ id: z.uuid().optional() }).superRefine(whole);

const patchBody = z.object({
  name: text(120).optional(),
  startDay: day.nullable().optional(),
  eventId: z.uuid().nullable().optional(),
});
const starterBody = z.object({
  /** Fit it to this event. */
  eventId: z.uuid().optional(),
  /** Without an event: the day to start. Defaults to the next Monday. */
  startDay: day.optional(),
});
const idParam = z.object({ id: z.uuid() });
const sessionParam = z.object({ id: z.uuid(), sessionId: z.uuid() });
const rangeQuery = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to && Date.parse(r.to) - Date.parse(r.from) <= 100 * 86_400_000, "Ask for at most 100 days");

const ownedBy = (userId: string, id: string) => and(eq(program.id, id), eq(program.userId, userId), isNull(program.deletedAt));

/**
 * The latest finished workout started from this session, if any. The outer
 * column is spelled out: Drizzle drops the table name in one-table queries,
 * and a bare "id" would be the workout's.
 */
const workoutOf = sql<string | null>`(select w.id from ${workout} w where w.program_session_id = "program_session"."id"
  and w.ended_at is not null and w.deleted_at is null order by w.started_at desc limit 1)`;

const sessionColumns = {
  id: programSession.id,
  programId: programSession.programId,
  week: programSession.week,
  weekday: programSession.weekday,
  name: programSession.name,
  notes: programSession.notes,
  templateId: template.id,
  templateName: template.name,
  blocks: programSession.blocks,
  doneAt: programSession.doneAt,
  workoutId: workoutOf,
};
const liveTemplate = and(eq(template.id, programSession.templateId), isNull(template.deletedAt));

/** Who assigned the program, if a coach did and their account is still here. */
const coachOf = sql<string | null>`(select u.name from ${personLink} l join ${user} u on u.id = l.a_id where l.id = "program"."coach_link_id")`;

type SessionRow = { blocks: (typeof programSession.$inferSelect)["blocks"]; doneAt: Date | null; workoutId: string | null };

/** Adds exercise names to blocks, and whether each session is done. */
async function complete<T extends SessionRow>(tx: Db, rows: T[]) {
  const ids = [...new Set(rows.flatMap((r) => r.blocks.map((b) => b.exerciseId)))];
  const found = ids.length
    ? await tx.select({ id: exercise.id, name: exercise.name, trackingType: exercise.trackingType }).from(exercise).where(inArray(exercise.id, ids))
    : [];
  const byId = new Map(found.map((e) => [e.id, e]));
  return rows.map(({ blocks, ...r }) => ({
    ...r,
    blocks: blocks.flatMap((b) => {
      const e = byId.get(b.exerciseId);
      return e ? [{ ...b, name: e.name, trackingType: e.trackingType }] : [];
    }),
    done: r.doneAt !== null || r.workoutId !== null,
  }));
}

/** A program with its event and sessions, in order. Undefined if not found. */
export async function readProgram(tx: Db, userId: string, id: string) {
  const [head] = await tx
    .select({
      id: program.id,
      name: program.name,
      notes: program.notes,
      weeks: program.weeks,
      startDay: program.startDay,
      phases: program.phases,
      eventId: program.eventId,
      coach: coachOf,
      event: { id: trainingEvent.id, name: trainingEvent.name, day: trainingEvent.day },
      updatedAt: program.updatedAt,
    })
    .from(program)
    .leftJoin(trainingEvent, eq(trainingEvent.id, program.eventId))
    .where(ownedBy(userId, id));
  if (!head) return undefined;
  const rows = await tx
    .select(sessionColumns)
    .from(programSession)
    .leftJoin(template, liveTemplate)
    .where(and(eq(programSession.programId, id), isNull(programSession.deletedAt)))
    .orderBy(asc(programSession.week), asc(programSession.weekday), asc(programSession.position));
  return { ...head, sessions: await complete(tx, rows) };
}

/** Replace a program's sessions, keeping known ids so their done marks stay. */
async function writeSessions(tx: Tx, userId: string, programId: string, sessions: ProgramContent["sessions"]) {
  const rows = sessions.map((s, position) => ({ ...s, id: s.id ?? crypto.randomUUID(), programId, position }));
  const ids = rows.map((r) => r.id);
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "duplicate_id");
  await checkExercises(tx, userId, rows.flatMap((r) => r.blocks.map((b) => b.exerciseId)));
  const templateIds = [...new Set(rows.flatMap((r) => r.templateId ?? []))];
  if (templateIds.length > 0) {
    const found = await tx
      .select({ id: template.id })
      .from(template)
      .where(and(inArray(template.id, templateIds), eq(template.userId, userId), isNull(template.deletedAt)));
    if (found.length !== templateIds.length) throw new ApiError(400, "unknown_template");
  }

  const now = new Date();
  if (rows.length > 0) {
    const written = await tx
      .insert(programSession)
      .values(rows)
      .onConflictDoUpdate({
        target: programSession.id,
        set: { ...excluded(["week", "weekday", "position", "name", "notes", "templateId", "blocks"]), updatedAt: now, deletedAt: null },
        // An id that belongs to another program returns no row.
        setWhere: eq(programSession.programId, programId),
      })
      .returning({ id: programSession.id });
    if (written.length !== rows.length) throw new ApiError(409, "id_conflict");
  }
  await tx
    .update(programSession)
    .set({ deletedAt: now })
    .where(
      and(eq(programSession.programId, programId), isNull(programSession.deletedAt), ids.length > 0 ? notInArray(programSession.id, ids) : undefined),
    );
}

const monday = (d: string | null) => (d === null ? null : mondayOf(d));

export async function createProgram(tx: Tx, userId: string, { sessions, ...head }: ProgramContent & { id?: string; coachLinkId?: string }) {
  if (head.eventId) await checkEvent(tx, userId, head.eventId);
  const [row] = await tx
    .insert(program)
    .values({ ...head, startDay: monday(head.startDay), userId })
    .onConflictDoNothing()
    .returning({ id: program.id });
  if (!row) throw new ApiError(409, "id_conflict");
  await writeSessions(tx, userId, row.id, sessions);
  return (await readProgram(tx, userId, row.id))!;
}

/** Replace everything about a program. Undefined if it isn't theirs. */
export async function saveProgram(tx: Tx, userId: string, id: string, { sessions, ...head }: ProgramContent) {
  if (head.eventId) await checkEvent(tx, userId, head.eventId);
  const [updated] = await tx
    .update(program)
    .set({ ...head, startDay: monday(head.startDay), updatedAt: new Date() })
    .where(ownedBy(userId, id))
    .returning({ id: program.id });
  if (!updated) return undefined;
  await writeSessions(tx, userId, id, sessions);
  return readProgram(tx, userId, id);
}

/** A starter as a program body, fitted to an event or a start day. */
async function starterContent(userId: string, id: (typeof STARTER_IDS)[number], o: z.infer<typeof starterBody>): Promise<ProgramContent> {
  const [prefs] = await db.select({ timezone: profile.timezone, unitSystem: profile.unitSystem }).from(profile).where(eq(profile.userId, userId));
  const today = dayKey(new Date(), prefs?.timezone ?? "UTC");
  const starter = STARTERS.find((s) => s.id === id)!;
  const event = o.eventId ? await checkEvent(db, userId, o.eventId) : null;
  const fit = event
    ? fitToEvent(id, today, event.day)
    : { weeks: starter.usualWeeks, startDay: o.startDay ? mondayOf(o.startDay) : nextMonday(today) };
  if (!fit) throw new ApiError(400, "too_soon");
  const built = buildStarter(id, { weeks: fit.weeks, eventWeekday: event ? weekdayOf(event.day) : 6, imperial: prefs?.unitSystem === "imperial" });

  const sourceIds = [...new Set(built.sessions.flatMap((s) => s.blocks.map((b) => b.sourceId)))];
  const found = await db
    .select({ id: exercise.id, sourceId: exercise.sourceId })
    .from(exercise)
    .where(and(isNull(exercise.ownerId), inArray(exercise.sourceId, sourceIds)));
  const ids = new Map(found.map((e) => [e.sourceId, e.id]));
  return {
    name: event ? event.name : starter.name,
    notes: null,
    eventId: event?.id ?? null,
    ...fit,
    phases: built.phases,
    sessions: built.sessions.map((s) => ({
      ...s,
      templateId: null,
      blocks: s.blocks.map(({ sourceId, ...b }) => ({ sets: 1, reps: null, percent: null, durationS: null, distanceM: null, notes: null, ...b, exerciseId: ids.get(sourceId)! })),
    })),
  };
}

/** Sessions on the calendar from `from` to `to`, oldest first. */
export async function scheduledSessions(userId: string, from: string, to: string) {
  const on = sql<string>`(${program.startDay} + ${programSession.week} * 7 + ${programSession.weekday})::text`;
  const rows = await db
    .select({ ...sessionColumns, programName: program.name, day: on })
    .from(programSession)
    .innerJoin(program, eq(program.id, programSession.programId))
    .leftJoin(template, liveTemplate)
    .where(
      and(
        eq(program.userId, userId),
        isNull(program.deletedAt),
        isNotNull(program.startDay),
        isNull(programSession.deletedAt),
        gte(sql`${program.startDay} + ${programSession.week} * 7 + ${programSession.weekday}`, sql`${from}::date`),
        lte(sql`${program.startDay} + ${programSession.week} * 7 + ${programSession.weekday}`, sql`${to}::date`),
      ),
    )
    .orderBy(asc(on), asc(program.createdAt), asc(programSession.position));
  return complete(db, rows);
}

/** Programs with how much is done, the latest start first. */
export async function listPrograms(userId: string, only?: SQL) {
  const rows = await db
    .select({
      id: program.id,
      name: program.name,
      weeks: program.weeks,
      startDay: program.startDay,
      phases: program.phases,
      coach: coachOf,
      event: { id: trainingEvent.id, name: trainingEvent.name, day: trainingEvent.day },
    })
    .from(program)
    .leftJoin(trainingEvent, eq(trainingEvent.id, program.eventId))
    .where(and(eq(program.userId, userId), isNull(program.deletedAt), only))
    .orderBy(sql`${program.startDay} desc nulls first`, desc(program.createdAt));
  const sessions = rows.length
    ? await db
        .select({ programId: programSession.programId, doneAt: programSession.doneAt, workoutId: workoutOf })
        .from(programSession)
        .where(and(inArray(programSession.programId, rows.map((r) => r.id)), isNull(programSession.deletedAt)))
    : [];
  return rows.map((r) => {
    const own = sessions.filter((s) => s.programId === r.id);
    return { ...r, sessions: own.length, done: own.filter((s) => s.doneAt || s.workoutId).length };
  });
}

export const programRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  .get("/", async (c) => {
    return c.json(await listPrograms(c.get("user").id), 200);
  })
  .get("/schedule", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    return c.json(await scheduledSessions(c.get("user").id, from, to), 200);
  })
  .get("/starters", (c) => c.json(STARTERS.map(({ id, name, note, minWeeks, maxWeeks }) => ({ id, name, note, minWeeks, maxWeeks })), 200))
  // Build a starter, fitted to an event when given one. Fails with `too_soon` when the event is closer than its shortest version.
  .post("/starters/:starter", zValidator("param", z.object({ starter: z.enum(STARTER_IDS) })), zValidator("json", starterBody), async (c) => {
    const userId = c.get("user").id;
    const content = await starterContent(userId, c.req.valid("param").starter, c.req.valid("json"));
    return c.json(await db.transaction((tx) => createProgram(tx, userId, content)), 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const row = await readProgram(db, c.get("user").id, c.req.valid("param").id);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    return c.json(await db.transaction((tx) => createProgram(tx, userId, c.req.valid("json"))), 201);
  })
  // Replace everything about a program in one go.
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const row = await db.transaction((tx) => saveProgram(tx, userId, id, c.req.valid("json")));
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Rename it, move it, or tie it to an event.
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const { startDay, ...rest } = c.req.valid("json");
    if (rest.eventId) await checkEvent(db, userId, rest.eventId);
    const [updated] = await db
      .update(program)
      .set({ ...rest, ...(startDay !== undefined && { startDay: monday(startDay) }), updatedAt: new Date() })
      .where(ownedBy(userId, id))
      .returning({ id: program.id });
    if (!updated) return c.json({ error: "not_found" }, 404);
    return c.json((await readProgram(db, userId, id))!, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(program)
      .set({ deletedAt: new Date() })
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning({ id: program.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  // Tick a session off by hand, or untick it. One done through a workout stays done.
  .put("/:id/sessions/:sessionId/done", zValidator("param", sessionParam), zValidator("json", z.object({ done: z.boolean() })), async (c) => {
    const userId = c.get("user").id;
    const { id, sessionId } = c.req.valid("param");
    const doneAt = c.req.valid("json").done ? new Date() : null;
    const [row] = await db
      .update(programSession)
      .set({ doneAt, updatedAt: new Date() })
      .where(
        and(
          eq(programSession.id, sessionId),
          eq(programSession.programId, id),
          isNull(programSession.deletedAt),
          inArray(programSession.programId, db.select({ id: program.id }).from(program).where(ownedBy(userId, id))),
        ),
      )
      .returning({ id: programSession.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json((await readProgram(db, userId, id))!, 200);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const programInput = { create: createBody, content: contentBody, patch: patchBody, starter: starterBody };
