// Assemble the Next.js standalone server into apps/desktop/server, laid out
// exactly like the Docker image (see /Dockerfile). Run `pnpm build` first.
import { cp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const repo = path.join(import.meta.dirname, "../../..");
const web = path.join(repo, "apps/web");
const out = path.join(import.meta.dirname, "../server");
const standalone = path.join(web, ".next/standalone");

if (!existsSync(standalone)) {
  console.error("No standalone build found. Run `pnpm build` at the repo root first.");
  process.exit(1);
}

// pnpm's node_modules is a tree of relative symlinks; keep them as they are.
const copy = (from, to) => cp(from, to, { recursive: true, verbatimSymlinks: true });

await rm(out, { recursive: true, force: true });
await copy(standalone, out);
await copy(path.join(web, ".next/static"), path.join(out, "apps/web/.next/static"));
if (existsSync(path.join(web, "public"))) await copy(path.join(web, "public"), path.join(out, "apps/web/public"));
await copy(path.join(repo, "packages/db/migrations"), path.join(out, "packages/db/migrations"));
await copy(path.join(repo, "packages/db/seed"), path.join(out, "packages/db/seed"));

// sharp (native, per platform) stays: progress photos use it to strip
// metadata and resize. Each platform builds its own server folder in CI.
// Tracing copies only the .node file, not the libvips DLLs beside it on
// Windows, so copy the whole @img packages.
const pnpmDir = path.join(repo, "node_modules/.pnpm");
for (const dir of await readdir(pnpmDir)) {
  if (dir.startsWith("@img+sharp-")) await copy(path.join(pnpmDir, dir), path.join(out, "node_modules/.pnpm", dir));
}

// Next.js writes rendered pages back into .next/server/route-cache while it
// runs. Inside an installed app that breaks the code signature (and fails on
// a read-only volume), so keep that cache in memory instead. The standalone
// server carries its config inline; this flips the one setting in the copy.
const serverJs = path.join(out, "apps/web/server.js");
const source = await readFile(serverJs, "utf8");
const flag = '"isrFlushToDisk":true';
if (!source.includes(flag)) {
  console.error(`Could not find ${flag} in server.js; the Next.js standalone format has changed.`);
  process.exit(1);
}
await writeFile(serverJs, source.replace(flag, '"isrFlushToDisk":false'));

console.log(`Server assembled in ${out}`);
