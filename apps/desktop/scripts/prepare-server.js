// Assemble the Next.js standalone server into apps/desktop/server, laid out
// exactly like the Docker image (see /Dockerfile). Run `pnpm build` first.
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, readdirSync, rmdirSync, unlinkSync } from "node:fs";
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

// Next.js bundles sharp, a native image library, for next/image. The app does
// not use next/image, and leaving sharp out makes this folder identical on
// every platform (and leaves fewer binaries to sign).
const store = path.join(out, "node_modules/.pnpm");
for (const entry of readdirSync(store)) {
  if (entry.startsWith("sharp@") || entry.startsWith("@img+")) await rm(path.join(store, entry), { recursive: true });
}
// Other packages link to the folders just removed; a dangling link fails code signing.
const sweep = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      if (!existsSync(full)) unlinkSync(full);
    } else if (entry.isDirectory()) {
      sweep(full);
      if (readdirSync(full).length === 0) rmdirSync(full);
    }
  }
};
sweep(path.join(out, "node_modules"));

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
