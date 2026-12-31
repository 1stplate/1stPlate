import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns";
import { BlockList, isIP } from "node:net";
import { schema } from "@1stplate/db";
import { and, arrayOverlaps, eq, isNull, lt, lte, sql } from "drizzle-orm";
import { Agent } from "undici";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/webhooks";
import { db } from "./db";

const { webhook, webhookDelivery } = schema;

/** Minutes to wait before each retry; after the last one the delivery is given up. */
const BACKOFF_MIN = [1, 5, 30, 120, 720];
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;
/** Failed deliveries in a row before a webhook is switched off. */
const MAX_FAILURES = 20;
const TIMEOUT_MS = 10_000;
const KEEP_DAYS = 30;

/**
 * Whether webhooks may call private addresses (localhost, the LAN). Off on a
 * shared server, where it would let anyone probe the internal network; the
 * desktop app turns it on, and self-hosters can with WEBHOOKS_ALLOW_PRIVATE=1.
 */
const allowPrivate = () => process.env.WEBHOOKS_ALLOW_PRIVATE?.trim() === "1";

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
// ::/96 holds ::1 and the old IPv4-compatible form (::127.0.0.1); 2002::/16 and 2001::/32 are 6to4 and Teredo.
for (const [net, bits] of [
  ["::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32], ["64:ff9b::", 96], ["2002::", 16], ["2001::", 32],
] as const)
  blocked.addSubnet(net, bits, "ipv6");

/** Whether an address is one webhooks must not reach (unless private targets are allowed). */
export function isPrivateAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, "ipv4");
  if (family === 6) {
    const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? blocked.check(mapped[1], "ipv4") : blocked.check(address, "ipv6");
  }
  return true;
}

/**
 * Connections only to public addresses, checked on the address actually
 * connected to (after DNS), so a name can't be pointed at the internal
 * network after the URL was saved.
 */
const publicOnly = new Agent({
  connect: {
    lookup(hostname, options, callback) {
      lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error, []);
        const list = addresses as unknown as { address: string; family: number }[];
        const bad = list.find((a) => isPrivateAddress(a.address));
        if (bad) return callback(Object.assign(new Error(`${hostname} resolves to a private address`), { code: "EPRIVATE" }), []);
        callback(null, list);
      });
    },
  },
});

/** What outgoing calls to URLs people entered go through: public addresses only, unless private ones are allowed. */
export const outboundDispatcher = () => (allowPrivate() ? undefined : publicOnly);

/** A problem with a URL people entered (webhooks, AI servers), or null when it's fine to save. */
export function urlProblem(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "not a URL";
  }
  if (url.username || url.password) return "no credentials in the URL";
  if (allowPrivate()) return url.protocol === "https:" || url.protocol === "http:" ? null : "must be http or https";
  if (url.protocol !== "https:") return "must be https";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return "must be a public address";
  if (isIP(host) && isPrivateAddress(host)) return "must be a public address";
  return null;
}

export const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`, as sent in the 1stPlate-Signature header. */
export function sign(secret: string, body: string, at = Math.floor(Date.now() / 1000)) {
  return `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;
}

/** The user's enabled webhooks that want `event`. */
const hooksFor = (userId: string, event: WebhookEvent) =>
  db
    .select({ id: webhook.id })
    .from(webhook)
    .where(and(eq(webhook.userId, userId), isNull(webhook.disabledAt), arrayOverlaps(webhook.events, [event, "*"])));

/** After a bulk change, queue one event per id. `load` reads an event's data, and only runs if a webhook wants it. */
export async function emitEach(userId: string, event: WebhookEvent, ids: string[], load: (id: string) => unknown) {
  const hooks = await hooksFor(userId, event);
  if (hooks.length === 0) return;
  for (const id of ids) {
    const data = await load(id);
    const createdAt = new Date();
    await db.insert(webhookDelivery).values(
      hooks.map((h) => {
        const key = crypto.randomUUID();
        return { id: key, webhookId: h.id, event, createdAt, nextAttemptAt: createdAt, payload: { id: key, event, createdAt: createdAt.toISOString(), data } };
      }),
    );
  }
  void deliverDue();
}

/** Queue an event for every enabled webhook of the user that wants it, and start sending. */
export async function emit(userId: string, event: WebhookEvent, data: unknown) {
  const hooks = await hooksFor(userId, event);
  if (hooks.length === 0) return;
  const createdAt = new Date();
  await db.insert(webhookDelivery).values(
    hooks.map((h) => {
      const id = crypto.randomUUID();
      return { id, webhookId: h.id, event, createdAt, nextAttemptAt: createdAt, payload: { id, event, createdAt: createdAt.toISOString(), data } };
    }),
  );
  void deliverDue();
}

