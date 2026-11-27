import { schema } from "@1stplate/db";
import { desc, sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db";
import { type AuthEnv, requireAdmin, requireUser } from "./_auth";

const { user, session, workout } = schema;

/** Instance administration. Only the admin account (see `server/admin.ts`) gets in. */
export const adminRoutes = new Hono<AuthEnv>()
  .use(requireUser, requireAdmin)
  // Every account on the instance, newest first.
  .get("/users", async (c) => {
    const users = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
        // Sessions are refreshed as they are used, so the latest one is the last visit.
        lastActiveAt: sql<Date | null>`(select max(${session.updatedAt}) from ${session}
          where ${session.userId} = ${user.id})`.mapWith(session.updatedAt),
        workouts: sql<number>`(select count(*) from ${workout} where ${workout.userId} = ${user.id}
          and ${workout.endedAt} is not null and ${workout.deletedAt} is null)`.mapWith(Number),
      })
      .from(user)
      .orderBy(desc(user.createdAt), desc(user.id));
    return c.json({ users }, 200);
  });
