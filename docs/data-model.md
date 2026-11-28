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

Built-in rows come from two seed files (`packages/db/seed`): gym exercises
from free-exercise-db, and 1stPlate's own whole-session activities (hiking,
outdoor runs and rides, paddling, skiing, team and racket sports, classes),
which cover every Apple Fitness workout type. An activity is an exercise
whose `category` is `outdoor`, `water sports`, `winter sports`, `sports`,
`martial arts`, `mind and body`, `dance` or `cardio`, tracked by time or by
distance and time.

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
| `neck_circumference`, `shoulder_circumference`, `chest_circumference`, `waist_circumference`, `hip_circumference`, `bicep_circumference`, `forearm_circumference`, `thigh_circumference`, `calf_circumference` | `m` | point |

The metrics that can be logged by hand, with their allowed ranges, are listed
in `apps/web/src/lib/metrics.ts`; the API validates against that list.

## Goals

`goal` holds what the user is aiming for. A `measurement` goal targets a
metric (`metric`, e.g. `body_mass` or `waist_circumference`); a `lift` goal
targets a personal record on an exercise (`exercise_id` plus `record_kind`:
`weight`, `e1rm`, `volume`, `reps`, `duration` or `distance`). `target` is in
the metric's or record's SI unit, `target_date` is optional, and
`started_at` is when it was set.

Progress is derived, never stored: the starting value is the measurement (or
best set) as of `started_at`, the current value is the latest measurement (or
best set ever), and a measurement goal aims down when its target is below its
start. There is at most one active goal per metric and per exercise and
record; setting another soft-deletes the old one, which leaves a history.

The API also returns a `projection` for each open goal: the date the recent
trend reaches the target. It fits a straight line to the last 90 days of
observations (measurements, or each workout's best set for a lift goal),
weighting recent ones more (a point's weight halves every 30 days), and reads
off where the line meets the target. It needs at least three observations
spread over a week; otherwise it is null. A trend heading the wrong way, or
one too slow to arrive within three years, gives `away` or `flat` and no
date. The maths is in `apps/web/src/lib/projection.ts`.

Weight and body fat goals can carry a `pace`: the planned change per week as a
fraction of body weight (0.005 = 0.5% a week; at most 0.02). A share rather
than a fixed amount, because 1 kg a week is gentle for one person and steep
for another. For body fat, the pace is turned into points a week assuming 75%
of the weight lost (or gained) is fat. With no pace, a target date sets one:
the pace needed to get from the starting value to the target by that date,
measured from when the goal was set so falling behind doesn't quietly raise
it. The API returns this as `plan` (`source` `chosen` or `date`, the pace, its
level from `gentle` to `unsafe`, and the weekly change it means).

The plan feeds the projection. With a plan there is a date from the first
weigh-in, read from the plan alone; as weigh-ins build up the trend takes
over, with full say once it covers four weeks and seven observations. A target
date asking for more than a healthy pace (1% of body weight a week down, 0.5%
up) is projected at that healthy maximum instead, and the UI warns. Later,
nutrition can set the pace from a calorie target. The maths is in
`apps/web/src/lib/pace.ts`.

## Planned

- **Nutrition:** `food` (with source provenance), `serving`, `recipe`,
  `food_log_entry`, `nutrition_target`. Trend weight and energy expenditure
  are derived from `food_log_entry` and `body_mass` measurements.
- **Biomarkers (Recovery):** lab results (lipids, glucose, HbA1c, ferritin,
  vitamin D...) as measurements with a `lab:` metric prefix, plus reference
  ranges per marker. Shape to be settled when the area is built.
- **Mind:** `mindfulness_session` (type, duration); mood and stress are
  measurements.
