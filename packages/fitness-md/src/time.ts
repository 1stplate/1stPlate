/** Minutes east of UTC that `timeZone` is at `instant`. */
function offsetMinutes(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60_000);
}

/** True when `timeZone` is an IANA name the runtime knows. */
export function isTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** A wall-clock time in `timeZone` as a UTC Date. Invalid dates give null. */
export function localToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, timeZone: string) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  // Calendar overflow (31 February) shows up as a different day.
  if (new Date(wall).getUTCDate() !== d) return null;
  const first = wall - offsetMinutes(wall, timeZone) * 60_000;
  // A second pass settles times near a daylight saving change. A time the
  // clocks skip (02:30 on the spring change) lands an hour later.
  const offset = offsetMinutes(first, timeZone);
  const second = wall - offset * 60_000;
  return new Date(offsetMinutes(second, timeZone) === offset ? second : first);
}

/** "2026-11-20 07:15" in `timeZone`, the way fitness.md writes local times. */
export function utcToLocal(date: Date, timeZone: string) {
  const local = new Date(date.getTime() + offsetMinutes(date.getTime(), timeZone) * 60_000);
  const iso = local.toISOString();
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Seconds from "1h 5m", "65m", "90s", "1:05:00" or "1:30". Minutes in `m`; null if it doesn't parse. */
export function parseDuration(text: string): number | null {
  // No real duration is near this long, and matching a long one is slow.
  if (text.length > 100) return null;
  const t = text.trim().toLowerCase();
  const clock = t.match(/^(\d+):([0-5]\d)(?::([0-5]\d))?$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  const units = t.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?|s)?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?|s)?)?)?$/);
  if (!units || !(units[1] || units[2] || units[3])) return null;
  return Math.round(Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0));
}

/** "1h 5m", "45m", "30s": a duration as fitness.md writes it. */
export function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(" ") || "0s";
}

/** "1:30" or "1:02:05": a set's time as fitness.md writes it. */
export function formatClock(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
