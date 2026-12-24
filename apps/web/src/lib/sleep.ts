/**
 * Sleep nights and their score. A night belongs to the day the person woke
 * up. The score is worked out when read, from whatever was logged. Shared by
 * the API and the UI; no imports, so tests can load it directly.
 */
export type SleepInput = {
  /** Seconds from going to bed to getting up. */
  inBedS: number;
  /** Seconds awake in that time; null = not logged. */
  awakeS: number | null;
  /** How it felt, 1 (awful) to 5 (great). */
  quality: number | null;
  deepS: number | null;
  remS: number | null;
  /** Minutes between this bedtime and the usual one; null with too few nights. */
  bedtimeShiftMin: number | null;
};

export type SleepPart = "duration" | "timing" | "efficiency" | "quality" | "stages";

export const SLEEP_PARTS: Record<SleepPart, { label: string; weight: number }> = {
  duration: { label: "Time asleep", weight: 45 },
  timing: { label: "Regular bedtime", weight: 15 },
  efficiency: { label: "Asleep while in bed", weight: 15 },
  quality: { label: "How it felt", weight: 15 },
  stages: { label: "Deep and REM", weight: 10 },
};

export const SLEEP_QUALITY = [
  { value: 1, label: "Awful" },
  { value: 2, label: "Poor" },
  { value: 3, label: "Okay" },
  { value: 4, label: "Good" },
  { value: 5, label: "Great" },
] as const;

const HOUR = 3600;

/** Recommended hours a night: 8 to 10 for teens, 7 to 9 for adults, 7 to 8 from 65 (AASM, National Sleep Foundation). */
export function sleepNeed(age: number | null): [min: number, max: number] {
  if (age !== null && age < 18) return [8, 10];
  if (age !== null && age >= 65) return [7, 8];
  return [7, 9];
}

/** 0 at `zero`, 100 at `full`, a straight line between; works in either direction. */
const ramp = (v: number, zero: number, full: number) => Math.min(100, Math.max(0, ((v - zero) / (full - zero)) * 100));

/** Seconds asleep: time in bed less time awake. */
export const asleepS = (n: Pick<SleepInput, "inBedS" | "awakeS">) => n.inBedS - (n.awakeS ?? 0);

/** The night's score, 0 to 100, and each part's. Parts with nothing logged are left out and the rest count for more. */
export function scoreSleep(night: SleepInput, age: number | null) {
  const asleep = asleepS(night);
  const hours = asleep / HOUR;
  const [min, max] = sleepNeed(age);
  const parts: Partial<Record<SleepPart, number>> = {
    // Three hours short scores nothing; far too long loses a little.
    duration: hours <= max + 1 ? ramp(hours, min - 3, min) : Math.max(60, 100 - (hours - max - 1) * 15),
  };
  if (night.bedtimeShiftMin !== null) parts.timing = ramp(Math.abs(night.bedtimeShiftMin), 150, 30);
  if (night.awakeS !== null && night.inBedS > 0) parts.efficiency = ramp(asleep / night.inBedS, 0.65, 0.9);
  if (night.quality !== null) parts.quality = ramp(night.quality, 1, 5);
  if (night.deepS !== null && night.remS !== null && asleep > 0) parts.stages = ramp((night.deepS + night.remS) / asleep, 0.15, 0.4);

  const given = Object.entries(parts) as [SleepPart, number][];
  const weight = given.reduce((n, [p]) => n + SLEEP_PARTS[p].weight, 0);
  const score = Math.round(given.reduce((n, [p, s]) => n + s * SLEEP_PARTS[p].weight, 0) / weight);
  return { score, parts: given.map(([part, s]) => ({ part, score: Math.round(s) })) };
}

/** Nights needed before a usual bedtime means anything. */
const MIN_NIGHTS = 3;

/** Minutes between a bedtime and the mean of earlier ones. All in minutes after noon, so midnight doesn't split them. */
export function bedtimeShift(bedtime: number, earlier: number[]): number | null {
  if (earlier.length < MIN_NIGHTS) return null;
  return Math.round(bedtime - earlier.reduce((a, b) => a + b, 0) / earlier.length);
}

/** "23:15" as minutes after noon: 675. */
export const minutesAfterNoon = (clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  return (h * 60 + m + 720) % 1440;
};

export const sleepLabel = (score: number) => (score >= 85 ? "Great" : score >= 70 ? "Good" : score >= 55 ? "Fair" : "Poor");

/** 27000 → "7h 30m". */
export const formatHours = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
};
