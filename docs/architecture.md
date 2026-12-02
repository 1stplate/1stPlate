# Architecture

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Licence | AGPL-3.0-only | Self-hosting needs open source; AGPL keeps hosted forks open |
| Shape | One app container + Postgres | Simplest possible self-host; no vendor-specific services |
| Hosting (ours) | Fly.io | Runs the same image self-hosters use |
| Language | TypeScript everywhere | One language across web, API and the future mobile app |
| Web | Next.js (App Router), standalone output | UI and API in one deployable |
| API | Hono, mounted at `/api/v1` | Small, typed, portable off Next.js if ever needed |
| Auth | Better Auth, in-app | No external auth service; has Expo and API-key support for later |
| Plans | Free, Pro, Athlete; limits only on the hosted instance (`HOSTED_PLANS`) | Charge only for what costs us money to run; the core and anything on your own machine stay free |
| Media storage | S3-compatible bucket (Tigris) or a local folder | Images stay out of Postgres; desktop keeps them on the user's machine |
| Licence keys | Ed25519-signed, checked offline | Desktop needs no network; keys unlock hosted add-ons only, since local checks in open code can be patched out |
| Admin | Same app: `/admin`, or its own host via `ADMIN_URL` | No second deployable; the admin is `ADMIN_EMAIL`, else the first account |
| Database | Postgres via Drizzle | Plain SQL migrations committed to the repo |
| Mobile (later) | Expo / React Native | Needed for HealthKit and Health Connect; shares the API client |
| Food data | The 10,000 most popular foods from USDA and Open Food Facts, merged and shipped in the repo | Works offline and for self-hosters with no API keys; popular foods cover most logging |

## Layout

```
apps/web        Next.js: UI, auth routes (/api/auth), public API (/api/v1)
packages/db     Schema, migrations, client
```

Add packages when a second consumer appears (for example `packages/api-client`
when the mobile app starts), not before.

## API description

`/api/v1/openapi.json` is generated from the routes: every validator records
its schema (`routes/_validate.ts`) and `server/openapi.ts` reads them back,
with a one-line summary per endpoint. Add a summary there for each new
endpoint. The website's /developers page renders a copy (`pnpm api:sync` in
the website repo).

## Rules

- **Thin server rendering.** Signed-in screens are client components that
  talk to the API through the typed client in `apps/web/src/lib/api.ts`. The
  server renders the shell and checks the session; it does not query data for
  pages. This keeps the web app and the future mobile app on the same path.
- **API first.** The web UI reads and writes through `/api/v1`. No feature is
  UI-only. This is the extension mechanism: integrations, scripts, the mobile
  app and paid add-ons are all API clients. There is no plugin system.
- **SI units in storage.** Kilograms, metres, seconds, kilocalories. Unit
  preference is display-only (`profile.unit_system`).
- **UTC in storage.** The user's time zone (`profile.timezone`) decides which
  calendar day a record belongs to.
- **Derived values are computed, not stored.** Personal records, volume,
  estimated 1RM, trend weight, energy expenditure.
- **Sync-ready rows.** Every user-data table has a UUID primary key that the
  client may generate, plus `updated_at` and soft-delete `deleted_at`. Workout
  logging has to work with no signal, so the mobile app will write locally and
  sync; these columns are what that needs.
- **Provenance on external data.** Rows from open datasets or device sync
  record `source` and `source_id`, which keeps licences separable and makes
  re-imports idempotent.
- **Built-in data ships in the repo.** The exercise library
  (`packages/db/seed`, from the public-domain free-exercise-db) loads on boot;
  existing rows are never overwritten.
- **Food data is built, then shipped.** `packages/db/scripts/foods.ts` builds
  the food seed from the source dumps:
  - Generic foods come from USDA FNDDS, ranked by how often people reported
    eating them in NHANES. USDA Foundation foods add raw staples.
  - Packaged foods come from Open Food Facts, ranked by how often they are
    scanned in the US.
  - Duplicates merge on barcode first (USDA values win), then on fuzzy names
    with word order ignored ("Coke Zero" and "Zero Coke"), but only when the
    brand matches and calories are close.
  - The seed holds Open Food Facts data, so it is under ODbL with attribution.
    The app's code stays AGPL.
- **Migrations run on boot,** under a Postgres advisory lock. Self-hosters
  upgrade by pulling a new image. `SKIP_MIGRATIONS=1` opts out.

## Open questions

- **Sync protocol** for offline writes: simple last-write-wins over
  `updated_at`, or a sync engine. Decide when the mobile app starts; the web
  app can be online-only until then.
