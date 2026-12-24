import Link from "next/link";
import { Icon } from "@/components/icons";
import { Button, ErrorText } from "@/components/ui";
import { type ProgramSession, sessionLine, useProgramMutations } from "@/lib/program-data";
import type { Phase } from "@/lib/programs";
import type { UnitSystem } from "@/lib/units";
import { useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

/** The season: phases to scale, with done weeks filled and this week marked. `week` is from 0. */
export function SeasonBar({ phases, weeks, week }: { phases: Phase[]; weeks: number; week: number | null }) {
  const shown = phases.length > 0 ? phases : [{ name: "Program", weeks }];
  const label = week === null || week < 0 || week >= weeks ? `${weeks} weeks` : `Week ${week + 1} of ${weeks}`;
  return (
    <div role="img" aria-label={`${shown.map((p) => `${p.name} ${p.weeks} weeks`).join(", ")}. ${label}.`} className="flex gap-1.5">
      {shown.map((p, i) => {
        const start = shown.slice(0, i).reduce((n, x) => n + x.weeks, 0);
        const on = week !== null && week >= start && week < start + p.weeks;
        return (
          <span key={i} className="flex min-w-0 flex-col gap-1.5" style={{ flexGrow: p.weeks, flexBasis: 0 }}>
            <span className="flex gap-0.5">
              {Array.from({ length: p.weeks }, (_, w) => {
                const at = start + w;
                return (
                  <span
                    key={w}
                    className={`h-2 min-w-0 flex-1 rounded-full ${at === week ? "bg-accent ring-2 ring-accent/30" : week !== null && at < week ? "bg-accent" : "bg-raised"}`}
                  />
                );
              })}
            </span>
            <span className={`truncate text-[0.6875rem] ${on ? "font-semibold text-foreground" : "text-muted"}`}>{p.name}</span>
          </span>
        );
      })}
    </div>
  );
}

/** One session: what to do, with Start and a tick. `when` is a short day label. */
export function SessionRow({
  session: s,
  unit,
  when,
  emphasis = false,
}: {
  session: ProgramSession;
  unit: UnitSystem;
  when?: string;
  emphasis?: boolean;
}) {
  const { tick } = useProgramMutations();
  const start = useStartWorkout();
  const content = s.templateId !== null || s.blocks.length > 0;
  const line = sessionLine(s, unit);
  return (
    <div className="flex flex-col gap-1 py-3">
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={s.done}
          aria-label={`${s.name} done`}
          // One done through a workout is unticked by deleting that workout.
          disabled={tick.isPending || s.workoutId !== null}
          onClick={() => tick.mutate({ programId: s.programId, sessionId: s.id, done: !s.done })}
          className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border ${s.done ? "border-accent bg-accent text-on-accent" : "border-muted hover:border-accent"}`}
        >
          {s.done && <Icon name="check" size={14} />}
        </button>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {when && <span className="font-mono text-xs text-muted">{when}</span>}
          <span className={`text-sm font-semibold ${s.done ? "text-muted" : ""}`}>{s.name}</span>
          {line && <span className="text-sm text-muted">{line}</span>}
          {s.notes && <span className="text-xs text-muted">{s.notes}</span>}
          {s.workoutId && (
            <Link href={`/fitness/history/${s.workoutId}`} className="text-xs font-medium text-accent">
              See workout
            </Link>
          )}
        </span>
        {content && !s.done && (
          <Button type="button" variant={emphasis ? "primary" : "secondary"} disabled={start.isPending} onClick={() => start.mutate({ programSessionId: s.id })}>
            Start
          </Button>
        )}
      </div>
      <ErrorText>
        {start.isError && (start.error instanceof WorkoutInProgress ? "A workout is already in progress." : "Could not start it. Try again.")}
        {tick.isError && "Could not save. Try again."}
      </ErrorText>
    </div>
  );
}
