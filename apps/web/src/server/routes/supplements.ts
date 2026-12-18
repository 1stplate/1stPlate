import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, asc, desc, eq, gte, inArray, isNull, lte, max } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { addDays, DAY_KEY, dayKey } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, timeZoneOf, type Tx } from "./_shared";

const { routineItem, supplement, supplementIntake } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);

const kind = z.enum(supplement.kind.enumValues);
const fields = z.object({
  /** Left out: "supplement" for a new one, unchanged on a replace. */
  kind: kind.optional(),
  name: text(120),
  /** Amount per serving, in `unit`. */
  dose: z.number().positive().max(1_000_000).nullable().default(null),
  /** "mg", "g", "IU", "capsules". */
  unit: text(20).nullable().default(null),
  notes: text(1000).nullable().default(null),
});
const together = (b: { dose: number | null; unit: string | null }) => (b.dose === null) === (b.unit === null);
const pair = { message: "give dose and unit together", path: ["unit"] };
const contentBody = fields.refine(together, pair);
const createBody = fields.extend({ id: z.uuid().optional() }).refine(together, pair);
const idParam = z.object({ id: z.uuid() });
const listQuery = z.object({ kind: kind.optional() });
const day = z.string().regex(DAY_KEY).refine((d) => !Number.isNaN(Date.parse(d)), "invalid date");
const rangeQuery = z
  .object({ from: day, to: day })
  .refine((r) => r.from <= r.to && r.to <= addDays(r.from, 366), "from must come before to, at most 366 days apart");
const intakeBody = z.object({
  id: z.uuid().optional(),
  supplementId: z.uuid(),
  /** Defaults to now. */
  takenAt: z.iso.datetime({ offset: true }).optional(),
});

const columns = {
  id: supplement.id,
  kind: supplement.kind,
  name: supplement.name,
  dose: supplement.dose,
  unit: supplement.unit,
  notes: supplement.notes,
};

const ownedBy = (userId: string, id: string) =>
  and(eq(supplement.id, id), eq(supplement.userId, userId), isNull(supplement.deletedAt));

/** Throws unless every id is one of the user's live supplements. */
export async function checkSupplements(tx: Tx, userId: string, ids: string[]) {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return;
  const found = await tx
    .select({ id: supplement.id })
    .from(supplement)
    .where(and(inArray(supplement.id, wanted), eq(supplement.userId, userId), isNull(supplement.deletedAt)));
  if (found.length !== wanted.length) throw new ApiError(400, "unknown_supplement");
}

/** Log a serving for a routine tick, or revive the one an earlier tick logged. */
export async function logRoutineIntake(
  tx: Tx | typeof db,
  userId: string,
  supplementId: string,
  sourceId: string,
  takenAt: Date,
  day: string,
) {
  const [s] = await tx.select({ dose: supplement.dose, unit: supplement.unit }).from(supplement).where(eq(supplement.id, supplementId));
  if (!s) return;
  await tx
    .insert(supplementIntake)
    .values({ userId, supplementId, takenAt, day, dose: s.dose, unit: s.unit, source: "routine", sourceId })
    .onConflictDoUpdate({
      target: [supplementIntake.userId, supplementIntake.source, supplementIntake.sourceId],
      set: { supplementId, takenAt, day, dose: s.dose, unit: s.unit, deletedAt: null, updatedAt: new Date() },
    });
}

/** Remove the serving a routine tick logged. */
export async function removeRoutineIntake(tx: Tx | typeof db, userId: string, sourceId: string) {
  await tx
    .update(supplementIntake)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(supplementIntake.userId, userId),
        eq(supplementIntake.source, "routine"),
        eq(supplementIntake.sourceId, sourceId),
        isNull(supplementIntake.deletedAt),
      ),
    );
}

