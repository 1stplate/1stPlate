/**
 * The weekly check-in's four areas and their optional sub-areas, scored 1 to
 * 10. An area is scored directly, or as the average of its sub-areas. Shared
 * by the API and the UI.
 */
export const LIFE_AREAS = {
  health: { label: "Health", parts: { body: "Body", mind: "Mind", soul: "Soul" } },
  finance: { label: "Finance", parts: { spending: "Spending", savings: "Savings", investments: "Investments" } },
  connection: { label: "Connection", parts: { friendship: "Friendship", family: "Family", romance: "Romance" } },
  pursuit: { label: "Pursuit", parts: { career: "Mission/Career", creativity: "Creativity", joy: "Joy" } },
} as const;

export type LifeArea = keyof typeof LIFE_AREAS;
export const LIFE_AREA_NAMES = Object.keys(LIFE_AREAS) as LifeArea[];
export const partsOf = (area: LifeArea) => Object.keys(LIFE_AREAS[area].parts) as string[];

export const LIFE_SCORE_MIN = 1;
export const LIFE_SCORE_MAX = 10;

/** Measurement metric for an area or sub-area: "life_health", "life_health_body". */
export const lifeMetric = (area: LifeArea, part?: string) => (part ? `life_${area}_${part}` : `life_${area}`);

/** An area's score: its own, else the average of the sub-areas given. */
export function areaScore(a: { score?: number | null; parts?: Record<string, number | null | undefined> | null } | null | undefined) {
  if (!a) return null;
  if (a.score != null) return a.score;
  const parts = Object.values(a.parts ?? {}).filter((v): v is number => v != null);
  return parts.length ? parts.reduce((n, v) => n + v, 0) / parts.length : null;
}

/** The most recent check-in day on or before `today`. `weekday` is 0 = Monday. */
export function lastCheckInDay(today: string, weekday: number) {
  const d = new Date(`${today}T00:00:00Z`);
  const back = ((d.getUTCDay() + 6) % 7 - weekday + 7) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * The week's check-in is due from its day until done. One made up to 3 days
 * early counts, so a Saturday check-in covers Sunday.
 */
export function checkInDue(today: string, weekday: number, latest: string | null | undefined) {
  const due = lastCheckInDay(today, weekday);
  const from = new Date(`${due}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 3);
  return { day: due, due: !latest || latest < from.toISOString().slice(0, 10) };
}

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
