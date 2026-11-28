// Fetch the Postgres binaries for a target platform into
// apps/desktop/postgres/<platform>-<arch>, slimmed for shipping.
//
//   node scripts/prepare-postgres.js [platform] [arch]     (default: this machine)
//
// The source is the @embedded-postgres/<platform> npm package, which
// repackages the standard EnterpriseDB builds. It is downloaded straight from
// the registry, checked against a pinned hash, so any platform can be
// prepared from any other and nobody installs binaries they will not ship.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import path from "node:path";

const VERSION = "17.12.0-beta.19"; // Postgres 17.12, the Docker image's major version
const PACKAGES = {
  "darwin-arm64": "sha512-9JObUQ/ocZG31vGTi6dRppA98Y5SaYFs2xfyEtioMTs2V79aO+kb5l2U7ElnVNcmKr+/uXLzsVkAiNEwD81BMw==",
  "win32-x64": "sha512-BAbR0nRsyJZs/4wO7b5fyF3HsrhTevEo74zUr5nmFS+zX1s7MbrIOVSos0fGQoLNmpP1Ljj+Jik0B3JDz6xx9w==",
  "linux-x64": "sha512-8N6O9R9fadbb8Fnab2DUwhjVr4zKck8+Z1kTuEKiMdPvlzySv1vVNZLCttsv3ErkIkDwvHq0eWBNi9kAmfrPcw==",
  "linux-arm64": "sha512-bPk8zsRrSSTxWR8Hd2UMeurcEHVmebpA870mbHBkFLN8VoxRURrj3sZ0ab/KksI6AsBa0QTedHxjensGjyBokQ==",
};

const platform = process.argv[2] ?? process.platform;
const arch = process.argv[3] ?? process.arch;
const target = `${platform}-${arch}`;
const integrity = PACKAGES[target];
if (!integrity) {
  console.error(`No Postgres build is pinned for ${target}. Known targets: ${Object.keys(PACKAGES).join(", ")}.`);
  process.exit(1);
}

const desktop = path.join(import.meta.dirname, "..");
const cache = path.join(desktop, ".cache");
const out = path.join(desktop, "postgres", target);
const name = `${platform === "win32" ? "windows" : platform}-${arch}`;
const tarball = path.join(cache, `${name}-${VERSION}.tgz`);

mkdirSync(cache, { recursive: true });
if (!existsSync(tarball)) {
  const url = `https://registry.npmjs.org/@embedded-postgres/${name}/-/${name}-${VERSION}.tgz`;
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: ${response.status} ${response.statusText}`);
  writeFileSync(tarball, Buffer.from(await response.arrayBuffer()));
}
const actual = `sha512-${createHash("sha512").update(readFileSync(tarball)).digest("base64")}`;
if (actual !== integrity) {
  rmSync(tarball);
  throw new Error(`${name}-${VERSION}.tgz does not match its pinned hash; the download was discarded.`);
}

// tar ships with macOS, Linux and Windows 10 onwards. On Windows, name the
// system one: Git's tar may come first on PATH and reads "C:" as a remote host.
const tar = process.platform === "win32" ? path.join(process.env.SystemRoot, "System32", "tar.exe") : "tar";
const unpacked = path.join(cache, `${name}-${VERSION}`);
rmSync(unpacked, { recursive: true, force: true });
mkdirSync(unpacked);
execFileSync(tar, ["-xzf", tarball, "-C", unpacked, "package/native"]);

rmSync(out, { recursive: true, force: true });
mkdirSync(path.dirname(out), { recursive: true });
cpSync(path.join(unpacked, "package/native"), out, { recursive: true });
rmSync(unpacked, { recursive: true });

// npm tarballs cannot hold symlinks. The Linux package lists the ones Postgres
// needs (libpq.so.5 -> libpq.so.5.17 and so on) in a manifest; recreate them.
const manifest = path.join(out, "pg-symlinks.json");
for (const { source, target: link } of JSON.parse(readFileSync(manifest, "utf8"))) {
  const from = path.join(out, path.relative("native", source));
  const to = path.join(out, path.relative("native", link));
  if (!existsSync(to)) symlinkSync(path.relative(path.dirname(to), from), to);
}
rmSync(manifest);

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : entry.isFile() ? [full] : [];
  });
const size = () => files(out).reduce((sum, file) => sum + statSync(file).size, 0);
const mb = (bytes) => `${(bytes / 1e6).toFixed(0)} MB`;
const before = size();

// The Mac package ships each library as two or three identical copies instead
// (libz.dylib, libz.1.dylib, libz.1.4.dylib). Keep the most specific name and
// link the others to it.
if (platform !== "win32") {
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
}

// The Mac builds are universal. Keep the target architecture only, then
// re-sign: thinning invalidates the signature and Apple Silicon refuses to run
// unsigned code. This is an ad-hoc signature; a release build re-signs with a
// Developer ID. Both tools exist only on macOS.
if (platform === "darwin" && process.platform === "darwin") {
  const keep = arch === "arm64" ? "arm64" : "x86_64";
  for (const file of files(out)) {
    const magic = readFileSync(file).subarray(0, 4).toString("hex");
    const fat = magic === "cafebabe" || magic === "bebafeca";
    const thin = magic === "cffaedfe" || magic === "feedfacf";
    if (!fat && !thin) continue;
    if (fat) execFileSync("lipo", [file, "-thin", keep, "-output", file]);
    execFileSync("codesign", ["--force", "--sign", "-", file], { stdio: "ignore" });
  }
}

console.log(`Postgres for ${target} in ${out}: ${mb(before)} -> ${mb(size())}`);
