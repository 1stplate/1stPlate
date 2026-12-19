/**
 * A goal's status, shared by the API (so MCP sees it) and the app.
 *
 * - achieved: the target is reached.
 * - abandoned: the user gave up on it.
 * - at_risk: moving away from the target, or no progress lately.
 * - off_track: moving the right way, but behind the plan or projected more
 *   than a week past the target date.
 * - on_track: moving the right way, on or ahead of plan.
 * - null: too little logged to tell.
 */
export const GOAL_STATUSES = ["on_track", "off_track", "at_risk", "abandoned", "achieved"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

/** Why, for the line under the status. */
export type StatusNote = "away" | "flat" | "ahead" | "behind" | "late" | null;

type StatusInput = {
  achieved: boolean;
  abandonedAt: Date | string | null;
  targetDate: string | null;
  plan: { perWeek: number } | null;
  projection: { trend: "toward" | "away" | "flat"; projectedAt: Date | string | null; trendPerWeek: number | null } | null;
};

const DAY = 86_400_000;
/** Within this much of the plan's rate, or a week of the target date, counts as on plan. */
const SLACK = 0.15;
const LATE_DAYS = 7;

export function goalStatus(g: StatusInput): { status: GoalStatus | null; note: StatusNote } {
  if (g.abandonedAt) return { status: "abandoned", note: null };
  if (g.achieved) return { status: "achieved", note: null };
  const p = g.projection;
  if (!p) return { status: null, note: null };
  if (p.trend === "away" || p.trend === "flat") return { status: "at_risk", note: p.trend };
  if (g.plan) {
    // Until there is a trend, the projection comes from the plan alone: nothing to compare.
    if (p.trendPerWeek === null) return { status: null, note: null };
    const ratio = p.trendPerWeek / g.plan.perWeek;
    if (ratio < 1 - SLACK) return { status: "off_track", note: "behind" };
    return { status: "on_track", note: ratio > 1 + SLACK ? "ahead" : null };
  }
  if (g.targetDate && p.projectedAt) {
    const late = (new Date(p.projectedAt).getTime() - Date.parse(`${g.targetDate}T23:59:59Z`)) / DAY;
    if (late > LATE_DAYS) return { status: "off_track", note: "late" };
    return { status: "on_track", note: late < -LATE_DAYS ? "ahead" : null };
  }
  return { status: "on_track", note: null };
}

export const statusLabels: Record<GoalStatus, string> = {
  on_track: "On track",
  off_track: "Off track",
  at_risk: "At risk",
  abandoned: "Abandoned",
  achieved: "Achieved",
};

/** Text color per status: green, orange, red, grey, purple. */
export const statusColors: Record<GoalStatus, string> = {
  on_track: "text-good",
  off_track: "text-warn",
  at_risk: "text-danger",
  abandoned: "text-muted",
  achieved: "text-done",
};
