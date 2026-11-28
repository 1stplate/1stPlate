# 1stplate desktop host (spike)

Runs the unmodified web app on a home computer with no Docker and no Postgres
install. Electron starts a bundled Postgres 17 on a loopback port, then runs
the Next.js standalone server against it. The server pools connections and
migrates on boot exactly as it does in the Docker image.

```sh
pnpm build                                        # at the repo root
pnpm --filter @1stplate/desktop prepare-server    # copy the build into apps/desktop/server
pnpm --filter @1stplate/desktop prepare-postgres  # copy slimmed Postgres binaries into apps/desktop/postgres
pnpm --filter @1stplate/desktop start             # Electron, from the checkout
pnpm --filter @1stplate/desktop start:node        # same host without Electron
pnpm --filter @1stplate/desktop dist              # build dist/*.dmg and dist/*.zip (Mac, this machine's architecture)
```

`PORT` (default 3210), `HOST` (default 127.0.0.1) and `DATA_DIR` override the
defaults. Data lives in Electron's user-data folder under `data/`: the Postgres
cluster, its generated password and the auth secret.

## How it fits together

- `src/host.js` starts the database and the server; `src/db-postgres.js` runs
  `initdb` and `postgres` directly and shuts down a database left behind by a
  force-kill.
- `scripts/prepare-postgres.js` takes the binaries from the
  `@embedded-postgres/<platform>` npm package, replaces duplicate libraries
  with symlinks, keeps one CPU architecture and re-signs (309 MB to 68 MB on Mac).
- `scripts/prepare-server.js` lays the standalone build out like the Docker
  image and turns off Next.js's on-disk page cache, which would otherwise write
  into the installed app and break its signature.
- `scripts/after-pack.cjs` copies both into the app's Resources during packaging.

## Not done

- Developer ID signing and notarisation: the build is ad-hoc signed, so
  Gatekeeper rejects it on other Macs.
- Intel Mac, Windows and Linux builds.
- App icon, tray icon, auto-update, backups, LAN or remote access.
