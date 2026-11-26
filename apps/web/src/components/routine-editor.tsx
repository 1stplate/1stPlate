"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { filterExercises, useExercises } from "@/lib/exercises";
import { capitalize, setTypeLabels, setTypeMarks, trackingTypeLabels } from "@/lib/labels";
import {
  distanceUnit,
  formatDistance,
  formatDuration,
  formatWeight,
  parseDuration,
  toKg,
  toMetres,
  type UnitSystem,
  weightUnit,
} from "@/lib/units";

export type RoutineDetail = InferResponseType<(typeof api.routines)[":id"]["$get"], 200>;
type Body = InferRequestType<(typeof api.routines)[":id"]["$put"]>["json"];
type SetType = keyof typeof setTypeLabels;
type TrackingType = keyof typeof trackingTypeLabels;

/** Form state: number fields stay as typed text until save. */
type DraftSet = {
  id: string;
  setType: SetType;
  reps: string;
  weight: string;
  duration: string;
  distance: string;
  /** No input for this yet; carried through so saving does not drop it. */
  targetRpe: number | null;
};

type DraftExercise = {
  id: string;
  exerciseId: string;
  name: string;
  trackingType: TrackingType;
  /** Performed as a superset with the exercise above. */
  linked: boolean;
  restSeconds: number | null;
  notes: string;
  sets: DraftSet[];
};

type Draft = { name: string; notes: string; exercises: DraftExercise[] };

const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300];

const emptySet = (): DraftSet => ({
  id: crypto.randomUUID(),
  setType: "working",
  reps: "",
  weight: "",
  duration: "",
  distance: "",
  targetRpe: null,
});

function toDraft(r: RoutineDetail | undefined, unit: UnitSystem): Draft {
  if (!r) return { name: "", notes: "", exercises: [] };
  return {
    name: r.name,
    notes: r.notes ?? "",
    exercises: r.exercises.map((e, i, all) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      trackingType: e.exercise.trackingType,
      linked: i > 0 && e.supersetGroup !== null && all[i - 1].supersetGroup === e.supersetGroup,
      restSeconds: e.restSeconds,
      notes: e.notes ?? "",
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        reps:
          s.targetRepsMin === null
            ? s.targetRepsMax === null ? "" : String(s.targetRepsMax)
            : s.targetRepsMax === null || s.targetRepsMax === s.targetRepsMin
              ? String(s.targetRepsMin)
              : `${s.targetRepsMin}-${s.targetRepsMax}`,
        weight: s.targetWeightKg === null ? "" : formatWeight(s.targetWeightKg, unit),
        duration: s.targetDurationS === null ? "" : formatDuration(s.targetDurationS),
        distance: s.targetDistanceM === null ? "" : formatDistance(s.targetDistanceM, unit),
        targetRpe: s.targetRpe,
      })),
    })),
  };
}

/** Request body from the form, or the first problem found. */
function toBody(d: Draft, unit: UnitSystem): { body: Body } | { error: string } {
  if (!d.name.trim()) return { error: "Give the routine a name." };
  const exercises: Body["exercises"] = [];
  let group = 0;
  for (const [i, e] of d.exercises.entries()) {
    const startsGroup = !e.linked && d.exercises[i + 1]?.linked;
    if (startsGroup) group += 1;
    const sets: NonNullable<Body["exercises"]>[number]["sets"] = [];
    for (const [n, s] of e.sets.entries()) {
      const where = `${e.name}, set ${n + 1}`;
      const reps = s.reps.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
      if (s.reps.trim() && !reps) return { error: `${where}: enter reps as 8 or 8-12.` };
      const min = reps ? Number(reps[1]) : null;
      const max = reps ? Number(reps[2] ?? reps[1]) : null;
      if (min !== null && max !== null && min > max) return { error: `${where}: reps range is backwards.` };
      const weight = s.weight.trim() ? Number(s.weight) : null;
      if (weight !== null && !(weight >= 0)) return { error: `${where}: weight must be a number.` };
      const duration = s.duration.trim() ? parseDuration(s.duration) : null;
      if (duration === undefined) return { error: `${where}: enter time as 90 or 1:30.` };
      const distance = s.distance.trim() ? Number(s.distance) : null;
      if (distance !== null && !(distance >= 0)) return { error: `${where}: distance must be a number.` };
      sets.push({
        id: s.id,
        setType: s.setType,
        targetRepsMin: min,
        targetRepsMax: max,
        targetWeightKg: weight === null ? null : toKg(weight, unit),
        targetRpe: s.targetRpe,
        targetDurationS: duration,
        targetDistanceM: distance === null ? null : toMetres(distance, unit),
      });
    }
    const inGroup = e.linked || startsGroup;
    exercises.push({
      id: e.id,
      exerciseId: e.exerciseId,
      supersetGroup: inGroup ? group : null,
      restSeconds: e.restSeconds,
      notes: e.notes.trim() || null,
      sets,
    });
  }
  return { body: { name: d.name.trim(), notes: d.notes.trim() || null, exercises } };
}

