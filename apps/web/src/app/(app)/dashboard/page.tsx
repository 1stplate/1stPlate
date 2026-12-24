"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { FlagChip, shownValue } from "@/components/blood";
import { BodyTile } from "@/components/body-tile";
import { CalendarCard } from "@/components/calendar-card";
import { CaloriesTile } from "@/components/calories-tile";
import { type Entry, entryKey, EntryRow, sessionEntries, type Summary } from "@/components/day-entry";
import { GoalsCard } from "@/components/goals-card";
import { HealthCard } from "@/components/health";
import { CheckInTile, ReadinessTile } from "@/components/mood";
import { Icon, type IconName } from "@/components/icons";
import { ProgramCards } from "@/components/program-card";
import { SleepTile } from "@/components/sleep";
import { LogMenu } from "@/components/log-menu";
import { TodayRoutines } from "@/components/today-routines";
import { ErrorText, PageHeader } from "@/components/ui";
import { WaterTile } from "@/components/water-card";
import { CheckInDueCard } from "@/components/weekly-check-in";
import { useBloodDraws, useBloodMarkers } from "@/lib/blood-data";
import { formatDay } from "@/lib/goals";
import { api, ok } from "@/lib/api";
import { useRememberedOpen } from "@/lib/collapsed";
import { TIMELINE_AHEAD, TIMELINE_BACK, type WidgetId, useDashboardWidgets, useTimelineRange } from "@/lib/dashboard";
import { useProfile } from "@/lib/profile";
import { useProgramSchedule } from "@/lib/program-data";
import { useSchedule } from "@/lib/routines";
import { addDays, dayKey } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";
import { useCurrentWorkout, useNow } from "@/lib/workouts";


const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

