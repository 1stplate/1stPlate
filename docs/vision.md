# Vision

## Why

Fitness tracking is split across apps that each do one thing: a nutrition app
(MyFitnessPal, MacroFactor), a lifting log (Strong), a meditation app, and a
health store that lives only on your phone (Apple Health). Each is paid,
incomplete, or closed, and none sees the whole picture.

1stPlate is one place for all of it: what you ate, how you trained, how your
body is responding and how you feel, reachable from any device and owned by
you.

## Principles

1. **Yours to run.** Open source (AGPL), one container plus Postgres. Use our
   hosted instance or your own.
2. **Bare metal first.** The core does the fundamentals well and for free:
   log, review, trend. No ads, no engagement tricks, no paywalled basics.
3. **Built to be built on.** Everything the UI can do is available through a
   documented API. Your data imports and exports in open formats.
4. **One picture.** Training, nutrition, body metrics and wellbeing share one
   timeline so they can be read together.
5. **Private by default.** Health data is sensitive. Nothing is shared or sent
   to third parties unless the user turns that on. A coach sees only what
   their client picks, and either can end it at any time.

## Who it is for

First, ourselves: people who already track seriously and want one tool
instead of three. Then anyone who wants to self-host their health data, and
developers who want a foundation to extend.

## What is free and what may cost money

The core is free forever, hosted or self-hosted. If anything is ever charged
for, it is optional add-ons with real running costs, delivered as hosted
services that use the same public API as everyone else.

There are three plans: **Free**, **Pro** and **Athlete**. Free has every
basic, and always will: logging, history, trends, goals, the API and
export. Pro and Athlete raise limits on things that cost us money to store
or run on the hosted instance:

- Progress photos: 2 a day on Free, 10 on Pro, unlimited on Athlete.
- Photo-based food recognition.
- Video-based form feedback on lifts (far future).

Nothing that runs on your own computer or server is limited. A licence key
lets a desktop or self-hosted copy use the hosted add-ons.

## Not goals

- A social network or coaching marketplace. You can connect with people you
  already know, a workout buddy or your own coach, by private invite. There is
  no feed, search, comments or public profile.
- Recreating a commercial food database. We build on open data.
- Medical advice or diagnosis.
