import { schema } from "@1stplate/db";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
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

/** The user's time zone, which decides the calendar day a record belongs to. */
export async function timeZoneOf(userId: string) {
  const { profile } = schema;
  const [row] = await db.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  return row?.timezone ?? "UTC";
}
