import type { ReactNode } from "react";
import { formatDay } from "@/lib/goals";
import { type ProgramSession, sessionLine } from "@/lib/program-data";
import { addDays } from "@/lib/schedule";
import type { UnitSystem } from "@/lib/units";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A program's sessions to read, week by week. `end` goes after a session. */
export function ProgramWeeks({
  program,
  unit,
  end,
}: {
  program: { weeks: number; startDay: string | null; sessions: ProgramSession[] };
  unit: UnitSystem;
  end?: (session: ProgramSession) => ReactNode;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {Array.from({ length: program.weeks }, (_, w) => {
        const sessions = program.sessions.filter((s) => s.week === w);
        if (sessions.length === 0) return null;
        return (
          <li key={w} className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4">
            <h2 className="text-sm font-semibold">
              Week {w + 1}
              {program.startDay && <span className="font-normal text-muted"> · {formatDay(addDays(program.startDay, w * 7))}</span>}
            </h2>
            <ul className="divide-y divide-line">
              {sessions.map((s) => (
                <li key={s.id} className="flex items-start gap-3 py-2 text-sm">
                  <span className="w-9 shrink-0 font-mono text-xs leading-5 text-muted">{WEEKDAYS[s.weekday]}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-muted">{sessionLine(s, unit)}</span>
                    {s.notes && <span className="whitespace-pre-line text-muted">{s.notes}</span>}
                  </span>
                  {end?.(s)}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
