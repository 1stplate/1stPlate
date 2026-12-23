# 1stPlate

Open-source tracking for training, nutrition and wellbeing in one place, on any
device, hosted by us or by you.

Live at https://app.1stplate.com, with training, routines, records, goals,
weigh-ins, water and macro targets, mood check-ins and AI coach connections
working today. Desktop apps for macOS, Windows and Linux are on the
[releases page](https://github.com/1stplate/1stplate/releases/latest). See the [public roadmap](https://www.1stplate.com/roadmap),
the [backlog](https://github.com/orgs/1stplate/projects/1) and
[docs/roadmap.md](docs/roadmap.md).

## Run it

Requirements: Docker. For development also Node 24+ and pnpm 10.

**Self-host (everything in Docker):**

```sh
export BETTER_AUTH_SECRET=$(openssl rand -base64 32)
docker compose --profile app up -d --build
# http://localhost:3000
```

**Develop:**

```sh
cp .env.example .env        # then set BETTER_AUTH_SECRET
pnpm install
pnpm db:up                  # Postgres in Docker
pnpm dev                    # http://localhost:3000, migrations apply on start
```

After changing anything in `packages/db/src/schema`, run `pnpm db:generate`
and commit the new file in `packages/db/migrations`.

**API, webhooks and AI coaches:** see https://www.1stplate.com/developers.
Make a token under Profile → Connections. Claude's connectors sign in through
OAuth, which needs the instance on https or localhost. Webhooks and
people's own AI servers only reach public addresses unless you set
`WEBHOOKS_ALLOW_PRIVATE=1` (the desktop app does, so a local model works).

**Deploy to Fly.io:** see the comments at the top of [fly.toml](fly.toml).

## Community

Questions, ideas, or just want to talk training with other people using
1stPlate? [Join the Discord](https://discord.gg/YAR8kU7K9c). Bugs and feature
requests are also welcome as [issues](https://github.com/1stplate/1stplate/issues).

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js app: UI, auth, and the HTTP API under `/api/v1` |
| `apps/desktop` | Desktop app: the web app plus its own Postgres, in Electron |
| `packages/db` | Drizzle schema, migrations, database client |
| `docs` | Vision, architecture, data model, roadmap |

## License

[AGPL-3.0-only](LICENSE). You may run, modify and self-host 1stPlate; if you
offer a modified version to others over a network, you must share your changes
under the same licence.
