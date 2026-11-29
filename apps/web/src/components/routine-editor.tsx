"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ExercisePicker } from "@/components/exercise-picker";
import { Button, DURATION_LIST_ID, DurationSuggestions, ErrorText, Field, Input, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useUnitSystem } from "@/lib/profile";
import { capitalize, setTypeLabels, setTypeMarks, trackingTypeLabels } from "@/lib/labels";
import { routinesKey, scheduleKey } from "@/lib/routines";
import { DAY_LETTERS } from "@/lib/schedule";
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
  kind: "exercise";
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

type DraftTask = { kind: "task"; id: string; name: string; notes: string; linked: false };

type DraftItem = DraftExercise | DraftTask;

type Draft = {
  name: string;
  notes: string;
  items: DraftItem[];
  scheduled: boolean;
  days: number[];
  /** "07:00" */
  time: string;
};

/** Where routine pages live. */
export const ROUTINES_PATH = "/dashboard/routines";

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

const isExercise = (i: DraftItem | undefined): i is DraftExercise => i?.kind === "exercise";

function toDraft(r: RoutineDetail | undefined, unit: UnitSystem): Draft {
  if (!r) return { name: "", notes: "", items: [], scheduled: false, days: [0, 1, 2, 3, 4, 5, 6], time: "07:00" };
  return {
    name: r.name,
    notes: r.notes ?? "",
    scheduled: r.schedule !== null,
    days: r.schedule?.days ?? [0, 1, 2, 3, 4, 5, 6],
    time: r.schedule?.time ?? "07:00",
    items: r.items.map((e, i, all): DraftItem => {
      if (e.kind === "task") return { kind: "task", id: e.id, name: e.name, notes: e.notes ?? "", linked: false };
      const prev = all[i - 1];
      return {
      kind: "exercise",
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      trackingType: e.exercise.trackingType,
      linked: prev?.kind === "exercise" && e.supersetGroup !== null && prev.supersetGroup === e.supersetGroup,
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
      };
    }),
  };
}

/** Request body from the form, or the first problem found. */
function toBody(d: Draft, unit: UnitSystem): { body: Body } | { error: string } {
  if (!d.name.trim()) return { error: "Give the routine a name." };
  if (d.scheduled && d.days.length === 0) return { error: "Pick at least one day, or turn the schedule off." };
  if (d.scheduled && !d.time) return { error: "Pick a time for the schedule." };
  const items: NonNullable<Body["items"]> = [];
  let group = 0;
  for (const [i, e] of d.items.entries()) {
    if (e.kind === "task") {
      if (!e.name.trim()) return { error: `Task ${i + 1}: give it a name.` };
      items.push({ kind: "task", id: e.id, name: e.name.trim(), notes: e.notes.trim() || null });
      continue;
    }
    const next = d.items[i + 1];
    const startsGroup = !e.linked && isExercise(next) && next.linked;
    if (startsGroup) group += 1;
    const sets: NonNullable<Extract<NonNullable<Body["items"]>[number], { kind: "exercise" }>["sets"]> = [];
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
      if (duration === undefined) return { error: `${where}: enter time as 90, 1:30 or 1m 30s.` };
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
    items.push({
      kind: "exercise",
      id: e.id,
      exerciseId: e.exerciseId,
      supersetGroup: inGroup ? group : null,
      restSeconds: e.restSeconds,
      notes: e.notes.trim() || null,
      sets,
    });
  }
  return {
    body: {
      name: d.name.trim(),
      notes: d.notes.trim() || null,
      items,
      schedule: d.scheduled ? { days: d.days, time: d.time } : null,
    },
  };
}

/**
 * `list` without the exercise at `index`. If that exercise started a superset,
 * the next one starts it instead; if it sat inside one, the rest stay together.
 */
function detach(list: DraftItem[], index: number): DraftItem[] {
  const removed = list[index];
  return list
    .filter((_, i) => i !== index)
    .map((e, i) => (e.kind === "exercise" && (i === 0 || (i === index && !removed.linked)) ? { ...e, linked: false } : e));
}

