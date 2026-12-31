import { schema } from "@1stplate/db";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { MAX_SETS, supersetGroups } from "@/lib/intervals";
import { DAY_KEY } from "@/lib/schedule";
import { db } from "../db";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Thrown inside a transaction to abort it and answer with an error status. */
export class ApiError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: string,
  ) {
    super(code);
  }
}

/** `excluded.<column>` for each key, so an upsert takes the incoming values. */
export const excluded = (keys: string[]) =>
  Object.fromEntries(
    keys.map((k) => [k, sql.raw(`excluded.${k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`)]),
  );

/**
 * Referenced exercises must be built-in or the user's own. A deleted custom
 * exercise stays usable so routines and workouts that contain it still save.
 */
export async function checkExercises(tx: Tx, userId: string, ids: string[]) {
  const { exercise } = schema;
  const referenced = [...new Set(ids)];
  if (referenced.length === 0) return;
  const found = await tx
    .select({ id: exercise.id })
    .from(exercise)
    .where(
      and(
        inArray(exercise.id, referenced),
        or(isNull(exercise.ownerId), eq(exercise.ownerId, userId)),
      ),
    );
  if (found.length !== referenced.length) throw new ApiError(400, "unknown_exercise");
}

/** Saves the user's sticky note on an exercise; null or empty clears it. */
export async function saveStickyNote(tx: Tx | typeof db, userId: string, exerciseId: string, note: string | null) {
  const { exerciseNote } = schema;
  const values = { note: note ?? "", deletedAt: note ? null : new Date() };
  await tx
    .insert(exerciseNote)
    .values({ userId, exerciseId, ...values })
    .onConflictDoUpdate({ target: [exerciseNote.userId, exerciseNote.exerciseId], set: { ...values, updatedAt: new Date() } });
}

/** Interval timer: work and rest in seconds, and rounds. */
export const intervalPlan = z.object({ work: z.int().min(1).max(3600), rest: z.int().min(0).max(3600), rounds: z.int().min(1).max(100) });

/** Interval timers for supersets. Left out = unchanged. */
export const supersetPlans = z
  .array(
    z.object({
      supersetGroup: z.int().min(0).max(1000).describe("The supersetGroup its exercises share"),
      intervals: intervalPlan.extend({ rounds: z.int().min(1).max(MAX_SETS) }),
    }),
  )
  .max(25)
  .optional()
  .describe(
    "Interval timers for supersets, for EMOMs and circuits. Each round does every exercise in the group in order, one work interval each, and logs a set of it. Four exercises every minute on the minute for 20 minutes: work 60, rest 0, rounds 5. Works with rep exercises. Leave out to keep them; [] clears them.",
  );

type Plans = z.infer<typeof supersetPlans>;

/** Each plan needs a superset of its own: two or more exercises in a row sharing its group. */
export function checkSupersets(plans: Plans, exercises: { supersetGroup: number | null }[]) {
  if (!plans) return;
  const groups = supersetGroups(exercises);
  if (new Set(plans.map((p) => p.supersetGroup)).size !== plans.length) throw new ApiError(400, "duplicate_superset");
  if (plans.some((p) => !groups.has(p.supersetGroup))) throw new ApiError(400, "unknown_superset");
}

/** The plans whose superset is still there. */
export function liveSupersets(plans: NonNullable<Plans>, exercises: { supersetGroup: number | null }[]) {
  const groups = supersetGroups(exercises);
  return plans.filter((p) => groups.has(p.supersetGroup));
}

/** A real calendar day: "2026-02-30" matches the pattern but isn't one. */
export const day = z
  .string()
  .regex(DAY_KEY)
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
  }, "invalid date");

/** The user's time zone, which decides the calendar day a record belongs to. */
export async function timeZoneOf(userId: string, tx: Tx | typeof db = db) {
  const { profile } = schema;
  const [row] = await tx.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  return row?.timezone ?? "UTC";
}
