/**
 * Routine schedules: weekdays plus one local clock time, read in the user's
 * time zone. Shared by the API and the UI so both agree on days and times.
 */

/** "2026-11-27" for the calendar day `date` falls on in `timeZone`. */
export function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Today on this device. */
export const localToday = () => dayKey(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);

/** The day key `n` days after `key` (negative for before). */
export function addDays(key: string, n: number) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 0 = Monday to 6 = Sunday. */
export const weekdayOf = (key: string) => (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;

/** "Today", "Yesterday", "Tomorrow", else e.g. "Mon, Dec 7". */
export function dayLabel(day: string, today: string) {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  if (day === addDays(today, 1)) return "Tomorrow";
  return new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

export const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Milliseconds `timeZone` is ahead of UTC at `instant`. */
function offsetAt(instant: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, Number(p.value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** The instant a local `time` ("07:00") on `day` happens in `timeZone`. */
export function zonedInstant(day: string, time: string, timeZone: string) {
  const [h, m] = time.split(":").map(Number);
  const [y, mo, d] = day.split("-").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, m);
  // Two passes settle the offset, including on days the clocks change.
  let guess = wall - offsetAt(wall, timeZone);
  guess = wall - offsetAt(guess, timeZone);
  // A time the clocks skip moves forward, so a day never starts on the day before.
  guess += Math.max(0, wall - (guess + offsetAt(guess, timeZone)));
  return new Date(guess);
}

export type OccurrenceStatus = "done" | "upcoming" | "due" | "overdue" | "missed";

/** Due for an hour after its time, then overdue until the day ends, then missed. */
export const DUE_WINDOW_MS = 60 * 60_000;

export function occurrenceStatus(
  o: { dueAt: string; day: string; done: boolean },
  now: number,
  today: string,
): OccurrenceStatus {
  if (o.done) return "done";
  if (o.day < today) return "missed";
  const due = Date.parse(o.dueAt);
  if (now < due) return "upcoming";
  return now < due + DUE_WINDOW_MS ? "due" : "overdue";
}

export const statusLabels: Record<OccurrenceStatus, string> = {
  done: "Done",
  upcoming: "Upcoming",
  due: "Due now",
  overdue: "Past due",
  missed: "Missed",
};

const SHORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** "Every day", "Weekdays", "Weekends" or "Mon, Wed, Fri". */
export function formatDays(days: number[]) {
  const set = [...new Set(days)].sort();
  const key = set.join("");
  if (key === "0123456") return "Every day";
  if (key === "01234") return "Weekdays";
  if (key === "56") return "Weekends";
  return set.map((d) => SHORT_DAYS[d]).join(", ");
}

/** "07:00" in the viewer's clock style, e.g. "7:00 AM". */
export function formatClock(time: string) {
  const [h, m] = time.split(":").map(Number);
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, 0, 1, h, m)),
  );
}

/** "Weekdays · 7:00 AM", or null when not scheduled. */
export function formatSchedule(s: { days: number[]; time: string | null } | null) {
  if (!s || s.days.length === 0 || !s.time) return null;
  return `${formatDays(s.days)} · ${formatClock(s.time)}`;
}
