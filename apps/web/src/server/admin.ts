import "server-only";
import { schema } from "@1stplate/db";
import { asc } from "drizzle-orm";
import { db } from "./db";
import { canIssueLicenses } from "./license";
import { plansEnforced } from "./plans";

/**
 * Whether this account may use the admin area.
 *
 * With `ADMIN_EMAIL` set (the hosted instance), only the account with that
 * email. Otherwise the first account ever created, so a fresh self-hosted
 * install is administered by whoever set it up. Never on the hosted instance
 * (plans enforced or licences issued): there a missing `ADMIN_EMAIL` means no
 * admin, not the oldest account.
 */
export async function isAdmin(user: { id: string; email: string }) {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) return user.email.toLowerCase() === adminEmail;
  if (plansEnforced() || canIssueLicenses()) {
    console.error("ADMIN_EMAIL is not set; the admin area is off.");
    return false;
  }
  const { user: users } = schema;
  const [first] = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.createdAt), asc(users.id))
    .limit(1);
  return first?.id === user.id;
}
