// Where uploaded media (progress photos; later, lift evidence video) is kept.
// Not in Postgres: object storage on the hosted instance, a folder on desktop
// and self-hosted copies. No "server-only": the purge, started from
// instrumentation, deletes files too.
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AwsClient } from "aws4fetch";

export interface MediaStorage {
  readonly kind: "s3" | "folder";
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Store a large file without holding it in memory. `bytes` must be its exact size. */
  putStream(key: string, body: ReadableStream<Uint8Array>, bytes: number, contentType: string): Promise<void>;
  /** The file's bytes, or null when there is no such file. */
  get(key: string): Promise<Uint8Array | null>;
  /** The file as a stream with its size, or null when there is no such file. */
  getStream(key: string): Promise<{ body: ReadableStream<Uint8Array>; bytes: number } | null>;
  delete(key: string): Promise<void>;
  /** Delete every file whose key starts with `prefix`. */
  deletePrefix(prefix: string): Promise<void>;
}

/** Keys are made by us (`<userId>/<random>...`), but never let one leave its folder or bucket path. */
function checkKey(key: string) {
  if (!/^[\w-]+(\/[\w.-]+)*$/.test(key) || key.split("/").some((part) => part === "." || part === "..")) {
    throw new Error(`Bad media key: ${key}`);
  }
  return key;
}

/**
 * Any S3-compatible bucket. The variable names are the ones `fly storage
 * create` (Tigris) sets, which are also the AWS SDK's own.
 */
function s3Storage(env: {
  bucket: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}): MediaStorage {
  const client = new AwsClient({
    accessKeyId: env.accessKeyId,
    secretAccessKey: env.secretAccessKey,
    service: "s3",
    region: env.region,
  });
  // Path-style addressing: works with Tigris, R2, MinIO and AWS alike.
  const base = `${env.endpoint.replace(/\/+$/, "")}/${encodeURIComponent(env.bucket)}`;
  const url = (key: string) => `${base}/${checkKey(key).split("/").map(encodeURIComponent).join("/")}`;

  async function expect(res: Response, what: string, allow: number[] = []) {
    if (res.ok || allow.includes(res.status)) return res;
    throw new Error(`Media storage ${what} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
  }

  return {
    kind: "s3",
    async put(key, body, contentType) {
      await expect(
        await client.fetch(url(key), {
          method: "PUT",
          body: body as Uint8Array<ArrayBuffer>,
          headers: { "Content-Type": contentType, "Content-Length": String(body.byteLength) },
        }),
        "upload",
      );
    },
    async putStream(key, body, bytes, contentType) {
      await expect(
        await client.fetch(url(key), {
          method: "PUT",
          body,
          headers: { "Content-Type": contentType, "Content-Length": String(bytes) },
        }),
        "upload",
      );
    },
    async get(key) {
      const res = await expect(await client.fetch(url(key)), "read", [404]);
      return res.status === 404 ? null : new Uint8Array(await res.arrayBuffer());
    },
    async getStream(key) {
      const res = await expect(await client.fetch(url(key)), "read", [404]);
      if (res.status === 404 || !res.body) return null;
      return { body: res.body, bytes: Number(res.headers.get("Content-Length")) };
    },
    async delete(key) {
      await expect(await client.fetch(url(key), { method: "DELETE" }), "delete", [404]);
    },
    async deletePrefix(prefix) {
      checkKey(prefix.replace(/\/$/, ""));
      let token: string | undefined;
      do {
        const query = new URLSearchParams({ "list-type": "2", prefix });
        if (token) query.set("continuation-token", token);
        const xml = await (await expect(await client.fetch(`${base}?${query}`), "list")).text();
        const keys = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => decodeXml(m[1]));
        for (const key of keys) await this.delete(key);
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
          ? decodeXml(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "")
          : undefined;
      } while (token);
    },
  };
}

const decodeXml = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** A folder on this machine: the desktop app's data folder, or a volume on a self-hosted server. */
function folderStorage(root: string): MediaStorage {
  const file = (key: string) => path.join(root, ...checkKey(key).split("/"));
  return {
    kind: "folder",
    async put(key, body) {
      const target = file(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body, { mode: 0o600 });
    },
    async putStream(key, body) {
      const target = file(key);
      await mkdir(path.dirname(target), { recursive: true });
      await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), createWriteStream(target, { mode: 0o600 }));
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(file(key)));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async getStream(key) {
      try {
        const { size } = await stat(file(key));
        return { body: Readable.toWeb(createReadStream(file(key))) as ReadableStream<Uint8Array>, bytes: size };
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async delete(key) {
      await rm(file(key), { force: true });
    },
    async deletePrefix(prefix) {
      // Prefixes end at a folder (`<userId>/`) or part-way into a file name.
      const dir = prefix.endsWith("/") ? file(prefix.slice(0, -1)) : path.dirname(file(prefix));
      const start = prefix.endsWith("/") ? "" : path.basename(prefix);
      let names: string[];
      try {
        names = await readdir(dir);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
        throw err;
      }
      for (const name of names) if (name.startsWith(start)) await rm(path.join(dir, name), { recursive: true, force: true });
    },
  };
}

let cached: MediaStorage | null | undefined;

/**
 * The configured storage, or null when there is none (uploads are then off).
 * `BUCKET_NAME` and its credentials pick a bucket; otherwise `MEDIA_DIR` picks
 * a folder. The desktop app sets `MEDIA_DIR` inside its data folder.
 */
export function mediaStorage(): MediaStorage | null {
  if (cached !== undefined) return cached;
  const e = process.env;
  const bucket = e.BUCKET_NAME?.trim();
  if (bucket) {
    const endpoint = e.AWS_ENDPOINT_URL_S3?.trim() || "https://fly.storage.tigris.dev";
    const accessKeyId = e.AWS_ACCESS_KEY_ID?.trim();
    const secretAccessKey = e.AWS_SECRET_ACCESS_KEY?.trim();
    if (!accessKeyId || !secretAccessKey) throw new Error("BUCKET_NAME is set but AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY is not");
    cached = s3Storage({ bucket, endpoint, accessKeyId, secretAccessKey, region: e.AWS_REGION?.trim() || "auto" });
  } else if (e.MEDIA_DIR?.trim()) {
    cached = folderStorage(path.resolve(e.MEDIA_DIR.trim()));
  } else {
    cached = null;
  }
  return cached;
}
