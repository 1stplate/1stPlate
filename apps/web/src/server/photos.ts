import "server-only";
import { randomBytes } from "node:crypto";
import { schema } from "@1stplate/db";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import type { Metadata } from "sharp";
import { db } from "./db";
import { mediaScanner, scanRequired } from "./media-scan";
import { mediaStorage } from "./media-storage";

const { progressPhoto, profile, legalHold } = schema;

/** Largest upload accepted, before processing. Phone photos are 2 to 8 MB. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
/** Long edge of the stored full-size image and of the thumbnail. */
const FULL_EDGE = 2048;
const THUMB_EDGE = 480;
/** Refuse decompression bombs: about 100 megapixels. */
const MAX_PIXELS = 100_000_000;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif", "tiff"]);

export const CONTENT_TYPE = "image/webp";
export const fullKey = (storageKey: string) => `${storageKey}.webp`;
export const thumbKey = (storageKey: string) => `${storageKey}.thumb.webp`;

export type UploadsStatus =
  | { available: true; reason: null }
  /** `no_storage`: nowhere to keep files. `scanning_unavailable`: this instance must scan and has no scanner. */
  | { available: false; reason: "no_storage" | "scanning_unavailable" };

/** Whether this instance can take photo uploads right now, and if not, why. */
export function uploadsStatus(): UploadsStatus {
  if (!mediaStorage()) return { available: false, reason: "no_storage" };
  if (scanRequired() && !mediaScanner()) return { available: false, reason: "scanning_unavailable" };
  return { available: true, reason: null };
}

/**
 * Photos uploaded today, in the user's time zone, that they still keep.
 * Deleting a photo frees its slot. Removed and quarantined photos count:
 * they were stored all the same.
 */
export async function photosUploadedToday(userId: string, executor: Pick<typeof db, "select"> = db) {
  const [prefs] = await executor.select({ timezone: profile.timezone }).from(profile).where(eq(profile.userId, userId));
  const tz = prefs?.timezone ?? "UTC";
  const startOfDay = sql`(date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`;
  const [{ count }] = await executor
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(progressPhoto)
    .where(and(eq(progressPhoto.userId, userId), isNull(progressPhoto.deletedAt), gte(progressPhoto.createdAt, startOfDay)));
  return count;
}

export class NotAnImage extends Error {}

/**
 * Decode, orient, resize and re-encode an upload as WebP. Re-encoding drops
 * every piece of metadata (EXIF location and device, XMP, comments), and
 * only pixels survive, so nothing hidden in the original file is kept.
 */
export const processImage = (input: Uint8Array) => queued(() => decodeAndEncode(input));

/** Long edge of an image sent to a vision model; larger ones cost more and read no better. */
const MODEL_EDGE = 1568;

/** A photo made ready for a vision model: oriented, resized, JPEG, no metadata. */
export const imageForModel = (input: Uint8Array) =>
  queued(async () => {
    const sharp = await loadSharp(input);
    try {
      const data = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" })
        .rotate()
        .resize({ width: MODEL_EDGE, height: MODEL_EDGE, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer();
      return { data: new Uint8Array(data), mediaType: "image/jpeg" as const };
    } catch {
      throw new NotAnImage();
    }
  });

async function queued<T>(work: () => Promise<T>) {
  if (processing >= MAX_PROCESSING + MAX_WAITING) throw new Busy();
  processing++;
  try {
    while (running >= MAX_PROCESSING) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  } finally {
    processing--;
  }
}

/**
 * Decoding a large photo takes a lot of memory, so only a few are processed at
 * once across the server, and only a few more may wait; past that, uploads are
 * turned away until it catches up.
 */
const MAX_PROCESSING = 2;
const MAX_WAITING = 6;
let running = 0;
let processing = 0;
const waiting: (() => void)[] = [];

/** Too many uploads are being processed; try again shortly. */
export class Busy extends Error {}

/** Load sharp and check the input is an image it may decode. */
async function loadSharp(input: Uint8Array) {
  // Loaded on first upload, so a broken native install can't stop the server starting.
  const { default: sharp } = await import("sharp");
  // No cache of decoded images between uploads: memory goes back as soon as each one is done.
  sharp.cache(false);
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new NotAnImage();
  }
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format) || !meta.width || !meta.height) throw new NotAnImage();
  return sharp;
}

async function decodeAndEncode(input: Uint8Array) {
  const sharp = await loadSharp(input);

  const encode = async (edge: number, quality: number) => {
    const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      // Applies the EXIF orientation to the pixels, since the tag itself is dropped.
      .rotate()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    return { data: new Uint8Array(data), width: info.width, height: info.height };
  };
  try {
    return { full: await encode(FULL_EDGE, 82), thumb: await encode(THUMB_EDGE, 72) };
  } catch {
    throw new NotAnImage();
  }
}

/** A fresh, unguessable storage key under the user's prefix. */
export const newStorageKey = (userId: string) => `${userId}/${randomBytes(24).toString("base64url")}`;

/** Delete both stored files of a photo. */
export async function deletePhotoFiles(storageKey: string) {
  const storage = mediaStorage();
  if (!storage) return;
  await Promise.all([storage.delete(fullKey(storageKey)), storage.delete(thumbKey(storageKey))]);
}

export async function isHeld(userId: string) {
  const [row] = await db.select({ userId: legalHold.userId }).from(legalHold).where(eq(legalHold.userId, userId));
  return Boolean(row);
}
