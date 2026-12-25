import { csvRecords } from "./csv.ts";
import { type Shape, toKg, toMetres, trackingOf } from "./measure.ts";
import { MAX_EXERCISES, MAX_SETS } from "./parse.ts";
import { localToUtc, parseDuration } from "./time.ts";
import type { Document, Exercise, Options, Set, SetType, Workout } from "./types.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Local date and time from the shapes apps export: "2026-11-20 07:15:32", "20 Nov 2026, 07:15", "Nov 20, 2026, 7:15 AM". */
export function parseLocal(text: string, timeZone: string): Date | null {
  const t = text.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return localToUtc(+m[1]!, +m[2]!, +m[3]!, +(m[4] ?? 12), +(m[5] ?? 0), +(m[6] ?? 0), timeZone);
  const clock = (h: string, mi: string, ampm: string | undefined) => {
    let hour = Number(h);
    if (ampm) hour = (hour % 12) + (ampm.toLowerCase() === "pm" ? 12 : 0);
    return [hour, Number(mi)] as const;
  };
  m = t.match(/^(\d{1,2}) ([A-Za-z]{3})[A-Za-z]* (\d{4}),? (\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (m) {
    const [h, mi] = clock(m[4]!, m[5]!, m[6]);
    return localToUtc(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!, h, mi, 0, timeZone);
  }
  m = t.match(/^([A-Za-z]{3})[A-Za-z]* (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2})\s*(am|pm)?/i);
  if (m) {
    const [h, mi] = clock(m[4]!, m[5]!, m[6]);
    return localToUtc(+m[3]!, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, +m[2]!, h, mi, 0, timeZone);
  }
  return null;
}

const num = (s: string) => {
  const n = Number(s.replace(",", "."));
  return s && Number.isFinite(n) && n > 0 ? n : null;
};

type SetRow = { weightKg: number | null; reps: number | null; durationS: number | null; distanceM: number | null };

/** What an exported set's numbers add up to; null when it is empty. */
function shapeOf(s: SetRow): Shape | null {
  if (s.distanceM !== null) return "distance";
  if (s.weightKg !== null && s.reps !== null) return "load";
  if (s.reps !== null) return "reps";
  if (s.durationS !== null) return "time";
  return null;
}

/**
 * An exercise's tracking. Apps let one exercise mix kinds and people can't fix
 * an export, so time alone counts as cardio next to distances, and sets of a
 * rarer kind are left out with a warning.
 */
function keepOneKind(doc: Document, e: Exercise, shapes: Shape[]): Exercise["tracking"] {
  const whole = trackingOf(shapes);
  if (whole) return whole;
  const kindOf = (s: Shape) => (s === "time" || s === "distance" ? "cardio" : "strength");
  const cardio = shapes.filter((s) => kindOf(s) === "cardio").length;
  const keep = cardio > shapes.length / 2 ? "cardio" : "strength";
  const kept = shapes.filter((s) => kindOf(s) === keep);
  if (kept.length < shapes.length) {
    e.sets = e.sets.filter((_, i) => kindOf(shapes[i]!) === keep);
    doc.problems.push({ line: e.line, level: "warning", message: `"${e.name}" mixes weights with times or distances; ${shapes.length - kept.length} of its sets were skipped.` });
  }
  return trackingOf(kept) ?? "distance_duration";
}

/** Collects exported rows, one set each, into workouts. */
function builder(source: string) {
  const doc: Document = { source, workouts: [], templates: [], measurements: [], problems: [] };
  const byKey = new Map<string, Workout>();
  const shapes = new Map<Exercise, Shape[]>();
  let last: { workout: Workout; exercise: Exercise; index: number } | null = null;

  return {
    doc,
    workout(key: string, line: number, make: () => Omit<Workout, "exercises" | "line">) {
      let w = byKey.get(key);
      if (!w) {
        w = { ...make(), exercises: [], line };
        byKey.set(key, w);
        doc.workouts.push(w);
      }
      return w;
    },
    /** The exercise this row belongs to: the previous one while the name holds and `continues` says so. */
    exercise(w: Workout, line: number, name: string, continues: (prevIndex: number) => boolean, index: number) {
      if (last && last.workout === w && last.exercise.name === name && continues(last.index)) {
        last.index = index;
        return last.exercise;
      }
      const e: Exercise = { name: name.slice(0, 120) || "Exercise", tracking: "weight_reps", restS: null, superset: null, notes: null, sets: [], line };
      w.exercises.push(e);
      shapes.set(e, []);
      last = { workout: w, exercise: e, index };
      return e;
    },
    set(e: Exercise, line: number, type: SetType, values: SetRow, rpe: number | null) {
      const shape = shapeOf(values);
      if (!shape) {
        doc.problems.push({ line, level: "warning", message: `An empty set of "${e.name}" was skipped.` });
        return;
      }
      shapes.get(e)!.push(shape);
      const set: Set = { type, done: true, ...values, rpe: rpe !== null && rpe >= 1 && rpe <= 10 ? rpe : null };
      e.sets.push(set);
    },
    note(target: { notes: string | null }, text: string) {
      const t = text.trim();
      if (!t || target.notes?.split("\n").includes(t)) return;
      target.notes = target.notes ? `${target.notes}\n${t}` : t;
    },
    finish() {
      for (const w of doc.workouts) {
        if (w.exercises.length > MAX_EXERCISES) doc.problems.push({ line: w.line, level: "error", message: `"${w.name}" has more than ${MAX_EXERCISES} exercises.` });
        w.exercises = w.exercises.filter((e) => e.sets.length > 0);
        for (const e of w.exercises) {
          e.tracking = keepOneKind(doc, e, shapes.get(e)!);
          if (e.sets.length > MAX_SETS) doc.problems.push({ line: e.line, level: "error", message: `"${e.name}" has more than ${MAX_SETS} sets.` });
        }
      }
      return doc;
    },
  };
}

const missing = (doc: Document, keys: string[], needed: string[]) => {
  const absent = needed.filter((k) => !keys.includes(k));
  if (absent.length) doc.problems.push({ line: 1, level: "error", message: `The export is missing columns: ${absent.join(", ")}.` });
  return absent.length > 0;
};

/**
 * A Strong CSV export. Strong writes weights and distances in the app's unit
 * without saying which, so pass `weightUnit` and `distanceUnit`.
 */
export function fromStrong(text: string, options: Options = {}): Document {
  const timeZone = options.timeZone ?? "UTC";
  const weightUnit = options.weightUnit ?? "kg";
  const distanceUnit = options.distanceUnit ?? "km";
  const { keys, records } = csvRecords(text);
  const b = builder("Strong");
  if (missing(b.doc, keys, ["date", "workout name", "exercise name", "set order"])) return b.doc;

  for (const r of records) {
    const start = parseLocal(r.get("date"), timeZone);
    if (!start) {
      b.doc.problems.push({ line: r.line, level: "error", message: `"${r.get("date")}" isn't a date 1stPlate can read.` });
      continue;
    }
    const name = r.get("workout name") || "Workout";
    const w = b.workout(`${r.get("date")}|${name}`, r.line, () => {
      const seconds = parseDuration(r.get("duration"));
      return { name: name.slice(0, 120), start, end: seconds === null ? null : new Date(start.getTime() + seconds * 1000), notes: null };
    });
    b.note(w, r.get("workout notes"));
    const order = r.get("set order");
    const index = Number(order);
    const e = b.exercise(w, r.line, r.get("exercise name"), (prev) => !Number.isFinite(index) || !Number.isFinite(prev) || index > prev, index);
    b.note(e, r.get("notes"));
    if (/rest/i.test(order)) {
      const s = num(r.get("seconds"));
      if (s !== null && s <= 3600) e.restS = Math.round(s);
      continue;
    }
    const type: SetType = order === "W" ? "warmup" : order === "D" ? "drop" : order === "F" ? "failure" : "working";
    const weight = num(r.get("weight"));
    const distance = num(r.get("distance"));
    const unitOf = (key: string) => r.get(key).toLowerCase();
    b.set(
      e,
      r.line,
      type,
      {
        weightKg: weight === null ? null : toKg(weight, unitOf("weight unit").startsWith("lb") ? "lb" : unitOf("weight unit") === "kg" ? "kg" : weightUnit),
        reps: num(r.get("reps")) === null ? null : Math.round(num(r.get("reps"))!),
        durationS: num(r.get("seconds")) === null ? null : Math.round(num(r.get("seconds"))!),
        distanceM: distance === null ? null : toMetres(distance, (["km", "mi", "m"].includes(unitOf("distance unit")) ? unitOf("distance unit") : distanceUnit) as "km"),
      },
      num(r.get("rpe")),
    );
  }
  return b.finish();
}

const HEVY_TYPES: Record<string, SetType> = { warmup: "warmup", dropset: "drop", failure: "failure" };

/** A Hevy CSV export. Its columns name their units. */
export function fromHevy(text: string, options: Options = {}): Document {
  const timeZone = options.timeZone ?? "UTC";
  const { keys, records } = csvRecords(text);
  const b = builder("Hevy");
  if (missing(b.doc, keys, ["title", "start_time", "exercise_title"])) return b.doc;
  const weightKey = keys.includes("weight_kg") ? "weight_kg" : "weight_lbs";
  const distanceKey = ["distance_km", "distance_miles", "distance_meters"].find((k) => keys.includes(k)) ?? "distance_km";

  for (const r of records) {
    const start = parseLocal(r.get("start_time"), timeZone);
    if (!start) {
      b.doc.problems.push({ line: r.line, level: "error", message: `"${r.get("start_time")}" isn't a date 1stPlate can read.` });
      continue;
    }
    const name = r.get("title") || "Workout";
    const w = b.workout(`${r.get("start_time")}|${name}`, r.line, () => {
      const end = parseLocal(r.get("end_time"), timeZone);
      return { name: name.slice(0, 120), start, end: end && end > start ? end : null, notes: r.get("description") || null };
    });
    const index = Number(r.get("set_index"));
    const e = b.exercise(w, r.line, r.get("exercise_title"), (prev) => index > prev, index);
    if (r.get("superset_id")) e.superset = r.get("superset_id");
    b.note(e, r.get("exercise_notes"));
    const weight = num(r.get(weightKey));
    const distance = num(r.get(distanceKey));
    b.set(
      e,
      r.line,
      HEVY_TYPES[r.get("set_type").toLowerCase()] ?? "working",
      {
        weightKg: weight === null ? null : toKg(weight, weightKey === "weight_kg" ? "kg" : "lb"),
        reps: num(r.get("reps")) === null ? null : Math.round(num(r.get("reps"))!),
        durationS: num(r.get("duration_seconds")) === null ? null : Math.round(num(r.get("duration_seconds"))!),
        distanceM: distance === null ? null : toMetres(distance, distanceKey === "distance_km" ? "km" : distanceKey === "distance_miles" ? "mi" : "m"),
      },
      num(r.get("rpe")),
    );
  }
  return b.finish();
}
