import { parseMeasure, type Shape, toKg, trackingOf } from "./measure.ts";
import { isTimeZone, localToUtc, parseDuration } from "./time.ts";
import type {
  DistanceUnit,
  Document,
  Exercise,
  Options,
  Problem,
  SetType,
  Template,
  TemplateExercise,
  WeightUnit,
  Workout,
} from "./types.ts";

export const FORMAT = "fitness.md/0.1";
/** Most exercises a workout or template may hold, and sets an exercise may hold. */
export const MAX_EXERCISES = 50;
export const MAX_SETS = 50;
const MAX_NAME = 120;
/** Longer lines aren't read: no real line is near it, and it keeps matching fast. */
export const MAX_LINE = 1000;

const TYPES: Record<string, SetType> = { W: "warmup", D: "drop", F: "failure" };
const HEADING = /^#\s+(\d{4})-(\d{2})-(\d{2})(?:(?:T|\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?)?(?:\s+(.*))?$/;
const SET = /^-\s+(?:\[([ xX])\]\s+)?(?:([WDF])\s+)?(.+?)(?:\s*@\s*(\d+(?:\.\d+)?))?$/;
const MEASUREMENT = /^-\s+(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?\s+(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|lbs?|%)?$/i;
const KEY = /^([A-Za-z][A-Za-z ]*):\s*(.*)$/;

type Units = { weight: WeightUnit; distance: DistanceUnit };
type Section =
  | { kind: "workout"; item: Workout; clock: number }
  | { kind: "template"; item: Template }
  | { kind: "measurements" }
  | { kind: "skip" };

/** Blanks out HTML comments, keeping line numbers. An unclosed one is left as text. */
function stripComments(text: string) {
  let out = "";
  let at = 0;
  for (;;) {
    const open = text.indexOf("<!--", at);
    if (open < 0) return out + text.slice(at);
    const close = text.indexOf("-->", open + 4);
    if (close < 0) return out + text.slice(at);
    const end = close + 3;
    out += text.slice(at, open) + text.slice(open, end).replace(/[^\n]/g, "");
    at = end;
  }
}

function offsetToMinutes(offset: string) {
  if (offset === "Z") return 0;
  const m = offset.match(/^([+-])(\d{2}):?(\d{2})$/)!;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** Reads a fitness.md file. Never throws: anything it can't read is in `problems`. */
export function parse(text: string, options: Options = {}): Document {
  const lines = stripComments(text.replace(/^﻿/, "")).split(/\r?\n/);
  const problems: Problem[] = [];
  const error = (line: number, message: string) => problems.push({ line, level: "error", message });
  const warn = (line: number, message: string) => problems.push({ line, level: "warning", message });
  lines.forEach((line, n) => {
    if (line.length <= MAX_LINE) return;
    error(n + 1, `Line is longer than ${MAX_LINE} characters, skipped.`);
    lines[n] = "";
  });
  const doc: Document = { source: null, workouts: [], templates: [], measurements: [], problems };
  const units: Units = { weight: options.weightUnit ?? "kg", distance: options.distanceUnit ?? "km" };
  let timeZone = options.timeZone ?? "UTC";

  // Front matter.
  let i = 0;
  while (i < lines.length && !lines[i]!.trim()) i++;
  if (lines[i]?.trim() !== "---") {
    error(i + 1, `Start with front matter: a "---" line, "format: ${FORMAT}", then "---".`);
  } else {
    const open = i + 1;
    let format: string | null = null;
    for (i++; i < lines.length && lines[i]!.trim() !== "---"; i++) {
      const line = lines[i]!.trim();
      if (!line) continue;
      const m = line.match(/^([a-z_]+):\s*(.*)$/);
      const [key, value] = m ? [m[1]!, m[2]!.trim()] : ["", ""];
      if (!m) error(i + 1, "Front matter lines are \"key: value\".");
      else if (key === "format") format = value;
      else if (key === "source") doc.source = value.slice(0, 60) || null;
      else if (key === "weight_unit" && (value === "kg" || value === "lb")) units.weight = value;
      else if (key === "distance_unit" && (value === "km" || value === "mi" || value === "m")) units.distance = value;
      else if (key === "timezone" && isTimeZone(value)) timeZone = value;
      else if (["weight_unit", "distance_unit", "timezone"].includes(key)) error(i + 1, `"${value}" isn't a ${key.replace("_", " ")} 1stPlate knows.`);
      else warn(i + 1, `Unknown front matter key "${key}", ignored.`);
    }
    if (i >= lines.length) error(open, 'Front matter has no closing "---".');
    if (format === null) error(open, `Front matter needs "format: ${FORMAT}".`);
    else if (format !== FORMAT) error(open, `"${format}" isn't a version 1stPlate reads. Use ${FORMAT}.`);
    i++;
  }

  let section: Section | null = null;
  let exercise: (Exercise | TemplateExercise) | null = null;
  let shapes: Shape[] = [];

  const name = (raw: string, line: number, fallback: string) => {
    const n = raw.trim() || fallback;
    if (n.length > MAX_NAME) warn(line, `Name cut to ${MAX_NAME} characters.`);
    return n.slice(0, MAX_NAME);
  };
  const closeExercise = () => {
    if (!exercise) return;
    const tracking = trackingOf(shapes);
    if (tracking) exercise.tracking = tracking;
    else error(exercise.line, `The sets of "${exercise.name}" mix kinds: weights, times and distances can't share an exercise.`);
    if (exercise.sets.length > MAX_SETS) error(exercise.line, `"${exercise.name}" has more than ${MAX_SETS} sets.`);
    exercise = null;
    shapes = [];
  };
  const appendNote = (target: { notes: string | null }, note: string) => {
    target.notes = target.notes === null ? note : `${target.notes}\n${note}`;
  };

  for (; i < lines.length; i++) {
    const n = i + 1;
    const line = lines[i]!.trim();
    if (!line) continue;

    if (/^#\s/.test(line)) {
      closeExercise();
      const title = line.slice(1).trim();
      if (title === "Measurements") {
        section = { kind: "measurements" };
        continue;
      }
      const template = title.match(/^Template:\s*(.*)$/i);
      if (template) {
        const item: Template = { name: name(template[1]!, n, "Template"), folder: null, notes: null, exercises: [], line: n };
        doc.templates.push(item);
        section = { kind: "template", item };
        continue;
      }
      const m = line.match(HEADING);
      const [hour, minute, second] = m ? [Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0)] : [0, 0, 0];
      let start: Date | null = null;
      if (m && m[7]) {
        const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, minute, second);
        const valid = localToUtc(Number(m[1]), Number(m[2]), Number(m[3]), hour, minute, second, "UTC");
        start = valid ? new Date(wall - offsetToMinutes(m[7]) * 60_000) : null;
      } else if (m) {
        start = localToUtc(Number(m[1]), Number(m[2]), Number(m[3]), hour, minute, second, timeZone);
      }
      if (!start) {
        error(n, 'A workout heading is "# YYYY-MM-DD HH:MM Name". Use "# Template: Name" for a template.');
        section = { kind: "skip" };
        continue;
      }
      const item: Workout = { name: name(m![8] ?? "", n, "Workout"), start, end: null, notes: null, exercises: [], line: n };
      doc.workouts.push(item);
      section = { kind: "workout", item, clock: hour * 60 + minute };
      continue;
    }
    if (section?.kind === "skip") continue;

    if (/^##\s/.test(line)) {
      closeExercise();
      if (section?.kind !== "workout" && section?.kind !== "template") {
        error(n, "An exercise (##) needs a workout or template heading (#) above it.");
        continue;
      }
      const base = { name: name(line.slice(2), n, "Exercise"), tracking: "weight_reps" as const, restS: null, superset: null, notes: null, line: n };
      if (section.kind === "workout") {
        const e: Exercise = { ...base, sets: [] };
        section.item.exercises.push(e);
        exercise = e;
      } else {
        const e: TemplateExercise = { ...base, progressionKg: null, sets: [] };
        section.item.exercises.push(e);
        exercise = e;
      }
      if (section.item.exercises.length === MAX_EXERCISES + 1) error(n, `More than ${MAX_EXERCISES} exercises under one heading.`);
      continue;
    }

    if (line.startsWith(">")) {
      const note = line.replace(/^>\s?/, "");
      if (exercise) appendNote(exercise, note);
      else if (section?.kind === "workout" || section?.kind === "template") appendNote(section.item, note);
      else error(n, "A note (>) needs a workout, template or exercise above it.");
      continue;
    }

    if (line.startsWith("- ") || line === "-") {
      // Long runs of spaces make these patterns slow to fail.
      const flat = line.replace(/\s+/g, " ");
      if (section?.kind === "measurements") {
        const m = flat.match(MEASUREMENT);
        if (!m) {
          error(n, 'A measurement is "- YYYY-MM-DD HH:MM weight 82.4 kg".');
          continue;
        }
        const at = localToUtc(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0), 0, timeZone);
        const metric = m[6]!.toLowerCase();
        const value = Number(m[7]);
        const unit = m[8]?.toLowerCase();
        if (!at) error(n, "That date doesn't exist.");
        else if (metric === "weight" && unit !== "%") {
          doc.measurements.push({ metric: "body_mass", value: toKg(value, unit ? (unit.startsWith("lb") ? "lb" : "kg") : units.weight), unit: "kg", at, line: n });
        } else if (metric === "body fat" && (unit === "%" || unit === undefined) && value < 100) {
          doc.measurements.push({ metric: "body_fat", value: Math.round(value * 10) / 1000, unit: "ratio", at, line: n });
        } else if (metric === "weight" || metric === "body fat") error(n, `That isn't a ${metric} value.`);
        else warn(n, `1stPlate doesn't track "${m[6]}" yet, skipped.`);
        continue;
      }
      if (!exercise) {
        error(n, "A set needs an exercise (##) above it.");
        continue;
      }
      const m = flat.match(SET);
      const template = section?.kind === "template";
      const measure = m ? parseMeasure(m[3]!, units, template) : null;
      if (!m || !measure) {
        error(n, 'A set is "- 80 × 5", "- 12 reps", "- 1:30" or "- 5 km in 25:00".');
        continue;
      }
      const rpe = m[4] === undefined ? null : Number(m[4]);
      if (rpe !== null && (rpe < 1 || rpe > 10)) {
        error(n, "RPE is from 1 to 10.");
        continue;
      }
      const type = m[2] ? TYPES[m[2]]! : "working";
      shapes.push(measure.shape);
      if (template) {
        if (m[1] !== undefined) {
          error(n, "Template sets have no checkbox.");
          continue;
        }
        (exercise as TemplateExercise).sets.push({
          type,
          weightKg: measure.weightKg,
          repsMin: measure.repsMin,
          repsMax: measure.repsMax,
          durationS: measure.durationS,
          distanceM: measure.distanceM,
          rpe,
        });
      } else {
        (exercise as Exercise).sets.push({
          type,
          done: m[1] !== " ",
          weightKg: measure.weightKg,
          reps: measure.repsMin,
          durationS: measure.durationS,
          distanceM: measure.distanceM,
          rpe,
        });
      }
      continue;
    }

    const kv = line.match(KEY);
    if (kv && section && section.kind !== "measurements") {
      const key = kv[1]!.trim().toLowerCase();
      const value = kv[2]!.trim();
      if (exercise && key === "rest") {
        const s = parseDuration(value);
        if (s === null || s > 3600) error(n, 'Rest is a time such as "90s", "2m" or "1:30".');
        else exercise.restS = s;
        continue;
      }
      if (exercise && key === "superset") {
        exercise.superset = value || null;
        continue;
      }
      if (exercise && key === "progression" && section.kind === "template") {
        const p = value.match(/^\+?(\d+(?:\.\d+)?)\s*(kg|lbs?)?$/);
        if (!p) error(n, 'Progression is a weight such as "2.5 kg".');
        else (exercise as TemplateExercise).progressionKg = toKg(Number(p[1]), p[2]?.startsWith("lb") ? "lb" : p[2] ? "kg" : units.weight);
        continue;
      }
      if (!exercise && section.kind === "workout" && (key === "duration" || key === "end")) {
        const w = section.item;
        if (key === "duration") {
          const s = parseDuration(value);
          if (s === null) error(n, 'Duration is a time such as "1h 5m" or "65m".');
          else w.end = new Date(w.start.getTime() + s * 1000);
        } else {
          const e = value.match(/^(\d{1,2}):(\d{2})$/);
          if (!e || Number(e[1]) > 23 || Number(e[2]) > 59) error(n, 'End is a time such as "08:20".');
          else {
            const minutes = (Number(e[1]) * 60 + Number(e[2]) - section.clock + 1440) % 1440;
            w.end = new Date(w.start.getTime() + minutes * 60_000);
          }
        }
        continue;
      }
      if (!exercise && section.kind === "template" && key === "folder") {
        section.item.folder = value.slice(0, 80) || null;
        continue;
      }
    }

    error(n, "1stPlate can't read this line.");
  }
  closeExercise();
  return doc;
}
