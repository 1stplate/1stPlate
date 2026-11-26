# Roadmap

Each phase ends with something usable every day.

## 1. Foundation

- [x] Monorepo, Postgres schema, migrations on boot
- [x] Email and password accounts
- [x] API skeleton (`/api/v1`), Docker image, Fly config
- [x] Sign-up and sign-in screens, app shell, profile settings (units, time zone)
- [x] CI: lint, typecheck, build
- [ ] Automated tests (API and end-to-end)
- [ ] Password reset and email verification (needs outbound email)

## 2. Training (in progress)

- [x] Exercise library, seeded from an open dataset, plus custom exercises
- [ ] Edit custom exercises (API exists, no screen yet)
- [ ] Routines: build and reorder
- [ ] Live workout: log sets, rest timer, previous performance beside each set
- [ ] History, per-exercise progress, personal records
- [ ] Import from Strong (CSV)

## 3. Nutrition

- [ ] Food data spike: USDA and Open Food Facts, search quality, distribution
- [ ] Food search, barcode scan, custom foods, recipes
- [ ] Daily log and targets
- [ ] Weigh-ins, trend weight, adaptive energy expenditure
- [ ] Import from MyFitnessPal and MacroFactor

## 4. One picture

- [ ] Daily and weekly dashboard across training, nutrition and body metrics
- [ ] Documented public API, personal access tokens, webhooks
- [ ] Full data export

## 5. Mobile

- [ ] Expo app with offline workout logging and sync
- [ ] HealthKit and Health Connect sync into measurements

## 6. Mind

- [ ] Mood and stress check-ins
- [ ] Meditation and breathing session log
- [ ] Correlations with sleep, training load and nutrition

## 7. Paid add-ons

- [ ] Photo-based food logging
- [ ] Form feedback from video
