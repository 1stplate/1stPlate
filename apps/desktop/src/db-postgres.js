// Runs the bundled Postgres binaries (see scripts/prepare-postgres.js) as a
// child process on a loopback port. The web server treats it like any other
// Postgres: normal connection pool, migrations on boot.
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const run = (file, args) => exec(file, args, { windowsHide: true });
const exe = process.platform === "win32" ? ".exe" : "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The database password is generated on first run and kept beside the data. */
function loadPassword(dataDir) {
  const file = path.join(dataDir, "db-password");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const password = randomBytes(24).toString("hex");
  writeFileSync(file, password, { mode: 0o600 });
  return password;
}

/**
 * If the app was force-killed, its Postgres may still be running on the data
 * directory and would block a second one. postmaster.pid names it; shut it down.
 */
async function stopStale(clusterDir, stop) {
  const pidFile = path.join(clusterDir, "postmaster.pid");
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, "utf8").split("\n")[0]);
  if (!pid || !alive(pid)) return; // Postgres clears a dead pid file itself.
  await stop().catch(() => {});
  for (let i = 0; i < 100 && alive(pid); i++) await sleep(100);
  if (alive(pid)) throw new Error(`A previous database process (pid ${pid}) is still running.`);
}

function accepting(port) {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });
}

export async function startPostgres({ dataDir, port, postgresDir }) {
  const bin = (name) => path.join(postgresDir, "bin", name + exe);
  if (!existsSync(bin("postgres"))) {
    throw new Error("Postgres binaries missing. Run `pnpm --filter @1stplate/desktop prepare-postgres`.");
  }
  const clusterDir = path.join(dataDir, "postgres");
  const password = loadPassword(dataDir);
  // "fast" shutdown: disconnect clients, flush, exit. pg_ctl is used rather
  // than a signal because Windows has no signal that Postgres can catch.
  const stop = () => run(bin("pg_ctl"), ["stop", "-D", clusterDir, "-m", "fast", "-w", "-t", "30"]);
  await stopStale(clusterDir, stop);

  if (!existsSync(path.join(clusterDir, "PG_VERSION"))) {
    // A half-written cluster from an interrupted first run cannot be reused.
    rmSync(clusterDir, { recursive: true, force: true });
    const pwFile = path.join(dataDir, "initdb-password");
    writeFileSync(pwFile, password, { mode: 0o600 });
    try {
      await run(bin("initdb"), [
        "-D", clusterDir,
        "-U", "postgres",
        "--pwfile", pwFile,
        "--auth=scram-sha-256",
        "--encoding=UTF8",
        "--locale=C",
      ]);
    } finally {
      rmSync(pwFile, { force: true });
    }
  }

  let log = "";
  const child = spawn(bin("postgres"), ["-D", clusterDir, "-p", String(port), "-c", "listen_addresses=127.0.0.1"], {
    stdio: ["ignore", "ignore", "pipe"],
    windowsHide: true,
  });
  child.stderr.on("data", (chunk) => {
    log = (log + chunk).slice(-4000);
    if (process.env.DESKTOP_DEBUG) process.stderr.write(chunk);
  });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  let gone = false;
  exited.then(() => (gone = true));

  const deadline = Date.now() + 30_000;
  while (!(await accepting(port))) {
    if (gone) throw new Error(`The database stopped during startup.\n${log}`);
    if (Date.now() > deadline) {
      await stop().catch(() => child.kill());
      throw new Error(`The database did not start within 30s.\n${log}`);
    }
    await sleep(50);
  }

  return {
    // The default `postgres` database is used; nothing else lives in this cluster.
    url: `postgres://postgres:${password}@127.0.0.1:${port}/postgres`,
    async stop() {
      if (gone) return;
      await stop().catch(() => child.kill());
      await exited;
    },
  };
}
