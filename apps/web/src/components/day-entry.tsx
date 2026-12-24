import Link from "next/link";
import { Icon } from "@/components/icons";
import { RoutineStatus } from "@/components/routine-status";
import { workoutLength } from "@/components/workout-list";
import type { Occurrence } from "@/lib/routines";
import { PROGRAMS_PATH, type ScheduledSession } from "@/lib/program-data";
import { formatClock, occurrenceStatus, zonedInstant } from "@/lib/schedule";

/** A finished workout, as the workouts list returns it. */
export type Summary = {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  routineId: string | null;
  routineDay: string | null;
  exercises: string[];
  setCount: number;
};

/** A workout, a program session or a scheduled routine on a given day. */
export type Entry = { at: string; day: string } & (
  | { kind: "workout"; workout: Summary }
  | { kind: "routine"; routine: Occurrence }
  | { kind: "session"; session: ScheduledSession }
);

export const entryKey = (e: Entry) =>
  e.kind === "routine" ? `${e.routine.routineId}-${e.routine.day}` : e.kind === "session" ? e.session.id : e.workout.id;

/** Program sessions as entries. One done through a workout shows as that workout only. Sessions have no time, so they sit at noon. */
export const sessionEntries = (sessions: ScheduledSession[], timeZone: string): Entry[] =>
  sessions.filter((s) => !s.workoutId).map((s) => ({ kind: "session", at: zonedInstant(s.day, "12:00", timeZone).toISOString(), day: s.day, session: s }));

const row =
  "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5 md:grid-cols-[4.5rem_2.25rem_minmax(0,1fr)_auto] md:gap-3.5";

/** One line on the timeline or calendar, linking to the routine or workout. */
export function EntryRow({ entry: e, now, today, timeZone }: { entry: Entry; now: number; today: string; timeZone: string }) {
  const time = new Intl.DateTimeFormat(undefined, { timeZone, hour: "2-digit", minute: "2-digit" });
  if (e.kind === "routine") {
    const o = e.routine;
    const at = o.doneAt ? time.format(new Date(o.doneAt)) : formatClock(o.time);
    return (
      <li>
        <Link href={`/dashboard/routines/${o.routineId}/${o.day}`} className={row}>
          <span className="hidden font-mono text-[0.8125rem] whitespace-nowrap text-muted md:block">{at}</span>
          <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
            <Icon name="list" size={17} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-semibold">{o.name}</span>
            <span className="truncate text-[0.8125rem] text-muted">
              <span className="md:hidden">{at} · </span>
              {o.checked} of {o.total} done
            </span>
          </span>
          <RoutineStatus status={occurrenceStatus(o, now, today)} />
        </Link>
      </li>
    );
  }
  if (e.kind === "session") {
    const s = e.session;
    return (
      <li>
        <Link href={`${PROGRAMS_PATH}/${s.programId}`} className={row}>
          <span className="hidden md:block" />
          <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
            <Icon name="target" size={17} />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-semibold">{s.name}</span>
            <span className="truncate text-[0.8125rem] text-muted">{s.programName}</span>
          </span>
          <span className="text-xs text-muted">{s.done ? "Done" : s.day < today ? "Missed" : ""}</span>
        </Link>
      </li>
    );
  }
  const w = e.workout;
  return (
    <li>
      <Link href={`/fitness/history/${w.id}`} className={row}>
        <span className="hidden font-mono text-[0.8125rem] whitespace-nowrap text-muted md:block">{time.format(new Date(e.at))}</span>
        <span className="flex size-9 items-center justify-center rounded-lg border border-line bg-raised text-accent">
          <Icon name="fitness" size={17} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{w.name}</span>
          <span className="truncate text-[0.8125rem] text-muted">
            <span className="md:hidden">{time.format(new Date(e.at))} · </span>
            {w.exercises.length > 0 ? w.exercises.join(", ") : "No exercises"}
          </span>
        </span>
        <span className="flex flex-col items-end gap-0.5 font-mono text-[0.8125rem]">
          <span>
            {w.setCount} {w.setCount === 1 ? "set" : "sets"}
          </span>
          {workoutLength(w) && <span className="text-xs text-muted">{workoutLength(w)}</span>}
        </span>
      </Link>
    </li>
  );
}
