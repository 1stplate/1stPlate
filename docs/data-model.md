# Data model

Source of truth: `packages/db/src/schema`. This file explains the shape.

## Accounts

`user`, `session`, `account`, `verification` are owned by Better Auth.
`profile` holds per-user preferences (unit system, food weight unit, time zone, colour finish)
and slow-changing body facts (height, date of birth, sex). Body weight and
body fat are measurements, not profile fields, so they keep a history.

## API tokens and AI coaches

`api_token` holds personal access tokens: a SHA-256 hash, the last four
characters, a name, an optional expiry and when it was last used. A token
works on `/api/v1` (except account, admin, token, webhook, AI key and push
device management, so nothing it adds outlives it) and on the
MCP server at `/api/mcp`. Revoking deletes the row. A password reset deletes
every token, connected app and AI key, and switches off webhooks.

AI apps can also connect through OAuth: `jwks` and the `oauth_*` tables
belong to Better Auth's JWT and MCP plugins. Disconnecting an app deletes
its `oauth_consent` row and tokens. All of it cascades with the user.

`webhook` holds a user's webhook addresses, the events each wants (`*` for
all), its signing secret and how many deliveries in a row failed (at 20 it
is switched off). `webhook_delivery` is one event for one webhook, retried
with backoff and kept 30 days. Events come from successful API writes
(`apps/web/src/server/routes/_events.ts`), so the app, scripts and AI coaches
all trigger them.

The in-app coach keeps `coach_chat` (one conversation), `coach_message`
(each turn exactly as sent to or from the model, so it replays unchanged;
`text` is what the person sees) and `coach_change` (each change it made, with
the API calls that undo it, or a delete or a client's program draft waiting to
be confirmed; `server/program-drafts.ts`). Deleting a
chat removes it for good, not a soft delete. `profile.coach_enabled` says the
person turned it on. The export has the person's words, the replies and the
changes, not tool calls.

`coach_chat_client` lists the clients whose data a coach's chat has read
(`server/client-ai.ts`). A client allows it with `shares.ai`. When they turn
off that or a part the AI can read, disconnect or close their account, those
chats are deleted. API tokens and MCP apps can't see these chats or read clients.

`ai_key` holds a person's own AI key, one per account: the provider
(`anthropic`, or `openai` with an optional `base_url` for compatible servers),
the model, and the key encrypted (`server/secret-box.ts`). The API and the
export never return the key, only its last 4 characters. `ai_scan.own_key`
marks scans made on it, which don't count toward the daily limit.

`push_subscription` is one device that gets push notifications, removed when
the push service says it's gone. `notification_setting` holds when to send
them (no row means the defaults). `routine_reminder` records each reminder
sent, so it goes out once, and is kept a week; `check_in_reminder` does the
same for weekly check-ins.

## Account deletion

Deleting an account is a soft delete with a 30-day grace period, then a
hard purge. The logic is in `apps/web/src/server/account-deletion.ts`.

- `user.deletion_requested_at` (our column on Better Auth's table, declared
  to it as a read-only additional field) is set when the user deletes their
  account. From then the account is **closed**: every session is revoked,
  `/api/v1` answers `403 account_closed` to everything except
  `/api/v1/account` (status and restore), and the account-changing Better
  Auth endpoints refuse it. Signing in still works and leads to a page that
  offers Restore, which clears the column.
- 30 days after `deletion_requested_at` the account is **gone**. The purge
  deletes the `user` row, and every user-owned table goes with it:
  `session`, `account`, `profile`, `measurement`, `goal`, `template_folder`,
  `template` (then `template_exercise`, `template_set`), `routine` (then
  `routine_item`, `routine_check`), `training_event`, `program` (then
  `program_session`), `person_invite`, `person_link`, `supplement`, `supplement_intake`, `workout` (then `workout_exercise`,
  `workout_set`), `exercise_note`, `exercise_alias` and custom `exercise` rows (`owner_id`) all reference
  `user.id` with `on delete cascade`. Better Auth's `verification` rows are
  not linked by a key, so the purge deletes those carrying the user id or
  email itself. **A new user-owned table must reference `user.id` with
  `on delete cascade`** (directly or through a parent that does), or the
  purge will miss it.
