Built-in exercise library, loaded into the `exercise` table on boot. New
entries are added and existing rows (same `source` and `source_id`) take the
file's name; nothing else about them changes.

- `exercises.json` is derived from [free-exercise-db](https://github.com/yuhonas/free-exercise-db)
  (public domain, Unlicense), trimmed to the fields 1stPlate uses. Loaded with
  `source = 'free-exercise-db'`. Names put the equipment last, in brackets:
  `Bench Press (Dumbbell)`. Common lifts use their everyday name (`Pull-Up`,
  `Back Squat (Barbell)`). Renaming here is enough.
- `activities.json` is 1stPlate's own list of whole-session activities:
  outdoor, water and winter sports, team and racket sports, classes. It covers
  every workout type in Apple Fitness that `exercises.json` doesn't already
  have under another name (elliptical, rowing machine, stair stepper, jump
  rope, skating), plus the Hyrox stations, common kettlebell lifts and a few lifts
  free-exercise-db lacks. Each entry sets its own `trackingType`: `distance_duration`
  where distance means something, else `duration`. Loaded with
  `source = '1stplate'`. Never rename an `id`: it is the row's `source_id`.

`strength-standards.json` isn't loaded into the database. It holds the
strength level standards, derived from [OpenPowerlifting](https://www.openpowerlifting.org)
meet results (public domain) by `scripts/strength-standards.ts`.

`foods.json` holds the 10,000 most popular foods, loaded on boot like the
exercises. It is built by `scripts/foods.ts` from these downloads:

- [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets) (public
  domain): the Survey (FNDDS), Foundation and Branded JSON files.
- [NHANES 2021–2023 day-1 foods](https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/DR1IFF_L.xpt)
  (public domain), which ranks the FNDDS foods.
- [Open Food Facts](https://world.openfoodfacts.org/data) product CSV
  (`en.openfoodfacts.org.products.csv.gz`).

Because it contains Open Food Facts data, `foods.json` is made available under
the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
Each food's `sources` says where its values came from.
