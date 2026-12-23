/**
 * Exercise name search, shared by the app and the AI tools. Spaces, hyphens
 * and a plural "s" don't matter, so "pull up", "pullups" and "Pull-Up" all
 * match. Closest names come first: staple lifts, the exact name, names that
 * start with the search, then names with a word starting with each search word.
 */

/** The lifts most people mean by a short search ("squat", "bench"). */
const STAPLES = new Set([
  "Back Squat (Barbell)",
  "Front Squat (Barbell)",
  "Bench Press (Barbell)",
  "Deadlift (Barbell)",
  "Romanian Deadlift (Barbell)",
  "Bent Over Row (Barbell)",
  "Bent Over Row (Dumbbell)",
  "Overhead Press (Barbell)",
  "Hip Thrust (Barbell)",
  "Shoulder Press (Dumbbell)",
  "Bicep Curl (Dumbbell)",
  "Leg Press (Machine)",
  "Pull-Up",
  "Chin-Up",
  "Push-Up",
  "Plank",
]);

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const compact = (s: string) => words(s).join("");
const singular = (w: string) => (w.length > 2 && w.endsWith("s") ? w.slice(0, -1) : w);
/** `text` contains `w`, or `w` without a plural "s". */
const has = (text: string, w: string) => text.includes(w) || text.includes(singular(w));
/** The name without its equipment: "Back Squat (Barbell)" → "Back Squat". */
const base = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");

/** Exercises whose name contains every word of `search`, closest first. An empty search keeps the order given. */
export function searchExercises<T extends { name: string }>(exercises: T[], search: string): T[] {
  const wanted = words(search);
  if (wanted.length === 0) return exercises;
  const whole = compact(search);
  const rank = (name: string) => {
    const short = compact(base(name));
    const own = words(name);
    const wordStarts = wanted.every((w) => own.some((o) => o.startsWith(w) || o.startsWith(singular(w))));
    if (STAPLES.has(name) && wordStarts) return 0;
    if (short === whole || short === singular(whole) || compact(name) === whole) return 1;
    if (short.startsWith(whole) || short.startsWith(singular(whole))) return 2;
    return wordStarts ? 3 : 4;
  };
  return exercises
    .filter((e) => {
      const name = compact(e.name);
      return wanted.every((w) => has(name, w));
    })
    .map((e) => ({ e, rank: rank(e.name), length: base(e.name).length }))
    .sort((a, b) => a.rank - b.rank || a.length - b.length || a.e.name.localeCompare(b.e.name))
    .map(({ e }) => e);
}
