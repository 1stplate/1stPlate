# 1stPlate

Open-source (AGPL) fitness tracker: training, nutrition, wellbeing. Read
`docs/architecture.md` before making structural changes; its Rules section is
binding. The backlog is the GitHub Project at
https://github.com/orgs/1stplate/projects/1 (issues in this repo);
`docs/roadmap.md` says where things stand and how the project's fields work. `docs/operations.md` covers the hosted Fly.io instance.

- Name: write **1stPlate** in anything people read (UI text, page titles,
  emails, docs, release notes). Lowercase `1stplate` is for code: package
  names, URLs and domains, storage keys, app and file names, DB values.
- Keep every description as simple and short as possible: UI text, helper
  notes, docs, PR descriptions. One short sentence where one will do.
- pnpm workspace. `apps/web` is Next.js, `packages/db` is Drizzle.
- Next.js here is newer than most training data. Follow `apps/web/AGENTS.md`:
  check `apps/web/node_modules/next/dist/docs/` before writing Next code.
- Schema change: edit `packages/db/src/schema`, run `pnpm db:generate`, commit
  the migration. Never edit an applied migration.
- Verify with `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
  `pnpm test:api` and `pnpm test:e2e` (Playwright) run against a running
  server (`API_URL`, default http://localhost:3000).
- Local Postgres: `pnpm db:up`. Env lives in the repo-root `.env`.
