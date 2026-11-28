// electron-builder hook, run after the app is assembled and before it is signed.
// Copies the web server and the target platform's Postgres into the app's
// Resources folder. This is done by hand because electron-builder's
// extraResources drops node_modules, and both trees rely on their relative
// symlinks being kept as they are.
const { cpSync, existsSync } = require("node:fs");
const path = require("node:path");
const { Arch } = require("electron-builder");

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  const resources =
    platform === "darwin"
      ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, "Contents/Resources")
      : path.join(context.appOutDir, "resources");
  const desktop = path.join(__dirname, "..");
  const target = `${platform}-${Arch[context.arch]}`;
  const sources = {
    server: [path.join(desktop, "server"), "pnpm prepare-server"],
    postgres: [path.join(desktop, "postgres", target), `pnpm prepare-postgres ${platform} ${Arch[context.arch]}`],
  };
  for (const [name, [from, hint]] of Object.entries(sources)) {
    if (!existsSync(from)) throw new Error(`${from} is missing; run \`${hint}\` first.`);
    cpSync(from, path.join(resources, name), { recursive: true, verbatimSymlinks: true });
  }
};
