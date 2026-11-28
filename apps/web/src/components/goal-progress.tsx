import type { ReactNode } from "react";
import { formatGoalValue, type Goal, goalDetail, goalTitle, progressOf, remainingText, subjectOf } from "@/lib/goals";
import type { UnitSystem } from "@/lib/units";

const DAY = 86_400_000;

/** "1 Mar 2027". A target date is a calendar date, so format it in UTC to keep the day. */
const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** "by 1 Mar 2027 · 13 weeks left", counted from today in the user's time zone. */
function deadline(iso: string, timeZone: string, achieved: boolean) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
  const days = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
  const by = `by ${formatDay(iso)}`;
  if (achieved) return by;
  if (days < 0) return `${by} · past`;
  if (days === 0) return `${by} · today`;
  if (days < 14) return `${by} · ${days} ${days === 1 ? "day" : "days"} left`;
  return `${by} · ${Math.round(days / 7)} weeks left`;
}

/** One goal: where it started, where it is, how far to go. */
export function GoalProgress({
  goal,
  unit,
  timeZone,
  actions,
}: {
  goal: Goal;
  unit: UnitSystem;
  timeZone: string;
  actions?: ReactNode;
}) {
  const subject = subjectOf(goal);
  const progress = progressOf(goal);
  const detail = [goalDetail(goal), goal.targetDate && deadline(goal.targetDate, timeZone, goal.achieved)]
    .filter(Boolean)
    .join(" · ");
  const remaining = remainingText(goal, unit);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{goalTitle(goal)}</span>
          {detail && <span className="text-xs text-muted">{detail}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-sm whitespace-nowrap">
            {goal.current === null ? (
              <span className="text-muted">–</span>
            ) : (
              formatGoalValue(subject, goal.current, unit)
            )}
            <span className="text-muted"> → {formatGoalValue(subject, goal.target, unit)}</span>
          </span>
          {actions}
        </div>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-label={`${goalTitle(goal)} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${(progress ?? 0) * 100}%` }} />
      </div>
      <span className="font-mono text-xs text-muted">
        {goal.achieved ? (
          <span className="font-semibold text-accent">Reached</span>
        ) : goal.current === null ? (
          goal.kind === "lift" ? "Not logged yet" : "Nothing logged yet"
        ) : (
          [remaining, goal.start !== null && `started at ${formatGoalValue(subject, goal.start, unit)}`]
            .filter(Boolean)
            .join(" · ")
        )}
      </span>
    </div>
  );
}
