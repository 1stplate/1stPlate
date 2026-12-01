Built-in exercise library, loaded into the `exercise` table on boot. Rows that
already exist (same `source` and `source_id`) are left untouched, so adding
entries to either file reaches existing installs on their next start.

- `exercises.json` is derived from [free-exercise-db](https://github.com/yuhonas/free-exercise-db)
  (public domain, Unlicense), trimmed to the fields 1stPlate uses. Loaded with
  `source = 'free-exercise-db'`. Names put the equipment last, in brackets:
  `Bench Press (Dumbbell)`. Renaming a built-in row needs a migration too,
  since boot never overwrites existing rows.
- `activities.json` is 1stPlate's own list of whole-session activities:
  outdoor, water and winter sports, team and racket sports, classes. It covers
  every workout type in Apple Fitness that `exercises.json` doesn't already
  have under another name (elliptical, rowing machine, stair stepper, jump
  rope, skating). Each entry sets its own `trackingType`: `distance_duration`
  where distance means something, else `duration`. Loaded with
  `source = '1stplate'`. Never rename an `id`: it is the row's `source_id`.

`strength-standards.json` isn't loaded into the database. It holds the
strength level standards, derived from [OpenPowerlifting](https://www.openpowerlifting.org)
meet results (public domain) by `scripts/strength-standards.ts`.
