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
 * How the trend compares with the plan, in the goal's direction: within 15%
 * of the plan counts as on plan.
 */
function versusPlan(planPerWeek: number, trendPerWeek: number) {
  const ratio = trendPerWeek / planPerWeek;
  return ratio > 1.15 ? "Ahead of plan" : ratio < 0.85 ? "Behind plan" : "On plan";
}

/** The projected day, when there is one still ahead. */
function projectedDay(goal: Goal, timeZone: string) {
  const p = goal.projection;
  if (!p?.projectedAt || p.trend === "away" || p.trend === "flat") return null;
  const day = dayIn(timeZone, new Date(p.projectedAt));
  return daysBetween(dayIn(timeZone, new Date()), day) > 0 ? day : null;
}

/** The weekly change beside the values, e.g. "−2.33 lb/week": the trend once there is one, else the plan. Body measurements only. */
function rateText(goal: Goal, unit: UnitSystem) {
  if (goal.kind !== "measurement" || goal.achieved) return null;
  const perWeek = goal.projection?.trendPerWeek ?? goal.plan?.perWeek ?? null;
  if (!perWeek) return null;
  return `${perWeek < 0 ? "−" : "+"}${formatRate(subjectOf(goal), perWeek, unit)}`;
}

/** One line: "By Feb 21, 2027 · 10 weeks left · 22 lb to go". The target date, else the projected one. */
function timelineText(goal: Goal, unit: UnitSystem, timeZone: string) {
  const day = goal.targetDate ?? projectedDay(goal, timeZone);
  const parts: string[] = [];
  if (day) {
    const days = daysBetween(dayIn(timeZone, new Date()), day);
    parts.push(`${goal.targetDate ? "By" : "Projected"} ${formatDay(day)}`);
    parts.push(days < 0 ? "past" : days === 0 ? "today" : `${span(days)} left`);
  }
  if (goal.current === null) parts.push(goal.kind === "lift" ? "Not logged yet" : "Nothing logged yet");
  else parts.push(remainingText(goal, unit) ?? "");
  return parts.filter(Boolean).join(" · ");
}

/** On, ahead of or behind plan; null with nothing to compare yet. */
function statusOf(goal: Goal, unit: UnitSystem, timeZone: string): { text: string; good: boolean } | null {
  const p = goal.projection;
  if (goal.achieved || !p) return null;
  if (p.trend === "away") return { text: "Moving away from the target", good: false };
  if (p.trend === "flat") return { text: "No progress lately", good: false };
  if (goal.plan) {
    // Until there is a trend, the date comes from the plan alone: nothing to compare.
    if (p.trendPerWeek === null) return null;
    const text = versusPlan(goal.plan.perWeek, p.trendPerWeek);
    return { text: `${text} · plan ${formatRate(subjectOf(goal), goal.plan.perWeek, unit)}`, good: text !== "Behind plan" };
  }
  const projected = projectedDay(goal, timeZone);
  if (!goal.targetDate || !projected) return null;
  const late = daysBetween(goal.targetDate, projected);
  if (late > 7) return { text: `Behind plan · projected ${formatDay(projected)}`, good: false };
  return { text: late < -7 ? "Ahead of plan" : "On plan", good: true };
}

/** A target date that asks for more than is healthy, said once beside the goal. */
function paceWarning(goal: Goal) {
  const plan = goal.plan;
  if (!plan || plan.source !== "date" || (plan.level !== "fast" && plan.level !== "unsafe")) return null;
  return `Your target date needs ${formatPace(plan.pace)} of body weight a week, faster than is healthy. Consider a later date.`;
}

/** One goal: its values and weekly rate, progress, the date and what's left, and how it's going against the plan. */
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
  const detail = goalDetail(goal);
  const rate = rateText(goal, unit);
  const status = statusOf(goal, unit, timeZone);
  const warning = paceWarning(goal);
  const projected = projectedDay(goal, timeZone);
  const canUse = onUseProjection && !goal.achieved && projected && projected !== goal.targetDate;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          {link ? (
            <Link href={`/profile/goals/${goal.id}`} className="truncate text-sm font-semibold hover:underline">
              {goalTitle(goal)} <span className="text-muted">›</span>
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold">{goalTitle(goal)}</span>
          )}
          {detail && <span className="truncate text-xs text-muted">{detail}</span>}
        </span>
        {actions && <span className="flex shrink-0 items-center gap-1">{actions}</span>}
      </div>
      <span className="font-mono text-sm whitespace-nowrap">
        {goal.current === null ? <span className="text-muted">–</span> : formatGoalValue(subject, goal.current, unit)}
        <span className="text-muted"> → {formatGoalValue(subject, goal.target, unit)}</span>
        {rate && <span className="text-xs text-muted"> · {rate}</span>}
      </span>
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
      {goal.achieved ? (
        <span className="text-xs font-semibold text-accent">Reached</span>
      ) : (
        <span className="truncate text-xs whitespace-nowrap text-muted">{timelineText(goal, unit, timeZone)}</span>
      )}
      {status && <span className={`text-xs font-medium ${status.good ? "text-accent" : "text-foreground"}`}>{status.text}</span>}
      {canUse && (
        <span className="text-xs text-muted">
          {goal.targetDate && `Projected ${formatDay(projected)} · `}
          <button type="button" onClick={() => onUseProjection(projected)} className="font-medium text-accent hover:underline">
            Use as target date
          </button>
        </span>
      )}
      {warning && <span className="text-xs text-danger">{warning}</span>}
    </div>
  );
}
