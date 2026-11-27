import "server-only";
import { schema } from "@1stplate/db";
import { asc } from "drizzle-orm";
import { db } from "./db";

/**
 * Whether this account may use the admin area.
 *
 * With `ADMIN_EMAIL` set (the hosted instance), only the account with that
 * email. Otherwise the first account ever created, so a fresh self-hosted
 * install is administered by whoever set it up.
 */
export async function isAdmin(user: { id: string; email: string }) {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) return user.email.toLowerCase() === adminEmail;
  const { user: users } = schema;
  const [first] = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(1);
  return first?.id === user.id;
}
