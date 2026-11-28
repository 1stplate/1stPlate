// electron-builder hook, run after the app is assembled and before it is signed.
// Copies the web server and Postgres into the app's Resources folder. This is
// done by hand because electron-builder's extraResources drops node_modules,
// and both trees rely on their relative symlinks being kept as they are.
const { cpSync, existsSync } = require("node:fs");
const path = require("node:path");

exports.default = async function afterPack(context) {
  const resources =
    context.electronPlatformName === "darwin"
      ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, "Contents/Resources")
      : path.join(context.appOutDir, "resources");
  for (const name of ["server", "postgres"]) {
    const from = path.join(__dirname, "..", name);
    if (!existsSync(from)) throw new Error(`${from} is missing; run prepare-${name} first.`);
    cpSync(from, path.join(resources, name), { recursive: true, verbatimSymlinks: true });
  }
};
