import { schema } from "@1stplate/db";
import { type Document, type Format, read, type Tracking } from "@1stplate/fitness-md";
import { and, eq, gte, inArray, isNotNull, isNull, lte, max, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { inRange } from "@/lib/metrics";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, timeZoneOf, type Tx } from "./_shared";
import { validate as zValidator } from "./_validate";

const { exercise, exerciseAlias, measurement, profile, template, templateExercise, templateFolder, templateSet, workout, workoutExercise, workoutSet } =
  schema;

/** Decades of daily training fit well within this. */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_PROBLEMS = 200;

const importBody = z.object({
  /** The file's contents: fitness.md, or a Strong or Hevy CSV export. */
  text: z.string().min(1).max(MAX_IMPORT_BYTES),
  /** Left out, it is detected from the contents. */
  format: z.enum(["fitness-md", "strong", "hevy"]).optional(),
  /** For files that don't say, such as Strong exports. Defaults to the profile's units. */
  weightUnit: z.enum(["kg", "lb"]).optional(),
  distanceUnit: z.enum(["km", "mi"]).optional(),
  /** Exercise name (lowercased) to an exercise id, or null for a new custom exercise. Overrides the suggested match. */
  matches: z.record(z.string().max(120), z.uuid().nullable()).default({}),
});
const importQuery = z.object({
  /** True (the default) previews the import without writing anything. */
  dryRun: z.enum(["true", "false"]).default("true"),
});

type Candidate = { id: string; name: string; trackingType: Tracking; ownerId: string | null };
type How = "chosen" | "saved" | "exact" | "close" | "new";

const ALIASES: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell", flye: "fly", pullup: "pull up", chinup: "chin up", pushup: "push up", situp: "sit up" };

