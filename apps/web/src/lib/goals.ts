import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { displayUnit, fromStored, type MarkerInfo, roundBlood, toStored } from "@/lib/blood";
import { formatBodyFat, parseBodyFat } from "@/lib/measurements";
import { isHeart, METRICS, type Metric } from "@/lib/metrics";
import { RECORD_LABELS, type RecordKind } from "@/lib/records";
import {
  distanceScale,
  distanceUnit,
  formatDistance,
  formatDuration,
  formatSize,
  formatWeight,
  parseDuration,
  sizeScale,
  sizeToMetres,
  sizeUnit,
  toKg,
  toMetres,
  type UnitSystem,
  weightScale,
  weightUnit,
} from "@/lib/units";

export type Goal = InferResponseType<typeof api.goals.$get, 200>[number];
export type NewGoal = InferRequestType<typeof api.goals.$post>["json"];

/** What a goal measures; decides how its values are shown and typed. */
export type GoalSubject =
  | { kind: "measurement"; metric: Metric }
  | { kind: "blood"; marker: MarkerInfo }
  | { kind: "lift"; recordKind: RecordKind };

export const subjectOf = (g: Goal): GoalSubject =>
  g.marker
    ? { kind: "blood", marker: g.marker }
    : g.kind === "measurement"
      ? { kind: "measurement", metric: g.metric! }
      : { kind: "lift", recordKind: g.recordKind! };

export const goalsKey = ["goals"] as const;

export function useGoals() {
  return useQuery({ queryKey: goalsKey, queryFn: async () => (await ok(api.goals.$get())).json() });
}

export function useGoalMutations() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: goalsKey });
  return {
    create: useMutation({
      mutationFn: async (json: NewGoal) => (await ok(api.goals.$post({ json }))).json(),
      onSuccess,
    }),
    update: useMutation({
      mutationFn: async ({
        id,
        ...json
      }: {
        id: string;
        target?: number;
        targetDate?: string | null;
        pace?: number | null;
      }) =>
        (await ok(api.goals[":id"].$patch({ param: { id }, json }))).json(),
      onSuccess,
    }),
    abandon: useMutation({
      mutationFn: async (id: string) => (await ok(api.goals[":id"].abandon.$post({ param: { id } }))).json(),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.goals[":id"].$delete({ param: { id } }));
      },
      onSuccess,
    }),
  };
}

/** "Weight", "Waist", "Bench Press (Barbell)". */
export const goalTitle = (g: Goal) =>
  g.marker ? g.marker.label : g.kind === "measurement" ? METRICS[g.metric!].label : (g.exercise?.name ?? "Exercise");

/** Second line for a lift goal: which record it is about. */
export const goalDetail = (g: Goal) => (g.kind === "lift" ? RECORD_LABELS[g.recordKind!] : null);

/** The unit a value is typed in, for a field label; null when none applies. */
export function inputUnit(s: GoalSubject, u: UnitSystem): string | null {
  if (s.kind === "blood") return displayUnit(s.marker, u).name;
  if (s.kind === "measurement") {
    if (s.metric === "body_mass") return weightUnit(u);
    if (s.metric === "body_fat") return "%";
    if (isHeart(s.metric)) return METRICS[s.metric].unit;
    return sizeUnit(u);
  }
  switch (s.recordKind) {
    case "weight":
    case "e1rm":
    case "volume":
      return weightUnit(u);
    case "reps":
      return "reps";
    case "duration":
      return "m:ss";
    case "distance":
      return distanceUnit(u);
  }
}

/** A stored value as text in the user's units, without the unit. */
export function toInput(s: GoalSubject, value: number, u: UnitSystem): string {
  if (s.kind === "blood") return String(roundBlood(fromStored(value, displayUnit(s.marker, u))));
  if (s.kind === "measurement") {
    if (s.metric === "body_mass") return formatWeight(value, u);
    if (s.metric === "body_fat") return formatBodyFat(value).replace("%", "");
    if (isHeart(s.metric)) return String(Number(value.toFixed(1)));
    return formatSize(value, u);
  }
  switch (s.recordKind) {
    case "weight":
    case "e1rm":
    case "volume":
      return formatWeight(value, u);
    case "reps":
      return String(Math.round(value));
    case "duration":
      return formatDuration(Math.round(value));
    case "distance":
      return formatDistance(value, u);
  }
}

/** Display units per stored unit for the subject, so chart ticks round in the user's units. */
export function displayScale(s: GoalSubject, u: UnitSystem): number {
  if (s.kind === "blood") return 1 / displayUnit(s.marker, u).factor;
  if (s.kind === "measurement") {
    if (s.metric === "body_mass") return weightScale(u);
    if (s.metric === "body_fat") return 100;
    if (isHeart(s.metric)) return 1;
    return sizeScale(u);
  }
  if (s.recordKind === "distance") return distanceScale(u);
  if (s.recordKind === "reps" || s.recordKind === "duration") return 1;
  return weightScale(u);
}

/** A stored value with its unit: "82.4 kg", "18%", "81 cm", "12 reps", "1:30". */
export function formatGoalValue(s: GoalSubject, value: number, u: UnitSystem): string {
  if (s.kind === "measurement" && s.metric === "body_fat") return formatBodyFat(value);
  if (s.kind === "lift" && s.recordKind === "reps") return `${Math.round(value)} reps`;
  if (s.kind === "lift" && s.recordKind === "duration") return formatDuration(Math.round(value));
  return `${toInput(s, value, u)} ${inputUnit(s, u)}`;
}

/** Text typed in the user's units → the stored SI value; undefined if it does not parse. */
export function parseGoalInput(s: GoalSubject, text: string, u: UnitSystem): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  if (s.kind === "lift" && s.recordKind === "duration") return parseDuration(t);
  if (s.kind === "measurement" && s.metric === "body_fat") return parseBodyFat(t) ?? undefined;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (s.kind === "blood") return toStored(n, displayUnit(s.marker, u));
  if (s.kind === "measurement") return s.metric === "body_mass" ? toKg(n, u) : isHeart(s.metric) ? n : sizeToMetres(n, u);
  switch (s.recordKind) {
    case "weight":
    case "e1rm":
    case "volume":
      return toKg(n, u);
    case "reps":
      return Number.isInteger(n) ? n : undefined;
    case "distance":
      return toMetres(n, u);
  }
}

/** How far from start to target, 0 to 1; null when there is no starting point yet. */
export function progressOf(g: Goal): number | null {
  if (g.achieved) return 1;
  if (g.start === null || g.current === null) return null;
  const span = g.target - g.start;
  if (span === 0) return 0;
  return Math.min(1, Math.max(0, (g.current - g.start) / span));
}

/** "4.2 kg to go", "3 reps to go"; null once reached or with nothing logged. */
export function remainingText(g: Goal, u: UnitSystem): string | null {
  if (g.achieved || g.current === null) return null;
  return `${formatGoalValue(subjectOf(g), Math.abs(g.target - g.current), u)} to go`;
}

/** A weekly change: "0.9 kg/week", "0.4 points/week" (body fat moves in percentage points). */
export function formatRate(s: GoalSubject, perWeek: number, u: UnitSystem): string {
  const v = Math.abs(perWeek);
  if (s.kind === "measurement" && s.metric === "body_fat") return `${Number((v * 100).toFixed(1))} points/week`;
  return `${formatGoalValue(s, v, u)}/week`;
}

/** A pace as a share of body weight: "0.5%". */
export const formatPace = (pace: number) => `${Number((pace * 100).toFixed(2))}%`;

/** "1 Mar 2027". A calendar date ("2027-03-01"), formatted in UTC to keep the day. */
export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