- `legal_hold` (one row per held account: reason, who placed it, when)
  stops the purge. Its key to `user` is `on delete restrict`, so the
  database refuses to delete a held account however it is attempted. A held
  account can still be closed by its user; past the grace period it behaves
  exactly like a purged one (no sign-in, no password reset, sign-up treats
  the address as free), so the user cannot tell it is held. Lifting a hold
  deletes the row, and the next purge removes the account if it is past its
  grace period.
- `account_audit` logs every `deletion_requested`, `restored`, `purged`,
  `hold_placed`, `hold_lifted` and `exported` event with who did it (actor
  id and email; null for the scheduled purge), when, and the admin's reason.
  It has no foreign key to `user`, so it survives the purge; the account is
  recorded by id and by its email at the time. It is append-only.

`account_audit` also logs `plan_changed` and `license_issued` (see Plans).

`legal_hold` and `account_audit` are server records, not user data, so they
don't carry the sync columns.

The admin export (`GET /api/v1/admin/users/:id/export`) returns everything
above for one account as JSON, soft-deleted rows included, without password
hashes, OAuth tokens or session tokens.

## Plans

Every account is on Free, Pro or Athlete. `plan` holds one row per account
that is not on Free: `tier`, `source` (`manual` for an admin grant, `key`
for a licence key, `billing` later), an optional `expires_at`, an admin
`note`, the `license_key` for key rows, and who granted it. No row means
Free, and so does a row past `expires_at` or a key that no longer verifies;
lapsed rows stay as a record until replaced. It cascades with the user, so
the purge removes it.

What each tier allows is in `apps/web/src/lib/plans.ts` (Free 2 progress
photos a day, Pro 10, Athlete unlimited). Limits apply only for things that
cost money to store or run on the hosted instance, and only where
`HOSTED_PLANS=1`; on desktop and self-hosted copies every account gets
everything. Features ask `getPlan(userId)` in `apps/web/src/server/plans.ts`,
never the table, so billing can later write the row without touching them.
The basics (logging, history, trends, goals, the API, export) are never
limited. Neither are AI apps connected through MCP.

A licence key (`apps/web/src/server/license.ts`) is a plan signed with
Ed25519: `1sp1.<payload>.<signature>`, the payload being base64url JSON with
the tier, the email and hosted account id it was issued to, and issue and
expiry times. The hosted instance signs with `LICENSE_SIGNING_KEY`; every
copy checks against the public key in the code, offline. A desktop or
self-hosted copy stores the key on the user's `plan` row and re-checks it on
every read. Keys unlock hosted add-ons used from those copies (none yet);
they never limit or unlock anything local. Keys can't be revoked offline, so
they always expire (at most a year).

## Progress photos

`progress_photo`: one row per photo, with `taken_at`, `pose` (front, side,
back, other), size, and a `storage_key`. The image is not in Postgres: it is
stored as WebP (full size and a thumbnail) in media storage, a bucket or a
folder (`apps/web/src/server/media-storage.ts`), under `<userId>/<random>`.
Uploads are re-encoded, so EXIF (location, device) is dropped.

`status` is `ready`, `removed` (taken down by an admin; the owner sees the
reason) or `quarantined` (kept as evidence, shown to nobody, hidden from the
owner, account on legal hold). Deleting a photo soft-deletes the row and
deletes the files, unless the account is held or the photo quarantined. The
purge deletes an account's files after its rows. The daily plan limit counts
photos uploaded today (user's time zone) and not deleted.

## Strength levels

Levels are computed, not stored: each lift's best estimated one-rep max
against `packages/db/seed/strength-standards.json`, built from
OpenPowerlifting data by `packages/db/scripts/strength-standards.ts`. The
lifts with a standard, and the level rules, are in `apps/web/src/lib/strength.ts`.
Pull-ups count bodyweight plus the weight logged, and `lift_review` stores
that total as the estimated 1RM.

`lift_review`: video evidence for an Elite lift. It copies the set's weight,
reps and estimated 1RM, then holds the admin's verdict (`pending`,
`approved`, `rejected`) and note. An Elite lift shows as verified when an
approved review reaches the current Elite threshold. The video
(`video_key`, `<userId>/<random>.video` in media storage) is deleted once
reviewed, unless the account is held.

## Training

