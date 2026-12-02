"use client";

import Link from "next/link";
import { setTypeLabels, setTypeMarks } from "@/lib/labels";
import { RECORD_LABELS, type RecordKind, recordsBroken, type SetValues } from "@/lib/records";
import { distanceUnit, formatDistance, formatDuration, formatWeight, type UnitSystem, weightUnit } from "@/lib/units";
import type { WorkoutDetail } from "@/lib/workouts";
import { Button } from "./ui";
import { workoutLength } from "./workout-list";

type Exercise = WorkoutDetail["exercises"][number];
type SetRow = Exercise["sets"][number];

/** "80 kg × 5", "12 reps", "1:30", "5 km in 25:00". */
function describeSet(tracking: Exercise["exercise"]["trackingType"], s: SetRow, unit: UnitSystem) {
  const reps = s.reps === null ? "–" : String(s.reps);
  switch (tracking) {
    case "weight_reps":
      return s.weightKg === null ? `${reps} reps` : `${formatWeight(s.weightKg, unit)} ${weightUnit(unit)} × ${reps}`;
    case "bodyweight_reps":
      // Weight added (+10 kg) or assistance (−20 kg), when there is any.
      return s.weightKg
        ? `${s.weightKg > 0 ? "+" : "−"}${formatWeight(Math.abs(s.weightKg), unit)} ${weightUnit(unit)} × ${reps}`
        : `${reps} reps`;
    case "duration":
      return s.durationS === null ? "–" : formatDuration(s.durationS);
    case "distance_duration":
      return (
        [
          s.distanceM !== null && `${formatDistance(s.distanceM, unit)} ${distanceUnit(unit)}`,
          s.durationS !== null && formatDuration(s.durationS),
        ]
          .filter(Boolean)
          .join(" in ") || "–"
      );
  }
}

/** Records this workout set, keyed by set id: the same badges the logger shows. */
function recordsIn(workout: WorkoutDetail) {
  const byExercise = new Map<string, { tracking: Exercise["exercise"]["trackingType"]; sets: { id: string; values: SetValues }[] }>();
  for (const e of workout.exercises) {
    const entry = byExercise.get(e.exerciseId) ?? { tracking: e.exercise.trackingType, sets: [] };
    for (const s of e.sets) {
      if (s.completedAt) entry.sets.push({ id: s.id, values: s });
    }
    byExercise.set(e.exerciseId, entry);
  }
  const all = new Map<string, RecordKind[]>();
  for (const [exerciseId, { tracking, sets }] of byExercise) {
    for (const [id, kinds] of recordsBroken(tracking, workout.bests[exerciseId], sets)) all.set(id, kinds);
  }
  return all;
}

/** A finished workout, read-only. Changing it starts from the Edit button. */
export function WorkoutSummary({
  workout,
  unit,
  timeZone,
  onEdit,
}: {
  workout: WorkoutDetail;
  unit: UnitSystem;
  timeZone: string;
  onEdit: () => void;
}) {
  const records = recordsIn(workout);
  const setCount = workout.exercises.reduce((n, e) => n + e.sets.length, 0);
  const when = new Intl.DateTimeFormat(undefined, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(workout.startedAt));

  return (
    <div className="flex flex-col gap-4 pb-12">
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{workout.name}</h1>
          <Button type="button" variant="secondary" onClick={onEdit} className="shrink-0">
            Edit workout
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span>
            {when}
            {workoutLength(workout) && ` · ${workoutLength(workout)}`}
          </span>
          <span>
            {setCount} {setCount === 1 ? "set" : "sets"}
          </span>
          {records.size > 0 && (
            <span className="font-medium text-accent">
              {records.size} {records.size === 1 ? "record" : "records"}
            </span>
          )}
        </div>
        {workout.notes && <p className="text-sm whitespace-pre-line">{workout.notes}</p>}
      </div>

      {workout.exercises.length === 0 && <p className="text-sm text-muted">No exercises were logged.</p>}

      <ol className="flex flex-col gap-3">
        {workout.exercises.map((e, i) => {
          const inSuperset =
            e.supersetGroup !== null &&
            (workout.exercises[i - 1]?.supersetGroup === e.supersetGroup ||
              workout.exercises[i + 1]?.supersetGroup === e.supersetGroup);
          let working = 0;
          return (
            <li
              key={e.id}
              className={`flex flex-col gap-2 rounded-xl border bg-surface p-4 ${
                inSuperset ? "border-l-4 border-line border-l-accent" : "border-line"
              }`}
            >
              <div>
                <h2 className="font-medium">
                  <Link href={`/fitness/exercises/${e.exerciseId}`} className="hover:underline">
                    {e.exercise.name}
                  </Link>
                </h2>
                {inSuperset && <p className="text-xs font-medium text-accent">Superset</p>}
              </div>
              {e.notes && <p className="text-sm whitespace-pre-line text-muted">{e.notes}</p>}
              <ol className="flex flex-col">
                {e.sets.map((s) => {
                  const mark = setTypeMarks[s.setType] ?? String(++working);
                  const kinds = records.get(s.id) ?? [];
                  return (
                    <li key={s.id} className="flex min-h-9 items-center gap-3 border-t border-line text-sm first:border-t-0">
                      <span
                        className="w-6 font-mono text-xs text-muted tabular-nums"
                        title={setTypeLabels[s.setType]}
                      >
                        {mark}
                      </span>
                      <span className="flex-1 font-mono tabular-nums">{describeSet(e.exercise.trackingType, s, unit)}</span>
                      {kinds.length > 0 && (
                        <span
                          className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent"
                          title={`New record: ${kinds.map((k) => RECORD_LABELS[k].toLowerCase()).join(", ")}`}
                        >
                          PR
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
