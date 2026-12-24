"use client";

import Link from "next/link";
import { SeasonBar, SessionRow } from "@/components/program-parts";
import { formatDay } from "@/lib/goals";
import { PROGRAMS_PATH, type ProgramSummary, useEvents, useProgramSchedule, usePrograms } from "@/lib/program-data";
import { countdown, daysUntil, phaseOf, weekOn } from "@/lib/programs";
import { addDays, dayLabel } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";

/** A program shows this many days before it starts. */
const SOON = 14;

/** Dashboard: each running program with its countdown and today's sessions. Hidden when nothing is on. */
export function ProgramCards({ today, unit }: { today: string; unit: UnitSystem }) {
  const programs = usePrograms().data ?? [];
  const events = useEvents().data ?? [];
  const on = programs.filter((p) => p.startDay && weekOn(p.startDay, today) < p.weeks && daysUntil(today, p.startDay) <= SOON);
  // The next event still shows without a program.
  const next = events.find((e) => e.day >= today);
  const alone = next && !on.some((p) => p.event?.id === next.id) ? next : undefined;
  return (
    <>
      {on.map((p) => (
        <ProgramCard key={p.id} program={p} today={today} unit={unit} />
      ))}
      {alone && (
        <Link href={PROGRAMS_PATH} className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-4 hover:bg-raised md:px-5.5">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-semibold">{alone.name}</span>
            <span className="font-mono text-xs text-muted">{formatDay(alone.day)}</span>
          </span>
          <span className="shrink-0 font-semibold text-accent">{countdown(today, alone.day)}</span>
        </Link>
      )}
    </>
  );
}

function ProgramCard({ program: p, today, unit }: { program: ProgramSummary; today: string; unit: UnitSystem }) {
  const week = weekOn(p.startDay!, today);
  const phase = phaseOf(p.phases, week);
  const schedule = useProgramSchedule(today, addDays(today, SOON));
  const own = (schedule.data ?? []).filter((s) => s.programId === p.id);
  const todays = own.filter((s) => s.day === today);
  const next = own.find((s) => s.day > today);
  return (
    <section aria-label={p.name} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-5.5">
      <Link href={`${PROGRAMS_PATH}/${p.id}`} className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 flex-col gap-0.5">
          <h2 className="truncate text-base font-semibold">{p.name}</h2>
          <span className="font-mono text-xs text-muted">
            {week < 0 ? `Starts ${formatDay(p.startDay!)}` : [`Week ${week + 1} of ${p.weeks}`, phase?.name].filter(Boolean).join(" · ")}
          </span>
        </span>
        {p.event && p.event.day >= today && <span className="shrink-0 font-semibold text-accent">{countdown(today, p.event.day)}</span>}
      </Link>
      <SeasonBar phases={p.phases} weeks={p.weeks} week={week} />
      <div className="border-t border-line">
        {schedule.isError ? (
          <p className="pt-3 text-sm text-danger">Could not load today&apos;s session.</p>
        ) : schedule.isPending ? (
          <p className="pt-3 text-sm text-muted">Loading…</p>
        ) : (
          <>
            {todays.length > 0 && (
              <ul className="divide-y divide-line">
                {todays.map((s) => (
                  <li key={s.id}>
                    <SessionRow session={s} unit={unit} when="Today" emphasis />
                  </li>
                ))}
              </ul>
            )}
            <p className={`text-sm text-muted ${todays.length > 0 ? "border-t border-line pt-3" : "pt-3"}`}>
              {todays.length === 0 && week >= 0 && "Rest day. "}
              {next && `Next: ${next.name}, ${dayLabel(next.day, today)}`}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