```
exercise                      library; owner_id null = built-in, else custom
exercise_note                 a user's sticky note on an exercise, shown every workout
exercise_alias                an exercise name from another app, matched once on import
template_folder               optional grouping of templates
template                      a saved workout; `supersets` holds an interval timer per superset group (EMOMs, circuits)
└─ template_exercise          ordered; optional superset group and rest time
   └─ template_set            targets: reps range, weight, RPE, duration, distance
routine                       a checklist, optionally scheduled on weekdays at one time
├─ routine_item               ordered; a task, template, supplement, water amount, mood or weigh-in
└─ routine_check              an item ticked off on a calendar day
person_invite                 a single-use link to connect with someone; only its hash is kept
person_link                   two connected people: buddies, or a coach (a_id) and client (b_id)
training_event                a race, meet or other day to train for
program                       weeks of sessions; start_day is week 1's Monday, null = not on the calendar
└─ program_session            one session: a template, or its own `blocks`, or a note
workout                       a performed session; ended_at null = in progress
└─ workout_exercise           ordered
   └─ workout_set             actuals: weight, reps, duration, distance, RPE
```

`exercise.tracking_type` says which fields a set records: `weight_reps`,
`bodyweight_reps`, `duration`, `distance_duration`. Set types are `warmup`,
`working`, `drop`, `failure`. On a `bodyweight_reps` set, `weight_kg` is
weight added (+) or assistance (-), and is usually empty. On a rucking set,
`weight_kg` is the pack, and it counts toward calories burned.

Built-in rows come from two seed files (`packages/db/seed`): gym exercises
from free-exercise-db, and 1stPlate's own whole-session activities (hiking,
outdoor runs and rides, paddling, skiing, team and racket sports, classes),
which cover every Apple Fitness workout type. An activity is an exercise
whose `category` is `outdoor`, `water sports`, `winter sports`, `sports`,
`martial arts`, `mind and body`, `dance` or `cardio`, tracked by time or by
distance and time.

`workout.active_kcal` is calories burned entered by the user, e.g. from a
watch. When it is null, `apps/web/src/lib/energy.ts` estimates active calories
from bodyweight, time and the activity's MET. Either way, they add to the
calorie target on the day the workout finished.

Starting a workout from a template copies its exercises and sets into
`workout_*` rows, so editing a template later never rewrites history.
`workout.template_id` records which template it came from (for "last done").
Started from a routine's template item, it also carries `routine_id` and
`routine_day`, and finishing it ticks that item off for the day.

A `program_session` sits on `week` (from 0) and `weekday` (0 = Monday), so its
date is worked out from the program's `start_day`. A block's `percent` is of the
best estimated one-rep max in the last 180 days; starting the session turns it
into a weight. A session is done when `done_at` is set, or when a finished
workout carries its id in `workout.program_session_id`. Built-in programs are
worked out in `apps/web/src/lib/programs.ts`; creating one copies it.

`person_link.shares` is what a client lets their coach see; buddies have none,
as they see each other's finished workouts and nothing else. `deleted_at` ends
the link. All reads of someone else's data go through `personFor` in
`apps/web/src/server/people.ts`, and need a signed-in person, not a token.
What a coach assigns is copied into the client's own templates, exercises and
programs. `program.coach_link_id` lets that coach change it while the link lasts.

Ticking a supplement item logs a `supplement_intake`; ticking a water or
weight item logs a `water` or `body_mass` measurement. These use source
`routine` and source id `<routine id>:<item id>:<day>`, so unticking removes
the row and ticking again revives it. Mood and weight items take their value
when ticked; a mood tick writes the day's one mood check-in, and unticking
clears it.

Imported workouts (from fitness.md, Strong or Hevy; see
[fitness-md.md](fitness-md.md)) carry `source` (`import:strong`,
`import:fitness.md`, ...) and `source_id` (start time and name). A workout
starting in the same minute as one already there is skipped, so importing a
file twice adds nothing. Imported workouts with no length end when they
start. `exercise_alias` remembers how each name was matched, so the next
import from the same app needs no matching.

## Supplements

```
supplement                    a supplement the user takes: name, optional dose and unit
└─ supplement_intake          one serving taken; dose and unit copied at the time
```

