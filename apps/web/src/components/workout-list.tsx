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

/** Finished workouts, each linking to its page in history. */
export function WorkoutList({ workouts, timeZone }: { workouts: Summary[]; timeZone: string }) {
  const day = new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" });
  const year = new Intl.DateTimeFormat(undefined, { timeZone, year: "numeric" });
  const thisYear = year.format(new Date());
  return (
    <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
      {workouts.map((w) => {
        const started = new Date(w.startedAt);
        const y = year.format(started);
        return (
          <li key={w.id}>
            <Link href={`/history/${w.id}`} className="block py-3 hover:bg-zinc-50 dark:hover:bg-zinc-900">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{w.name}</span>
                <span className="shrink-0 text-sm text-zinc-500">
                  {day.format(started)}
                  {y !== thisYear && ` ${y}`}
                </span>
              </span>
              <span className="block truncate text-sm text-zinc-500">
                {w.endedAt && `${formatLength(Date.parse(w.endedAt) - Date.parse(w.startedAt))} · `}
                {w.setCount} {w.setCount === 1 ? "set" : "sets"}
                {w.exercises.length > 0 && ` · ${w.exercises.join(", ")}`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
