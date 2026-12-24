"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type Entry, entryKey, EntryRow, sessionEntries } from "@/components/day-entry";
import { Icon } from "@/components/icons";
import { api, ok } from "@/lib/api";
import { useRememberedOpen } from "@/lib/collapsed";
import { useProgramSchedule } from "@/lib/program-data";
import { scheduleKey } from "@/lib/routines";
import { addDays, DAY_LETTERS, dayKey, occurrenceStatus, weekdayOf, zonedInstant } from "@/lib/schedule";
import { useNow } from "@/lib/workouts";

/** "2026-12" plus `n` months. */
function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Workouts, program sessions and scheduled routines by month. Tap a day to see what's on it. */
export function CalendarCard({ timeZone, today }: { timeZone: string; today: string }) {
  const [open, toggle] = useRememberedOpen("1stplate:calendar-open");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState(today);
  const now = useNow(60_000);

  // Whole weeks, Monday first, covering the month.
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const from = addDays(first, -weekdayOf(first));
  const to = addDays(last, 6 - weekdayOf(last));
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);

  const schedule = useQuery({
    queryKey: [...scheduleKey, from, to],
    queryFn: async () => (await ok(api.routines.schedule.$get({ query: { from, to } }))).json(),
    enabled: open,
  });
  const sessions = useProgramSchedule(from, to, open);
  // A month rarely holds more than 100 workouts; the API caps a page there.
  const before = zonedInstant(addDays(to, 1), "00:00", timeZone).toISOString();
  const workouts = useQuery({
    queryKey: ["workouts", "recent", "calendar", before],
    queryFn: async () => (await ok(api.workouts.$get({ query: { before, limit: "100" } }))).json(),
    enabled: open,
  });

  // A workout done for a routine that's finished shows as that routine only, as on the timeline.
  const occurrences = schedule.data ?? [];
  const doneRoutines = new Set(occurrences.filter((o) => o.doneAt).map((o) => `${o.routineId}:${o.day}`));
  const entries: Entry[] = [
    ...(workouts.data ?? [])
      .filter((w) => !(w.routineId && doneRoutines.has(`${w.routineId}:${w.routineDay}`)))
      .map((w): Entry => {
        const at = w.endedAt ?? w.startedAt;
        return { kind: "workout", at, day: dayKey(new Date(at), timeZone), workout: w };
      }),
    ...occurrences.map((o): Entry => ({ kind: "routine", at: o.doneAt ?? o.dueAt, day: o.day, routine: o })),
    ...sessionEntries(sessions.data ?? [], timeZone),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const byDay = new Map<string, Entry[]>();
  for (const e of entries) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);

  const monthLabel = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${first}T12:00:00Z`),
  );
  const pickedLabel = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${picked}T12:00:00Z`),
  );
  const step = "flex size-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-foreground";
  const shown = byDay.get(picked) ?? [];

  const go = (n: number) => {
    const next = addMonths(month, n);
    setMonth(next);
    setPicked(next === today.slice(0, 7) ? today : `${next}-01`);
  };

  return (
    <section aria-label="Calendar" className="min-w-0 rounded-xl border border-line bg-surface px-4 pt-4 pb-1 md:px-5.5 md:pt-5">
      <div className={`flex items-center gap-2 ${open ? "" : "pb-3 md:pb-4"}`}>
        <button type="button" aria-expanded={open} onClick={toggle} className="-my-1 flex min-h-8 flex-1 items-center gap-2 text-left">
          <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
          <h2 className="text-base font-semibold">Calendar</h2>
        </button>
        {open && (
          <span className="flex items-center gap-1">
            <button type="button" className={step} aria-label="Previous month" onClick={() => go(-1)}>
              <Icon name="chevron" size={16} className="rotate-180" />
            </button>
            <span className="min-w-32 text-center text-sm font-medium">{monthLabel}</span>
            <button type="button" className={step} aria-label="Next month" onClick={() => go(1)}>
              <Icon name="chevron" size={16} />
            </button>
          </span>
        )}
      </div>

      {open && (
        <>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center">
            {DAY_LETTERS.map((d, i) => (
              <span key={i} className="pb-1 font-mono text-[0.625rem] text-muted">
                {d}
              </span>
            ))}
            {days.map((d) => {
              const items = byDay.get(d) ?? [];
              const outside = d.slice(0, 7) !== month;
              const isPicked = d === picked;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={isPicked}
                  aria-label={`${d}: ${items.length === 0 ? "nothing" : `${items.length} ${items.length === 1 ? "item" : "items"}`}`}
                  onClick={() => setPicked(d)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border text-sm tabular-nums ${
                    isPicked ? "border-accent" : "border-transparent hover:bg-raised"
                  } ${outside ? "text-muted/60" : ""}`}
                >
                  <span className={d === today ? "font-semibold text-accent" : ""}>{Number(d.slice(8))}</span>
                  <span className="flex h-1.5 gap-0.5">
                    {items.slice(0, 3).map((e, i) => (
                      <span key={i} className={`size-1.5 rounded-full ${mark(e, now, today)}`} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <h3 className="label pt-4.5 pb-2">{pickedLabel}</h3>
          {schedule.isPending || workouts.isPending ? (
            <p className="border-t border-line py-3 text-sm text-muted">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="border-t border-line py-3 text-sm text-muted">Nothing on this day.</p>
          ) : (
            <ul>
              {shown.map((e) => (
                <EntryRow
                  key={entryKey(e)}
                  entry={e}
                  now={now}
                  today={today}
                  timeZone={timeZone}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** Dot colour: workouts and finished routines solid, routines still to come hollow, missed ones faint. */
function mark(e: Entry, now: number, today: string) {
  if (e.kind === "workout") return "bg-accent";
  if (e.kind === "session") return e.session.done ? "bg-accent" : e.day < today ? "bg-line" : "border border-accent";
  switch (occurrenceStatus(e.routine, now, today)) {
    case "done":
      return "bg-accent";
    case "missed":
      return "bg-line";
    case "overdue":
      return "bg-danger";
    default:
      return "border border-muted";
  }
}
