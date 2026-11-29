"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { BodyTile } from "@/components/body-tile";
import { GoalsCard } from "@/components/goals-card";
import { Icon, type IconName } from "@/components/icons";
import { PrimaryAction } from "@/components/primary-action";
import { RoutineStatus } from "@/components/routine-status";
import { ErrorText, PageHeader } from "@/components/ui";
import { formatLength } from "@/components/workout-list";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { type Occurrence, useSchedule } from "@/lib/routines";
import { addDays, dayKey, formatClock, occurrenceStatus } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";
import { useCurrentWorkout, useNow } from "@/lib/workouts";

type Summary = {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  exercises: string[];
  setCount: number;
};

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const TIMELINE_LENGTH = 12;

export default function DashboardPage() {
  const profile = useProfile();
  const current = useCurrentWorkout();
  // Enough to cover this week and fill the timeline; the API caps a page at 100.
  const workouts = useQuery({
    queryKey: ["workouts", "recent", 100],
    queryFn: async () => (await ok(api.workouts.$get({ query: { limit: "100" } }))).json(),
  });
  const timeZone = profile.data?.timezone;

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Dashboard" eyebrow={timeZone && <TodayLabel timeZone={timeZone} />}>
        <PrimaryAction
          href="/fitness/workout"
          icon={current.data ? "chevron" : "plus"}
          label={current.data ? "Resume workout" : "Start workout"}
          short="Start"
          mobile={!current.data}
        />
      </PageHeader>

      <ErrorText>{(workouts.isError || profile.isError) && "Could not load your dashboard. Reload to try again."}</ErrorText>
      {(workouts.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      {workouts.data && timeZone && <Overview workouts={workouts.data} timeZone={timeZone} unit={profile.data!.unitSystem} />}
    </div>
  );
}

function TodayLabel({ timeZone }: { timeZone: string }) {
  return new Intl.DateTimeFormat(undefined, { timeZone, weekday: "long", day: "numeric", month: "long" }).format(
    new Date(),
  );
}

function Overview({ workouts, timeZone, unit }: { workouts: Summary[]; timeZone: string; unit: UnitSystem }) {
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

  return (
    <>
      <GoalsCard unit={unit} timeZone={timeZone} />

      <section aria-label="Overview" className="grid grid-cols-6 gap-3 md:gap-4 lg:grid-cols-4">
        <Tile icon="fitness" label="Training · week" href="/fitness/history" className="col-span-6 lg:col-span-1">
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
        <BodyTile unit={unit} className="col-span-6 lg:col-span-1" />
        <SoonTile icon="nutrition" label="Nutrition" href="/nutrition" note="Calories and macros" />
        <SoonTile icon="recovery" label="Sleep" href="/recovery" note="Sleep and recovery" />
      </section>

      <section aria-label="Timeline" className="min-w-0 rounded-xl border border-line bg-surface px-4 pt-4 pb-1 md:px-5.5 md:pt-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Timeline</h2>
          <Link href="/dashboard/routines" className="text-sm font-medium text-accent">
            Routines →
          </Link>
        </div>
        <Timeline workouts={workouts.slice(0, TIMELINE_LENGTH)} timeZone={timeZone} today={today} />
        {workouts.length > TIMELINE_LENGTH && (
          <Link href="/fitness/history" className="block border-t border-line py-3 text-sm font-medium text-accent">
            All workouts →
          </Link>
        )}
      </section>

      <Link href="/dashboard/soon" className="text-sm font-medium text-accent">
        Coming to 1stPlate →
      </Link>
    </>
  );
}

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

function SoonTile({ icon, label, href, note }: { icon: IconName; label: string; href: string; note: string }) {
  return (
    <Tile icon={icon} label={label} href={href} className="col-span-3 lg:col-span-1">
      <span className="flex flex-1 flex-col justify-end gap-1">
        <span className="text-sm font-medium">{note}</span>
        <span className="label text-[0.625rem]!">Coming soon</span>
      </span>
    </Tile>
  );
}

type Entry = { at: string; day: string } & ({ kind: "workout"; workout: Summary } | { kind: "routine"; routine: Occurrence });

/** Days of scheduled routines the timeline looks back over. */
const ROUTINE_DAYS = 6;

function Timeline({ workouts, timeZone, today }: { workouts: Summary[]; timeZone: string; today: string }) {
  const schedule = useSchedule(ROUTINE_DAYS);
  const now = useNow(60_000);
  const entries: Entry[] = [
    ...workouts.map((w): Entry => ({ kind: "workout", at: w.startedAt, day: dayKey(new Date(w.startedAt), timeZone), workout: w })),
    ...(schedule.data ?? []).map((o): Entry => ({ kind: "routine", at: o.dueAt, day: o.day, routine: o })),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));

  if (entries.length === 0) {
    return (
      <p className="border-t border-line py-4 mt-3 text-sm text-muted">
        Nothing here yet. Finished workouts and scheduled routines show up here, and meals, sleep and weigh-ins will
        join them as those areas arrive.
      </p>
    );
  }
  const time = new Intl.DateTimeFormat(undefined, { timeZone, hour: "2-digit", minute: "2-digit" });
  const dayLabel = new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" });
  const yesterday = addDays(today, -1);

  const days: { key: string; label: string; items: Entry[] }[] = [];
  for (const e of entries) {
    const key = e.day;
    let day = days.at(-1);
    if (day?.key !== key) {
      const label = key === today ? "Today" : key === yesterday ? "Yesterday" : dayLabel.format(new Date(e.at));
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
            {day.items.map((e) => {
              if (e.kind === "routine") {
                const o = e.routine;
                return (
                  <li key={`${o.routineId}-${o.day}`}>
                    <Link
                      href={`/dashboard/routines/${o.routineId}/${o.day}`}
                      className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5 md:grid-cols-[3rem_2.25rem_minmax(0,1fr)_auto] md:gap-3.5"
                    >
                      <span className="hidden font-mono text-[0.8125rem] text-muted md:block">{formatClock(o.time)}</span>
                      <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
                        <Icon name="list" size={17} />
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-semibold">{o.name}</span>
                        <span className="truncate text-[0.8125rem] text-muted">
                          <span className="md:hidden">{formatClock(o.time)} · </span>
                          {o.checked} of {o.total} done
                        </span>
                      </span>
                      <RoutineStatus status={occurrenceStatus(o, now, today)} />
                    </Link>
                  </li>
                );
              }
              const w = e.workout;
              return (
              <li key={w.id}>
                <Link
                  href={`/fitness/history/${w.id}`}
                  className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5 md:grid-cols-[3rem_2.25rem_minmax(0,1fr)_auto] md:gap-3.5"
                >
                  <span className="hidden font-mono text-[0.8125rem] text-muted md:block">
                    {time.format(new Date(w.startedAt))}
                  </span>
                  <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
                    <Icon name="fitness" size={17} />
                  </span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-semibold">{w.name}</span>
                    <span className="truncate text-[0.8125rem] text-muted">
                      <span className="md:hidden">{time.format(new Date(w.startedAt))} · </span>
                      {w.exercises.length > 0 ? w.exercises.join(", ") : "No exercises"}
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-0.5 font-mono text-[0.8125rem]">
                    <span>
                      {w.setCount} {w.setCount === 1 ? "set" : "sets"}
                    </span>
                    {w.endedAt && (
                      <span className="text-xs text-muted">
                        {formatLength(Date.parse(w.endedAt) - Date.parse(w.startedAt))}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