/** Words of a name, for matching: lowercase, no punctuation, common short forms spelt out, plurals dropped. */
function words(name: string) {
  return new Set(
    name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map((w) => (w.length > 2 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
      .flatMap((w) => ((Object.hasOwn(ALIASES, w) ? ALIASES[w] : undefined) ?? w).split(" ")),
  );
}

/** Whether an exercise tracked one way can hold sets recorded another: reps with or without weight mix. */
const fits = (library: Tracking, file: Tracking) =>
  library === file || (library !== "duration" && library !== "distance_duration" && file !== "duration" && file !== "distance_duration");

/** How alike two names are, from 0 to 1, ignoring word order. */
function likeness(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return (2 * shared) / (a.size + b.size || 1);
}

const sourceOf = (format: Format, doc: Document) =>
  format === "fitness-md" ? (doc.source ? `import:fitness.md:${doc.source.toLowerCase()}` : "import:fitness.md") : `import:${format}`;

const minute = (d: Date) => Math.floor(d.getTime() / 60_000);

function chunks<T>(items: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Each distinct exercise name in the file, with the tracking most of its uses suggest. */
function exerciseNames(doc: Document) {
  const names = new Map<string, { name: string; sets: number; votes: Map<Tracking, number> }>();
  const uses = [...doc.workouts.flatMap((w) => w.exercises), ...doc.templates.flatMap((t) => t.exercises)];
  for (const e of uses) {
    const key = e.name.toLowerCase();
    const entry = names.get(key) ?? { name: e.name, sets: 0, votes: new Map() };
    entry.sets += e.sets.length;
    entry.votes.set(e.tracking, (entry.votes.get(e.tracking) ?? 0) + 1);
    names.set(key, entry);
  }
  return [...names].map(([key, { name, sets, votes }]) => ({
    key,
    name,
    sets,
    tracking: [...votes].sort((a, b) => b[1] - a[1])[0]![0],
  }));
}

/** Matches every exercise name in the file to one in the library, in the order the spec gives. */
async function matchExercises(tx: Tx | typeof db, userId: string, doc: Document, chosen: Record<string, string | null>) {
  const names = exerciseNames(doc);
  if (names.length === 0) return [];
  const [candidates, aliases] = await Promise.all([
    tx
      .select({ id: exercise.id, name: exercise.name, trackingType: exercise.trackingType, ownerId: exercise.ownerId })
      .from(exercise)
      .where(and(isNull(exercise.deletedAt), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId)))),
    tx
      .select({ name: exerciseAlias.name, exerciseId: exerciseAlias.exerciseId })
      .from(exerciseAlias)
      .where(and(eq(exerciseAlias.userId, userId), isNull(exerciseAlias.deletedAt), inArray(exerciseAlias.name, names.map((n) => n.key)))),
  ]);
  const byId = new Map<string, Candidate>(candidates.map((c) => [c.id, c]));
  const saved = new Map(aliases.map((a) => [a.name, a.exerciseId]));
  const library = candidates.map((c) => ({ c, words: words(c.name) }));

  return names.map((n) => {
    const result = (how: How, match: Candidate | null) => ({
      name: n.name,
      key: n.key,
      sets: n.sets,
      tracking: n.tracking,
      how,
      match: match && { id: match.id, name: match.name, trackingType: match.trackingType },
    });
    if (Object.hasOwn(chosen, n.key)) {
      const id = chosen[n.key];
      if (id === null) return result("new", null);
      const c = byId.get(id!);
      if (!c) throw new ApiError(400, "unknown_exercise");
      return result("chosen", c);
    }
    const alias = saved.get(n.key);
    if (alias && byId.has(alias)) return result("saved", byId.get(alias)!);
    // The user's own exercise wins over a built-in one of the same name.
    const exact = candidates.filter((c) => c.name.toLowerCase() === n.key).sort((a, b) => Number(Boolean(b.ownerId)) - Number(Boolean(a.ownerId)))[0];
    if (exact) return result("exact", exact);
    const target = words(n.name);
    let best: { c: Candidate; score: number } | null = null;
    for (const { c, words: w } of library) {
      if (!fits(c.trackingType, n.tracking)) continue;
      const score = likeness(target, w) + (c.trackingType === n.tracking ? 0.01 : 0);
      if (!best || score > best.score) best = { c, score };
    }
    return best && best.score >= 0.75 ? result("close", best.c) : result("new", null);
  });
}

const MAX_WORKOUT_MS = 7 * 86_400_000;

/** The sets the API would accept from the app; a warning says how many weren't. */
function inRangeSets<T extends { weightKg: number | null; durationS: number | null; distanceM: number | null }>(
  e: { name: string; line: number },
  sets: T[],
  reps: (s: T) => number | null,
  problems: Document["problems"],
) {
  const kept = sets.filter(
    (s) => (s.weightKg ?? 0) >= -500 && (s.weightKg ?? 0) <= 9999 && (reps(s) ?? 0) <= 1000 && (s.durationS ?? 0) <= 86_400 && (s.distanceM ?? 0) <= 1_000_000,
  );
  if (kept.length < sets.length) problems.push({ line: e.line, level: "warning", message: `"${e.name}" has ${sets.length - kept.length} sets out of range, skipped.` });
  return kept;
}

const workoutKey = (w: { start: Date; name: string }) => `${w.start.toISOString()} ${w.name}`;

/** What an import would do, or did: counts, problems, matches and what is skipped as already there. */
async function plan(tx: Tx | typeof db, userId: string, body: z.infer<typeof importBody>) {
  const [settings] = await tx.select({ unitSystem: profile.unitSystem }).from(profile).where(eq(profile.userId, userId));
  const imperial = settings?.unitSystem === "imperial";
  const { format, doc } = read(body.text, {
    format: body.format,
    timeZone: await timeZoneOf(userId, tx),
    weightUnit: body.weightUnit ?? (imperial ? "lb" : "kg"),
    distanceUnit: body.distanceUnit ?? (imperial ? "mi" : "km"),
  });
  const problems = [...doc.problems];

  // Values 1stPlate wouldn't accept from the app are left out.
  doc.measurements = doc.measurements.filter((m) => {
    if (inRange(m.metric, m.value)) return true;
    problems.push({ line: m.line, level: "warning", message: "That value is out of range, skipped." });
    return false;
  });

  for (const w of doc.workouts) {
    if (w.end && !(w.end.getTime() - w.start.getTime() <= MAX_WORKOUT_MS)) {
      problems.push({ line: w.line, level: "warning", message: "That workout's length is out of range, skipped." });
      w.end = null;
    }
    for (const e of w.exercises) e.sets = inRangeSets(e, e.sets, (s) => s.reps, problems);
  }
  for (const t of doc.templates) {
    for (const e of t.exercises) {
      e.sets = inRangeSets(e, e.sets, (s) => s.repsMax, problems);
      if (e.progressionKg !== null && e.progressionKg > 100) {
        problems.push({ line: e.line, level: "warning", message: `The progression of "${e.name}" is out of range, skipped.` });
        e.progressionKg = null;
      }
    }
  }

  const exercises = await matchExercises(tx, userId, doc, body.matches);
  for (const e of exercises) {
    if (e.match && !fits(e.match.trackingType, e.tracking)) {
      problems.push({
        line: 0,
        level: "warning",
        message: `"${e.match.name}" in 1stPlate records ${label(e.match.trackingType)}, so the ${label(e.tracking)} for "${e.name}" won't show. Choose another exercise or make a new one.`,
      });
    }
  }

  // Already there: a workout starting the same minute, a template of the same name, a measurement at the same minute.
  const starts = doc.workouts.map((w) => w.start.getTime());
  const from = starts.length ? new Date(Math.min(...starts)) : null;
  const to = starts.length ? new Date(Math.max(...starts)) : null;
  const taken = new Set(
    from && to
      ? (
          await tx
            .select({ startedAt: workout.startedAt })
            .from(workout)
            .where(and(eq(workout.userId, userId), isNull(workout.deletedAt), gte(workout.startedAt, new Date(from.getTime() - 60_000)), lte(workout.startedAt, new Date(to.getTime() + 60_000))))
        ).map((w) => minute(w.startedAt))
      : [],
  );
  // Imported before and since moved to another time.
  const imported = new Set(
    format && doc.workouts.length
      ? (
          await tx
            .select({ sourceId: workout.sourceId })
            .from(workout)
            .where(and(eq(workout.userId, userId), isNull(workout.deletedAt), eq(workout.source, sourceOf(format, doc))))
        ).map((w) => w.sourceId)
      : [],
  );
  const workouts = doc.workouts.filter((w) => {
    if (taken.has(minute(w.start)) || imported.has(workoutKey(w))) return false;
    taken.add(minute(w.start));
    return true;
  });

  const names = new Set(
    (await tx.select({ name: template.name }).from(template).where(and(eq(template.userId, userId), isNull(template.deletedAt)))).map((t) => t.name.toLowerCase()),
  );
  const templates = doc.templates.filter((t) => {
    if (names.has(t.name.toLowerCase())) return false;
    names.add(t.name.toLowerCase());
    return true;
  });

  const times = doc.measurements.map((m) => m.at.getTime());
  const logged = new Set(
    times.length
      ? (
          await tx
            .select({ metric: measurement.metric, recordedAt: measurement.recordedAt })
            .from(measurement)
            .where(
              and(
                eq(measurement.userId, userId),
                isNull(measurement.deletedAt),
                inArray(measurement.metric, ["body_mass", "body_fat"]),
                gte(measurement.recordedAt, new Date(Math.min(...times) - 60_000)),
                lte(measurement.recordedAt, new Date(Math.max(...times) + 60_000)),
              ),
            )
        ).map((m) => `${m.metric}@${minute(m.recordedAt)}`)
      : [],
  );
  const measurements = doc.measurements.filter((m) => {
    const key = `${m.metric}@${minute(m.at)}`;
    if (logged.has(key)) return false;
    logged.add(key);
    return true;
  });

  problems.sort((a, b) => a.line - b.line);
  return {
    format,
    doc,
    source: format ? sourceOf(format, doc) : null,
    exercises,
    workouts,
    templates,
    measurements,
    summary: {
      format,
      source: doc.source,
      from,
      to,
      workouts: workouts.length,
      sets: workouts.reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.length, 0), 0),
      templates: templates.length,
      measurements: measurements.length,
      /** Already in 1stPlate, so left out. */
      skipped: {
        workouts: doc.workouts.length - workouts.length,
        templates: doc.templates.length - templates.length,
        measurements: doc.measurements.length - measurements.length,
      },
      errors: problems.filter((p) => p.level === "error").length,
      problems: problems.slice(0, MAX_PROBLEMS),
      exercises: exercises.map((e) => ({ name: e.name, sets: e.sets, tracking: e.tracking, how: e.how, match: e.match })),
    },
  };
}