Supplements have no schedule of their own: add one to a routine to schedule
it. Deleting a supplement removes it from routines and keeps past servings.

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
| `sleep_duration` | `s` asleep; `recorded_at` to `ended_at` is time in bed. One a day by hand, `source_id` `sleep:<day woken up>`, with `awakeS`, `quality` (1 to 5), `deepS`, `remS` and `note` in `metadata`. The score is worked out when read (`lib/sleep.ts`) | interval |
| `vo2_max` | `mL/kg/min` | point |
| `water` | `L` (one drink) | point |
| `mood` | `score` (-2 to 2, 0 is okay); one a day, `source_id` `day:<date>` | point |
| `stress` | `score` (-2 to 2, 0 is moderate); one a day, `source_id` `stress:<date>` | point |
| `life_<area>`, `life_<area>_<part>` | `score` (1 to 10); a weekly check-in, `source_id` `life:<date>:<metric>`. Areas: `health` (`body`, `mind`, `soul`), `finance` (`spending`, `savings`, `investments`), `connection` (`friendship`, `family`, `romance`), `pursuit` (`career`, `creativity`, `joy`). An area scored by its parts has no row; its score is their average. | point |
| `neck_circumference`, `shoulder_circumference`, `chest_circumference`, `waist_circumference`, `hip_circumference`, `bicep_circumference`, `forearm_circumference`, `thigh_circumference`, `calf_circumference` | `m` | point |

The metrics that can be logged by hand, with their allowed ranges, are listed
in `apps/web/src/lib/metrics.ts`; the API validates against that list.

## Blood work

- `blood_draw`: one blood test, on a `day`, with an optional lab and notes.
- Each result is a `measurement` with the metric `blood:<marker>` (`blood:ldl`),
  stored in the marker's first unit (SI where there is one). Its `metadata`
  holds `drawId`, the value and unit as `entered`, and the lab's printed range
  (`labRange`, in the stored unit) when given. Results are dated noon UTC on
  the draw's day.
- Built-in markers, their units, conversions and general ranges are in
  `apps/web/src/lib/blood.ts`. Flags use the lab's range, else the general one
  (by sex where it differs).
- `biomarker`: a user's own marker (name, free-text unit, optional range). Its
  results use `blood:custom:<id>` and keep the value as entered.
- Goals can target a blood metric like any measurement.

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
Abandoning a goal sets `abandoned_at`: it stays listed but no longer counts as
active.

Each goal has a `status`: `achieved`, `abandoned`, `at_risk` (moving away or
no progress), `off_track` (behind the plan, or projected more than a week past
the target date) or `on_track`; null with too little logged. The rules are in
`apps/web/src/lib/goal-status.ts`.

The API also returns a `projection` for each open goal: the date the recent
trend reaches the target. It fits a straight line to the observations since
the day before the goal was set, at most the last 90 days (measurements, or
each workout's best set for a lift goal), weighting recent ones more (a
point's weight halves every 30 days), and reads off where the line meets the
target. It needs at least three observations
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

## Nutrition targets

`nutrition_target` holds one row per user: a daily water target in litres
and calorie and macro targets. Only what the user entered is stored: grams
(as kg) in `grams` mode, or calories and each macro's share of them in
`split` mode. The other side is derived at 4 kcal per gram of protein or
carbs and 9 of fat (`apps/web/src/lib/nutrition.ts`).

## Food

- `food`: built-in foods (`ownerId` null, seeded from `seed/foods.json` with
  `source` and `sourceId`) and users' custom foods. Nutrients are per 100 g:
  energy in kcal, the rest in kg. `search` holds the name, brand and aliases
  in lowercase; search uses Postgres `pg_trgm` word similarity on it, so typos
  and word order don't matter. Barcodes are 13-digit GTINs.
- `food_serving`: named masses of a food. `ownerId` null came with the food;
  otherwise a user added it.
- A recipe is a custom `food` with `recipe_servings` set (and `recipe_mass_kg`
  when weighed once cooked). `recipe_ingredient` lists its foods in order,
  each with a mass and, if entered that way, a serving name and count. Saving
  the recipe works out its per-100 g nutrients and its one serving
  ("serving", the total weight divided by the servings), so it logs like any
  food. An optional nutrient is left null if any ingredient lacks it.
  `recipe_steps` is how to make it. What is ticked while cooking stays on the
  device.
- `meal`: a user's meals, in order. The first read creates Breakfast, Lunch,
  Dinner and Snacks. Removing one soft-deletes it; its entries keep it.
- `food_log_entry`: food eaten, on a `day` and under a meal. The name and
  nutrient totals are copied in, so changing the food leaves history alone.
  No `foodId` means a quick add (a name and calories).

## Planned

- **Nutrition:** trend weight and energy expenditure, derived
  from `food_log_entry` and `body_mass` measurements.
- **Mind:** `mindfulness_session` (type, duration); mood and stress are
  measurements.
