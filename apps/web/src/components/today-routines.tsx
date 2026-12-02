"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { ROUTINES_PATH } from "@/components/routine-editor";
import { RoutineChecklist, useDayChecks } from "@/components/routine-checklist";
import { RoutineStatus } from "@/components/routine-status";
import { ErrorText } from "@/components/ui";
import { useRoutine } from "@/lib/routine-detail";
import { type Occurrence, useSchedule } from "@/lib/routines";
import { formatClock, occurrenceStatus } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";
import { useNow } from "@/lib/workouts";

/** Dashboard: today's scheduled routines, ticked off right here. */
export function TodayRoutines({ today, unit }: { today: string; unit: UnitSystem }) {
  const schedule = useSchedule();
  const now = useNow(60_000);
  const todays = (schedule.data ?? []).filter((o) => o.day === today);

  return (
    <section aria-label="Today" className="min-w-0 rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-5.5 md:pt-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Icon name="list" size={16} className="text-muted" />
          Today
        </h2>
        <Link href={ROUTINES_PATH} className="text-sm font-medium text-accent">
          All routines →
        </Link>
      </div>
      <ErrorText>{schedule.isError && "Could not load today’s routines."}</ErrorText>
      {schedule.isPending && <p className="px-4 py-3 text-sm text-muted md:px-5.5">Loading…</p>}
      {schedule.isSuccess && todays.length === 0 && (
        <p className="px-4 pt-2 pb-4 text-sm text-muted md:px-5.5">
          Nothing scheduled today.{" "}
          <Link href={`${ROUTINES_PATH}/new`} className="font-medium text-accent">
            Set up a routine
          </Link>{" "}
          for things you do each day, like supplements or a workout.
        </p>
      )}
      {todays.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {todays.map((o) => (
            <li key={o.routineId}>
              <TodayRoutine occurrence={o} today={today} now={now} unit={unit} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One routine: a header that opens and closes its checklist. Open until it is done. */
function TodayRoutine({ occurrence: o, today, now, unit }: { occurrence: Occurrence; today: string; now: number; unit: UnitSystem }) {
  const [open, setOpen] = useState<boolean>();
  const shown = open ?? !o.done;
  const routine = useRoutine(o.routineId);
  const { checks, tick } = useDayChecks(o.routineId, o.day, shown);

  return (
    <div>
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised md:px-5.5"
      >
        <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${shown ? "rotate-90" : ""}`} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{o.name}</span>
          <span className="block font-mono text-xs text-muted">
            {formatClock(o.time)} · {o.checked} of {o.total}
          </span>
        </span>
        <RoutineStatus status={occurrenceStatus(o, now, today)} />
      </button>
      {shown && (
        <div className="pb-2 md:px-1.5">
          {(routine.isPending || checks.isPending) && <p className="px-4 py-2 text-sm text-muted">Loading…</p>}
          <ErrorText>{(routine.isError || checks.isError) && "Could not load this routine."}</ErrorText>
          {routine.data && checks.data && (
            <>
              {routine.data.items.length === 0 && (
                <p className="px-4 py-2 text-sm text-muted">
                  Nothing in it yet.{" "}
                  <Link href={`${ROUTINES_PATH}/${o.routineId}`} className="font-medium text-accent">
                    Add items
                  </Link>
                </p>
              )}
              <RoutineChecklist
                routine={routine.data}
                day={o.day}
                unit={unit}
                checked={new Set(checks.data.checked)}
                values={checks.data.values}
                onTick={(itemId, checked, value) => tick.mutate({ itemId, checked, value })}
                tickFailed={tick.isError}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