const label = (t: Tracking) =>
  ({ weight_reps: "weight and reps", bodyweight_reps: "reps", duration: "time", distance_duration: "distance and time" })[t];

/** Writes a plan in one transaction. */
async function write(tx: Tx, userId: string, p: Awaited<ReturnType<typeof plan>>) {
  // Exercises: new custom ones first, then every match saved for next time.
  const ids = new Map<string, string>();
  const fresh = p.exercises.filter((e) => !e.match);
  for (const batch of chunks(fresh, 500)) {
    const rows = await tx
      .insert(exercise)
      .values(batch.map((e) => ({ ownerId: userId, name: e.name.slice(0, 120), trackingType: e.tracking })))
      .returning({ id: exercise.id });
    batch.forEach((e, i) => ids.set(e.key, rows[i]!.id));
  }
  for (const e of p.exercises) if (e.match) ids.set(e.key, e.match.id);
  const aliases = p.exercises.filter((e) => e.how !== "exact");
  for (const batch of chunks(aliases, 500)) {
    await tx
      .insert(exerciseAlias)
      .values(batch.map((e) => ({ userId, name: e.key, exerciseId: ids.get(e.key)! })))
      .onConflictDoUpdate({
        target: [exerciseAlias.userId, exerciseAlias.name],
        set: { exerciseId: sql`excluded.exercise_id`, deletedAt: null, updatedAt: new Date() },
      });
  }
  const exerciseId = (name: string) => ids.get(name.toLowerCase())!;
  const groups = (items: { superset: string | null }[]) => {
    const labels = [...new Set(items.map((e) => e.superset).filter((s) => s !== null))];
    return (s: string | null) => (s === null ? null : labels.indexOf(s) + 1);
  };

  // Workouts. Rows get ids here so children can be written in bulk.
  const heads: (typeof workout.$inferInsert)[] = [];
  const exerciseRows: (typeof workoutExercise.$inferInsert)[] = [];
  const setRows: (typeof workoutSet.$inferInsert)[] = [];
  for (const w of p.workouts) {
    const id = crypto.randomUUID();
    const end = w.end ?? w.start;
    heads.push({ id, userId, name: w.name, notes: w.notes?.slice(0, 2000) ?? null, startedAt: w.start, endedAt: end, source: p.source, sourceId: workoutKey(w) });
    const group = groups(w.exercises);
    w.exercises.forEach((e, position) => {
      const workoutExerciseId = crypto.randomUUID();
      exerciseRows.push({ id: workoutExerciseId, workoutId: id, exerciseId: exerciseId(e.name), position, supersetGroup: group(e.superset), restSeconds: e.restS, notes: e.notes?.slice(0, 1000) ?? null });
      e.sets.forEach((s, n) =>
        setRows.push({
          workoutExerciseId,
          position: n,
          setType: s.type,
          weightKg: s.weightKg,
          reps: s.reps,
          durationS: s.durationS,
          distanceM: s.distanceM,
          rpe: s.rpe,
          completedAt: s.done ? end : null,
        }),
      );
    });
  }
  // Deleted imports give up their keys, so the same file can be imported again.
  if (heads.length) await tx.update(workout).set({ sourceId: null }).where(and(eq(workout.userId, userId), eq(workout.source, p.source!), isNotNull(workout.deletedAt)));
  for (const batch of chunks(heads, 1000)) await tx.insert(workout).values(batch);
  for (const batch of chunks(exerciseRows, 2000)) await tx.insert(workoutExercise).values(batch);
  for (const batch of chunks(setRows, 3000)) await tx.insert(workoutSet).values(batch);

  // Templates, in folders found or made by name, after the user's own.
  if (p.templates.length) {
    const folders = await tx
      .select({ id: templateFolder.id, name: templateFolder.name })
      .from(templateFolder)
      .where(and(eq(templateFolder.userId, userId), isNull(templateFolder.deletedAt)));
    const folderIds = new Map(folders.map((f) => [f.name.toLowerCase(), f.id]));
    const [{ last }] = await tx.select({ last: max(template.position) }).from(template).where(eq(template.userId, userId));
    let position = (last ?? -1) + 1;
    for (const t of p.templates) {
      let folderId: string | null = null;
      if (t.folder) {
        folderId = folderIds.get(t.folder.toLowerCase()) ?? null;
        if (!folderId) {
          const [made] = await tx.insert(templateFolder).values({ userId, name: t.folder, position: folderIds.size }).returning({ id: templateFolder.id });
          folderId = made!.id;
          folderIds.set(t.folder.toLowerCase(), folderId);
        }
      }
      const [made] = await tx
        .insert(template)
        .values({ userId, name: t.name, notes: t.notes?.slice(0, 2000) ?? null, folderId, position: position++ })
        .returning({ id: template.id });
      const group = groups(t.exercises);
      for (const [n, e] of t.exercises.entries()) {
        const [row] = await tx
          .insert(templateExercise)
          .values({ templateId: made!.id, exerciseId: exerciseId(e.name), position: n, supersetGroup: group(e.superset), restSeconds: e.restS, progressionKg: e.progressionKg, notes: e.notes?.slice(0, 1000) ?? null })
          .returning({ id: templateExercise.id });
        if (e.sets.length) {
          await tx.insert(templateSet).values(
            e.sets.map((s, i) => ({
              templateExerciseId: row!.id,
              position: i,
              setType: s.type,
              targetRepsMin: s.repsMin,
              targetRepsMax: s.repsMax,
              targetWeightKg: s.weightKg,
              targetRpe: s.rpe,
              targetDurationS: s.durationS,
              targetDistanceM: s.distanceM,
            })),
          );
        }
      }
    }
  }

  if (p.measurements.length)
    await tx.update(measurement).set({ sourceId: null }).where(and(eq(measurement.userId, userId), eq(measurement.source, p.source!), isNotNull(measurement.deletedAt)));
  for (const batch of chunks(p.measurements, 2000)) {
    await tx
      .insert(measurement)
      .values(batch.map((m) => ({ userId, metric: m.metric, value: m.value, unit: m.unit, recordedAt: m.at, source: p.source!, sourceId: `${m.metric} ${m.at.toISOString()}` })))
      .onConflictDoNothing();
  }
}

export const importRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Import workouts, templates and measurements from fitness.md, or a Strong or Hevy export.
  // With dryRun (the default) nothing is written: the answer says what would happen.
  .post("/", zValidator("query", importQuery), zValidator("json", importBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    if (c.req.valid("query").dryRun === "true") {
      const p = await plan(db, userId, body);
      return c.json({ ...p.summary, imported: false }, 200);
    }
    const result = await db.transaction(async (tx) => {
      const p = await plan(tx, userId, body);
      if (p.summary.errors > 0 || !p.format) return { ...p.summary, imported: false };
      await write(tx, userId, p);
      return { ...p.summary, imported: true };
    });
    return c.json(result, result.imported ? 201 : 400);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const importInput = { body: importBody };
