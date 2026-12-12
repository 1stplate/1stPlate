# 1stPlate desktop host

Runs the unmodified web app on a home computer with no Docker and no Postgres
install. Electron starts a bundled Postgres 17 on a loopback port, then runs
the Next.js standalone server against it. The server pools connections and
migrates on boot exactly as it does in the Docker image.

```sh
pnpm build                                        # at the repo root
pnpm --filter @1stplate/desktop prepare-server    # copy the build into apps/desktop/server
pnpm --filter @1stplate/desktop prepare-postgres  # fetch Postgres for this machine into apps/desktop/postgres
pnpm --filter @1stplate/desktop start             # Electron, from the checkout
pnpm --filter @1stplate/desktop start:node        # the same host without Electron
pnpm --filter @1stplate/desktop smoke             # end-to-end test of the host on this machine
pnpm --filter @1stplate/desktop dist              # installers for this platform, in apps/desktop/dist
```

`FIRSTPLATE_PORT` (default 3210), `FIRSTPLATE_HOST` (default 127.0.0.1) and
`FIRSTPLATE_DATA_DIR` override the
defaults. Data lives in Electron's user-data folder under `data/`: the Postgres
cluster and its log, its generated password and the auth secret.

## Platforms

| Platform | Installer | Checked by |
|---|---|---|
| macOS, Apple Silicon | `.dmg`, `.zip` | smoke test and the packaged app, run by hand |
| Windows, x64 | one-click `.exe`, per-user | CI smoke test |
| Linux, x64 | `.AppImage`, `.deb` | CI smoke test |

`.github/workflows/desktop.yml` builds all three on their own machines and runs
the smoke test on each before packaging. Installers can also be cross-built
(`prepare-postgres win32 x64`, then `electron-builder --win`), but a cross-built
installer has not run on its target.

## Releasing

Push a version tag: `git tag v0.1.0 && git push origin v0.1.0`.
`.github/workflows/desktop-release.yml` stamps the version, builds and smoke
tests every platform through `desktop.yml`, then publishes a GitHub Release
with fixed asset names (`1stplate-mac-arm64.dmg`, `1stplate-windows-x64.exe`,
`1stplate-linux-x64.AppImage`, `1stplate-linux-x64.deb`, `SHA256SUMS.txt`).
The website links to `releases/latest/download/<name>`, so renaming an asset
breaks its download button.

## How it fits together

- `src/host.js` starts the database and the server. `src/db-postgres.js` runs
  `initdb`, starts and stops Postgres through `pg_ctl`, and shuts down
  a database left behind by a force-kill.
- `src/main.js` is the Electron shell: one instance only, a status window, and
  a tray icon whose menu opens the app in the browser.
- `scripts/prepare-postgres.js` downloads the binaries for a target platform
  from the `@embedded-postgres/<platform>` npm package, checks them against a
  pinned hash, restores the library links, and on macOS keeps one CPU
  architecture and re-signs (309 MB to 68 MB).
- `scripts/prepare-server.js` lays the standalone build out like the Docker
  image, removes the native image library (unused; this makes the folder the
  same on every platform) and turns off Next.js's on-disk page cache, which
  would otherwise write into the installed app and break its signature.
- `scripts/after-pack.cjs` copies both into the app's resources during packaging.
- `scripts/build-icons.js` draws every icon from the web app's mark. Its
  outputs in `build/` and `assets/tray/` are committed; rerun it after
  changing the drawing.

## Security

- Electron fuses (`electronFuses` in `package.json`) turn off running as
  plain Node, `NODE_OPTIONS` and the inspector, and check the app's archive.
- The server answers only to `localhost` and `127.0.0.1` (`ALLOWED_HOSTS`), so
  a web page can't reach it by pointing its own name at this computer.
- The data folder and the Postgres log are readable by this user only.
- Each release has signed build provenance:
  `gh attestation verify 1stplate-mac-arm64.dmg -R 1stplate/1stPlate`.

## Not done

- Code signing: the Mac build is ad-hoc signed and the Windows build is
  unsigned, so both operating systems warn or refuse on other people's machines
  (#142). The hardened runtime comes with it, since it matters for notarizing.
- Auto-update, backups, access from other devices on the network.
- Intel Mac and ARM Linux builds.