export default function DashboardPage() {
  const profile = useProfile();
  const current = useCurrentWorkout();
  // Enough to cover this week and fill the timeline; the API caps a page at 100.
  const workouts = useQuery({
    queryKey: ["workouts", "recent", 100],
    queryFn: async () => (await ok(api.workouts.$get({ query: { limit: "100" } }))).json(),
  });
  const timeZone = profile.data?.timezone;
  const shows = useDashboardWidgets();

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Dashboard" eyebrow={timeZone && <TodayLabel timeZone={timeZone} />}>
        <LogMenu
          workoutInProgress={Boolean(current.data)}
          weightOnPage={shows?.("body") ?? true}
          moodOnPage={(shows?.("mood") || shows?.("recovery")) ?? true}
        />
      </PageHeader>

      <ErrorText>{(workouts.isError || profile.isError) && "Could not load your dashboard. Reload to try again."}</ErrorText>
      {(workouts.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      {workouts.data && timeZone && shows && (
        <Overview workouts={workouts.data} timeZone={timeZone} unit={profile.data!.unitSystem} shows={shows} />
      )}
    </div>
  );
}

function TodayLabel({ timeZone }: { timeZone: string }) {
  return new Intl.DateTimeFormat(undefined, { timeZone, weekday: "long", day: "numeric", month: "long" }).format(
    new Date(),
  );
}

function Overview({
  workouts,
  timeZone,
  unit,
  shows,
}: {
  workouts: Summary[];
  timeZone: string;
  unit: UnitSystem;
  shows: (id: WidgetId) => boolean;
}) {
  const today = dayKey(new Date(), timeZone);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const week = WEEKDAYS.map((label, i) => {
    const key = addDays(monday, i);
    const sets = workouts.filter((w) => dayKey(new Date(w.startedAt), timeZone) === key).reduce((n, w) => n + w.setCount, 0);
    const count = workouts.filter((w) => dayKey(new Date(w.startedAt), timeZone) === key).length;
    return { label, key, sets, count, isToday: key === today, future: key > today };
  });
  const weekCount = week.reduce((n, d) => n + d.count, 0);
  const weekSets = week.reduce((n, d) => n + d.sets, 0);

  const tiles = TILES.filter(shows);
  const nothing = !TILES.some(shows) && !shows("health") && !shows("check-in") && !shows("program") && !shows("routines") && !shows("goals") && !shows("timeline") && !shows("calendar");

  return (
    <>
      {shows("health") && <HealthCard />}
      {shows("check-in") && <CheckInDueCard />}
      {shows("program") && <ProgramCards today={today} unit={unit} />}
      {shows("routines") && <TodayRoutines today={today} unit={unit} />}
      {shows("goals") && <GoalsCard unit={unit} timeZone={timeZone} collapsible />}

      {tiles.length > 0 && (
        <section aria-label="Overview" className="grid gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
          {tiles.map((id) => {
            switch (id) {
              case "training":
                return (
                  <Tile key={id} icon="fitness" label="Training · week" href="/fitness/history">
                    <span className="flex items-baseline gap-2">
                      <span className="font-mono text-3xl font-medium tracking-tight">{weekCount}</span>
                      <span className="text-sm text-muted">{weekCount === 1 ? "workout" : "workouts"}</span>
                    </span>
                    <span className="grid grid-cols-7 gap-1.5">
                      {week.map((d) => (
                        <span key={d.key} className="flex flex-col items-center gap-1.5">
                          {/* Sets that day, inside the day's square. */}
                          <span
                            className={`flex h-5 w-full items-center justify-center rounded border font-mono text-[0.625rem] font-semibold ${
                              d.count > 0
                                ? "border-accent bg-accent text-on-accent"
                                : d.isToday
                                  ? "border-muted bg-raised"
                                  : "border-line bg-raised"
                            }`}
                          >
                            {d.sets > 0 && d.sets}
                          </span>
                          <span className="font-mono text-[0.625rem] text-muted">{d.label}</span>
                        </span>
                      ))}
                    </span>
                    <span className="font-mono text-xs text-muted">
                      {weekSets} {weekSets === 1 ? "set" : "sets"} this week
                    </span>
                  </Tile>
                );
              case "body":
                return <BodyTile key={id} unit={unit} />;
              case "calories":
                return <CaloriesTile key={id} today={today} />;
              case "water":
                return <WaterTile key={id} unit={unit} />;
              case "mood":
              case "stress":
                return <CheckInTile key={id} kind={id} />;
              case "recovery":
                // Only one tile answers the Log menu's Mood.
                return <ReadinessTile key={id} logMood={!shows("mood")} />;
              case "sleep":
                return <SleepTile key={id} />;
              case "blood":
                return <BloodTile key={id} unit={unit} />;
            }
          })}
        </section>
      )}

      {shows("timeline") && <TimelineSection workouts={workouts} timeZone={timeZone} today={today} />}
      {shows("calendar") && <CalendarCard timeZone={timeZone} today={today} />}

      {nothing && (
        <p className="text-sm text-muted">
          Everything is turned off.{" "}
          <Link href="/profile#dashboard" className="font-medium text-accent">
            Choose what to show
          </Link>
        </p>
      )}
    </>
  );
}

/** The latest blood test's out-of-range markers. Hidden until there is a test. */
function BloodTile({ unit }: { unit: UnitSystem }) {
  const draws = useBloodDraws();
  const markers = useBloodMarkers();
  const latest = draws.data?.[0];
  if (!latest) return null;
  const byMetric = new Map((markers.data ?? []).map((m) => [m.metric, m]));
  const off = latest.results.filter((r) => r.flag === "low" || r.flag === "high");
  return (
    <Tile icon="pill" label="Blood work" href="/readiness/blood">
      <span className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-medium tracking-tight">{off.length}</span>
        <span className="text-sm text-muted">out of range</span>
      </span>
      <span className="flex flex-col gap-1 text-sm">
        {off.slice(0, 3).map((r) => (
          <span key={r.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{r.label}</span>
            <span className="font-mono text-xs">{shownValue(byMetric.get(r.metric), r.value, r.unit, unit)}</span>
            <FlagChip flag={r.flag} />
          </span>
        ))}
        {off.length > 3 && <span className="text-xs text-muted">and {off.length - 3} more</span>}
      </span>
      <span className="font-mono text-xs text-muted">
        {formatDay(latest.day)} · {latest.results.length} {latest.results.length === 1 ? "result" : "results"}
      </span>
    </Tile>
  );
}

/** The tiles in the overview grid, in order. */
const TILES = ["training", "body", "calories", "water", "mood", "stress", "recovery", "sleep", "blood"] as const satisfies WidgetId[];

function Tile({
  icon,
  label,
  href,
  className = "",
  children,
}: {
  icon: IconName;
  label: string;
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-4 hover:bg-raised md:p-4.5 ${className}`}>
      <span className="flex items-center gap-2 text-muted">
        <Icon name={icon} size={15} />
        <span className="label">{label}</span>
      </span>
      {children}
    </Link>
  );
}


/** Recent workouts and routines, newest first, over a range the user picks. Collapses to its header. */
function TimelineSection({ workouts, timeZone, today }: { workouts: Summary[]; timeZone: string; today: string }) {
  const [open, toggle] = useRememberedOpen("1stplate:timeline-open");
  const [range, setRange] = useTimelineRange();
  const from = addDays(today, -range.back);
  const shown = workouts.filter((w) => dayKey(new Date(w.endedAt ?? w.startedAt), timeZone) >= from);
  const pick = "min-h-8 rounded-md border border-line bg-raised px-2 text-xs font-medium";

  return (
    <section aria-label="Timeline" className="min-w-0 rounded-xl border border-line bg-surface px-4 pt-4 pb-1 md:px-5.5 md:pt-5">
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${open ? "" : "pb-3 md:pb-4"}`}>
        <button type="button" aria-expanded={open} onClick={toggle} className="-my-1 flex min-h-8 flex-1 items-center gap-2 text-left">
          <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
          <h2 className="text-base font-semibold">Timeline</h2>
        </button>
        {open && (
          <span className="flex gap-1.5">
            <select
              aria-label="How far back"
              value={range.back}
              onChange={(e) => setRange({ back: Number(e.target.value) })}
              className={pick}
            >
              {TIMELINE_BACK.map((o) => (
                <option key={o.days} value={o.days}>
                  {o.label}
                </option>
              ))}
            </select>
            <select
              aria-label="How far ahead"
              value={range.ahead}
              onChange={(e) => setRange({ ahead: Number(e.target.value) })}
              className={pick}
            >
              {TIMELINE_AHEAD.map((o) => (
                <option key={o.days} value={o.days}>
                  {o.label}
                </option>
              ))}
            </select>
          </span>
        )}
      </div>
      {open && (
        <>
          <Timeline workouts={shown} timeZone={timeZone} today={today} back={range.back} ahead={range.ahead} />
          {workouts.length > 0 && (
            <Link href="/fitness/history" className="block border-t border-line py-3 text-sm font-medium text-accent">
              All workouts →
            </Link>
          )}
        </>
      )}
    </section>
  );
}

function Timeline({
  workouts,
  timeZone,
  today,
  back,
  ahead,
}: {
  workouts: Summary[];
  timeZone: string;
  today: string;
  back: number;
  ahead: number;
}) {
  const schedule = useSchedule(back, ahead);
  const sessions = useProgramSchedule(addDays(today, -back), addDays(today, ahead));
  const now = useNow(60_000);
  // A workout done for a routine that's finished shows as that routine only.
  const doneRoutines = new Set((schedule.data ?? []).filter((o) => o.doneAt).map((o) => `${o.routineId}:${o.day}`));
  const entries: Entry[] = [
    // Everything sits at the time it was finished, newest first, so the latest is on top.
    ...workouts
      .filter((w) => !(w.routineId && doneRoutines.has(`${w.routineId}:${w.routineDay}`)))
      .map((w): Entry => {
      const at = w.endedAt ?? w.startedAt;
      return { kind: "workout", at, day: dayKey(new Date(at), timeZone), workout: w };
    }),
    // A routine not yet finished sits at the time it is due.
    ...(schedule.data ?? []).map((o): Entry => ({ kind: "routine", at: o.doneAt ?? o.dueAt, day: o.day, routine: o })),
    ...sessionEntries(sessions.data ?? [], timeZone),
  ].sort((a, b) => b.day.localeCompare(a.day) || Date.parse(b.at) - Date.parse(a.at));

  if (entries.length === 0) {
    return (
      <p className="border-t border-line py-4 mt-3 text-sm text-muted">
        Nothing in this range. Finished workouts and scheduled routines show up here.
      </p>
    );
  }
  const dayLabel = new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" });
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);

  const days: { key: string; label: string; items: Entry[] }[] = [];
  for (const e of entries) {
    const key = e.day;
    let day = days.at(-1);
    if (day?.key !== key) {
      const label =
        key === today ? "Today" : key === yesterday ? "Yesterday" : key === tomorrow ? "Tomorrow" : dayLabel.format(new Date(e.at));
      day = { key, label, items: [] };
      days.push(day);
    }
    day.items.push(e);
  }

  return (
    <div>
      {days.map((day) => (
        <div key={day.key}>
          <h3 className="label pt-4.5 pb-2">{day.label}</h3>
          <ul>
            {day.items.map((e) => (
              <EntryRow key={entryKey(e)} entry={e} now={now} today={today} timeZone={timeZone} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
