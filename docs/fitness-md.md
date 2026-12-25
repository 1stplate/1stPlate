# fitness.md: a plain-text format for training history

Status: **0.1**. 1stPlate imports it under Profile → Import history. The
parser is [`packages/fitness-md`](../packages/fitness-md) (MIT), so other
apps can use it too.

## Why

Every fitness app exports something different: Strong, Hevy and Fitbod
write CSVs with their own columns, others write JSON, some only PDFs.
Writing and maintaining an importer per service does not scale, and each
importer breaks when the service changes its export.

So 1stPlate imports one format, and anything can be turned into it:

- **By a converter**: a short script per service, written by anyone, kept
  outside the app.
- **By an AI assistant**: paste this document and an export into any
  chat assistant and ask for fitness.md. The format is designed to be short
  enough to describe in one page and easy to check by eye.
- **By hand**: a notebook of old workouts can be typed in.

The same format is the natural shape for exporting (roadmap: full data
export), so a history can leave 1stPlate as easily as it arrives.

It is Markdown so it reads well anywhere: on GitHub, in a notes app, in a
text editor. It is still a strict format: every line either means one thing
or is reported as a problem.

## Example

```markdown
---
format: fitness.md/0.1
source: Strong
weight_unit: lb
distance_unit: mi
timezone: America/Los_Angeles
---

# 2026-11-20 07:15 Push day
Duration: 1h 5m
> Felt strong. Shoulder fine.

## Bench Press (Barbell)
Rest: 2m
- W 95 × 10
- 185 × 5 @8
- 185 × 5 @8.5
- 185 × 4 @10
- D 135 × 10

## Incline Dumbbell Press
Superset: A
- 50 × 10
- 50 × 9

## Cable Fly
Superset: A
- 30 × 12
- 30 × 12
- [ ] 30 × 12

## Plank
- 1:30
- 1:15

# 2026-11-21 Easy run
## Running
- 3.1 mi in 28:40

# Measurements
- 2026-11-20 06:50 weight 182.4 lb
- 2026-11-20 06:50 body fat 18.5%
```

## The format

### File

- UTF-8 text. Line endings `\n` or `\r\n`.
- Name ends in `.md`; `*.fitness.md` is the convention.
- One file can hold any number of workouts, in any order. Several files are
  equivalent to one file with their contents joined.
- `<!-- HTML comments -->` and blank lines are ignored anywhere.

### Front matter

Required, at the very top, between `---` lines. One `key: value` per line.

| Key | Required | Values | Default |
|---|---|---|---|
| `format` | yes | `fitness.md/0.1` | |
| `weight_unit` | no | `kg`, `lb` | `kg` |
| `distance_unit` | no | `km`, `mi`, `m` | `km` |
| `timezone` | no | IANA name, e.g. `Europe/London` | The importing account's |
| `source` | no | Free text: where the data came from | |

Units and time zone apply to every value in the file that does not state
its own. Unknown keys are kept as a warning, not an error, so newer
versions can add keys.

### Workouts

A workout starts at a level-1 heading:

```
# <date> [<time>] [<name>]
```

- `<date>` is `YYYY-MM-DD`. `<time>` is `HH:MM` (24-hour), in the file's
  time zone. Without a time, the workout starts at 12:00.
- Alternatively `<date>T<time><offset>`, e.g. `2026-11-20T07:15-08:00`,
  which ignores the file's time zone.
- `<name>` is the rest of the line. Without one, the workout is called
  "Workout".

Directly below the heading, before the first exercise, a workout may have:

| Line | Meaning |
|---|---|
| `Duration: 1h 5m` | Length. Accepts `1h 5m`, `65m`, `1:05:00` |
| `End: 08:20` | End time, instead of `Duration` |
| `> text` | Notes. Several `>` lines are one note, line breaks kept |

A workout with neither `Duration` nor `End` is imported as lasting until
its last exercise; 1stPlate shows it without a length.

### Exercises

An exercise starts at a level-2 heading inside a workout. The heading is
the exercise's name exactly as the source wrote it, e.g.
`## Bench Press (Barbell)`. Matching it to an exercise in the library is the
importer's job (see below), not the file's.

Directly below the heading:

| Line | Meaning |
|---|---|
| `Rest: 90s` | Rest between sets. Accepts `90s`, `2m`, `1:30` |
| `Superset: A` | Consecutive exercises with the same label are one superset. Any short label |
| `> text` | Notes for this exercise |

The same exercise may appear more than once in a workout.

### Sets

One list item per set, in the order performed:

```
- [<state>] [<type>] <measure> [@<rpe>]
```

**State.** Markdown task-list boxes: `- [ ]` is a set that was planned but
not done, `- [x]` and a plain `- ` are done.

**Type.** A single letter followed by a space. These are the marks
1stPlate shows in the logger.

| Mark | Type |
|---|---|
| none | Working set |
| `W` | Warm-up |
| `D` | Drop set |
| `F` | To failure |

**Measure.** One of these shapes. Numbers use `.` for decimals.

| Shape | Examples | Records |
|---|---|---|
| Weight × reps | `80 × 5`, `80x5`, `80 kg × 5`, `175.5 lb x 8` | weight and reps |
| Reps only | `12 reps`, `× 12` | reps (bodyweight) |
| Time | `1:30`, `0:01:30`, `90s`, `2min` | duration |
| Distance | `5 km`, `400 m`, `3.1 mi` | distance |
| Distance in time | `5 km in 25:00`, `400 m in 1:32` | distance and duration |
| Added weight × reps | `+10 kg × 6`, `-20 × 8` | a bodyweight set with weight added or assistance |

