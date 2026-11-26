import { schema } from "@1stplate/db";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";

const { exercise } = schema;

const text = (max: number) => z.string().trim().min(1).max(max);

const fields = {
  name: text(120),
  trackingType: z.enum(exercise.trackingType.enumValues),
  category: text(60).nullable(),
  primaryMuscle: text(60).nullable(),
  equipment: text(60).nullable(),
  instructions: text(5000).nullable(),
};

const createBody = z.object({
  /** Clients may supply the id so an exercise can be created offline. */
  id: z.uuid().optional(),
  name: fields.name,
  trackingType: fields.trackingType.default("weight_reps"),
  category: fields.category.default(null),
  primaryMuscle: fields.primaryMuscle.default(null),
  equipment: fields.equipment.default(null),
  instructions: fields.instructions.default(null),
});

const patchBody = z.object(fields).partial();
const idParam = z.object({ id: z.uuid() });

const summary = {
  id: exercise.id,
  name: exercise.name,
  trackingType: exercise.trackingType,
  category: exercise.category,
  primaryMuscle: exercise.primaryMuscle,
  equipment: exercise.equipment,
};

const detail = {
  ...summary,
  secondaryMuscles: exercise.secondaryMuscles,
  instructions: exercise.instructions,
};

/** Built-in exercises plus the user's own, excluding deleted ones. */
const visibleTo = (userId: string) =>
  and(isNull(exercise.deletedAt), or(isNull(exercise.ownerId), eq(exercise.ownerId, userId)));

const ownedBy = (userId: string, id: string) =>
  and(eq(exercise.id, id), eq(exercise.ownerId, userId), isNull(exercise.deletedAt));

export const exerciseRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // The whole library in one response (about 900 small rows), so clients can
  // search it locally and keep working offline.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const rows = await db
      .select({ ...summary, ownerId: exercise.ownerId })
      .from(exercise)
      .where(visibleTo(userId))
      .orderBy(asc(exercise.name));
    return c.json(rows.map(({ ownerId, ...row }) => ({ ...row, custom: ownerId !== null })), 200);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .select({ ...detail, ownerId: exercise.ownerId })
      .from(exercise)
      .where(and(eq(exercise.id, c.req.valid("param").id), visibleTo(userId)));
    if (!row) return c.json({ error: "not_found" }, 404);
    const { ownerId, ...rest } = row;
    return c.json({ ...rest, custom: ownerId !== null }, 200);
  })
  .post("/", zValidator("json", createBody), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .insert(exercise)
      .values({ ...c.req.valid("json"), ownerId: userId })
      .onConflictDoNothing()
      .returning(detail);
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json({ ...row, custom: true }, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .update(exercise)
      .set(c.req.valid("json"))
      .where(ownedBy(userId, c.req.valid("param").id))
      .returning(detail);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({ ...row, custom: true }, 200);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .update(exercise)
      .set({ deletedAt: new Date() })
      .where(ownedBy(userId, c.req.valid("param").id))
      .returning({ id: exercise.id });
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });
