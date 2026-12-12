// The self-hosting core, independent of Electron: a bundled Postgres plus the
// unmodified Next.js standalone server pointed at it. main.js runs this
// inside Electron; cli.js runs it under Node.
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { startPostgres } from "./db-postgres.js";

/** Where `prepare-server` and `prepare-postgres` put their output in a checkout. */
export const devResources = path.join(import.meta.dirname, "..");

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** The auth secret is generated on first run and kept beside the data. */
function loadSecret(dataDir) {
  const file = path.join(dataDir, "auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const secret = randomBytes(32).toString("base64");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

async function waitUntilUp(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exited) throw new Error("The server exited during startup.");
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`The server did not come up within ${timeoutMs / 1000}s.`);
}

/**
 * Start the database and the web server.
 * `serverDir` and `postgresDir` default to where the prepare scripts put them
 * in a checkout; the packaged app passes its own Resources folder.
 * `fork(script, { cwd, env })` must return a child with `kill()` and an "exit" event.
 */
export async function startHost({
  dataDir,
  port = 3210,
  host = "127.0.0.1",
  serverDir = path.join(devResources, "server"),
  postgresDir = path.join(devResources, "postgres", `${process.platform}-${process.arch}`),
  fork,
}) {
  const serverJs = path.join(serverDir, "apps/web/server.js");
  if (!existsSync(serverJs)) {
    throw new Error("Server bundle missing. Run `pnpm build` then `pnpm --filter @1stplate/desktop prepare-server`.");
  }
  // Private to this user: it holds the database log, secrets and photos.
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  chmodSync(dataDir, 0o700);

  const started = Date.now();
  const dbPort = await freePort();
  const db = await startPostgres({ dataDir, port: dbPort, postgresDir });
  const dbReadyMs = Date.now() - started;

  const url = `http://localhost:${port}`;
  const child = fork(serverJs, {
    cwd: path.dirname(serverJs),
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(port),
      HOSTNAME: host,
      DATABASE_URL: db.url,
      BETTER_AUTH_SECRET: loadSecret(dataDir),
      BETTER_AUTH_URL: url,
      // Progress photos live next to the database, on this computer.
      MEDIA_DIR: path.join(dataDir, "media"),
      // One person's own computer: webhooks may call apps on it or the local network.
      WEBHOOKS_ALLOW_PRIVATE: "1",
      // Only requests addressed to this computer, so a web page can't rebind its own name to it.
      ...(host === "127.0.0.1" && { ALLOWED_HOSTS: `localhost:${port},127.0.0.1:${port}` }),
    },
  });
  child.on("exit", () => {
    child.exited = true;
  });

  async function stop() {
    if (!child.exited) {
      const gone = new Promise((r) => child.on("exit", r));
      child.kill();
      await gone;
    }
    await db.stop();
  }

  try {
    await waitUntilUp(`${url}/api/v1/health`, child);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url, dbReadyMs, readyMs: Date.now() - started, stop };
}