/** Queue a `ping` to one webhook, whatever events it is set to. */
export async function ping(webhookId: string) {
  const id = crypto.randomUUID();
  const createdAt = new Date();
  await db.insert(webhookDelivery).values({
    id,
    webhookId,
    event: "ping",
    createdAt,
    nextAttemptAt: createdAt,
    payload: { id, event: "ping", createdAt: createdAt.toISOString(), data: { message: "Test event from 1stPlate" } },
  });
  await deliverDue();
  const [row] = await db
    .select({ deliveredAt: webhookDelivery.deliveredAt, lastStatus: webhookDelivery.lastStatus, lastError: webhookDelivery.lastError })
    .from(webhookDelivery)
    .where(eq(webhookDelivery.id, id));
  return row;
}

/** Send one delivery. Returns the status, or throws with a short reason. */
async function send(url: string, secret: string, event: string, deliveryId: string, payload: unknown) {
  // A URL with an IP address skips the DNS check below, so check it again here,
  // in case it was saved while private addresses were allowed.
  const problem = urlProblem(url);
  if (problem) throw new Error(`URL ${problem}`);
  const body = JSON.stringify(payload);
  const response = await fetch(url, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "content-type": "application/json",
      "user-agent": "1stPlate-Webhooks/1",
      "1stplate-event": event,
      "1stplate-delivery": deliveryId,
      "1stplate-signature": sign(secret, body),
    },
    body,
    // @ts-expect-error undici's dispatcher option isn't in the DOM fetch types.
    dispatcher: outboundDispatcher(),
  });
  await response.body?.cancel().catch(() => {});
  return response.status;
}

let running: Promise<void> | null = null;

/** Send every delivery that is due. One run at a time; a call while one runs waits for it. */
export function deliverDue(): Promise<void> {
  running ??= (async () => {
    try {
      for (let batch = 0; batch < 20; batch++) {
        const due = await db
          .select({
            id: webhookDelivery.id,
            event: webhookDelivery.event,
            payload: webhookDelivery.payload,
            attempts: webhookDelivery.attempts,
            webhookId: webhook.id,
            url: webhook.url,
            secret: webhook.secret,
          })
          .from(webhookDelivery)
          .innerJoin(webhook, eq(webhook.id, webhookDelivery.webhookId))
          .where(and(isNull(webhookDelivery.deliveredAt), lte(webhookDelivery.nextAttemptAt, new Date()), isNull(webhook.disabledAt)))
          .orderBy(webhookDelivery.createdAt)
          .limit(25);
        if (due.length === 0) return;
        await Promise.all(due.map(attempt));
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

async function attempt(d: { id: string; event: string; payload: unknown; attempts: number; webhookId: string; url: string; secret: string }) {
  const attempts = d.attempts + 1;
  let status: number | null = null;
  let error: string | null = null;
  try {
    status = await send(d.url, d.secret, d.event, d.id, d.payload);
    if (status < 200 || status >= 300) error = `HTTP ${status}`;
  } catch (e) {
    const cause = (e as { cause?: { code?: string; message?: string } }).cause;
    error = cause?.code === "EPRIVATE" ? "Address is private" : e instanceof Error && e.name === "TimeoutError" ? "Timed out" : cause?.message ?? (e instanceof Error ? e.message : "Failed");
  }
  const ok = error === null;
  const retry = !ok && attempts < MAX_ATTEMPTS;
  await db
    .update(webhookDelivery)
    .set({
      attempts,
      lastStatus: status,
      lastError: error?.slice(0, 300) ?? null,
      deliveredAt: ok ? new Date() : null,
      nextAttemptAt: retry ? new Date(Date.now() + BACKOFF_MIN[attempts - 1] * 60_000) : null,
    })
    .where(eq(webhookDelivery.id, d.id));
  if (ok) {
    await db.update(webhook).set({ failures: 0 }).where(eq(webhook.id, d.webhookId));
  } else {
    await db
      .update(webhook)
      .set({
        failures: sql`${webhook.failures} + 1`,
        disabledAt: sql`case when ${webhook.failures} + 1 >= ${MAX_FAILURES} then now() else ${webhook.disabledAt} end`,
      })
      .where(eq(webhook.id, d.webhookId));
  }
}

/** Retry due deliveries every minute, and forget old ones daily. */
export function startWebhookSchedule() {
  const prune = () =>
    db
      .delete(webhookDelivery)
      .where(lt(webhookDelivery.createdAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)))
      .catch((e) => console.error("webhook prune failed", e));
  setInterval(() => void deliverDue().catch((e) => console.error("webhook delivery failed", e)), 60_000).unref();
  setInterval(prune, 86_400_000).unref();
  void prune();
}

/** Every event name a webhook can subscribe to, for validation. */
export const EVENT_NAMES = WEBHOOK_EVENTS.map((e) => e.name) as [WebhookEvent, ...WebhookEvent[]];
