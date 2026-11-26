# 1stplate

Open-source tracking for training, nutrition and wellbeing in one place, on any
device, hosted by us or by you.

Status: early foundation. Accounts, the database schema and the API skeleton
exist; the training logger is the first feature being built. See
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

**Deploy to Fly.io:** see the comments at the top of [fly.toml](fly.toml).

## Layout

| Path | What |
|---|---|
| `apps/web` | Next.js app: UI, auth, and the HTTP API under `/api/v1` |
| `packages/db` | Drizzle schema, migrations, database client |
| `docs` | Vision, architecture, data model, roadmap |

## License

[AGPL-3.0-only](LICENSE). You may run, modify and self-host 1stplate; if you
offer a modified version to others over a network, you must share your changes
under the same licence.
