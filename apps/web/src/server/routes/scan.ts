import { schema } from "@1stplate/db";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { labelDraft } from "@/lib/label";
import { db } from "../db";
import { Busy, imageForModel, MAX_UPLOAD_BYTES, NotAnImage } from "../photos";
import { getPlan } from "../plans";
import { ReadFailed, readLabel, scansUsedToday, takeScan, visionAvailable } from "../vision";
import { type AuthEnv, requireUser } from "./_auth";

const { profile } = schema;

async function status(userId: string) {
  const [[prefs], { limits }, used] = await Promise.all([
    db.select({ aiPhotos: profile.aiPhotos }).from(profile).where(eq(profile.userId, userId)),
    getPlan(userId),
    scansUsedToday(userId),
  ]);
  return {
    /** This instance has a vision model set up. */
    available: visionAvailable(),
    /** The user agreed to send food photos to it (profile `aiPhotos`). */
    enabled: prefs?.aiPhotos ?? false,
    today: { used, limit: limits.aiScansPerDay },
  };
}

/** Food photos read by a vision model. The photo is sent to the model provider and not stored. */
export const scanRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Whether scans are available and turned on, and today's usage.
  .get("/", async (c) => c.json(await status(c.get("user").id), 200))
  // multipart/form-data with `file`: a photo of a nutrition label. Returns a draft food, per serving, to check before saving.
  .post("/label", async (c) => {
    const userId = c.get("user").id;
    const s = await status(userId);
    if (!s.available) return c.json({ error: "scans_unavailable" }, 503);
    if (!s.enabled) return c.json({ error: "scans_off" }, 403);
    if (s.today.limit !== null && s.today.used >= s.today.limit) return c.json({ error: "limit_reached", limit: s.today.limit }, 403);

    let form: FormData;
    try {
      form = await c.req.raw.formData();
    } catch {
      return c.json({ error: "invalid_form" }, 400);
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return c.json({ error: "file_required" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return c.json({ error: "body_too_large" }, 413);

    let image: Awaited<ReturnType<typeof imageForModel>>;
    try {
      image = await imageForModel(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      if (err instanceof NotAnImage) return c.json({ error: "not_an_image" }, 400);
      if (err instanceof Busy) return c.json({ error: "busy" }, 503, { "Retry-After": "5" });
      throw err;
    }

    if (!(await takeScan(userId, "label", s.today.limit))) return c.json({ error: "limit_reached", limit: s.today.limit }, 403);
    try {
      const read = await readLabel(image);
      if (!read.isLabel) return c.json({ error: "not_a_label" }, 422);
      return c.json(labelDraft(read), 200);
    } catch (err) {
      if (err instanceof ReadFailed) return c.json({ error: "read_failed" }, 502);
      throw err;
    }
  });
