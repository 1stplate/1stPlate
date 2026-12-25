import { schema } from "@1stplate/db";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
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
