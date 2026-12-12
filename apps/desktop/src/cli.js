// Run the host under plain Node, without Electron. Useful for testing.
import { fork } from "node:child_process";
import path from "node:path";
import { startHost } from "./host.js";

const host = await startHost({
  dataDir: process.env.FIRSTPLATE_DATA_DIR ?? path.join(import.meta.dirname, "../.data"),
  port: Number(process.env.FIRSTPLATE_PORT ?? 3210),
  host: process.env.FIRSTPLATE_HOST,
  fork: (script, options) => fork(script, [], options),
});
console.log(`1stPlate is running at ${host.url} (database ${host.dbReadyMs} ms, total ${host.readyMs} ms)`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await host.stop();
    process.exit(0);
  });
}
