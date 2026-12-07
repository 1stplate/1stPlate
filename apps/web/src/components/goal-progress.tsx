import Link from "next/link";
import type { ReactNode } from "react";
import {
  formatDay,
  formatGoalValue,
  formatPace,
  formatRate,
  type Goal,
  goalDetail,
  goalTitle,
  progressOf,
  remainingText,
  subjectOf,
} from "@/lib/goals";
import type { UnitSystem } from "@/lib/units";

const DAY = 86_400_000;

/** The calendar day ("2027-03-01") a moment falls on in the user's time zone. */
const dayIn = (timeZone: string, at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** Whole days from one calendar day to another. */
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const span = (days: number) => (days < 14 ? `${days} ${days === 1 ? "day" : "days"}` : `${Math.round(days / 7)} weeks`);

/**
 * How the plan compares with what the weigh-ins show, in the goal's direction:
 * within 15% of the plan counts as on plan.
 */
function versusPlan(planPerWeek: number, trendPerWeek: number) {
  const ratio = trendPerWeek / planPerWeek;
  return ratio > 1.15 ? "ahead of plan" : ratio < 0.85 ? "behind plan" : "on plan";
}

/** The projected day, when there is one still ahead. */
function projectedDay(goal: Goal, timeZone: string) {
  const p = goal.projection;
  if (!p?.projectedAt || p.trend === "away" || p.trend === "flat") return null;
  const day = dayIn(timeZone, new Date(p.projectedAt));
  return daysBetween(dayIn(timeZone, new Date()), day) > 0 ? day : null;
}

/**
 * Where the goal is heading, e.g. "Projected 14 Mar 2027 · planned 0.9
 * kg/week, trending 0.6 kg/week · behind plan · 3 weeks after your target
 * date". Before there is a trend, the date comes from the plan alone. Null
 * when there is neither.
 */
function projectionText(goal: Goal, unit: UnitSystem, timeZone: string) {
  const p = goal.projection;
  if (!p) return null;
  const subject = subjectOf(goal);
  const plan = goal.plan;
  const planned = plan && `${plan.source === "chosen" ? "planned" : "your date needs"} ${formatRate(subject, plan.perWeek, unit)}`;
  if (p.trend === "away") return ["Recent trend is moving away from the target", planned].filter(Boolean).join(" · ");
  if (p.trend === "flat" || !p.projectedAt)
    return ["Recent trend is flat, so no projected date yet", planned].filter(Boolean).join(" · ");
  const day = dayIn(timeZone, new Date(p.projectedAt));
  if (daysBetween(dayIn(timeZone, new Date()), day) <= 0) return "On pace to reach it any day now";

  // `rate` follows the date ("Projected 14 Mar 2027 · 0.9 kg/week"); `comparison` is its own part.
  let rate: string | null = null;
  let comparison: string | null = null;
  if (plan && p.trendPerWeek === null) {
    // Nothing to read yet: the date is the plan's (held to a healthy pace if the date asks for more).
    rate = formatRate(subject, p.perWeek, unit);
  } else if (plan && p.trendPerWeek !== null) {
    comparison = `${planned}, trending ${formatRate(subject, p.trendPerWeek, unit)} · ${versusPlan(plan.perWeek, p.trendPerWeek)}`;
  } else if (goal.kind === "measurement") {
    // A weekly rate reads well for body measurements; lift records move in steps, so leave it out there.
    rate = formatRate(subject, p.perWeek, unit);
  }
  const late = goal.targetDate ? daysBetween(goal.targetDate, day) : null;
  const versus =
    late === null
      ? null
      : late > 0
        ? `${span(late)} after your target date`
        : late < 0
          ? `${span(-late)} ahead of your target date`
          : "right on your target date";
  return [`Projected ${formatDay(day)}`, rate, comparison, versus].filter(Boolean).join(" · ");
}

/** A target date that asks for more than is healthy, said once beside the goal. */
function paceWarning(goal: Goal) {
  const plan = goal.plan;
  if (!plan || plan.source !== "date" || (plan.level !== "fast" && plan.level !== "unsafe")) return null;
  return `Your target date needs ${formatPace(plan.pace)} of body weight a week, faster than is healthy. Consider a later date.`;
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
  link = true,
  onUseProjection,
}: {
  goal: Goal;
  unit: UnitSystem;
  timeZone: string;
  actions?: ReactNode;
  /** Title opens the goal's page. */
  link?: boolean;
  /** Offers to make the projected day the target date. */
  onUseProjection?: (day: string) => void;
}) {
  const subject = subjectOf(goal);
  const progress = progressOf(goal);
  const detail = [goalDetail(goal), goal.targetDate && deadline(goal.targetDate, timeZone, goal.achieved)]
    .filter(Boolean)
    .join(" · ");
  const remaining = remainingText(goal, unit);
  const projection = projectionText(goal, unit, timeZone);
  const warning = paceWarning(goal);
  const projected = projectedDay(goal, timeZone);
  const canUse = onUseProjection && !goal.achieved && projected && projected !== goal.targetDate;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          {link ? (
            <Link href={`/profile/goals/${goal.id}`} className="truncate text-sm font-semibold hover:underline">
              {goalTitle(goal)} <span className="text-muted">›</span>
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold">{goalTitle(goal)}</span>
          )}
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
          remaining
        )}
      </span>
      {projection && (
        <span className="text-xs text-muted">
          {projection}
          {canUse && (
            <>
              {" · "}
              <button type="button" onClick={() => onUseProjection(projected)} className="font-medium text-accent hover:underline">
                Use as target date
              </button>
            </>
          )}
        </span>
      )}
      {warning && <span className="text-xs text-danger">{warning}</span>}
    </div>
  );
}
