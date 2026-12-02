import { KG_PER_LB, METRES, round } from "./measure.ts";
import { FORMAT } from "./parse.ts";
import { formatClock, formatDuration, utcToLocal } from "./time.ts";
import type { Document, DistanceUnit, Exercise, Set, TargetSet, TemplateExercise, Tracking, WeightUnit } from "./types.ts";

const MARKS: Record<Set["type"], string> = { working: "", warmup: "W ", drop: "D ", failure: "F " };

type Units = { weight: WeightUnit; distance: DistanceUnit };

const weight = (kg: number, u: Units) => String(round(u.weight === "lb" ? kg / KG_PER_LB : kg, 2));
const distance = (m: number, u: Units) => `${round(m / METRES[u.distance], 2)} ${u.distance}`;
const signed = (kg: number, u: Units) => `${kg >= 0 ? "+" : "-"}${weight(Math.abs(kg), u)}`;

function measure(tracking: Tracking, s: Pick<Set, "weightKg" | "durationS" | "distanceM">, reps: string | null, u: Units) {
  if (tracking === "duration") return s.durationS === null ? null : formatClock(s.durationS);
  if (tracking === "distance_duration") {
    if (s.distanceM === null) return null;
    return s.durationS === null ? distance(s.distanceM, u) : `${distance(s.distanceM, u)} in ${formatClock(s.durationS)}`;
  }
  if (reps === null) return null;
  if (s.weightKg === null || (tracking === "weight_reps" && s.weightKg === 0)) return `${reps} reps`;
  return `${tracking === "bodyweight_reps" ? signed(s.weightKg, u) : weight(s.weightKg, u)} × ${reps}`;
}

function exerciseHead(e: Exercise | TemplateExercise, u: Units) {
  const out = [`## ${e.name}`];
  if (e.restS !== null) out.push(`Rest: ${formatDuration(e.restS)}`);
  if (e.superset) out.push(`Superset: ${e.superset}`);
  if ("progressionKg" in e && e.progressionKg !== null) out.push(`Progression: ${weight(e.progressionKg, u)} ${u.weight}`);
  for (const line of e.notes?.split("\n") ?? []) out.push(`> ${line}`);
  return out;
}

const rpe = (s: { rpe: number | null }) => (s.rpe === null ? "" : ` @${s.rpe}`);

/** Writes a document as fitness.md. Sets with nothing to write are left out. */
export function stringify(doc: Document, options: { timeZone?: string; weightUnit?: WeightUnit; distanceUnit?: DistanceUnit } = {}) {
  const timeZone = options.timeZone ?? "UTC";
  const u: Units = { weight: options.weightUnit ?? "kg", distance: options.distanceUnit ?? "km" };
  const out = ["---", `format: ${FORMAT}`];
  if (doc.source) out.push(`source: ${doc.source}`);
  out.push(`weight_unit: ${u.weight}`, `distance_unit: ${u.distance}`, `timezone: ${timeZone}`, "---");

  for (const t of doc.templates) {
    out.push("", `# Template: ${t.name}`);
    if (t.folder) out.push(`Folder: ${t.folder}`);
    for (const line of t.notes?.split("\n") ?? []) out.push(`> ${line}`);
    for (const e of t.exercises) {
      out.push("", ...exerciseHead(e, u));
      for (const s of e.sets as TargetSet[]) {
        const reps = s.repsMin === null ? null : s.repsMax !== null && s.repsMax !== s.repsMin ? `${s.repsMin}-${s.repsMax}` : String(s.repsMin);
        const text = measure(e.tracking, s, reps, u);
        if (text) out.push(`- ${MARKS[s.type]}${text}${rpe(s)}`);
      }
    }
  }

  for (const w of doc.workouts) {
    const { day, time } = utcToLocal(w.start, timeZone);
    out.push("", `# ${day} ${time} ${w.name}`);
    if (w.end) out.push(`Duration: ${formatDuration(Math.round((w.end.getTime() - w.start.getTime()) / 1000))}`);
    for (const line of w.notes?.split("\n") ?? []) out.push(`> ${line}`);
    for (const e of w.exercises) {
      out.push("", ...exerciseHead(e, u));
      for (const s of e.sets) {
        const text = measure(e.tracking, s, s.reps === null ? null : String(s.reps), u);
        if (text) out.push(`- ${s.done ? "" : "[ ] "}${MARKS[s.type]}${text}${rpe(s)}`);
      }
    }
  }

  if (doc.measurements.length) {
    out.push("", "# Measurements");
    for (const m of doc.measurements) {
      const { day, time } = utcToLocal(m.at, timeZone);
      out.push(
        m.metric === "body_mass"
          ? `- ${day} ${time} weight ${weight(m.value, u)} ${u.weight}`
          : `- ${day} ${time} body fat ${round(m.value * 100, 1)}%`,
      );
    }
  }
  return `${out.join("\n")}\n`;
}
