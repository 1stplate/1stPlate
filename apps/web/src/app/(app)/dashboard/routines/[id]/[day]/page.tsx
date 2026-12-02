"use client";

import Link from "next/link";
import { use } from "react";
import { RoutineChecklist, useDayChecks } from "@/components/routine-checklist";
import { RoutineStatus } from "@/components/routine-status";
import { ErrorText } from "@/components/ui";
import { useProfile } from "@/lib/profile";
import { useRoutine } from "@/lib/routine-detail";
import { DAY_KEY, dayKey, formatClock, occurrenceStatus, weekdayOf, zonedInstant } from "@/lib/schedule";
import { useNow } from "@/lib/workouts";

/** A routine's checklist for one day: tick items off, or start its workout templates. */
export default function RoutineDayPage({ params }: PageProps<"/dashboard/routines/[id]/[day]">) {
  const { id, day } = use(params);
  const valid = DAY_KEY.test(day) && !Number.isNaN(Date.parse(day));
  const routine = useRoutine(id);
  const profile = useProfile();
  const now = useNow(60_000);
  const { checks, tick } = useDayChecks(id, day, valid && Boolean(routine.data));

  if (!valid || routine.data === null) {
    return (
      <Shell>
        <p className="text-sm text-muted">This routine or day does not exist.</p>
      </Shell>
    );
  }
  if (routine.isError || checks.isError || profile.isError) {
    return (
      <Shell>
        <ErrorText>Could not load this checklist. Reload to try again.</ErrorText>
      </Shell>
    );
  }
  if (!routine.data || !checks.data || !profile.data) {
    return (
      <Shell>
        <p className="text-sm text-muted">Loading…</p>
      </Shell>
    );
  }

  const r = routine.data;
  const timeZone = profile.data.timezone;
  const today = dayKey(new Date(now), timeZone);
  const done = new Set(checks.data.checked);
  const total = r.items.length;
  const doneCount = r.items.filter((i) => done.has(i.id)).length;
  const scheduledToday = r.schedule && r.schedule.days.includes(weekdayOf(day)) ? r.schedule.time : null;
  const status = scheduledToday
    ? occurrenceStatus(
        { day, dueAt: zonedInstant(day, scheduledToday, timeZone).toISOString(), done: total > 0 && doneCount >= total },
        now,
        today,
      )
    : null;
  const dayLabel =
    day === today
      ? "Today"
      : new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
          new Date(`${day}T00:00:00Z`),
        );

  return (
    <Shell>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{r.name}</h1>
          {status && <RoutineStatus status={status} />}
        </div>
        <p className="text-sm text-muted">
          {dayLabel}
          {scheduledToday && ` · ${formatClock(scheduledToday)}`} · {doneCount} of {total} done
        </p>
        {r.notes && <p className="mt-1 text-sm whitespace-pre-line">{r.notes}</p>}
      </div>

      {total === 0 && <p className="text-sm text-muted">Nothing in this routine yet.</p>}
      <RoutineChecklist
        routine={r}
        day={day}
        unit={profile.data.unitSystem}
        checked={done}
        values={checks.data.values}
        onTick={(itemId, checked, value) => tick.mutate({ itemId, checked, value })}
        tickFailed={tick.isError}
        className="rounded-xl border border-line bg-surface"
      />

      <Link href={`/dashboard/routines/${r.id}`} className="text-sm font-medium text-accent">
        Edit routine →
      </Link>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">
        ← Dashboard
      </Link>
      {children}
    </div>
  );
}
