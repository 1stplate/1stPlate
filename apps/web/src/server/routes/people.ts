import { schema } from "@1stplate/db";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, max, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { GOAL_METRICS } from "@/lib/metrics";
import { DEFAULT_SHARES, INVITE_DAYS } from "@/lib/people";
import { mondayOf } from "@/lib/programs";
import { addDays, dayKey } from "@/lib/schedule";
import { AI_PARTS, deleteChatsAbout } from "../client-ai";
import { db } from "../db";
import { sendPush } from "../notifications";
import { forClient, giveTemplate, hashInvite, linksOf, newInviteToken, personFor, type Role } from "../people";
import { emit } from "../webhooks";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";
import { ApiError, timeZoneOf, day } from "./_shared";
import { validate as zValidator } from "./_validate";
import { latestMeasurements } from "./measurements";
import { photoFile, readyPhotos } from "./photos";
import { createProgram, listPrograms, programInput, readProgram, saveProgram } from "./programs";
import { readNights } from "./sleep";
import { listWorkouts, readWorkout } from "./workouts";

const { foodLogEntry, measurement, personInvite, personLink, profile, program, user, workout } = schema;

const sharesBody = z.object({
  training: z.boolean(),
  body: z.boolean(),
  sleep: z.boolean(),
  food: z.boolean(),
  mood: z.boolean(),
  photos: z.boolean(),
  ai: z.boolean().default(false),
});
const inviteBody = z.object({
  /** What the person who accepts becomes to you. */
  kind: z.enum(["buddy", "coach", "client"]),
  /** For a coach: what they will see. */
  shares: sharesBody.default(DEFAULT_SHARES),
});
const token = z.string().min(20).max(100);
const acceptBody = z.object({
  token,
  /** For a coach's invite: what they will see. */
  shares: sharesBody.default(DEFAULT_SHARES),
});
const assignBody = z.object({
  /** One of your own programs. */
  programId: z.uuid(),
  startDay: day.nullable().default(null),
});
const idParam = z.object({ id: z.uuid() });
const workoutParam = z.object({ id: z.uuid(), workoutId: z.uuid() });
const programParam = z.object({ id: z.uuid(), programId: z.uuid() });
const photoParam = z.object({ id: z.uuid(), photoId: z.uuid() });
const pageQuery = z.object({ before: z.iso.datetime({ offset: true }).optional(), limit: z.coerce.number().int().min(1).max(50).default(20) });

const MAX_INVITES = 20;
const inviteUrl = (t: string) => `${new URL("/invite", process.env.BETTER_AUTH_URL)}#${t}`;

const openInvite = (t: string) =>
  and(eq(personInvite.tokenHash, hashInvite(t)), isNull(personInvite.acceptedAt), isNull(personInvite.deletedAt), gt(personInvite.expiresAt, new Date()));

/** Only programs this coach assigned, while the link lasts. */
const assignedThrough = (linkId: string) => eq(program.coachLinkId, linkId);
async function checkAssigned(clientId: string, linkId: string, programId: string) {
  const [row] = await db
    .select({ id: program.id })
    .from(program)
    .where(and(eq(program.id, programId), eq(program.userId, clientId), assignedThrough(linkId), isNull(program.deletedAt)));
  if (!row) throw new ApiError(404, "not_found");
}

/** Tells the client's devices and webhooks. Never holds up or fails the coach's request. */
function tell(clientId: string, body: string, url: string, event: "program.created" | "program.updated" | "program.deleted" | "template.created", data: unknown) {
  sendPush(clientId, { title: "From your coach", body, url }).catch((e) => console.error("push failed", e));
  emit(clientId, event, data).catch((e) => console.error("webhook emit failed", e));
}

/** The last `days` days, ending today where the person is. */
async function lastDays(userId: string, days: number) {
  const to = dayKey(new Date(), await timeZoneOf(userId));
  return { from: addDays(to, 1 - days), to };
}

