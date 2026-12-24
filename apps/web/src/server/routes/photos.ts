import { schema } from "@1stplate/db";
import { validate as zValidator } from "./_validate";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { Zip, ZipPassThrough } from "fflate";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../account-deletion";
import { db } from "../db";
import { mediaScanner } from "../media-scan";
import { mediaStorage } from "../media-storage";
import {
  Busy,
  CONTENT_TYPE,
  deletePhotoFiles,
  fullKey,
  isHeld,
  MAX_UPLOAD_BYTES,
  NotAnImage,
  newStorageKey,
  photosUploadedToday,
  processImage,
  thumbKey,
  uploadsStatus,
} from "../photos";
import { getPlan, withinLimit } from "../plans";
import { type AuthEnv, requireUser } from "./_auth";

const { progressPhoto, profile, legalHold } = schema;

const POSES = schema.photoPose.enumValues;

const uploadFields = z.object({
  /** Clients may supply the id so photos can be taken offline. */
  id: z.uuid().optional(),
  takenAt: z.iso.datetime({ offset: true }).optional(),
  pose: z.enum(POSES).default("front"),
  note: z.string().trim().max(500).optional(),
});

const updateBody = z.object({
  takenAt: z.iso.datetime({ offset: true }).optional(),
  pose: z.enum(POSES).optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

const idParam = z.object({ id: z.uuid() });

const imageQuery = z.object({ size: z.enum(["thumb", "full"]).default("full") });

/** What the owner sees of a photo. Quarantined photos are never listed. */
const columns = {
  id: progressPhoto.id,
  takenAt: progressPhoto.takenAt,
  pose: progressPhoto.pose,
  note: progressPhoto.note,
  width: progressPhoto.width,
  height: progressPhoto.height,
  status: progressPhoto.status,
  statusReason: progressPhoto.statusReason,
  createdAt: progressPhoto.createdAt,
};

type Row = { status: string; statusReason: string | null } & Record<string, unknown>;
/** Only a takedown's reason is the owner's to see. */
const forOwner = <T extends Row>(row: T) => ({ ...row, statusReason: row.status === "removed" ? row.statusReason : null });

/** The owner's own photo, not deleted and not quarantined. */
const ownPhoto = (userId: string, id: string) =>
  and(
    eq(progressPhoto.id, id),
    eq(progressPhoto.userId, userId),
    isNull(progressPhoto.deletedAt),
    ne(progressPhoto.status, "quarantined"),
  );

class LimitReached extends Error {}

/** Where the user stands today: how many uploads they have used and may make. */
async function usage(userId: string) {
  const [{ limits }, used] = await Promise.all([getPlan(userId), photosUploadedToday(userId)]);
  return { used, limit: limits.progressPhotosPerDay };
}

/** One photo's file, or null if there is none to show. */
export async function photoFile(userId: string, id: string, size: "thumb" | "full") {
  const [row] = await db
    .select({ storageKey: progressPhoto.storageKey })
    .from(progressPhoto)
    .where(and(ownPhoto(userId, id), eq(progressPhoto.status, "ready")));
  const storage = mediaStorage();
  if (!row || !storage) return null;
  const bytes = await storage.get(size === "thumb" ? thumbKey(row.storageKey) : fullKey(row.storageKey));
  return bytes && { bytes: bytes as Uint8Array<ArrayBuffer>, type: CONTENT_TYPE };
}

/** Photos fit to show someone else: newest first, no notes, nothing taken down or held. */
export const readyPhotos = (userId: string) =>
  db
    .select({ id: progressPhoto.id, takenAt: progressPhoto.takenAt, pose: progressPhoto.pose, width: progressPhoto.width, height: progressPhoto.height })
    .from(progressPhoto)
    .where(and(eq(progressPhoto.userId, userId), isNull(progressPhoto.deletedAt), eq(progressPhoto.status, "ready")))
    .orderBy(desc(progressPhoto.takenAt))
    .limit(200);

export const photoRoutes = new Hono<AuthEnv>()
  .use(requireUser)
  // Newest first, with today's usage and whether uploads are open on this instance.
  .get("/", async (c) => {
    const userId = c.get("user").id;
    const [rows, today] = await Promise.all([
      db
        .select(columns)
        .from(progressPhoto)
        .where(and(eq(progressPhoto.userId, userId), isNull(progressPhoto.deletedAt), ne(progressPhoto.status, "quarantined")))
        .orderBy(desc(progressPhoto.takenAt), desc(progressPhoto.createdAt))
        .limit(2000),
      usage(userId),
    ]);
    return c.json({ photos: rows.map(forOwner), today, uploads: uploadsStatus() }, 200);
  })
  // multipart/form-data: `file` plus the optional fields in `uploadFields`.
  .post("/", async (c) => {
    const user = c.get("user");
    const status = uploadsStatus();
    if (!status.available) return c.json({ error: "uploads_unavailable", reason: status.reason }, 503);

    // Cheap check first, so a user at their limit doesn't upload and process 10 MB for nothing.
    const before = await usage(user.id);
    if (!withinLimit(before.limit, before.used)) return c.json({ error: "limit_reached", limit: before.limit }, 403);

    let form: FormData;
    try {
      form = await c.req.raw.formData();
    } catch {
      return c.json({ error: "invalid_form" }, 400);
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return c.json({ error: "file_required" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return c.json({ error: "body_too_large" }, 413);
    const fields = uploadFields.safeParse({
      id: form.get("id") || undefined,
      takenAt: form.get("takenAt") || undefined,
      pose: form.get("pose") || undefined,
      note: form.get("note") || undefined,
    });
    if (!fields.success) return c.json({ error: "invalid_fields", issues: fields.error.issues }, 400);

    let image: Awaited<ReturnType<typeof processImage>>;
    try {
      image = await processImage(new Uint8Array(await file.arrayBuffer()));
    } catch (err) {
      if (err instanceof NotAnImage) return c.json({ error: "not_an_image" }, 400);
      if (err instanceof Busy) return c.json({ error: "busy" }, 503, { "Retry-After": "5" });
      throw err;
    }

    const scanner = mediaScanner();
    const scan = scanner ? await scanner.scan(image.full.data, CONTENT_TYPE) : ({ match: false } as const);

    const storage = mediaStorage()!;
    const storageKey = newStorageKey(user.id);
    await storage.put(fullKey(storageKey), image.full.data, CONTENT_TYPE);
    await storage.put(thumbKey(storageKey), image.thumb.data, CONTENT_TYPE);

    const values = {
      ...(fields.data.id && { id: fields.data.id }),
      userId: user.id,
      takenAt: fields.data.takenAt ? new Date(fields.data.takenAt) : new Date(),
      pose: fields.data.pose,
      note: fields.data.note || null,
      storageKey,
      width: image.full.width,
      height: image.full.height,
      bytes: image.full.data.byteLength,
    };

    try {
      const row = await db.transaction(async (tx) => {
        // One upload at a time per account, so two at once can't both take the last slot.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`photo-upload:${user.id}`}))`);
        const used = await photosUploadedToday(user.id, tx);
        if (!scan.match && !withinLimit(before.limit, used)) throw new LimitReached();

        if (scan.match) {
          // Preserve, serve to nobody, hold the account. The owner is not told.
          const reason = `Matched ${scan.provider} (${scan.reference})`;
          await tx.insert(progressPhoto).values({
            ...values,
            status: "quarantined",
            statusReason: reason,
            statusAt: new Date(),
          });
          await tx
            .insert(legalHold)
            .values({ userId: user.id, reason: `Photo quarantined: ${reason}`, placedById: "system", placedByEmail: "scanner" })
            .onConflictDoNothing();
          await audit({ userId: user.id, userEmail: user.email, action: "photo_quarantined", reason }, tx);
          return null;
        }
        const [inserted] = await tx.insert(progressPhoto).values(values).returning(columns);
        return inserted;
      });
      if (!row) return c.json({ error: "upload_failed" }, 500);
      return c.json(forOwner(row), 201);
    } catch (err) {
      await deletePhotoFiles(storageKey).catch(() => {});
      if (err instanceof LimitReached) return c.json({ error: "limit_reached", limit: before.limit }, 403);
      // A client retrying with the same id after a success.
      if ((err as { code?: string }).code === "23505") return c.json({ error: "already_exists" }, 409);
      throw err;
    }
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", updateBody), async (c) => {
    const body = c.req.valid("json");
    const [row] = await db
      .update(progressPhoto)
      .set({
        ...(body.takenAt && { takenAt: new Date(body.takenAt) }),
        ...(body.pose && { pose: body.pose }),
        ...(body.note !== undefined && { note: body.note || null }),
      })
      .where(ownPhoto(c.get("user").id, c.req.valid("param").id))
      .returning(columns);
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json(forOwner(row), 200);
  })
  // Soft-deletes the row (for sync) and deletes the files, unless the account is under legal hold.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const userId = c.get("user").id;
    const [row] = await db
      .update(progressPhoto)
      .set({ deletedAt: new Date() })
      .where(
        and(eq(progressPhoto.id, c.req.valid("param").id), eq(progressPhoto.userId, userId), isNull(progressPhoto.deletedAt)),
      )
      .returning({ storageKey: progressPhoto.storageKey, status: progressPhoto.status });
    // A quarantined photo answers like any other, but its files stay.
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.status !== "quarantined" && !(await isHeld(userId))) await deletePhotoFiles(row.storageKey);
    return c.json({ deleted: true }, 200);
  })
  .get("/:id/image", zValidator("param", idParam), zValidator("query", imageQuery), async (c) => {
    const file = await photoFile(c.get("user").id, c.req.valid("param").id, c.req.valid("query").size);
    if (!file) return c.json({ error: "not_found" }, 404);
    return c.body(file.bytes, 200, {
      "Content-Type": file.type,
      // Private to this browser; a photo's file never changes.
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": "inline",
    });
  })
  // Every photo, full size, as one zip. Files are named by day and pose.
  .get("/archive", async (c) => {
    const userId = c.get("user").id;
    const storage = mediaStorage();
    const [prefs] = await db.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
    const rows = await db
      .select({ id: progressPhoto.id, takenAt: progressPhoto.takenAt, pose: progressPhoto.pose, storageKey: progressPhoto.storageKey })
      .from(progressPhoto)
      .where(and(eq(progressPhoto.userId, userId), isNull(progressPhoto.deletedAt), inArray(progressPhoto.status, ["ready"])))
      .orderBy(progressPhoto.takenAt);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: prefs?.timezone ?? "UTC" });

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const zip = new Zip((err, chunk, final) => {
          if (err) return controller.error(err);
          controller.enqueue(chunk);
          if (final) controller.close();
        });
        try {
          for (const r of rows) {
            const bytes = storage ? await storage.get(fullKey(r.storageKey)) : null;
            if (!bytes) continue;
            // Stored, not deflated: WebP is already compressed.
            const entry = new ZipPassThrough(`${day.format(r.takenAt)}_${r.pose}_${r.id.slice(0, 8)}.webp`);
            zip.add(entry);
            entry.push(bytes, true);
          }
          zip.end();
        } catch (err) {
          controller.error(err);
        }
      },
    });
    const filename = `1stplate-photos-${new Date().toISOString().slice(0, 10)}.zip`;
    return c.body(stream, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    });
  });
