"use client";

import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType } from "hono/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionBar } from "@/components/action-bar";
import { ClosedNotes } from "@/components/closed-notes";
import { ExercisePicker } from "@/components/exercise-picker";
import { Icon } from "@/components/icons";
import { IntervalSetup, SupersetIntervals } from "@/components/interval-timer";
import { StickyNote } from "@/components/sticky-note";
import { Button, DURATION_LIST_ID, DurationSuggestions, ErrorText, Field, Input, Select, selectAll } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useFormDraft } from "@/lib/form-draft";
import { useDragSort } from "@/lib/drag-sort";
import { type IntervalPlan, planLabel } from "@/lib/intervals";
import { useUnitSystem } from "@/lib/profile";
import { capitalize, RPE_OPTIONS, SET_TYPE_ORDER, setTypeLabels, setTypeMarks, setTypeStyles, trackingTypeLabels } from "@/lib/labels";
import { TEMPLATES_PATH, type TemplateDetail, templatesKey, useTemplates } from "@/lib/templates";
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

type Body = InferRequestType<(typeof api.templates)[":id"]["$put"]>["json"];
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
  /** Interval timer for timed exercises, filled in when starting intervals in the workout. */
  intervals: IntervalPlan | null;
  /** Interval timer for the superset this one starts. */
  supersetIntervals: IntervalPlan | null;
  /** Auto increase in the user's weight unit, as text; "" = off. */
  progression: string;
  /** An older note that is not a sticky note yet; saving makes it one. */
  notes: string;
  sets: DraftSet[];
};

type Draft = {
  name: string;
  notes: string;
  folderId: string;
  exercises: DraftExercise[];
  /** Sticky notes changed here, by exercise id: an exercise has one, wherever it appears. */
  stickies: Record<string, string>;
};

const MAX_NOTE = 1000;

/** The sticky note to show for an exercise, given the `saved` one: older template notes are added to it if they fit. */
function stickyFor(d: Draft, exerciseId: string, saved: string) {
  const older = d.exercises.flatMap((e) => (e.exerciseId === exerciseId && e.notes.trim() ? [e.notes.trim()] : []));
  const joined = [...new Set([saved, ...older])].filter(Boolean).join("\n");
  const fits = joined.length <= MAX_NOTE;
  return { note: d.stickies[exerciseId] ?? (fits ? joined : saved), fits };
}

const timedType = (t: TrackingType) => t === "duration" || t === "distance_duration";