/**
 * This is other people's data, so it takes a signed-in person: tokens and
 * connected AI apps can't use it. The in-app AI coach can read a client who
 * allows it, except photos.
 */
const personOnly = createMiddleware<AuthEnv>(async (c, next) => {
  if (c.get("via") !== "clients") return sessionOnly(c, next);
  const [, linkId, part] = /\/people\/([^/]+)\/(workouts|programs|body|sleep|food|mood)(?:\/[^/]+)?$/.exec(c.req.path) ?? [];
  const link = c.req.method === "GET" && part && z.uuid().safeParse(linkId).success ? (await linksOf(c.get("user").id, linkId))[0] : undefined;
  if (link?.role !== "client" || link.shares?.ai !== true) return c.json({ error: "not_found" }, 404);
  await next();
});

/** Buddies and coaches. */
export const peopleRoutes = new Hono<AuthEnv>()
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Who an invite is from. Open to anyone holding the link, so they can see it before signing up.
  .post("/invites/look", zValidator("json", z.object({ token })), async (c) => {
    const [row] = await db
      .select({ kind: personInvite.kind, name: user.name })
      .from(personInvite)
      .innerJoin(user, eq(user.id, personInvite.userId))
      .where(and(openInvite(c.req.valid("json").token), isNull(user.deletionRequestedAt)));
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  .use(requireUser, personOnly)
  // Everyone you're connected to, and invites nobody has used yet.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const [links, invites] = await Promise.all([
      linksOf(userId),
      db
        .select({ id: personInvite.id, kind: personInvite.kind, expiresAt: personInvite.expiresAt })
        .from(personInvite)
        .where(and(eq(personInvite.userId, userId), isNull(personInvite.acceptedAt), isNull(personInvite.deletedAt), gt(personInvite.expiresAt, new Date())))
        .orderBy(desc(personInvite.createdAt)),
    ]);
    const seen = links.filter((l) => l.role === "buddy" || (l.role === "client" && l.shares?.training)).map((l) => l.otherId);
    const last = seen.length
      ? await db
          .select({ userId: workout.userId, at: max(workout.startedAt) })
          .from(workout)
          .where(and(inArray(workout.userId, seen), isNotNull(workout.endedAt), isNull(workout.deletedAt)))
          .groupBy(workout.userId)
      : [];
    return c.json(
      {
        people: links.map(({ otherId, ...l }) => ({ ...l, lastWorkoutAt: last.find((w) => w.userId === otherId)?.at ?? null })),
        invites,
      },
      200,
    );
  })
  // A link that works once, for a week. The link is only shown here.
  .post("/invites", zValidator("json", inviteBody), async (c) => {
    const userId = c.get("user").id;
    const { kind, shares } = c.req.valid("json");
    const open = await db.$count(
      personInvite,
      and(eq(personInvite.userId, userId), isNull(personInvite.acceptedAt), isNull(personInvite.deletedAt), gt(personInvite.expiresAt, new Date())),
    );
    if (open >= MAX_INVITES) return c.json({ error: "too_many_invites" }, 409);
    const t = newInviteToken();
    const [row] = await db
      .insert(personInvite)
      .values({
        userId,
        kind,
        tokenHash: hashInvite(t),
        shares: kind === "coach" ? shares : null,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
      })
      .returning({ id: personInvite.id, kind: personInvite.kind, expiresAt: personInvite.expiresAt });
    return c.json({ ...row, url: inviteUrl(t) }, 201);
  })
  .delete("/invites/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(personInvite)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(personInvite.id, c.req.valid("param").id), eq(personInvite.userId, c.get("user").id), isNull(personInvite.acceptedAt), isNull(personInvite.deletedAt)),
      )
      .returning({ id: personInvite.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  .post("/invites/accept", zValidator("json", acceptBody), async (c) => {
    const me = c.get("user");
    const body = c.req.valid("json");
    const made = await db.transaction(async (tx) => {
      // Claims it, so two people can't both use one link.
      const [invite] = await tx.update(personInvite).set({ acceptedAt: new Date() }).where(openInvite(body.token)).returning();
      if (!invite) throw new ApiError(404, "not_found");
      if (invite.userId === me.id) throw new ApiError(400, "own_invite");
      const [from] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, invite.userId), isNull(user.deletionRequestedAt)));
      if (!from) throw new ApiError(404, "not_found");
      const [aId, bId] =
        invite.kind === "buddy" ? [me.id, invite.userId].sort() : invite.kind === "coach" ? [me.id, invite.userId] : [invite.userId, me.id];
      const shares = invite.kind === "buddy" ? null : invite.kind === "coach" ? (invite.shares ?? DEFAULT_SHARES) : body.shares;
      const [link] = await tx
        .insert(personLink)
        .values({ kind: invite.kind === "buddy" ? "buddy" : "coaching", aId, bId, shares })
        .onConflictDoNothing()
        .returning({ id: personLink.id });
      if (!link) throw new ApiError(409, "already_connected");
      return { id: link.id, from: from.id };
    });
    sendPush(made.from, { title: "Invite accepted", body: `${me.name} is now connected to you.`, url: "/coach/people" }).catch((e) => console.error("push failed", e));
    return c.json({ id: made.id }, 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const [link] = await linksOf(c.get("user").id, c.req.valid("param").id);
    if (!link) return c.json({ error: "not_found" }, 404);
    const { otherId, ...rest } = link;
    return c.json({ ...rest, timezone: await timeZoneOf(otherId) }, 200);
  })
  // What your coach sees. Only the client can change it, and it takes effect at once.
  // Turning something off deletes the coach's AI chats that read their data.
  .patch("/:id", zValidator("param", idParam), zValidator("json", z.object({ shares: sharesBody.extend({ ai: z.boolean().optional() }) })), async (c) => {
    const row = await db.transaction(async (tx) => {
      const [link] = await tx
        .select({ id: personLink.id, shares: personLink.shares })
        .from(personLink)
        .where(
          and(
            eq(personLink.id, c.req.valid("param").id),
            eq(personLink.bId, c.get("user").id),
            eq(personLink.kind, "coaching"),
            isNull(personLink.deletedAt),
          ),
        )
        .for("update");
      if (!link) return null;
      const shares = { ...link.shares, ...c.req.valid("json").shares };
      await tx.update(personLink).set({ shares }).where(eq(personLink.id, link.id));
      if ([...AI_PARTS, "ai" as const].some((part) => link.shares?.[part] && !shares[part])) await deleteChatsAbout(tx, eq(personLink.id, link.id));
      return { id: link.id, shares };
    });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Either person can end it.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const userId = c.get("user").id;
    const [link] = await linksOf(userId, id);
    if (!link) return c.json({ error: "not_found" }, 404);
    await db.transaction(async (tx) => {
      await tx.update(personLink).set({ deletedAt: new Date() }).where(eq(personLink.id, id));
      await deleteChatsAbout(tx, eq(personLink.id, id));
    });
    return c.body(null, 204);
  })
  .get("/:id/workouts", zValidator("param", idParam), zValidator("query", pageQuery), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "workouts");
    const { before, limit } = c.req.valid("query");
    const rows = await listWorkouts(them.id, before, limit);
    return c.json(rows.map(({ id, name, startedAt, endedAt, exercises, setCount }) => ({ id, name, startedAt, endedAt, exercises, setCount })), 200);
  })
  // A finished workout. Notes go to a coach, not a buddy; calories need body data shared, as they come from weight.
  .get("/:id/workouts/:workoutId", zValidator("param", workoutParam), async (c) => {
    const { id, workoutId } = c.req.valid("param");
    const them = await personFor(c.get("user").id, id, "workouts");
    const w = await readWorkout(db, them.id, workoutId);
    if (!w?.endedAt) return c.json({ error: "not_found" }, 404);
    const notes = them.role === "client";
    const energy = notes && them.shares.body === true;
    return c.json(
      {
        ...w,
        routineId: null,
        templateId: null,
        notes: notes ? w.notes : null,
        activeKcal: energy ? w.activeKcal : null,
        burned: energy ? w.burned : { kcal: null, estimated: true },
        stickyNotes: {} as Record<string, string>,
        exercises: w.exercises.map((e) => ({ ...e, notes: notes ? e.notes : null })),
      },
      200,
    );
  })
  // `mine` = you assigned it, so you can change it.
  .get("/:id/programs", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "training");
    const [all, mine] = await Promise.all([listPrograms(them.id), listPrograms(them.id, assignedThrough(them.linkId))]);
    return c.json(all.map((p) => ({ ...p, mine: mine.some((m) => m.id === p.id) })), 200);
  })
  .get("/:id/programs/:programId", zValidator("param", programParam), async (c) => {
    const { id, programId } = c.req.valid("param");
    const them = await personFor(c.get("user").id, id, "training");
    const [row, mine] = await Promise.all([readProgram(db, them.id, programId), listPrograms(them.id, and(assignedThrough(them.linkId), eq(program.id, programId)))]);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ ...row, mine: mine.length > 0 }, 200);
  })
  // Copies one of your programs to a client.
  .post("/:id/programs", zValidator("param", idParam), zValidator("json", assignBody), async (c) => {
    const me = c.get("user");
    const them = await personFor(me.id, c.req.valid("param").id, "training");
    const { programId, startDay } = c.req.valid("json");
    const source = await readProgram(db, me.id, programId);
    if (!source) return c.json({ error: "not_found" }, 404);
    const row = await db.transaction(async (tx) => {
      const content = await forClient(tx, { from: me.id, to: them.id }, me.name, {
        name: source.name,
        notes: source.notes,
        weeks: source.weeks,
        phases: source.phases,
        startDay: startDay && mondayOf(startDay),
        eventId: null,
        sessions: source.sessions.map(({ week, weekday, name, notes, templateId, blocks }) => ({
          week,
          weekday,
          name,
          notes,
          templateId,
          blocks: blocks.map(({ exerciseId, sets, reps, percent, durationS, distanceM, notes }) => ({ exerciseId, sets, reps, percent, durationS, distanceM, notes })),
        })),
      });
      return createProgram(tx, them.id, { ...content, coachLinkId: them.linkId });
    });
    tell(them.id, `${me.name} added a program: ${row.name}`, `/fitness/programs/${row.id}`, "program.created", row);
    return c.json({ ...row, mine: true }, 201);
  })
  // Change a program you assigned. Templates and exercises can be yours or the client's.
  .put("/:id/programs/:programId", zValidator("param", programParam), zValidator("json", programInput.content), async (c) => {
    const me = c.get("user");
    const { id, programId } = c.req.valid("param");
    const them = await personFor(me.id, id, "training");
    await checkAssigned(them.id, them.linkId, programId);
    const row = await db.transaction(async (tx) =>
      saveProgram(tx, them.id, programId, await forClient(tx, { from: me.id, to: them.id }, me.name, c.req.valid("json"))),
    );
    if (!row) return c.json({ error: "not_found" }, 404);
    tell(them.id, `${me.name} changed your program: ${row.name}`, `/fitness/programs/${row.id}`, "program.updated", row);
    return c.json({ ...row, mine: true }, 200);
  })
  // Take back a program you assigned. Workouts already done stay.
  .delete("/:id/programs/:programId", zValidator("param", programParam), async (c) => {
    const me = c.get("user");
    const { id, programId } = c.req.valid("param");
    const them = await personFor(me.id, id, "training");
    await checkAssigned(them.id, them.linkId, programId);
    const [row] = await db.update(program).set({ deletedAt: new Date() }).where(eq(program.id, programId)).returning({ name: program.name });
    tell(them.id, `${me.name} removed your program: ${row!.name}`, "/fitness/programs", "program.deleted", { id: programId });
    return c.body(null, 204);
  })
  // Copies one of your templates to a client, in a folder with your name.
  .post("/:id/templates", zValidator("param", idParam), zValidator("json", z.object({ templateId: z.uuid() })), async (c) => {
    const me = c.get("user");
    const them = await personFor(me.id, c.req.valid("param").id, "training");
    const row = await db.transaction((tx) => giveTemplate(tx, { from: me.id, to: them.id }, me.name, c.req.valid("json").templateId));
    tell(them.id, `${me.name} added a workout: ${row.name}`, "/fitness/workout", "template.created", row);
    return c.json({ id: row.id, name: row.name }, 201);
  })
  .get("/:id/body", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "body");
    return c.json(await latestMeasurements(them.id, GOAL_METRICS), 200);
  })
  // The last 30 days, oldest first.
  .get("/:id/sleep", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "sleep");
    const { from, to } = await lastDays(them.id, 30);
    const nights = await readNights(them.id, from, to);
    return c.json(nights.map(({ day: d, asleepS, score, bedAt, wakeAt }) => ({ day: d, asleepS, score, bedAt, wakeAt })), 200);
  })
  // Daily totals for the last 14 days, oldest first. Days with nothing logged are left out.
  .get("/:id/food", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "food");
    const { from, to } = await lastDays(them.id, 14);
    const total = (column: PgColumn) => sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);
    const rows = await db
      .select({
        day: foodLogEntry.day,
        energyKcal: total(foodLogEntry.energyKcal),
        proteinKg: total(foodLogEntry.proteinKg),
        carbsKg: total(foodLogEntry.carbsKg),
        fatKg: total(foodLogEntry.fatKg),
      })
      .from(foodLogEntry)
      .where(and(eq(foodLogEntry.userId, them.id), gte(foodLogEntry.day, from), lte(foodLogEntry.day, to), isNull(foodLogEntry.deletedAt)))
      .groupBy(foodLogEntry.day)
      .orderBy(asc(foodLogEntry.day));
    return c.json(rows, 200);
  })
  // Scores for the last 30 days, oldest first. Notes are left out.
  .get("/:id/mood", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "mood");
    const [prefs] = await db.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, them.id));
    const rows = await db
      .select({ metric: measurement.metric, value: measurement.value, at: measurement.recordedAt })
      .from(measurement)
      .where(
        and(
          eq(measurement.userId, them.id),
          inArray(measurement.metric, ["mood", "stress"]),
          gte(measurement.recordedAt, new Date(Date.now() - 30 * 86_400_000)),
          isNull(measurement.deletedAt),
        ),
      )
      .orderBy(asc(measurement.recordedAt));
    return c.json(rows.map((r) => ({ metric: r.metric as "mood" | "stress", score: r.value, day: dayKey(r.at, prefs?.timezone ?? "UTC") })), 200);
  })
  .get("/:id/photos", zValidator("param", idParam), async (c) => {
    const them = await personFor(c.get("user").id, c.req.valid("param").id, "photos");
    return c.json(await readyPhotos(them.id), 200);
  })
  .get("/:id/photos/:photoId/image", zValidator("param", photoParam), zValidator("query", z.object({ size: z.enum(["thumb", "full"]).default("full") })), async (c) => {
    const { id, photoId } = c.req.valid("param");
    const them = await personFor(c.get("user").id, id, "photos");
    const file = await photoFile(them.id, photoId, c.req.valid("query").size);
    if (!file) return c.json({ error: "not_found" }, 404);
    // Not cached, so it stops showing as soon as sharing stops.
    return c.body(file.bytes, 200, { "Content-Type": file.type, "Cache-Control": "no-store", "Content-Disposition": "inline" });
  });

export type PersonRole = Role;
