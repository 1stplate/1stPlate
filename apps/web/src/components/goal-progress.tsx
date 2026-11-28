import type { ReactNode } from "react";
import { formatGoalValue, type Goal, goalDetail, goalTitle, progressOf, remainingText, subjectOf } from "@/lib/goals";
import type { UnitSystem } from "@/lib/units";

const DAY = 86_400_000;

/** "1 Mar 2027". A target date is a calendar date, so format it in UTC to keep the day. */
const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The calendar day ("2027-03-01") a moment falls on in the user's time zone. */
const dayIn = (timeZone: string, at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** Whole days from one calendar day to another. */
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const span = (days: number) => (days < 14 ? `${days} ${days === 1 ? "day" : "days"}` : `${Math.round(days / 7)} weeks`);

/**
 * Where the recent trend lands: "Projected 14 Mar 2027 at 0.4 kg a week · 3 weeks after your target date".
 * Null when there is no trend to read yet.
 */
function projectionText(goal: Goal, unit: UnitSystem, timeZone: string) {
  const p = goal.projection;
  if (!p) return null;
  if (p.trend === "away") return "Recent trend is moving away from the target";
  if (p.trend === "flat" || !p.projectedAt) return "Recent trend is flat, so no projected date yet";
  const day = dayIn(timeZone, new Date(p.projectedAt));
  if (daysBetween(dayIn(timeZone, new Date()), day) <= 0) return "On pace to reach it any day now";
  // A weekly rate reads well for body measurements; lift records move in steps, so leave it out there.
  const rate =
    goal.kind === "measurement" ? ` at ${formatGoalValue(subjectOf(goal), Math.abs(p.perWeek), unit)} a week` : "";
  const late = goal.targetDate ? daysBetween(goal.targetDate, day) : null;
  const versus =
    late === null ? "" : late > 0 ? ` · ${span(late)} after your target date` : late < 0 ? ` · ${span(-late)} ahead of your target date` : " · right on your target date";
  return `Projected ${formatDay(day)}${rate}${versus}`;
}

/** "by 1 Mar 2027 · 13 weeks left", counted from today in the user's time zone. */
function deadline(iso: string, timeZone: string, achieved: boolean) {
  const days = daysBetween(dayIn(timeZone, new Date()), iso);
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
  const projection = projectionText(goal, unit, timeZone);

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
      {projection && <span className="text-xs text-muted">{projection}</span>}
    </div>
  );
}
