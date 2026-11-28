# Roadmap

Each phase ends with something usable every day.

## Where things stand (27 November 2026)

- Live at https://app.1stplate.com (see [operations.md](operations.md)).
- Working: accounts, profile settings (units, time zone, colour finish,
  height, date of birth, sex), weigh-ins (weight and body fat) logged from
  the profile or the dashboard,
  exercise library with custom exercises, routines, live workout logger,
  workout history, per-exercise progress and personal records, goals
  (weight, body fat, tape measurements such as waist or bicep, and lifts)
  with progress on the dashboard.
- The app is split into five areas: Dashboard, Fitness, Nutrition, Recovery
  and Profile. Nutrition and Recovery show "coming soon" pages. The look is
  "bare metal": matte greys, one accent, Geist type. Light or dark follows the
  device; the finish (Raw Steel by default, Graphite, Patina) is a profile
  setting.
- Admin area for the instance owner: a list of every account with sign-up
  date, last activity and workout count. On the hosted instance it is served
  from admin.1stplate.com; self-hosters get it at `/admin` (see
  [operations.md](operations.md)).
- Testing happens on the hosted instance, not locally.
- **Next up:** a `fitness.md` import format (see below).

## Open items outside the phases

Decide or do these when convenient; none blocks phase 2.

- [x] Confirm sign-up and the exercise library on the live site
- [ ] Decide whether to close public sign-up on the hosted instance; if so,
      add a setting that disables new registrations
- [x] Add a git remote (GitHub) so CI runs
- [ ] Consider deploy-on-push
- [x] Database backups: daily Fly snapshots (14 days) and a nightly encrypted,
      restore-tested dump kept 30 days in GitHub Actions (see operations.md)
- [x] Custom domain for the hosted instance (app.1stplate.com)
- [ ] Admin area follow-ups: billing and plan per account, account detail
      (disable, delete), paging once the account list grows
- [ ] Public repo hygiene before opening up: CONTRIBUTING, issue templates,
      security contact

## 1. Foundation

- [x] Monorepo, Postgres schema, migrations on boot
- [x] Email and password accounts
- [x] API skeleton (`/api/v1`), Docker image, Fly config
- [x] Hosted instance deployed on Fly.io
- [x] Sign-up and sign-in screens, app shell, profile settings (units, time zone)
- [x] CI: lint, typecheck, build
- [ ] Automated tests (API and end-to-end)
- [ ] Password reset and email verification (needs outbound email)

## 2. Training (in progress)

- [x] Exercise library, seeded from an open dataset, plus custom exercises
- [ ] Edit custom exercises (API exists, no screen yet)
- [x] Routines: API and screens to create, edit, reorder and delete routines,
      their exercises (with superset groups and rest times) and target sets
      (target RPE is in the API but has no input yet)
- [x] Live workout: start empty or from a routine (copying its exercises and
      sets), log sets, rest timer, previous performance beside each set,
      finish or discard. Autosaves; one workout in progress at a time
- [ ] Logger follow-ups: reorder exercises and set up supersets mid-workout,
      RPE and notes inputs, offline queue (needs the sync decision)
- [x] Weight entry and display in the user's unit system (stored in kg)
- [x] History (view and edit past workouts), per-exercise progress chart,
      personal records (estimated 1RM, heaviest weight, set volume, most
      reps, longest time or distance) with PR badges in the logger
- [ ] Import from any app via the `fitness.md` format (spec drafted in
      [fitness-md.md](fitness-md.md); converters for Strong and Hevy first)

## 3. Nutrition

- [ ] Food data spike: USDA and Open Food Facts, search quality, distribution
- [ ] Food search, barcode scan, custom foods, recipes
- [ ] Daily log and targets
- [ ] Weigh-ins, trend weight, adaptive energy expenditure
- [ ] Import from MyFitnessPal and MacroFactor

## 4. One picture

- [x] Dashboard with this week's training and a timeline of workouts
- [ ] Daily and weekly dashboard across training, nutrition and body metrics
- [ ] Documented public API, personal access tokens, webhooks
- [ ] Full data export

## 5. Mobile

- [ ] Expo app with offline workout logging and sync
- [ ] HealthKit and Health Connect sync into measurements

## 6. Recovery

- [ ] Mood and stress check-ins
- [ ] Meditation and breathing session log
- [ ] Correlations with sleep, training load and nutrition

## 7. Paid add-ons

- [ ] Photo-based food logging
- [ ] Form feedback from video