/** Create a routine (no `routine`) or edit one. */
export function RoutineEditor({ routine }: { routine?: RoutineDetail }) {
  const unit = useUnitSystem();
  if (!unit) return <p className="text-sm text-muted">Loading…</p>;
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
  const updateItem = <T extends DraftItem>(id: string, change: (e: T) => T) =>
    update((d) => ({ ...d, items: d.items.map((e) => (e.id === id ? change(e as T) : e)) }));

  const save = useMutation({
    mutationFn: async (body: Body) =>
      routine
        ? (await ok(api.routines[":id"].$put({ param: { id: routine.id }, json: body }))).json()
        : (await ok(api.routines.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: (saved) => {
      setDirty(false);
      queryClient.setQueryData(["routines", saved.id], saved);
      void queryClient.invalidateQueries({ queryKey: routinesKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: scheduleKey });
      if (!routine) router.replace(`${ROUTINES_PATH}/${saved.id}`);
    },
  });

  const copy = useMutation({
    mutationFn: async () => (await ok(api.routines[":id"].copy.$post({ param: { id: routine!.id } }))).json(),
    onSuccess: (copied) => {
      queryClient.setQueryData(["routines", copied.id], copied);
      void queryClient.invalidateQueries({ queryKey: routinesKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: scheduleKey });
      router.push(`${ROUTINES_PATH}/${copied.id}`);
    },
  });

  const remove = useMutation({
    mutationFn: () => ok(api.routines[":id"].$delete({ param: { id: routine!.id } })),
    onSuccess: () => {
      setDirty(false);
      queryClient.removeQueries({ queryKey: ["routines", routine!.id] });
      void queryClient.invalidateQueries({ queryKey: routinesKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: scheduleKey });
      router.push(ROUTINES_PATH);
    },
  });

  function submit() {
    const result = toBody(draft, unit);
    if ("error" in result) return setProblem(result.error);
    save.mutate(result.body);
  }

  function move(index: number, by: -1 | 1) {
    update((d) => {
      const item = d.items[index];
      const items = detach(d.items, index);
      // A moved exercise leaves its superset and does not join one where it lands.
      items.splice(index + by, 0, { ...item, linked: false } as DraftItem);
      const after = items[index + by + 1];
      if (after) items[index + by + 1] = { ...after, linked: false } as DraftItem;
      return { ...d, items };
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
      <DurationSuggestions />
      <div className="flex flex-col gap-3">
        <Field label="Name">
          <Input
            value={draft.name}
            maxLength={120}
            placeholder="Morning routine"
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
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none focus:border-accent"
          />
        </Field>
      </div>

      <ScheduleFields draft={draft} update={update} />

      {draft.items.length === 0 && !picking && (
        <p className="text-sm text-muted">Nothing in it yet. Add tasks, exercises or both.</p>
      )}

      <ol className="flex flex-col">
        {draft.items.map((e, i) => (
          <li key={e.id} className={e.linked ? "" : i > 0 ? "mt-3" : ""}>
            {e.kind === "task" ? (
              <TaskCard
                task={e}
                first={i === 0}
                last={i === draft.items.length - 1}
                onChange={(change) => updateItem<DraftTask>(e.id, change)}
                onMove={(by) => move(i, by)}
                onRemove={() => update((d) => ({ ...d, items: detach(d.items, i) }))}
              />
            ) : (
              <ExerciseCard
                exercise={e}
                unit={unit}
                first={i === 0}
                last={i === draft.items.length - 1}
                canLink={isExercise(draft.items[i - 1])}
                inSuperset={e.linked || (isExercise(draft.items[i + 1]) && draft.items[i + 1].linked)}
                onChange={(change) => updateItem<DraftExercise>(e.id, change)}
                onMove={(by) => move(i, by)}
                onRemove={() => update((d) => ({ ...d, items: detach(d.items, i) }))}
              />
            )}
          </li>
        ))}
      </ol>

      {picking ? (
        <ExercisePicker
          onPick={(x) =>
            update((d) => ({
              ...d,
              items: [
                ...d.items,
                {
                  kind: "exercise",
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
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              update((d) => ({
                ...d,
                items: [...d.items, { kind: "task", id: crypto.randomUUID(), name: "", notes: "", linked: false }],
              }))
            }
          >
            Add task
          </Button>
          <Button type="button" variant="secondary" onClick={() => setPicking(true)}>
            Add exercises
          </Button>
        </div>
      )}

      <ErrorText>
        {problem ?? (save.isError && "Could not save the routine. Try again.")}
      </ErrorText>
      <div className="sticky bottom-(--tabbar-h) -mx-4 flex items-center gap-3 border-t border-line bg-background px-4 py-3 md:-mx-8 md:px-8">
        <Button type="submit" disabled={save.isPending || (!!routine && !dirty)}>
          {save.isPending ? "Saving…" : routine ? "Save changes" : "Create routine"}
        </Button>
        {routine && !dirty && save.isSuccess && <span className="text-sm text-muted">Saved</span>}
        {routine && (
          <span className="ml-auto flex flex-wrap justify-end gap-2">
            {!confirmingDelete && (
              <Button
                type="button"
                variant="secondary"
                disabled={dirty || copy.isPending}
                title={dirty ? "Save changes first" : "Make a copy, e.g. to schedule it at another time"}
                onClick={() => copy.mutate()}
              >
                Duplicate
              </Button>
            )}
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
      <ErrorText>
        {remove.isError && "Could not delete the routine. Try again."}
        {copy.isError && "Could not duplicate the routine. Try again."}
      </ErrorText>
    </form>
  );
}

const small =
  "rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";

function ExerciseCard({
  exercise: e,
  unit,
  first,
  last,
  canLink,
  inSuperset,
  onChange,
  onMove,
  onRemove,
}: {
  exercise: DraftExercise;
  unit: UnitSystem;
  first: boolean;
  last: boolean;
  /** The item above is an exercise, so this one can join it in a superset. */
  canLink: boolean;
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
          ? "border-l-4 border-line border-l-accent"
          : "border-line"
      } ${e.linked ? "rounded-t-none border-t-0" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">{e.name}</h3>
          {inSuperset && <p className="text-xs font-medium text-accent">Superset</p>}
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
        <thead className="text-left text-xs text-muted">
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
                      inputMode={c.key === "reps" ? "numeric" : c.key === "duration" ? "text" : "decimal"}
                      list={c.key === "duration" ? DURATION_LIST_ID : undefined}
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
          className="font-medium text-foreground hover:underline"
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
        <label className="flex items-center gap-2 text-muted">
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
        {canLink && (
          <label className="flex items-center gap-2 text-muted">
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

/** Days and a time, or off. */
function ScheduleFields({ draft, update }: { draft: Draft; update: (change: (d: Draft) => Draft) => void }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={draft.scheduled}
          onChange={(e) => update((d) => ({ ...d, scheduled: e.target.checked }))}
        />
        Schedule it
      </label>
      {draft.scheduled ? (
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-muted">Days</span>
            <div className="flex gap-1">
              {DAY_LETTERS.map((letter, day) => {
                const on = draft.days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][day]}
                    onClick={() =>
                      update((d) => ({
                        ...d,
                        days: on ? d.days.filter((x) => x !== day) : [...d.days, day].sort(),
                      }))
                    }
                    className={`size-9 rounded-lg border text-sm font-medium ${
                      on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"
                    }`}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm text-muted">Time</span>
            <Input
              type="time"
              required
              value={draft.time}
              className="w-auto"
              onChange={(e) => update((d) => ({ ...d, time: e.target.value }))}
            />
          </label>
        </div>
      ) : (
        <p className="text-sm text-muted">Scheduled routines show on your timeline at their time. Duplicate one to do it at another time too.</p>
      )}
    </fieldset>
  );
}

function TaskCard({
  task,
  first,
  last,
  onChange,
  onMove,
  onRemove,
}: {
  task: DraftTask;
  first: boolean;
  last: boolean;
  onChange: (change: (t: DraftTask) => DraftTask) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const label = task.name.trim() || "task";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line p-4">
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-4 shrink-0 rounded border border-muted" />
        <Input
          aria-label="Task"
          value={task.name}
          maxLength={200}
          placeholder="Drink a glass of water"
          autoFocus={!task.name}
          className="flex-1"
          onChange={(e) => onChange((t) => ({ ...t, name: e.target.value }))}
        />
        <div className="flex shrink-0">
          <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>
            ↓
          </button>
          <button type="button" className={small} onClick={onRemove} aria-label={`Remove ${label}`}>
            Remove
          </button>
        </div>
      </div>
      <Input
        aria-label="Task notes"
        value={task.notes}
        maxLength={1000}
        placeholder="Notes (optional), e.g. 10 minutes"
        className="text-sm"
        onChange={(e) => onChange((t) => ({ ...t, notes: e.target.value }))}
      />
    </div>
  );
}