/**
 * `list` without the exercise at `index`. If that exercise started a superset,
 * the next one starts it instead; if it sat inside one, the rest stay together.
 */
function detach(list: DraftExercise[], index: number) {
  const removed = list[index];
  return list
    .filter((_, i) => i !== index)
    .map((e, i) => (i === 0 || (i === index && !removed.linked) ? { ...e, linked: false } : e));
}

function useUnitSystem() {
  const profile = useQuery({
    queryKey: ["profile"],
    queryFn: async () => (await ok(api.profile.$get())).json(),
  });
  return profile.data?.unitSystem;
}

/** Create a routine (no `routine`) or edit one. */
export function RoutineEditor({ routine }: { routine?: RoutineDetail }) {
  const unit = useUnitSystem();
  if (!unit) return <p className="text-sm text-zinc-500">Loading…</p>;
  return <EditorForm key={routine?.id ?? "new"} routine={routine} unit={unit} />;
}

function EditorForm({ routine, unit }: { routine?: RoutineDetail; unit: UnitSystem }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => toDraft(routine, unit));
  const [dirty, setDirty] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [picking, setPicking] = useState(!routine);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (change: (d: Draft) => Draft) => {
    setDraft(change);
    setDirty(true);
    setProblem(undefined);
  };
  const updateExercise = (id: string, change: (e: DraftExercise) => DraftExercise) =>
    update((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === id ? change(e) : e)) }));

  const save = useMutation({
    mutationFn: async (body: Body) =>
      routine
        ? (await ok(api.routines[":id"].$put({ param: { id: routine.id }, json: body }))).json()
        : (await ok(api.routines.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: (saved) => {
      setDirty(false);
      queryClient.setQueryData(["routines", saved.id], saved);
      void queryClient.invalidateQueries({ queryKey: ["routines"], exact: true });
      if (!routine) router.replace(`/routines/${saved.id}`);
    },
  });

  const remove = useMutation({
    mutationFn: () => ok(api.routines[":id"].$delete({ param: { id: routine!.id } })),
    onSuccess: () => {
      setDirty(false);
      queryClient.removeQueries({ queryKey: ["routines", routine!.id] });
      void queryClient.invalidateQueries({ queryKey: ["routines"], exact: true });
      router.push("/routines");
    },
  });

  function submit() {
    const result = toBody(draft, unit);
    if ("error" in result) return setProblem(result.error);
    save.mutate(result.body);
  }

  function move(index: number, by: -1 | 1) {
    update((d) => {
      const item = d.exercises[index];
      const exercises = detach(d.exercises, index);
      // A moved exercise leaves its superset and does not join one where it lands.
      exercises.splice(index + by, 0, { ...item, linked: false });
      const after = exercises[index + by + 1];
      if (after) exercises[index + by + 1] = { ...after, linked: false };
      return { ...d, exercises };
    });
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-3">
        <Field label="Name">
          <Input
            value={draft.name}
            maxLength={120}
            placeholder="Push day"
            autoFocus={!routine}
            onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
          />
        </Field>
        <Field label="Notes">
          <textarea
            value={draft.notes}
            maxLength={2000}
            rows={2}
            placeholder="Optional"
            onChange={(e) => update((d) => ({ ...d, notes: e.target.value }))}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-200"
          />
        </Field>
      </div>

      {draft.exercises.length === 0 && !picking && (
        <p className="text-sm text-zinc-500">No exercises yet.</p>
      )}

      <ol className="flex flex-col">
        {draft.exercises.map((e, i) => (
          <li key={e.id} className={e.linked ? "" : i > 0 ? "mt-3" : ""}>
            <ExerciseCard
              exercise={e}
              unit={unit}
              first={i === 0}
              last={i === draft.exercises.length - 1}
              inSuperset={e.linked || !!draft.exercises[i + 1]?.linked}
              onChange={(change) => updateExercise(e.id, change)}
              onMove={(by) => move(i, by)}
              onRemove={() => update((d) => ({ ...d, exercises: detach(d.exercises, i) }))}
            />
          </li>
        ))}
      </ol>

      {picking ? (
        <ExercisePicker
          onPick={(x) =>
            update((d) => ({
              ...d,
              exercises: [
                ...d.exercises,
                {
                  id: crypto.randomUUID(),
                  exerciseId: x.id,
                  name: x.name,
                  trackingType: x.trackingType,
                  linked: false,
                  restSeconds: null,
                  notes: "",
                  sets: [emptySet()],
                },
              ],
            }))
          }
          onDone={() => setPicking(false)}
        />
      ) : (
        <div>
          <Button type="button" variant="secondary" onClick={() => setPicking(true)}>
            Add exercises
          </Button>
        </div>
      )}

      <ErrorText>
        {problem ?? (save.isError && "Could not save the routine. Try again.")}
      </ErrorText>
      <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-zinc-200 bg-background px-4 py-3 dark:border-zinc-800">
        <Button type="submit" disabled={save.isPending || (!!routine && !dirty)}>
          {save.isPending ? "Saving…" : routine ? "Save changes" : "Create routine"}
        </Button>
        {routine && !dirty && save.isSuccess && <span className="text-sm text-zinc-500">Saved</span>}
        {routine && (
          <span className="ml-auto">
            {confirmingDelete ? (
              <>
                <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
                  Yes, delete
                </Button>
                <Button type="button" variant="secondary" onClick={() => setConfirmingDelete(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button type="button" variant="danger" onClick={() => setConfirmingDelete(true)}>
                Delete routine
              </Button>
            )}
          </span>
        )}
      </div>
      <ErrorText>{remove.isError && "Could not delete the routine. Try again."}</ErrorText>
    </form>
  );
}

const small =
  "rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-zinc-800";

function ExerciseCard({
  exercise: e,
  unit,
  first,
  last,
  inSuperset,
  onChange,
  onMove,
  onRemove,
}: {
  exercise: DraftExercise;
  unit: UnitSystem;
  first: boolean;
  last: boolean;
  inSuperset: boolean;
  onChange: (change: (e: DraftExercise) => DraftExercise) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const setSet = (id: string, patch: Partial<DraftSet>) =>
    onChange((x) => ({ ...x, sets: x.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const columns: { key: "reps" | "weight" | "duration" | "distance"; label: string; placeholder: string }[] =
    {
      weight_reps: [
        { key: "weight", label: weightUnit(unit), placeholder: "–" } as const,
        { key: "reps", label: "Reps", placeholder: "8-12" } as const,
      ],
      bodyweight_reps: [{ key: "reps", label: "Reps", placeholder: "8-12" } as const],
      duration: [{ key: "duration", label: "Time", placeholder: "1:00" } as const],
      distance_duration: [
        { key: "distance", label: distanceUnit(unit), placeholder: "–" } as const,
        { key: "duration", label: "Time", placeholder: "20:00" } as const,
      ],
    }[e.trackingType];

  const restOptions = e.restSeconds !== null && !REST_OPTIONS.includes(e.restSeconds)
    ? [...REST_OPTIONS, e.restSeconds].sort((a, b) => a - b)
    : REST_OPTIONS;

  let working = 0;

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        inSuperset
          ? "border-l-4 border-zinc-200 border-l-sky-500 dark:border-zinc-800 dark:border-l-sky-400"
          : "border-zinc-200 dark:border-zinc-800"
      } ${e.linked ? "rounded-t-none border-t-0" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">{e.name}</h3>
          {inSuperset && <p className="text-xs font-medium text-sky-600 dark:text-sky-400">Superset</p>}
        </div>
        <div className="flex shrink-0">
          <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${e.name} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${e.name} down`}>
            ↓
          </button>
          <button type="button" className={small} onClick={onRemove} aria-label={`Remove ${e.name}`}>
            Remove
          </button>
        </div>
      </div>

      <table className="w-full text-sm">
        <thead className="text-left text-xs text-zinc-500">
          <tr>
            <th className="w-10 pb-1 font-medium">Set</th>
            <th className="pb-1 font-medium">Type</th>
            {columns.map((c) => (
              <th key={c.key} className="pb-1 font-medium">
                {capitalize(c.label)}
              </th>
            ))}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {e.sets.map((s, n) => {
            const mark = setTypeMarks[s.setType] ?? String(++working);
            return (
              <tr key={s.id}>
                <td className="py-1 font-medium tabular-nums">{mark}</td>
                <td className="py-1 pr-2">
                  <Select
                    aria-label={`Set ${n + 1} type`}
                    value={s.setType}
                    className="px-2 py-1 text-sm"
                    onChange={(ev) => setSet(s.id, { setType: ev.target.value as SetType })}
                  >
                    {Object.entries(setTypeLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </td>
                {columns.map((c) => (
                  <td key={c.key} className="py-1 pr-2">
                    <Input
                      aria-label={`Set ${n + 1} ${c.label}`}
                      inputMode={c.key === "reps" || c.key === "duration" ? "numeric" : "decimal"}
                      placeholder={c.placeholder}
                      value={s[c.key]}
                      className="px-2 py-1 text-sm"
                      onChange={(ev) => setSet(s.id, { [c.key]: ev.target.value })}
                    />
                  </td>
                ))}
                <td className="py-1 text-right">
                  <button
                    type="button"
                    className={small}
                    aria-label={`Remove set ${n + 1}`}
                    onClick={() => onChange((x) => ({ ...x, sets: x.sets.filter((y) => y.id !== s.id) }))}
                  >
                    ×
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button
          type="button"
          className="font-medium text-zinc-700 hover:underline dark:text-zinc-300"
          onClick={() =>
            onChange((x) => {
              const prev = x.sets.at(-1);
              // A new set copies the last one, which is usually what comes next.
              const next = prev ? { ...prev, id: crypto.randomUUID() } : emptySet();
              return { ...x, sets: [...x.sets, next] };
            })
          }
        >
          + Add set
        </button>
        <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          Rest
          <Select
            className="w-auto px-2 py-1 text-sm"
            value={e.restSeconds ?? ""}
            onChange={(ev) =>
              onChange((x) => ({ ...x, restSeconds: ev.target.value ? Number(ev.target.value) : null }))
            }
          >
            <option value="">Default</option>
            {restOptions.map((s) => (
              <option key={s} value={s}>
                {formatDuration(s)}
              </option>
            ))}
          </Select>
        </label>
        {!first && (
          <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={e.linked}
              onChange={(ev) => onChange((x) => ({ ...x, linked: ev.target.checked }))}
            />
            Superset with above
          </label>
        )}
      </div>
    </div>
  );
}

function ExercisePicker({
  onPick,
  onDone,
}: {
  onPick: (e: { id: string; name: string; trackingType: TrackingType }) => void;
  onDone: () => void;
}) {
  const exercises = useExercises();
  const [search, setSearch] = useState("");
  const [added, setAdded] = useState(0);
  const matches = useMemo(
    () => filterExercises(exercises.data ?? [], search).slice(0, 30),
    [exercises.data, search],
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">Add exercises</h3>
        <Button type="button" variant="secondary" onClick={onDone}>
          Done{added > 0 && ` (${added} added)`}
        </Button>
      </div>
      <Input
        type="search"
        placeholder="Search exercises"
        aria-label="Search exercises"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {exercises.isPending && <p className="text-sm text-zinc-500">Loading exercises…</p>}
      <ErrorText>{exercises.isError && "Could not load exercises."}</ErrorText>
      {exercises.isSuccess && matches.length === 0 && (
        <p className="text-sm text-zinc-500">No exercises match.</p>
      )}
      <ul className="max-h-80 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
        {matches.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
              onClick={() => {
                onPick(x);
                setAdded((n) => n + 1);
              }}
            >
              <span>
                <span className="text-sm font-medium">{x.name}</span>
                <span className="block text-xs text-zinc-500">
                  {[x.primaryMuscle, x.equipment].filter(Boolean).map((s) => capitalize(s!)).join(" · ") ||
                    trackingTypeLabels[x.trackingType]}
                </span>
              </span>
              <span className="text-sm text-zinc-500">Add</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
