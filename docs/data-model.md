# Data model

Source of truth: `packages/db/src/schema`. This file explains the shape.

## Accounts

`user`, `session`, `account`, `verification` are owned by Better Auth.
`profile` holds per-user preferences (unit system, time zone, colour finish)
and slow-changing body facts (height, date of birth, sex). Body weight and
body fat are measurements, not profile fields, so they keep a history.

## Training

```
exercise                      library; owner_id null = built-in, else custom
routine                       reusable template
└─ routine_exercise           ordered; optional superset group and rest time
   └─ routine_set             targets: reps range, weight, RPE, duration, distance
workout                       a performed session; ended_at null = in progress
└─ workout_exercise           ordered
   └─ workout_set             actuals: weight, reps, duration, distance, RPE
```

`exercise.tracking_type` says which fields a set records: `weight_reps`,
`bodyweight_reps`, `duration`, `distance_duration`. Set types are `warmup`,
`working`, `drop`, `failure`.

Starting a workout from a routine copies the routine's exercises and sets into
`workout_*` rows, so editing a routine later never rewrites history.

## Measurements

`measurement` is a generic time series: one row per observation with `metric`,
`value`, `unit`, `recorded_at`, optional `ended_at` for intervals, and
`source` / `source_id`. New kinds of data are new metric names, not new
tables. This is where device data (HealthKit, Health Connect) lands, and where
wellbeing check-ins will live.

Initial metric names and canonical units:

| Metric | Unit | Kind |
|---|---|---|
| `body_mass` | `kg` | point |
| `body_fat` | `ratio` (0 to 1) | point |
| `steps` | `count` | interval |
| `active_energy` | `kcal` | interval |
| `resting_heart_rate` | `bpm` | point |
| `hrv_sdnn` | `ms` | point |
| `sleep_duration` | `s` | interval |
| `mood` | `score` (1 to 5) | point |
| `stress` | `score` (1 to 5) | point |

## Planned

- **Nutrition:** `food` (with source provenance), `serving`, `recipe`,
  `food_log_entry`, `nutrition_target`. Trend weight and energy expenditure
  are derived from `food_log_entry` and `body_mass` measurements.
- **Biomarkers (Recovery):** lab results (lipids, glucose, HbA1c, ferritin,
  vitamin D...) as measurements with a `lab:` metric prefix, plus reference
  ranges per marker. Shape to be settled when the area is built.
- **Mind:** `mindfulness_session` (type, duration); mood and stress are
  measurements.
