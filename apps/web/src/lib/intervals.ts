import { formatDuration } from "./units.ts";

/** Countdown before the first round, in seconds. */
const READY_S = 5;
/** Sets an exercise can hold (`sets` in the API), so rounds a superset can log. */
export const MAX_SETS = 50;

export type IntervalPlan = { work: number; rest: number; rounds: number };

/** An exercise the timer steps through. */
export type IntervalRow = {
  /** The workout exercise row that finished work rounds are logged to. */
  id: string;
  name: string;
  /** In a superset, the set each round ticks. Left out, a round ticks the next open set. */
  setIds?: string[];
};

/** A running interval timer. Times are epoch ms, so a reload picks up where it was. */
export type Intervals = IntervalPlan & {
  id: string;
  /** One exercise, or a superset's in order: each round does them all, one work interval each. */
  rows: IntervalRow[];
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  /** Work intervals already logged as sets. */
  logged: number;
};

type Phase = "ready" | "work" | "rest" | "done";

/** Seconds from the first work interval to the end of the last, with `exercises` in each round. */
export function planLength({ work, rest, rounds }: IntervalPlan, exercises = 1) {
  const steps = rounds * exercises;
  // The last one has no rest after it.
  return steps * work + (steps - 1) * rest;
}

/** The exercise and round of work interval `step`, counted from 0. */
export const stepAt = (iv: Intervals, step: number) => ({
  row: iv.rows[step % iv.rows.length],
  /** From 0. */
  round: Math.floor(step / iv.rows.length),
});

/** Where the timer is at `now`: the phase, its seconds left, the work interval it is on and how many are done. */
export function intervalState(iv: Intervals, now: number): { phase: Phase; step: number; left: number; length: number; workDone: number } {
  const t = ((iv.pausedAt ?? now) - iv.startedAt - iv.pausedMs) / 1000;
  if (t < READY_S) return { phase: "ready", step: 0, left: READY_S - t, length: READY_S, workDone: 0 };
  const x = t - READY_S;
  const steps = iv.rounds * iv.rows.length;
  if (x >= planLength(iv, iv.rows.length)) return { phase: "done", step: steps - 1, left: 0, length: 0, workDone: steps };
  const cycle = iv.work + iv.rest;
  const step = Math.floor(x / cycle);
  const within = x - step * cycle;
  return within < iv.work
    ? { phase: "work", step, left: iv.work - within, length: iv.work, workDone: step }
    : { phase: "rest", step, left: cycle - within, length: iv.rest, workDone: step + 1 };
}

/** A plan in short: "1:00 on, 0:30 off × 5". */
export const planLabel = (p: IntervalPlan) =>
  `${formatDuration(p.work)} on${p.rest > 0 ? `, ${formatDuration(p.rest)} off` : ""} × ${p.rounds}`;

/** The superset that starts at `index`: that exercise and those after it in the same group. Empty if none starts there. */
export function supersetFrom<T extends { supersetGroup: number | null }>(exercises: T[], index: number): T[] {
  const group = exercises[index].supersetGroup;
  if (group === null || exercises[index - 1]?.supersetGroup === group) return [];
  let end = index + 1;
  while (exercises[end]?.supersetGroup === group) end += 1;
  return end - index > 1 ? exercises.slice(index, end) : [];
}

/** The numbers of the superset groups in `exercises`. */
export const supersetGroups = (exercises: { supersetGroup: number | null }[]) =>
  new Set(exercises.flatMap((e, i) => (supersetFrom(exercises, i).length > 0 ? [e.supersetGroup!] : [])));
