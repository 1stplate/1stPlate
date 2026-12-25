import { schema } from "@1stplate/db";
import { and, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { urlProblem } from "../webhooks";
import { CLOCK_TIME } from "@/lib/schedule";
import { db } from "../db";
import { pushPublicKey, sendPush } from "../notifications";
import { type AuthEnv, requireUser, sessionOnly } from "./_auth";
import { validate as zValidator } from "./_validate";

const { notificationSetting, pushSubscription } = schema;

/** Most devices one account may have. */
const MAX_DEVICES = 20;

/** Minutes before a routine's time that its reminder can go out. */
export const LEAD_MINUTES = [0, 5, 10, 15, 30, 60] as const;

const clockTime = z.string().regex(CLOCK_TIME);
const settingsBody = z
  .object({
    routineReminders: z.boolean().optional(),
    checkInReminders: z.boolean().optional(),
    leadMinutes: z
      .number()
      .int()
      .refine((n) => (LEAD_MINUTES as readonly number[]).includes(n), "not an offered lead time")
      .optional(),
    quietFrom: clockTime.nullable().optional(),
    quietTo: clockTime.nullable().optional(),
  })
  .refine((b) => (b.quietFrom === undefined) === (b.quietTo === undefined), "set quietFrom and quietTo together")
  .refine((b) => (b.quietFrom === null) === (b.quietTo === null), "quietFrom and quietTo are both null or both set");

const deviceBody = z.object({
  endpoint: z.url().startsWith("https://").max(2048).refine((url) => urlProblem(url) === null, "must be a public address"),
  keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
  label: z.string().trim().min(1).max(60),
});
const endpointBody = z.object({ endpoint: z.string().max(2048) });
const replaceBody = deviceBody.omit({ label: true }).extend({ oldEndpoint: z.string().max(2048) });
const idParam = z.object({ id: z.uuid() });

const settingColumns = {
  routineReminders: notificationSetting.routineReminders,
  leadMinutes: notificationSetting.leadMinutes,
  checkInReminders: notificationSetting.checkInReminders,
  quietFrom: notificationSetting.quietFrom,
  quietTo: notificationSetting.quietTo,
};
const defaults = { routineReminders: true, leadMinutes: 0, checkInReminders: true, quietFrom: null, quietTo: null };

/** Push notifications: when to send them and which devices get them. */
export const notificationRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // A device would outlive the token that added it.
  .use("/devices/*", sessionOnly)
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const [settings] = await db.select(settingColumns).from(notificationSetting).where(eq(notificationSetting.userId, userId));
    const devices = await db
      .select({ id: pushSubscription.id, endpoint: pushSubscription.endpoint, label: pushSubscription.label, createdAt: pushSubscription.createdAt })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId))
      .orderBy(desc(pushSubscription.createdAt));
    // Null when this server has no push keys, so notifications are off.
    return c.json({ publicKey: pushPublicKey(), settings: settings ?? defaults, devices }, 200);
  })
  .patch("/settings", zValidator("json", settingsBody), async (c) => {
    const userId = c.get("user").id;
    const body = c.req.valid("json");
    const [row] = await db
      .insert(notificationSetting)
      .values({ userId, ...body })
      .onConflictDoUpdate({ target: notificationSetting.userId, set: { ...body, updatedAt: new Date() } })
      .returning(settingColumns);
    return c.json(row, 200);
  })
  // Called by the browser after it subscribes. The same endpoint again just updates it.
  .post("/devices", zValidator("json", deviceBody), async (c) => {
    if (!pushPublicKey()) return c.json({ error: "not_found" }, 404);
    const userId = c.get("user").id;
    const { endpoint, keys, label } = c.req.valid("json");
    const count = await db.$count(pushSubscription, eq(pushSubscription.userId, userId));
    if (count >= MAX_DEVICES) return c.json({ error: "too_many_devices" }, 409);
    const [row] = await db
      .insert(pushSubscription)
      .values({ userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, label })
      // Only this account's own device; another account's push address is left alone.
      .onConflictDoUpdate({
        target: pushSubscription.endpoint,
        set: { p256dh: keys.p256dh, auth: keys.auth, label },
        setWhere: eq(pushSubscription.userId, userId),
      })
      .returning({ id: pushSubscription.id });
    if (!row) return c.json({ error: "endpoint_taken" }, 409);
    return c.json(row, 201);
  })
  // The browser gave this device a new push address. Moves the old one over, keeping its name.
  // Does nothing when the old one is gone, so a device removed elsewhere stays removed.
  .post("/devices/replace", zValidator("json", replaceBody), async (c) => {
    const userId = c.get("user").id;
    const { oldEndpoint, endpoint, keys } = c.req.valid("json");
    const replaced = await db.transaction(async (tx) => {
      const [old] = await tx
        .select({ id: pushSubscription.id })
        .from(pushSubscription)
        .where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.endpoint, oldEndpoint)));
      if (!old) return false;
      // The new address may already be saved, e.g. from the Notifications page.
      await tx
        .delete(pushSubscription)
        .where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.endpoint, endpoint), ne(pushSubscription.id, old.id)));
      await tx.update(pushSubscription).set({ endpoint, p256dh: keys.p256dh, auth: keys.auth }).where(eq(pushSubscription.id, old.id));
      return true;
    });
    return c.json({ replaced }, 200);
  })
  // By endpoint, for the device the request comes from.
  .post("/devices/remove", zValidator("json", endpointBody), async (c) => {
    const userId = c.get("user").id;
    const { endpoint } = c.req.valid("json");
    await db.delete(pushSubscription).where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.endpoint, endpoint)));
    return c.body(null, 204);
  })
  .delete("/devices/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const { id } = c.req.valid("param");
    await db.delete(pushSubscription).where(and(eq(pushSubscription.userId, userId), eq(pushSubscription.id, id)));
    return c.body(null, 204);
  })
  .post("/test", async (c) => {
    const sent = await sendPush(c.get("user").id, { title: "1stPlate", body: "Notifications are working.", url: "/profile/notifications", tag: "test" }, 300);
    return c.json({ sent }, 200);
  });
