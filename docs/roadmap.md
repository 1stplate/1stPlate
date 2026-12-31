# Roadmap

The backlog lives in the
[1stPlate Roadmap](https://github.com/orgs/1stplate/projects/1) GitHub Project.
Every piece of work is an issue in this repo, added to that project. This file
only records where things stand.

## How the project is set up

- **Status**: Backlog, Up next, In progress, Done. Closing an issue (or
  merging a PR that says `Closes #n`) moves it to Done.
- **Area**: Platform, Dashboard, Fitness, Nutrition, Readiness, Profile: the
  part of the app an item is for. Platform is everything app-wide (accounts,
  desktop, mobile, infrastructure).
- **Views**: Backlog (everything not done; group it by Area to see each part
  of the app), Board (by Status), Public roadmap (items with a Roadmap value)
  and Done. The project is linked to this repo and the website repo, so it
  shows under each repo's Projects tab.
- **Roadmap**: Now, Next or Later puts the item on the public roadmap at
  https://www.1stplate.com/roadmap. Empty means internal only.
- **Public title** and **Public summary**: the plain-language wording users
  see on the site.
- **Tier**: Core (free), Pro or Athlete (optional paid plans; see [vision.md](vision.md)).
- **Target date**: internal planning only, never shown publicly.

Public items whose Status is Done show as Shipped. The website repo syncs the
project every six hours (`pnpm roadmap:sync` does it on demand).

The guiding order of work: each phase ends with something usable every day.
Training first, then nutrition, then one dashboard across everything, then
mobile, then readiness. Paid add-ons are optional and never gate the core.

## Where things stand (12 December 2026)

- Live at https://app.1stplate.com (see [operations.md](operations.md)).
- Working: accounts, profile settings (units, time zone, colour finish,
  height, date of birth, sex), weigh-ins (weight and body fat) logged from
  the profile or the dashboard,
  exercise library with custom exercises, routines, live workout logger,
  workout history, per-exercise progress and personal records, goals
  (weight, body fat, tape measurements such as waist or bicep, and lifts)
  with progress on the dashboard and a projected date for each goal, read
  from the recent trend ([#63](https://github.com/1stplate/1stplate/issues/63)).
  Weight and body fat goals can carry a planned pace (a share of body weight
  a week), or take one from their target date with a warning when it asks
  for an unhealthy pace; the projection starts from the plan and hands over
  to the trend as weigh-ins build
  ([#68](https://github.com/1stplate/1stplate/issues/68)).
- Workout templates (exercises and target sets) live on the Workout screen as
  cards, grouped in folders, with when each was last done. Drag a card to move
  it between folders; templates outside a folder sit in My Templates.
  Replace swaps an exercise and keeps its sets.
- Routines are checklists of tasks, workout templates, supplements, water,
  mood and weigh-ins, scheduled on chosen weekdays at one time. Today's
  routines can be ticked off on the dashboard; ticking an item that tracks
  something logs it. Scheduled routines
  show on the dashboard timeline as
  upcoming, due, past due, done or missed, and the Dashboard tab shows how many
  are due. Finishing a workout started from a routine ticks off its template.
  Push reminders can be turned on per device on the profile page.
- Nutrition has a food diary, recipes and a Foods page to look up any food and
  manage your own: search 10,000 built-in foods, scan barcodes, add
  custom foods or recipes (built from other foods, logged by the serving, cooked from a checklist) or
  quick-add calories, logged under meals you can rename,
  reorder or remove. It counts against calorie and macro targets, set in grams
  or as calories and percentages. Calories burned in the day's workouts
  (estimated, or entered from a watch) add to the calorie target. It also tracks water and supplements. Readiness has daily
  mood (-2 to 2; 0 is okay) and stress (-2 to 2; 0 is moderate) check-ins, each with a note,
  for today or any past day. Mood also shows on the dashboard. Medications are
  tracked on Readiness like supplements: dose, taken today, and scheduled
  through routines ([#57](https://github.com/1stplate/1stplate/issues/57)). A weekly
  check-in scores health, finance, connection and pursuit 1 to 10 (or their
  sub-areas) on a chosen day, with a spider chart and week-over-week changes.
- Sleep: log a night by hand (times, time awake, how it felt, deep and REM) for
  a score out of 100. Heart: VO2 max against people the same age and sex, and
  the age it is typical of, plus resting heart rate and HRV. Body: weight, body
  fat and tape measurements with history. All on Readiness
  ([#193](https://github.com/1stplate/1stplate/issues/193)).
- Health score: one number out of 100 from cardio, activity, sleep, body,
  strength, and mood and stress, using only what is logged (`lib/health.ts`).
  Fitness age is the age your VO2 max is typical of, estimated from waist and
  resting heart rate when none is logged
  ([#194](https://github.com/1stplate/1stplate/issues/194)).
- Programs: weeks of sessions leading up to an event, built by hand, by the AI
  coach, or from a built-in 5K, half marathon, marathon or strength meet
  program fitted to the event's date. Today's session and the countdown show on
  the dashboard ([#195](https://github.com/1stplate/1stplate/issues/195)).
- People, next to the AI coach under Coach: connect by a private invite link. Buddies see
  each other's workouts. A coach sees what the client shares and can assign
  workouts and programs. If the client allows it, the coach can ask their AI
  about them and have it draft a program to review and assign ([#219](https://github.com/1stplate/1stplate/issues/219)).
- Trend weight (smoothed weigh-ins) on the Body tile, and expenditure
  (calories a day to hold your weight, from the last 4 weeks of food and
  weigh-ins) on the Nutrition page
  ([#40](https://github.com/1stplate/1stplate/issues/40)).
- Label scans: a photo of a nutrition label fills in a new food, read by a
  vision model the person turns on first ([#165](https://github.com/1stplate/1stplate/issues/165)).
  A meal photo lists the foods seen with a guessed weight to check before
  logging ([#53](https://github.com/1stplate/1stplate/issues/53)).
- AI coaches: Claude or another MCP app can read and update workouts,
  templates, routines, supplements, food, goals, measurements, targets, mood, stress and weekly check-ins through
  `/api/mcp` ([#74](https://github.com/1stplate/1stplate/issues/74)). People
  connect by signing in (OAuth) or with a personal access token from Profile →
  Connections; tokens also work on the API. Free on every plan. They can also
  scan meal and label photos, from a link or a file.
- A documented API (OpenAPI at `/api/v1/openapi.json`, rendered at
  https://www.1stplate.com/developers) with personal access tokens and signed
  webhooks for 30 events ([#27](https://github.com/1stplate/1stplate/issues/27)).
- The exercise library also holds 111 whole-session activities (outdoor,
  water and winter sports, team sports, classes), covering every Apple
  Fitness workout type, and the list filters by type
  ([#62](https://github.com/1stplate/1stplate/issues/62)).
- With `SIGNUP_ALERT_EMAIL` set, the owner is emailed the name and address of
  each new account ([#61](https://github.com/1stplate/1stplate/issues/61)).
- The app is split into five areas: Dashboard, Fitness, Nutrition, Readiness
  and Profile. The look is
  "bare metal": matte greys, one accent, Geist type. Light or dark follows the
  device; the finish (Raw Steel by default, Graphite, Patina, Notebook, Glass) is a profile
  setting. Glass has a choice of background: Lake, Blossom or Lavender.
- Admin area for the instance owner: a list of every account with sign-up
  date, last activity and workout count. On the hosted instance it is served
  from admin.1stplate.com; self-hosters get it at `/admin` (see
  [operations.md](operations.md)).
- Account deletion: from the profile page, a user can delete their account
  (password required). It closes at once, they are emailed the purge date,
  and it is permanently deleted after 30 days unless they sign in and
  restore it. The admin can also delete an account permanently at once, and
  can place a legal hold on any account (which stops
  the purge without telling the user), lift it, and download an account's
  data as JSON; all of it is logged in an audit table that outlives the
  account ([data-model.md](data-model.md#account-deletion),
  [operations.md](operations.md#account-deletion-and-purge)).
- Data export: Profile → Download my data saves everything in the account as
  JSON, also while it is closed. It leaves out legal holds and the audit log.
- The home page is the sign-in page, beside a bold brand panel; sign-up asks
  for the password twice.
- Email through Resend (when `RESEND_API_KEY` is set): new accounts confirm
  their address before signing in, password reset by email, and a notice
  when a password changes ([#29](https://github.com/1stplate/1stplate/issues/29)).
- Community: a Discord server (https://discord.gg/YAR8kU7K9c) for questions,
  ideas and feedback, linked from the profile page, the "coming soon" pages,
  the sign-up confirmation email, the README and the website.
- Plans: every account is on Free, Pro or Athlete. Free is the default. On
  the hosted instance the admin sets plans by hand for testers and issues
  licence keys for desktop copies; billing comes later. Limits apply only
  on the hosted instance, starting with progress photos
  ([#67](https://github.com/1stplate/1stplate/issues/67)).
- Progress photos: private, by day and pose, with a timeline, side-by-side
  compare and zip download. Uploads drop location and camera data. Free
  allows 2 a day, Pro 10, Athlete unlimited. Admins can remove or quarantine
  a photo. Uploads aren't scanned for abuse yet; that's on the backlog
  ([#67](https://github.com/1stplate/1stplate/issues/67)).
- Strength levels: each lift's level, Beginner to Elite, against raw
  competitors of the same sex and bodyweight (OpenPowerlifting data). Rows,
  pull-ups and other variations use ratios to squat, bench or deadlift. Pro
  adds an overall score and levels for your age. Elite lifts stay unverified
  until an admin approves a video, which is then deleted
  ([#37](https://github.com/1stplate/1stplate/issues/37)).
- Testing happens on the hosted instance, not locally.
- History: select past workouts to rename, move by days or delete, or clear
  them all.
- Import: workouts, templates and weigh-ins from a Strong or Hevy CSV export
  or a [fitness.md](fitness-md.md) file, under Profile → Import history or
  through the API and AI coaches. A preview shows problems by line and how
  each exercise name matched; importing twice adds nothing
  ([#35](https://github.com/1stplate/1stplate/issues/35)).
