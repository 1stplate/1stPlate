import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { labelDraft } from "@/lib/label";
import { MAX_ITEMS, servingKg } from "@/lib/meal";
import { type OwnKey, ownKey, providerName } from "../ai";
import { db } from "../db";
import { Busy, imageForModel, MAX_UPLOAD_BYTES, NotAnImage } from "../photos";
import { getPlan } from "../plans";
import { type ModelImage, ReadFailed, readLabel, readMeal, scansUsedToday, takeScan, visionAvailable } from "../vision";
import { type AuthEnv, requireUser } from "./_auth";
import { searchFoods } from "./foods";

const { profile } = schema;

/** The status the app shows, and the person's own key if they have one. */
async function load(userId: string) {
  const [[prefs], { limits }, used, own] = await Promise.all([
    db.select({ aiPhotos: profile.aiPhotos }).from(profile).where(eq(profile.userId, userId)),
    getPlan(userId),
    scansUsedToday(userId),
    ownKey(userId),
  ]);
  const status = {
    /** Scans can run: this instance has a vision model set up, or the person has their own key. */
    available: visionAvailable() || own !== null,
    /** The user agreed to send food photos to it (profile `aiPhotos`). */
    enabled: prefs?.aiPhotos ?? false,
    /** The person's own key is used, with no daily limit. */
    ownKey: own !== null,
    /** Where photos go. */
    sentTo: providerName(own),
    /** Scans on this instance's key today. */
    today: { used, limit: limits.aiScansPerDay },
  };
  return { status, own };
}

/**
 * The checks every scan makes, then the uploaded photo made ready for the
 * model and one of today's scans taken. A response instead when any check fails.
 */
async function prepare(c: Context<AuthEnv>, kind: "label" | "meal"): Promise<{ image: ModelImage; key: OwnKey | null } | { response: Response }> {
  const userId = c.get("user").id;
  const { status: s, own } = await load(userId);
  if (!s.available) return { response: c.json({ error: "scans_unavailable" }, 503) };
  if (!s.enabled) return { response: c.json({ error: "scans_off" }, 403) };
  const limited = () => ({ response: c.json({ error: "limit_reached", limit: s.today.limit }, 403) });
  if (!own && s.today.limit !== null && s.today.used >= s.today.limit) return limited();

  let form: FormData;
  try {
    form = await c.req.raw.formData();
  } catch {
    return { response: c.json({ error: "invalid_form" }, 400) };
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { response: c.json({ error: "file_required" }, 400) };
  if (file.size > MAX_UPLOAD_BYTES) return { response: c.json({ error: "body_too_large" }, 413) };

  let image: ModelImage;
  try {
    image = await imageForModel(new Uint8Array(await file.arrayBuffer()));
  } catch (err) {
    if (err instanceof NotAnImage) return { response: c.json({ error: "not_an_image" }, 400) };
    if (err instanceof Busy) return { response: c.json({ error: "busy" }, 503, { "Retry-After": "5" }) };
    throw err;
  }
  if (!(await takeScan(userId, kind, s.today.limit, own))) return limited();
  return { image, key: own };
}

/** Food photos read by a vision model. The photo is sent to the model provider and not stored. */
export const scanRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  .onError((err, c) => {
    if (err instanceof ReadFailed) return c.json({ error: "read_failed" }, 502);
    throw err;
  })
  // Whether scans are available and turned on, and today's usage.
  .get("/", async (c) => c.json((await load(c.get("user").id)).status, 200))
  // multipart/form-data with `file`: a photo of a nutrition label. Returns a draft food, per serving, to check before saving.
  .post("/label", async (c) => {
    const ready = await prepare(c, "label");
    if ("response" in ready) return ready.response;
    const read = await readLabel(ready.image, ready.key);
    if (!read.isLabel) return c.json({ error: "not_a_label" }, 422);
    return c.json(labelDraft(read), 200);
  })
  // multipart/form-data with `file`: a photo of a meal. Returns the foods seen, a guess at each one's mass, and foods that may match, to confirm before logging.
  .post("/meal", async (c) => {
    const ready = await prepare(c, "meal");
    if ("response" in ready) return ready.response;
    const read = await readMeal(ready.image, ready.key);
    if (!read.isFood || (read.items.length === 0 && !read.label)) return c.json({ error: "no_food" }, 422);
    const userId = c.get("user").id;
    const items = await Promise.all(
      read.items.slice(0, MAX_ITEMS).map(async (item) => ({
        name: item.name.trim(),
        massKg: servingKg(item.grams),
        // Only the model's search words: searching the full name too finds look-alikes ("sauce" finds oyster sauce).
        matches: await searchFoods(userId, item.search, 3),
      })),
    );
    // A label read is worth more than a guess: offered as a new food to save.
    const label = read.label ? labelDraft({ ...read.label, isLabel: true }) : null;
    // A label that only says "1 can": one item in the photo is that can, so its estimated mass is the serving.
    if (label && label.serving.massKg === null && items.length === 1) label.serving.massKg = items[0]!.massKg;
    return c.json({ items, label }, 200);
  });
