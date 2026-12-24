import { schema } from "@1stplate/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { DAY_KEY } from "@/lib/schedule";
import { db } from "../db";
import { type AuthEnv, requireUser } from "./_auth";
import { ApiError, type Tx } from "./_shared";
import { validate as zValidator } from "./_validate";

const { program, trainingEvent } = schema;

const eventBody = z.object({
  id: z.uuid().optional(),
  /** "City marathon", "State championships". */
  name: z.string().trim().min(1).max(120),
  day: z.string().regex(DAY_KEY).refine((d) => !Number.isNaN(Date.parse(d)), "Not a real day"),
  notes: z.string().trim().min(1).max(2000).nullable().default(null),
});
const patchBody = eventBody.omit({ id: true }).extend({ notes: z.string().trim().min(1).max(2000).nullable() }).partial();
const idParam = z.object({ id: z.uuid() });

const columns = { id: trainingEvent.id, name: trainingEvent.name, day: trainingEvent.day, notes: trainingEvent.notes };
const ownedBy = (userId: string, id: string) =>
  and(eq(trainingEvent.id, id), eq(trainingEvent.userId, userId), isNull(trainingEvent.deletedAt));

/** The person's event, or a 400: events are named in other requests' bodies. */
export async function checkEvent(tx: Tx | typeof db, userId: string, id: string) {
  const [row] = await tx.select(columns).from(trainingEvent).where(ownedBy(userId, id));
  if (!row) throw new ApiError(400, "unknown_event");
  return row;
}

/** Races, meets and other days to train for. */
export const eventRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .get("/", async (c) =>
    c.json(
      await db
        .select(columns)
        .from(trainingEvent)
        .where(and(eq(trainingEvent.userId, c.get("user").id), isNull(trainingEvent.deletedAt)))
        .orderBy(asc(trainingEvent.day)),
      200,
    ),
  )
  .post("/", zValidator("json", eventBody), async (c) => {
    const [row] = await db
      .insert(trainingEvent)
      .values({ ...c.req.valid("json"), userId: c.get("user").id })
      .onConflictDoNothing()
      .returning(columns);
    if (!row) return c.json({ error: "id_conflict" }, 409);
    return c.json(row, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", patchBody), async (c) => {
    const [row] = await db
      .update(trainingEvent)
      .set({ ...c.req.valid("json"), updatedAt: new Date() })
      .where(ownedBy(c.get("user").id, c.req.valid("param").id))
      .returning(columns);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(row, 200);
  })
  // Programs built for it stay, without the event.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { id } = c.req.valid("param");
    const gone = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(trainingEvent)
        .set({ deletedAt: new Date() })
        .where(ownedBy(c.get("user").id, id))
        .returning({ id: trainingEvent.id });
      if (row) await tx.update(program).set({ eventId: null }).where(eq(program.eventId, id));
      return row;
    });
    if (!gone) return c.json({ error: "not_found" }, 404);
    return c.body(null, 204);
  });

export const eventInput = { create: eventBody, patch: patchBody };