export const supplementRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    throw err;
  })
  // Servings taken from `from` to `to` (the user's days), newest first.
  .get("/intakes", zValidator("query", rangeQuery), async (c) => {
    const { from, to } = c.req.valid("query");
    const rows = await db
      .select({
        id: supplementIntake.id,
        supplementId: supplementIntake.supplementId,
        kind: supplement.kind,
        name: supplement.name,
        day: supplementIntake.day,
        takenAt: supplementIntake.takenAt,
        dose: supplementIntake.dose,
        unit: supplementIntake.unit,
        source: supplementIntake.source,
      })
      .from(supplementIntake)
      .innerJoin(supplement, eq(supplement.id, supplementIntake.supplementId))
      .where(
        and(
          eq(supplementIntake.userId, c.get("user").id),
          gte(supplementIntake.day, from),
          lte(supplementIntake.day, to),
          isNull(supplementIntake.deletedAt),
        ),
      )
      .orderBy(desc(supplementIntake.takenAt));
    return c.json(
      rows.map((r) => ({ ...r, takenAt: r.takenAt.toISOString() })),
      200,
    );
  })
  // Log a serving by hand.
  .post("/intakes", zValidator("json", intakeBody), async (c) => {
    const userId = c.get("user").id;
    const { id, supplementId, takenAt } = c.req.valid("json");
    const [s] = await db
      .select({ kind: supplement.kind, name: supplement.name, dose: supplement.dose, unit: supplement.unit })
      .from(supplement)
      .where(ownedBy(userId, supplementId));
    if (!s) return c.json({ error: "unknown_supplement" }, 400);
    const at = takenAt ? new Date(takenAt) : new Date();
    const [row] = await db
      .insert(supplementIntake)
      .values({ id, userId, supplementId, takenAt: at, day: dayKey(at, await timeZoneOf(userId)), dose: s.dose, unit: s.unit })
      .onConflictDoNothing()
      .returning();
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json(
      {
        id: row.id,
        supplementId,
        kind: s.kind,
        name: s.name,
        day: row.day,
        takenAt: row.takenAt.toISOString(),
        dose: row.dose,
        unit: row.unit,
        source: row.source,
      },
      201,
    );
  })
  .delete("/intakes/:id", zValidator("param", idParam), async (c) => {
    const [row] = await db
      .update(supplementIntake)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(supplementIntake.id, c.req.valid("param").id),
          eq(supplementIntake.userId, c.get("user").id),
          isNull(supplementIntake.deletedAt),
        ),
      )
      .returning({ id: supplementIntake.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  })
  // The user's supplements and medications, in order; `kind` keeps to one.
  .get("/", zValidator("query", listQuery), async (c) => {
    const only = c.req.valid("query").kind;
    const rows = await db
      .select(columns)
      .from(supplement)
      .where(and(eq(supplement.userId, c.get("user").id), isNull(supplement.deletedAt), only && eq(supplement.kind, only)))
      .orderBy(asc(supplement.position), asc(supplement.createdAt));
    return c.json(rows, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const [last] = await db
      .select({ position: max(supplement.position) })
      .from(supplement)
      .where(and(eq(supplement.userId, userId), isNull(supplement.deletedAt)));
    const [row] = await db
      .insert(supplement)
      .values({ ...body, kind: body.kind ?? "supplement", userId, position: (last?.position ?? -1) + 1 })
      .onConflictDoNothing()
      .returning(columns);
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json(row, 201);
  })
  .put("/:id", zValidator("param", idParam), zValidator("json", contentBody), async (c) => {
    const [row] = await db
      .update(supplement)
      .set(c.req.valid("json"))
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning(columns);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Delete a supplement. Routines that include it lose that item; servings already logged stay.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    const done = await db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx.update(supplement).set({ deletedAt: now }).where(ownedBy(userId, id)).returning({ id: supplement.id });
      if (!row) return false;
      await tx
        .update(routineItem)
        .set({ deletedAt: now })
        .where(and(eq(routineItem.supplementId, id), isNull(routineItem.deletedAt)));
      return true;
    });
    if (!done) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

/** Request shapes, reused as MCP tool inputs (`server/mcp.ts`). */
export const supplementInput = { create: createBody, content: contentBody, intake: intakeBody, range: rangeQuery, list: listQuery };
