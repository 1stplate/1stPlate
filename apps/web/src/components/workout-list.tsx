import Link from "next/link";

type Summary = {
  id: string;
  name: string;
  startedAt: string;
  endedAt: string | null;
  exercises: string[];
  setCount: number;
};

/** "54 min" or "1 h 12 min". */
export function formatLength(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}

/** How long a finished workout took, or null when it has no length (imported without one). */
export function workoutLength(w: { startedAt: string; endedAt: string | null }) {
  const ms = w.endedAt ? Date.parse(w.endedAt) - Date.parse(w.startedAt) : 0;
  return ms > 0 ? formatLength(ms) : null;
}

/** Finished workouts, each linking to its page in history. `exercises: false` leaves the exercise names out. */
export function WorkoutList({
  workouts,
  timeZone,
  exercises = true,
  base = "/fitness/history",
  selection,
}: {
  workouts: Summary[];
  timeZone: string;
  exercises?: boolean;
  /** Where a workout's page lives. */
  base?: string;
  /** While selecting, rows are checkboxes instead of links. */
  selection?: { ids: ReadonlySet<string>; onToggle: (id: string) => void };
}) {
  const day = new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" });
  const year = new Intl.DateTimeFormat(undefined, { timeZone, year: "numeric" });
  const thisYear = year.format(new Date());
  return (
    <ul className="glass-panel divide-y divide-line">
      {workouts.map((w) => {
        const started = new Date(w.startedAt);
        const y = year.format(started);
        const summary = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{w.name}</span>
              <span className="shrink-0 text-sm text-muted">
                {day.format(started)}
                {y !== thisYear && ` ${y}`}
              </span>
            </span>
            <span className="block truncate text-sm text-muted">
              {workoutLength(w) && `${workoutLength(w)} · `}
              {w.setCount} {w.setCount === 1 ? "set" : "sets"}
              {exercises && w.exercises.length > 0 && ` · ${w.exercises.join(", ")}`}
            </span>
          </>
        );
        return (
          <li key={w.id}>
            {selection ? (
              <label className="flex cursor-pointer items-center gap-3 py-3 hover:bg-surface">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-(--color-accent)"
                  checked={selection.ids.has(w.id)}
                  onChange={() => selection.onToggle(w.id)}
                />
                <span className="min-w-0 flex-1">{summary}</span>
              </label>
            ) : (
              <Link href={`${base}/${w.id}`} className="block py-3 hover:bg-surface">
                {summary}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
