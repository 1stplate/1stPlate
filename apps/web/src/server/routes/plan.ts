import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { readLicense } from "../license";
import { uploadsStatus } from "../photos";
import { getPlan } from "../plans";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";

const { plan } = schema;

const licenseBody = z.object({ key: z.string().trim().min(1).max(1024) });

/** The signed-in account's plan and limits, plus the licence key on desktop and self-hosted copies. */
async function planResponse(userId: string) {
  const current = await getPlan(userId);
  const [row] = await db
    .select({ source: plan.source, licenseKey: plan.licenseKey })
    .from(plan)
    .where(eq(plan.userId, userId));
  const read = row?.source === "key" && row.licenseKey ? readLicense(row.licenseKey) : null;
  return {
    ...current,
    expiresAt: current.expiresAt?.toISOString() ?? null,
    photoUploads: uploadsStatus().available,
    /** The stored key, when there is one: who it was issued to, or why it no longer counts. */
    license: read
      ? read.ok
        ? { status: "active" as const, email: read.license.email, expiresAt: read.license.expiresAt.toISOString() }
        : { status: read.error, email: null, expiresAt: null }
      : null,
  };
}

export const planRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .get("/", async (c) => c.json(await planResponse(c.get("user").id), 200))
  // Desktop and self-hosted copies only. The hosted instance takes its plans from the admin (later, billing).
  .put("/license", sessionOnly, zValidator("json", licenseBody), async (c) => {
    const userId = c.get("user").id;
    if ((await getPlan(userId)).enforced) return c.json({ error: "hosted_instance" }, 409);
    const read = readLicense(c.req.valid("json").key);
    if (!read.ok) return c.json({ error: read.error }, 400);
    const values = {
      tier: read.license.tier,
      source: "key" as const,
      expiresAt: read.license.expiresAt,
      licenseKey: c.req.valid("json").key,
      note: null,
      grantedById: null,
      grantedByEmail: null,
    };
    await db
      .insert(plan)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: plan.userId, set: { ...values, updatedAt: new Date() } });
    return c.json(await planResponse(userId), 200);
  })
  .delete("/license", sessionOnly, async (c) => {
    const userId = c.get("user").id;
    await db.delete(plan).where(and(eq(plan.userId, userId), eq(plan.source, "key")));
    return c.json(await planResponse(userId), 200);
  });
