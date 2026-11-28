/**
 * How fast someone means to change their weight or body fat: a "pace", the
 * planned change per week as a fraction of body weight (0.005 = 0.5% a week).
 * A share of body weight rather than a fixed amount, because 1 kg a week is
 * gentle at 150 kg and steep at 55 kg.
 *
 * The pace is either chosen on the goal or, when none is chosen, read from the
 * target date (the pace needed to get there on time). It seeds the projection
 * before there is a trend to read, and is weighed against the trend after
 * that (see `lib/projection.ts`). Shared by the API and the goal form.
 *
 * Later, nutrition can set the pace from a calorie target instead.
 */
import type { Metric } from "@/lib/metrics";

const WEEK = 7 * 86_400_000;

export type Direction = "up" | "down";

/** Goals a pace applies to. Tape measurements and lifts don't follow a chosen pace. */
export const PACE_METRICS = ["body_mass", "body_fat"] as const satisfies Metric[];
export type PaceMetric = (typeof PACE_METRICS)[number];
export const isPaceMetric = (m: Metric | null | undefined): m is PaceMetric =>
  m === "body_mass" || m === "body_fat";

/** The fastest pace the API accepts. Beyond this is a typo or a crash diet. */
export const MAX_PACE = 0.02;

export type PaceLevel = "gentle" | "steady" | "aggressive" | "fast" | "unsafe";

/**
 * Upper bound of each level, as a fraction of body weight a week. Losing up to
 * about 1% a week is the usual ceiling for keeping muscle; gaining faster
 * than about 0.5% a week is mostly fat.
 */
const LEVELS: Record<Direction, [PaceLevel, number][]> = {
  down: [
    ["gentle", 0.0025],
    ["steady", 0.005],
    ["aggressive", 0.01],
    ["fast", 0.015],
  ],
  up: [
    ["gentle", 0.001],
    ["steady", 0.0025],
    ["aggressive", 0.005],
    ["fast", 0.0075],
  ],
};

/** The presets offered in the form: the top of each healthy level. */
export const presets = (d: Direction) =>
  LEVELS[d].filter(([level]) => level !== "fast").map(([level, pace]) => ({ level, pace }));

export function paceLevel(pace: number, d: Direction): PaceLevel {
  // A little slack so a preset, or a custom value rounded to it, stays in its own level.
  for (const [level, max] of LEVELS[d]) if (pace <= max * 1.001) return level;
  return "unsafe";
}

/** The fastest pace still counted healthy: what a projection assumes when a target date asks for more. */
export const healthyMax = (d: Direction) => LEVELS[d].find(([level]) => level === "aggressive")![1];

/**
 * Share of a change in body weight that is fat. Not all of it is: some is
 * water and muscle. Used to turn a weight pace into a body-fat pace.
 */
const FAT_SHARE = 0.75;

/**
 * The change per week, in the metric's own unit and signed, that a pace means
 * at `value`: kg for body mass, a fraction for body fat (0.004 = 0.4 points).
 */
export function perWeekFromPace(metric: PaceMetric, pace: number, value: number, d: Direction): number {
  const sign = d === "up" ? 1 : -1;
  if (metric === "body_mass") return sign * pace * value;
  // Body fat after losing (or gaining) `pace` of body weight, `FAT_SHARE` of it fat.
  const room = Math.max(0.05, FAT_SHARE - value);
  return sign * ((pace * room) / (d === "down" ? 1 - pace : 1 + pace));
}

/** The inverse: the pace a change of `perWeek` (unsigned) a week means at `value`. */
export function paceFromPerWeek(metric: PaceMetric, perWeek: number, value: number, d: Direction): number {
  if (metric === "body_mass") return perWeek / value;
  const room = Math.max(0.05, FAT_SHARE - value);
  const denominator = d === "down" ? room + perWeek : room - perWeek;
  return denominator > 0 ? perWeek / denominator : Infinity;
}

/**
 * The rate to use across a whole stretch from `from` to `to`. A share of body
 * weight shrinks in kilograms as weight drops, so take it at the midpoint.
 */
const midpointRate = (metric: PaceMetric, pace: number, from: number, to: number, d: Direction) =>
  perWeekFromPace(metric, pace, (from + to) / 2, d);

/** When a pace gets from `from` to `to`, counted from `now`. */
export function arrivalAt(metric: PaceMetric, pace: number, from: number, to: number, now: Date = new Date()): Date {
  const d: Direction = to < from ? "down" : "up";
  const rate = Math.abs(midpointRate(metric, pace, from, to, d));
  return new Date(now.getTime() + (Math.abs(to - from) / rate) * WEEK);
}

/** The pace needed to get from `from` at `start` to `to` by `by`; null when `by` is not after `start`. */
export function paceNeeded(metric: PaceMetric, from: number, to: number, start: Date, by: Date): number | null {
  const weeks = (by.getTime() - start.getTime()) / WEEK;
  if (weeks <= 0 || from === to) return null;
  const d: Direction = to < from ? "down" : "up";
  return paceFromPerWeek(metric, Math.abs(to - from) / weeks, (from + to) / 2, d);
}

export type Plan = {
  /** `chosen`: the pace set on the goal. `date`: the pace the target date needs. */
  source: "chosen" | "date";
  pace: number;
  level: PaceLevel;
  /** Signed change per week the plan means, in the metric's unit. */
  perWeek: number;
  /**
   * The rate a projection should assume: `perWeek`, except that a target date
   * asking for an unhealthy pace is held to the healthy maximum.
   */
  assumedPerWeek: number;
};

/**
 * The plan for a goal: its chosen pace, else the pace its target date needs
 * (from where it started, so falling behind doesn't quietly raise the plan).
 */
export function planFor(g: {
  metric: PaceMetric;
  pace: number | null;
  target: number;
  targetDate: string | null;
  start: number | null;
  startedAt: Date;
  current: number;
  direction: Direction;
}): Plan | null {
  const { metric, target, current, direction: d } = g;
  if (target === current) return null;
  let source: Plan["source"];
  let pace: number | null;
  if (g.pace !== null) {
    source = "chosen";
    pace = g.pace;
  } else if (g.targetDate && g.start !== null) {
    source = "date";
    pace = paceNeeded(metric, g.start, target, g.startedAt, new Date(`${g.targetDate}T00:00:00Z`));
  } else {
    return null;
  }
  if (pace === null || !Number.isFinite(pace) || pace <= 0) return null;
  const level = paceLevel(pace, d);
  const perWeek = midpointRate(metric, pace, current, target, d);
  const assumed = source === "date" ? Math.min(pace, healthyMax(d)) : pace;
  return { source, pace, level, perWeek, assumedPerWeek: midpointRate(metric, assumed, current, target, d) };
}
