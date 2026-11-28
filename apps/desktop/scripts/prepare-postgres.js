// Copy the Postgres binaries for this platform into apps/desktop/postgres,
// slimmed for shipping. The source is the @embedded-postgres/<platform> npm
// package, which repackages the standard EnterpriseDB builds.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import path from "node:path";

const platform = process.platform === "win32" ? "windows" : process.platform;
const pkg = `@embedded-postgres/${platform}-${process.arch}`;
const source = path.join(import.meta.dirname, "../node_modules", pkg, "native");
if (!existsSync(source)) {
  console.error(`${pkg} is not installed; add it to devDependencies.`);
  process.exit(1);
}

const out = path.join(import.meta.dirname, "../postgres");
rmSync(out, { recursive: true, force: true });
cpSync(source, out, { recursive: true });
rmSync(path.join(out, "pg-symlinks.json"), { force: true });

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : entry.isFile() ? [full] : [];
  });
const size = () => files(out).reduce((sum, file) => sum + statSync(file).size, 0);
const mb = (bytes) => `${(bytes / 1e6).toFixed(0)} MB`;
const before = size();

// npm tarballs cannot hold symlinks, so each library ships as two or three
// identical copies (libz.dylib, libz.1.dylib, libz.1.4.dylib). Keep the most
// specific name and link the others to it.
const byContent = new Map();
for (const file of files(out)) {
  const key = `${path.dirname(file)}:${createHash("sha256").update(readFileSync(file)).digest("hex")}`;
  byContent.set(key, [...(byContent.get(key) ?? []), file]);
}
for (const copies of byContent.values()) {
  if (copies.length < 2) continue;
  copies.sort((a, b) => b.length - a.length);
  for (const copy of copies.slice(1)) {
    rmSync(copy);
    symlinkSync(path.basename(copies[0]), copy);
  }
}

if (process.platform === "darwin") {
  // The Mac builds are universal. Keep this machine's architecture only, then
  // re-sign: thinning invalidates the signature and Apple Silicon refuses to
  // run unsigned code. This is an ad-hoc signature; a release build re-signs
  // with a Developer ID.
  const arch = process.arch === "arm64" ? "arm64" : "x86_64";
  for (const file of files(out)) {
    const magic = readFileSync(file).subarray(0, 4).toString("hex");
    const fat = magic === "cafebabe" || magic === "bebafeca";
    const thin = magic === "cffaedfe" || magic === "feedfacf";
    if (!fat && !thin) continue;
    if (fat) execFileSync("lipo", [file, "-thin", arch, "-output", file]);
    execFileSync("codesign", ["--force", "--sign", "-", file], { stdio: "ignore" });
  }
}

console.log(`Postgres for ${platform}-${process.arch} in ${out}: ${mb(before)} -> ${mb(size())}`);