In a set, `m` always means metres: write two minutes as `2:00` or `2min`.
`×`, `x` and `X` are interchangeable, with or without spaces. A weight with
no unit uses `weight_unit`; a distance with no unit uses `distance_unit`.

**RPE.** `@` and a number from 1 to 10, e.g. `@8` or `@8.5`.

All the sets of one exercise must have compatible shapes: weight × reps and
reps only can mix (a set with no weight counts as unweighted), added weight
and reps only can mix, and distance and distance in time can mix. Anything
else is an error for that exercise.

An exercise holds at most 50 sets, and a workout at most 50 exercises.

### Templates

A level-1 heading `# Template: <name>` holds a reusable workout instead of
a performed one. Below it, `Folder: <name>` puts it in a folder and `>`
lines are its notes. Exercises work as in workouts, with one more line,
`Progression: 2.5 kg`: weight added when every working set hits its reps.

Sets are targets, so reps may be a range and there are no checkboxes:

```markdown
# Template: Push A
Folder: 5/3/1

## Bench Press (Barbell)
Rest: 3m
Progression: 2.5 kg
- W 60 × 10
- 100 × 5-8 @8

## Pull-Up
- × 8-12
- +10 kg × 6
```

### Measurements

A level-1 heading that is exactly `# Measurements` holds body measurements
rather than a workout. One per list item:

```
- <date> [<time>] <metric> <value> [<unit>]
```

| Metric | Example | Stored as |
|---|---|---|
| `weight` | `weight 82.4 kg`, `weight 182 lb` | `body_mass` in kg |
| `body fat` | `body fat 18.5%` | `body_fat` as a ratio |

More metrics follow `docs/data-model.md` as 1stPlate gains them. A metric
the importer does not know is a warning, not an error.

### Anything else

A line that fits none of the above is a **problem**, reported with its line
number. The importer never drops data silently. Errors stop the import;
warnings (an unknown front matter key or metric) don't.

## Importing into 1stPlate

### Flow

1. The user chooses a file under Profile → Import history: fitness.md, or a
   Strong or Hevy CSV export (see below).
2. The server parses it and returns a preview without writing anything:
   - how many workouts, sets, templates and measurements it found, and the date range;
   - every problem, with its line;
   - how each exercise name was matched (next step);
   - what is already there and will be skipped.
3. The user fixes matches if needed and confirms.
4. Everything is written in one transaction: all of it or none of it.

API-first, like everything else: `POST /api/v1/import` with the file's
`text`, and `?dryRun=true` (the default) for the preview, so scripts, AI
coaches (the `import_history` tool) and the future mobile app can import
too. Files up to 10 MB, which is decades of daily training.

### Matching exercise names

Each distinct `##` name is matched once per import, in this order:

1. A name the user has mapped before (saved, so the next import from the
   same app needs no work).
2. Exact, case-insensitive match against the library and the user's custom
   exercises.
3. A close match (ignoring punctuation, plurals and word order, with common
   aliases such as "DB" for dumbbell), shown as a suggestion the user can
   change. Only exercises tracked a compatible way are suggested.
4. Otherwise a new custom exercise, with its tracking type taken from the
   shapes of its sets.

### Mapping to the data model

- Weights and distances convert to kg and metres; times to seconds. Local
  times convert to UTC with the file's time zone.
- Set type, RPE, rest, supersets and notes map to the columns that exist.
- `- [ ]` sets are imported with no `completedAt`, as they would be in the
  logger.
- A workout's start comes from its heading and its end from
  `Duration` or `End`. Without either it ends when it starts and shows no
  length.
- A template's folder is found by name, or made.
- Personal records are derived from the imported sets like any others.
  Nothing extra is stored.

### Re-importing

Importing the same file twice adds nothing. Imported workouts and
measurements record `source` (e.g. `import:fitness.md:strong`) and
`source_id`. A workout starting in the same minute as one already there, a
template with the same name, or a measurement of the same kind in the same
minute is skipped and counted in the preview.

## Converting from other apps

Strong and Hevy CSV exports are converted on import, by the same package:

| Source | Export | Notes |
|---|---|---|
| Strong | CSV, one row per set | Weights and distances carry no unit, so the import asks; times are read in the account's time zone |
| Hevy | CSV, one row per set | Columns name their units; set types and supersets carry over |

An exercise that mixes weights with times or distances keeps the kind most
of its sets use; the rest are skipped with a warning.

Anything else (Fitbod, a spreadsheet, a notebook) goes through fitness.md,
by hand or with an assistant.

An assistant needs only this prompt and the export:

> Convert this workout export to fitness.md 0.1 as specified below. Keep
> exercise names exactly as written. Put units in the front matter. Do not
> invent values: if something does not fit, leave it out and list it at the
> end as an HTML comment. (Then this document's "The format" section.)

The preview step catches what an assistant gets wrong before anything is
written.

## Open questions

- **Other kinds of training.** Cardio with heart rate, pace, elevation;
  classes; sport sessions. Probably a later version, as workout-level
  fields.
- **Export.** The package can already write fitness.md; 1stPlate doesn't
  offer it as a download yet.
- **Name.** "fitness.md" is easy to say and describe. Check it does not
  clash with an existing format before publishing it.