/** The set fields each tracking type shows, in column order. */
const SET_FIELDS: Record<TrackingType, ("reps" | "weight" | "duration" | "distance")[]> = {
  weight_reps: ["weight", "reps"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
/** Auto increase choices, in the user's weight unit. */
const PROGRESSION_OPTIONS: Record<"kg" | "lb", string[]> = { kg: ["1", "2.5", "5"], lb: ["2.5", "5", "10"] };

const emptySet = (): DraftSet => ({
  id: crypto.randomUUID(),
  setType: "working",
  reps: "",
  weight: "",
  duration: "",
  distance: "",
  targetRpe: null,
});

function toDraft(t: TemplateDetail | undefined, unit: UnitSystem, folderId: string): Draft {
  if (!t) return { name: "", notes: "", folderId, exercises: [], stickies: {} };
  return {
    name: t.name,
    notes: t.notes ?? "",
    folderId: t.folderId ?? "",
    stickies: {},
    exercises: t.exercises.map((e, i, all) => {
      const prev = all[i - 1];
      const linked = prev !== undefined && e.supersetGroup !== null && prev.supersetGroup === e.supersetGroup;
      return {
        id: e.id,
        exerciseId: e.exerciseId,
        name: e.exercise.name,
        trackingType: e.exercise.trackingType,
        linked,
        restSeconds: e.restSeconds,
        intervals: e.intervals,
        supersetIntervals: linked ? null : (t.supersets.find((s) => s.supersetGroup === e.supersetGroup)?.intervals ?? null),
        progression: e.progressionKg === null ? "" : formatWeight(e.progressionKg, unit),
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

/** Request body from the form, or the first problem found. `saved` holds the sticky notes as last saved. */
function toBody(d: Draft, unit: UnitSystem, saved: Record<string, string>): { body: Body } | { error: string } {
  if (!d.name.trim()) return { error: "Give the template a name." };
  const exercises: NonNullable<Body["exercises"]> = [];
  const supersets: NonNullable<Body["supersets"]> = [];
  let group = 0;
  for (const [i, e] of d.exercises.entries()) {
    const next = d.exercises[i + 1];
    const startsGroup = !e.linked && next?.linked === true;
    if (startsGroup) {
      group += 1;
      if (e.supersetIntervals) supersets.push({ supersetGroup: group, intervals: e.supersetIntervals });
    }
    const sets: NonNullable<NonNullable<Body["exercises"]>[number]["sets"]> = [];
    for (const [n, s] of e.sets.entries()) {
      const where = `${e.name}, set ${n + 1}`;
      const reps = s.reps.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
      if (s.reps.trim() && !reps) return { error: `${where}: enter reps as 8 or 8-12.` };
      const min = reps ? Number(reps[1]) : null;
      const max = reps ? Number(reps[2] ?? reps[1]) : null;
      if (min !== null && max !== null && min > max) return { error: `${where}: reps range is backwards.` };
      const weight = s.weight.trim() ? Number(s.weight) : null;
      // Bodyweight sets may carry weight added (+) or assistance (-).
      const lowest = e.trackingType === "bodyweight_reps" ? -500 : 0;
      if (weight !== null && !(weight >= lowest)) return { error: `${where}: weight must be a number.` };
      const duration = s.duration.trim() ? parseDuration(s.duration) : null;
      if (duration === undefined) return { error: `${where}: enter time as 90, 1:30 or 1.30.` };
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
    const sticky = stickyFor(d, e.exerciseId, saved[e.exerciseId] ?? "");
    const note = sticky.note.trim();
    exercises.push({
      id: e.id,
      exerciseId: e.exerciseId,
      supersetGroup: inGroup ? group : null,
      restSeconds: e.restSeconds,
      intervals: timedType(e.trackingType) ? e.intervals : null,
      progressionKg: e.progression && e.trackingType === "weight_reps" ? toKg(Number(e.progression), unit) : null,
      notes: sticky.fits ? null : e.notes.trim() || null,
      // Left out when unchanged, so a newer one saved elsewhere stays.
      ...(note !== (saved[e.exerciseId] ?? "") && { stickyNote: note || null }),
      sets,
    });
  }
  return {
    body: { name: d.name.trim(), notes: d.notes.trim() || null, folderId: d.folderId || null, exercises, supersets },
  };
}

/** How many exercises are in the superset that starts at `index`. */
function supersetSize(list: DraftExercise[], index: number) {
  const after = list.slice(index + 1).findIndex((e) => !e.linked);
  return after < 0 ? list.length - index : after + 1;
}

/**
 * `list` without the exercise at `index`. If that exercise started a superset,
 * the next one starts it instead and takes its timer; if it sat inside one, the rest stay together.
 */
function detach(list: DraftExercise[], index: number): DraftExercise[] {
  const removed = list[index];
  return list
    .filter((_, i) => i !== index)
    .map((e, i) => {
      if (i === index && e.linked && !removed.linked) return { ...e, linked: false, supersetIntervals: removed.supersetIntervals };
      return i === 0 ? { ...e, linked: false } : e;
    });
}

/**
 * `e` as a different exercise, keeping its sets, rest and superset. If
 * the new one is tracked differently, set values they don't share are cleared.
 */
function replaceExercise(e: DraftExercise, by: { id: string; name: string; trackingType: TrackingType }): DraftExercise {
  const next = { ...e, exerciseId: by.id, name: by.name, trackingType: by.trackingType };
  if (by.trackingType === e.trackingType) return next;
  const kept = SET_FIELDS[by.trackingType].filter((f) => SET_FIELDS[e.trackingType].includes(f));
  return {
    ...next,
    sets: e.sets.map((s) => ({
      ...s,
      reps: "",
      weight: "",
      duration: "",
      distance: "",
      ...Object.fromEntries(kept.map((f) => [f, s[f]])),
    })),
  };
}

/** Create a template (no `template`) or edit one. `folderId` is the folder a new one goes in. */
export function TemplateEditor({ template, folderId = "" }: { template?: TemplateDetail; folderId?: string }) {
  const unit = useUnitSystem();
  if (!unit) return <p className="text-sm text-muted">Loading…</p>;
  return <EditorForm key={template?.id ?? "new"} template={template} unit={unit} folderId={folderId} />;
}

function EditorForm({ template, unit: currentUnit, folderId }: { template?: TemplateDetail; unit: UnitSystem; folderId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const folders = useTemplates().data?.folders ?? [];
  const { draft, setDraft, dirty, setDirty, unit, sending, saved: stored } = useFormDraft((u) => toDraft(template, u, folderId), template, currentUnit);
  const [problem, setProblem] = useState<string>();
  const [picking, setPicking] = useState(!template);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const update = (change: (d: Draft) => Draft) => {
    setDraft(change);
    setDirty(true);
    setProblem(undefined);
    setConfirmingCancel(false);
  };
  /** Back to the template list. Unsaved changes are dropped (the page stays mounted in the background). */
  const cancel = () => {
    if (dirty && !confirmingCancel) return setConfirmingCancel(true);
    setDraft(toDraft(template, unit, folderId));
    setDirty(false);
    setConfirmingCancel(false);
    setPicking(!template);
    router.push("/fitness/workout");
  };
  // Exercises added here may already have a sticky note.
  const exerciseIds = [...new Set(draft.exercises.map((e) => e.exerciseId))];
  const known = new Map(template?.exercises.map((e) => [e.exerciseId, e.stickyNote ?? ""]));
  const added = exerciseIds.filter((id) => !known.has(id));
  const details = useQueries({
    queries: added.map((id) => ({
      queryKey: ["exercises", id],
      queryFn: async () => (await ok(api.exercises[":id"].$get({ param: { id } }))).json(),
    })),
  });
  const savedStickies: Record<string, string> = {
    ...Object.fromEntries(known),
    ...Object.fromEntries(added.map((id, i) => [id, details[i]?.data?.stickyNote ?? ""])),
  };
  const updateExercise = (id: string, change: (e: DraftExercise) => DraftExercise) =>
    update((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === id ? change(e) : e)) }));
  const refresh = () => void queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const save = useMutation({
    mutationFn: async (body: Body) =>
      template
        ? (await ok(api.templates[":id"].$put({ param: { id: template.id }, json: body }))).json()
        : (await ok(api.templates.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: (saved) => {
      stored();
      // Older notes are sticky notes now; drop the changes that were saved.
      const now = new Map(saved.exercises.map((e) => [e.exerciseId, e.stickyNote ?? ""]));
      const kept = new Map(saved.exercises.map((e) => [e.id, e.notes ?? ""]));
      setDraft((d) => ({
        ...d,
        exercises: d.exercises.map((e) => ({ ...e, notes: kept.get(e.id) ?? e.notes })),
        stickies: Object.fromEntries(Object.entries(d.stickies).filter(([id, note]) => now.get(id) !== note.trim())),
      }));
      for (const id of now.keys()) void queryClient.invalidateQueries({ queryKey: ["exercises", id], exact: true });
      queryClient.setQueryData([...templatesKey, saved.id], saved);
      refresh();
      // Routines show template names.
      void queryClient.invalidateQueries({ queryKey: ["routines"] });
      if (!template) {
        // The page stays mounted in the background, so clear the form for the next new template.
        setDraft(toDraft(undefined, unit, folderId));
        setDirty(false);
        setPicking(true);
        router.push("/fitness/workout");
      }
    },
  });

  const copy = useMutation({
    mutationFn: async () => (await ok(api.templates[":id"].copy.$post({ param: { id: template!.id } }))).json(),
    onSuccess: (copied) => {
      queryClient.setQueryData([...templatesKey, copied.id], copied);
      refresh();
      router.push(`${TEMPLATES_PATH}/${copied.id}`);
    },
  });

  const remove = useMutation({
    mutationFn: () => ok(api.templates[":id"].$delete({ param: { id: template!.id } })),
    onSuccess: () => {
      setDirty(false);
      queryClient.removeQueries({ queryKey: [...templatesKey, template!.id] });
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["routines"] });
      router.push("/fitness/workout");
    },
  });

  function submit() {
    const result = toBody(draft, unit, savedStickies);
    if ("error" in result) return setProblem(result.error);
    sending();
    save.mutate(result.body);
  }

  /** Move the exercise at `from` so it ends up at `to`. */
  function move(from: number, to: number) {
    update((d) => {
      const item = d.exercises[from];
      const exercises = detach(d.exercises, from);
      // A moved exercise leaves its superset and does not join one where it lands.
      exercises.splice(to, 0, { ...item, linked: false, supersetIntervals: null });
      const after = exercises[to + 1];
      if (after) exercises[to + 1] = { ...after, linked: false };
      return { ...d, exercises };
    });
  }
  const sort = useDragSort(move);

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
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
          <Field label="Name">
            <Input
              value={draft.name}
              maxLength={120}
              placeholder="Upper A"
              autoFocus={!template}
              onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
            />
          </Field>
          <Field label="Folder">
            <Select value={draft.folderId} onChange={(e) => update((d) => ({ ...d, folderId: e.target.value }))}>
              <option value="">My Templates</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <ClosedNotes filled={!!draft.notes}>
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
        </ClosedNotes>
      </div>

      {draft.exercises.length === 0 && !picking && <p className="text-sm text-muted">No exercises yet.</p>}

      <ol {...sort.list} className="flex flex-col">
        {draft.exercises.map((e, i) => (
          <li key={e.id} {...sort.item(i)} className={`${e.linked ? "" : i > 0 ? "mt-3" : ""} data-dragging:shadow-lg`}>
            {!sort.dragging && !e.linked && draft.exercises[i + 1]?.linked && (
              <div className="mb-2">
                <SupersetIntervals
                  exercises={supersetSize(draft.exercises, i)}
                  plan={e.supersetIntervals}
                  saving
                  onPlan={(plan) => updateExercise(e.id, (x) => ({ ...x, supersetIntervals: plan }))}
                  onRemove={() => updateExercise(e.id, (x) => ({ ...x, supersetIntervals: null }))}
                />
              </div>
            )}
            <ExerciseCard
              exercise={e}
              unit={unit}
              first={i === 0}
              last={i === draft.exercises.length - 1}
              canLink={i > 0}
              inSuperset={e.linked || draft.exercises[i + 1]?.linked === true}
              onChange={(change) => updateExercise(e.id, change)}
              sticky={stickyFor(draft, e.exerciseId, savedStickies[e.exerciseId] ?? "").note}
              onSticky={(note) => update((d) => ({ ...d, stickies: { ...d.stickies, [e.exerciseId]: note } }))}
              compact={sort.dragging}
              onMove={(by) => move(i, i + by)}
              handle={sort.handle(i)}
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
                  intervals: null,
                  supersetIntervals: null,
                  progression: "",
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

      <ErrorText>{problem ?? (save.isError && "Could not save the template. Try again.")}</ErrorText>
      {confirmingDelete && <p className="text-sm text-muted">Routines that include it will lose it.</p>}
      <ErrorText>
        {remove.isError && "Could not delete the template. Try again."}
        {copy.isError && "Could not duplicate the template. Try again."}
      </ErrorText>
      <ActionBar>
        <Button type="submit" disabled={save.isPending || (!!template && !dirty)}>
          {save.isPending ? "Saving…" : template ? (!dirty && save.isSuccess ? "Saved" : "Save") : "Create template"}
        </Button>
        <Button type="button" variant={confirmingCancel ? "danger" : "secondary"} onClick={cancel}>
          {confirmingCancel ? "Discard" : dirty ? "Cancel" : "Close"}
        </Button>
        {template && (
          <span className="ml-auto flex flex-wrap justify-end gap-2">
            {!confirmingDelete && (
              <Button
                type="button"
                variant="secondary"
                disabled={dirty || copy.isPending}
                title={dirty ? "Save changes first" : undefined}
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
                Delete
              </Button>
            )}
          </span>
        )}
      </ActionBar>
    </form>
  );
}

const small =
  "rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";
/** For actions that remove something. */
const smallDanger = "rounded-md px-2 py-1 text-sm text-danger hover:bg-danger-soft disabled:opacity-30";

function ExerciseCard({
  exercise: e,
  unit,
  first,
  last,
  canLink,
  inSuperset,
  onChange,
  onMove,
  handle,
  sticky,
  onSticky,
  compact,
  onRemove,
}: {
  exercise: DraftExercise;
  unit: UnitSystem;
  first: boolean;
  last: boolean;
  /** Not the first, so this one can join the one above in a superset. */
  canLink: boolean;
  inSuperset: boolean;
  onChange: (change: (e: DraftExercise) => DraftExercise) => void;
  onMove: (by: -1 | 1) => void;
  /** The user's sticky note on this exercise. */
  sticky: string;
  onSticky: (note: string) => void;
  /** Show only the name, while the list is being reordered. */
  compact: boolean;
  /** Props for the drag handle. */
  handle: ReturnType<ReturnType<typeof useDragSort>["handle"]>;
  onRemove: () => void;
}) {
  const [settingIntervals, setSettingIntervals] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const setSet = (id: string, patch: Partial<DraftSet>) =>
    onChange((x) => ({ ...x, sets: x.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  /** Change one field, and the same field on every later set of the same type. */
  const setValue = (id: string, patch: Partial<DraftSet>) =>
    onChange((x) => {
      const at = x.sets.findIndex((s) => s.id === id);
      const type = x.sets[at]?.setType;
      return {
        ...x,
        sets: x.sets.map((s, n) => (n === at || (n > at && s.setType === type) ? { ...s, ...patch } : s)),
      };
    });

  const progressionOptions = PROGRESSION_OPTIONS[weightUnit(unit)].includes(e.progression) || !e.progression
    ? PROGRESSION_OPTIONS[weightUnit(unit)]
    : [...PROGRESSION_OPTIONS[weightUnit(unit)], e.progression].sort((a, b) => Number(a) - Number(b));

  const columns = SET_FIELDS[e.trackingType].map(
    (key) =>
      ({
        weight: { key, label: weightUnit(unit), placeholder: "–" },
        reps: { key, label: "Reps", placeholder: "8-12" },
        distance: { key, label: distanceUnit(unit), placeholder: "–" },
        duration: { key, label: "Time", placeholder: e.trackingType === "duration" ? "1:00" : "20:00" },
      })[key],
  );

  const restOptions = e.restSeconds !== null && !REST_OPTIONS.includes(e.restSeconds)
    ? [...REST_OPTIONS, e.restSeconds].sort((a, b) => a - b)
    : REST_OPTIONS;

  // The set whose type and effort panel is open.
  const [options, setOptions] = useState<string | null>(null);
  const chip = (on: boolean) =>
    `min-w-9 rounded-md border px-2 py-1 text-sm tabular-nums ${on ? "border-accent bg-accent text-on-accent" : "border-line hover:bg-raised"}`;

  let working = 0;

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border bg-surface ${compact ? "px-4 py-2.5" : "p-4"} ${
        inSuperset
          ? "border-l-4 border-line border-l-accent"
          : "border-line"
      } ${e.linked ? "rounded-t-none border-t-0" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-1">
          <span
            {...handle}
            title="Drag to move"
            className="-ml-2 select-none rounded-md px-1.5 py-0.5 text-muted hover:bg-raised hover:text-foreground"
          >
            <Icon name="grip" size={18} />
          </span>
          <div>
            <h3 className="font-medium">{e.name}</h3>
            {inSuperset && <p className="text-xs font-medium text-accent">Superset</p>}
          </div>
        </div>
        <div className={compact ? "hidden" : "flex shrink-0"}>
          <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${e.name} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${e.name} down`}>
            ↓
          </button>
          <button
            type="button"
            className={small}
            onClick={() => setReplacing((r) => !r)}
            aria-expanded={replacing}
            aria-label={`Replace ${e.name}`}
          >
            Replace
          </button>
          <button type="button" className={smallDanger} onClick={onRemove} aria-label={`Remove ${e.name}`}>
            Remove
          </button>
        </div>
      </div>

      {/* Hidden rather than removed, so open panels keep what is typed in them. */}
      <div className={compact ? "hidden" : "contents"}>
        {replacing && (
          <ExercisePicker
            single
            onPick={(x) => {
              onChange((old) => replaceExercise(old, x));
              setReplacing(false);
              setSettingIntervals(false);
            }}
            onDone={() => setReplacing(false)}
          />
        )}

        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="w-12 pb-1 font-medium">Set</th>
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
              const style = setTypeStyles[s.setType];
              return [
                <tr key={s.id} className={style.row}>
                  <td className={`py-1 pr-2 pl-2 ${style.stripe}`}>
                    <button
                      type="button"
                      className={`flex w-8 flex-col items-center rounded-md py-1 leading-tight font-medium tabular-nums hover:bg-raised ${style.mark}`}
                      title={`${setTypeLabels[s.setType]}${s.targetRpe ? `, RPE ${s.targetRpe}` : ""}. Tap for type and effort.`}
                      aria-label={`Set ${n + 1}: ${setTypeLabels[s.setType]}. Change type and effort`}
                      aria-expanded={options === s.id}
                      onClick={() => setOptions((o) => (o === s.id ? null : s.id))}
                    >
                      {mark}
                      {s.targetRpe !== null && <span className="text-[10px] font-normal text-muted">@{s.targetRpe}</span>}
                    </button>
                  </td>
                  {columns.map((c) => (
                    <td key={c.key} className="py-1 pr-2">
                      <Input
                        aria-label={`Set ${n + 1} ${c.label}`}
                        inputMode={c.key === "reps" ? "numeric" : "decimal"}
                        list={c.key === "duration" ? DURATION_LIST_ID : undefined}
                        placeholder={c.placeholder}
                        value={s[c.key]}
                        className="px-2 py-1 text-sm"
                        onFocus={selectAll}
                        onChange={(ev) => setValue(s.id, { [c.key]: ev.target.value })}
                      />
                    </td>
                  ))}
                  <td className="py-1 text-right">
                    <button
                      type="button"
                      className={smallDanger}
                      aria-label={`Remove set ${n + 1}`}
                      onClick={() => onChange((x) => ({ ...x, sets: x.sets.filter((y) => y.id !== s.id) }))}
                    >
                      ×
                    </button>
                  </td>
                </tr>,
                options === s.id && (
                  <tr key={`${s.id}-options`}>
                    <td colSpan={columns.length + 2} className="pb-2">
                      <div className="flex flex-col gap-2 rounded-lg border border-line p-2">
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Set type">
                          {SET_TYPE_ORDER.map((t) => (
                            <button
                              key={t}
                              type="button"
                              aria-pressed={s.setType === t}
                              className={s.setType === t ? chip(true) : `${chip(false)} ${setTypeStyles[t].mark}`}
                              onClick={() => {
                                setSet(s.id, { setType: t });
                                setOptions(null);
                              }}
                            >
                              {setTypeLabels[t]}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Target effort (RPE)">
                          <span className="text-xs text-muted" title="Rate of perceived exertion: 10 is all-out">
                            RPE
                          </span>
                          {[...new Set([...RPE_OPTIONS, ...(s.targetRpe === null ? [] : [s.targetRpe])])]
                            .sort((a, b) => a - b)
                            .map((r) => (
                              <button
                                key={r}
                                type="button"
                                aria-pressed={s.targetRpe === r}
                                className={chip(s.targetRpe === r)}
                                onClick={() => setSet(s.id, { targetRpe: s.targetRpe === r ? null : r })}
                              >
                                {r}
                              </button>
                            ))}
                        </div>
                      </div>
                    </td>
                  </tr>
                ),
              ];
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
              className="w-auto! py-1! pl-2! text-sm"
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
          {e.trackingType === "weight_reps" && (
            <label
              className="flex items-center gap-2 text-muted"
              title="Starts from last time's weights, and adds this when every working set hit its reps"
            >
              Auto increase
              <Select
                className="w-auto! py-1! pl-2! text-sm"
                value={e.progression}
                onChange={(ev) => onChange((x) => ({ ...x, progression: ev.target.value }))}
              >
                <option value="">Off</option>
                {progressionOptions.map((p) => (
                  <option key={p} value={p}>
                    +{p} {weightUnit(unit)}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {timedType(e.trackingType) && !settingIntervals && (
            <span className="flex items-center gap-2 text-muted">
              <button type="button" className="hover:text-foreground" onClick={() => setSettingIntervals(true)}>
                {e.intervals
                  ? `Intervals ${planLabel(e.intervals)}`
                  : "Set intervals"}
              </button>
              {e.intervals && (
                <button type="button" aria-label="Remove intervals" className="text-danger" onClick={() => onChange((x) => ({ ...x, intervals: null }))}>
                  ×
                </button>
              )}
            </span>
          )}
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
        {settingIntervals && (
          <IntervalSetup
            exerciseId={e.exerciseId}
            initial={e.intervals}
            saving
            onCancel={() => setSettingIntervals(false)}
            onStart={(plan) => {
              setSettingIntervals(false);
              onChange((x) => ({ ...x, intervals: plan }));
            }}
          />
        )}
        <ClosedNotes filled={!!sticky} label="Sticky note">
          <StickyNote name={e.name} value={sticky} onChange={onSticky} />
        </ClosedNotes>
      </div>
    </div>
  );
}
