"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType } from "hono/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClosedNotes } from "@/components/closed-notes";
import { ExercisePicker } from "@/components/exercise-picker";
import { IntervalBar, type IntervalPlan, IntervalSetup, useIntervals } from "@/components/interval-timer";
import { Button, DURATION_LIST_ID, DurationSuggestions, ErrorText, Input, Select, selectAll, Textarea } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { carriesLoad } from "@/lib/energy";
import { RPE_OPTIONS, SET_TYPE_ORDER, setTypeLabels, setTypeMarks, setTypeStyles, trackingTypeLabels } from "@/lib/labels";
import { RECORD_LABELS, type RecordKind, recordsBroken } from "@/lib/records";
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
import { currentWorkoutKey, useNow, type WorkoutDetail } from "@/lib/workouts";

type Body = InferRequestType<(typeof api.workouts)[":id"]["$put"]>["json"];
type SetType = keyof typeof setTypeLabels;
type TrackingType = keyof typeof trackingTypeLabels;
type Previous = WorkoutDetail["previous"];
type Bests = WorkoutDetail["bests"];
type Field = "weight" | "reps" | "duration" | "distance";

/** Form state: number fields stay as typed text; they convert on each save. */
type DraftSet = {
  id: string;
  setType: SetType;
  weight: string;
  reps: string;
  duration: string;
  distance: string;
  /** Rate of perceived exertion, 1-10. */
  rpe: number | null;
  completedAt: string | null;
};

type DraftExercise = {
  id: string;
  exerciseId: string;
  name: string;
  trackingType: TrackingType;
  /** Logged with the weight carried, like rucking. */
  loaded: boolean;
  supersetGroup: number | null;
  restSeconds: number | null;
  /** Interval timer set in the template, filled in when starting intervals. */
  intervals: IntervalPlan | null;
  notes: string | null;
  sets: DraftSet[];
};

type Draft = { name: string; notes: string | null; exercises: DraftExercise[] };

/** Rest when the exercise has no rest time of its own. */
const DEFAULT_REST = 90;
const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
/** Steps offered under a weight or reps field while it is being edited. */
const STEPS: Record<"kg" | "lb" | "reps", number[]> = { kg: [-5, -2.5, 2.5, 5], lb: [-10, -5, 5, 10], reps: [-1, 1] };

const FIELDS: Record<TrackingType, Field[]> = {
  weight_reps: ["weight", "reps"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

/** The fields shown for an exercise: a carried load adds weight. */
const fieldsOf = (e: { trackingType: TrackingType; loaded: boolean }): Field[] =>
  e.loaded ? ["weight", ...FIELDS[e.trackingType]] : FIELDS[e.trackingType];

/** The fields a set needs before it can be ticked done. */
const REQUIRED: Record<TrackingType, Field[]> = {
  weight_reps: ["reps"],
  bodyweight_reps: ["reps"],
  duration: ["duration"],
  distance_duration: ["distance", "duration"],
};

const emptySet = (): DraftSet => ({
  id: crypto.randomUUID(),
  setType: "working",
  weight: "",
  reps: "",
  duration: "",
  distance: "",
  rpe: null,
  completedAt: null,
});

type Values = {
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
};

const fieldText = (v: Values, unit: UnitSystem): Record<Field, string> => ({
  weight: v.weightKg === null ? "" : formatWeight(v.weightKg, unit),
  reps: v.reps === null ? "" : String(v.reps),
  duration: v.durationS === null ? "" : formatDuration(v.durationS),
  distance: v.distanceM === null ? "" : formatDistance(v.distanceM, unit),
});

/** Parse one field; null when empty, undefined when it does not parse. */
function parseField(field: Field, text: string, unit: UnitSystem): number | null | undefined {
  const t = text.trim();
  if (!t) return null;
  if (field === "duration") return parseDuration(t);
  const n = Number(t);
  // Weight may be negative: assistance on a bodyweight set.
  if (!Number.isFinite(n) || (n < 0 && field !== "weight")) return undefined;
  if (field === "reps") return Number.isInteger(n) && n <= 1000 ? n : undefined;
  if (field === "weight") return n <= 99_999 && n >= -1000 ? toKg(n, unit) : undefined;
  return n <= 9999 ? toMetres(n, unit) : undefined;
}

function toDraft(w: WorkoutDetail, unit: UnitSystem): Draft {
  return {
    name: w.name,
    notes: w.notes,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      trackingType: e.exercise.trackingType,
      loaded: carriesLoad(e.exercise.sourceId),
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      intervals: e.intervals,
      notes: e.notes,
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        ...fieldText(s, unit),
        rpe: s.rpe,
        completedAt: s.completedAt,
      })),
    })),
  };
}

/** Request body from the form. Fields that do not parse are sent empty. */
function toBody(d: Draft, unit: UnitSystem): Body {
  const value = (f: Field, s: DraftSet) => parseField(f, s[f], unit) ?? null;
  return {
    name: d.name.trim() || "Workout",
    notes: d.notes?.trim() || null,
    exercises: d.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      supersetGroup: e.supersetGroup,
      restSeconds: e.restSeconds,
      intervals: e.intervals,
      notes: e.notes?.trim() || null,
      sets: e.sets.map((s) => ({
        id: s.id,
        setType: s.setType,
        weightKg: value("weight", s),
        reps: value("reps", s),
        durationS: value("duration", s),
        distanceM: value("distance", s),
        rpe: s.rpe,
        completedAt: s.completedAt,
      })),
    })),
  };
}

type SaveStatus = "saved" | "saving" | "error";

/**
 * Saves the latest body a moment after it changes, one request at a time,
 * retrying on failure. `flush` saves right away and resolves once the server
 * has everything.
 */
function useAutosave(send: (body: Body) => Promise<void>) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const latest = useRef<Body | null>(null);
  const sent = useRef<string>("");
  const queue = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retry = useRef<() => void>(undefined);

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    const run = queue.current.then(async () => {
      const body = latest.current;
      const json = JSON.stringify(body);
      if (!body || json === sent.current) return;
      setStatus("saving");
      try {
        await send(body);
        sent.current = json;
        setStatus(JSON.stringify(latest.current) === json ? "saved" : "saving");
      } catch (err) {
        setStatus("error");
        timer.current = setTimeout(() => retry.current?.(), 5000);
        throw err;
      }
    });
    queue.current = run.catch(() => {});
    return run;
  }, [send]);

  useEffect(() => {
    retry.current = () => void flush().catch(() => {});
  }, [flush]);

  const schedule = useCallback(
    (body: Body, initial = false) => {
      latest.current = body;
      if (initial) {
        sent.current = JSON.stringify(body);
        return;
      }
      setStatus((s) => (s === "error" ? s : "saving"));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush().catch(() => {}), 700);
    },
    [flush],
  );

  useEffect(() => () => clearTimeout(timer.current), []);
  return { status, schedule, flush };
}

/** Rest countdown, kept in localStorage so a reload does not lose it. */
function useRestTimer(workoutId: string) {
  const key = `1stplate.rest.${workoutId}`;
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      return saved && saved.endsAt > Date.now() ? saved : null;
    } catch {
      return null;
    }
  });
  const update = useCallback(
    (next: { endsAt: number; total: number } | null) => {
      setRest(next);
      try {
        if (next) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // Storage is a convenience; the timer still runs without it.
      }
    },
    [key],
  );
  const start = useCallback(
    (seconds: number) => update({ endsAt: Date.now() + seconds * 1000, total: seconds }),
    [update],
  );
  const adjust = useCallback(
    (by: number) => {
      if (!rest) return;
      // Adding time after the countdown ran out starts it again from now.
      const endsAt = Math.max(rest.endsAt, Date.now()) + by * 1000;
      update({ endsAt, total: Math.max(1, Math.ceil((endsAt - Date.now()) / 1000), rest.total) });
    },
    [rest, update],
  );
  const stop = useCallback(() => update(null), [update]);
  return { rest, start, adjust, stop };
}

/**
 * Log the workout in progress, or edit a finished one (`workout.endedAt` set):
 * the same screen without the timers and the finish step. A finished one
 * shows an editing banner whose Done button saves and calls `onDoneEditing`.
 */
export function WorkoutLogger({
  workout,
  unit,
  timeZone,
  onDoneEditing,
  aside,
}: {
  workout: WorkoutDetail;
  unit: UnitSystem;
  timeZone: string;
  onDoneEditing?: () => void;
  /** Shown under the minimized workout, such as the template library. */
  aside?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const finished = workout.endedAt !== null;
  const [draft, setDraft] = useState(() => toDraft(workout, unit));
  const [previous, setPrevious] = useState<Previous>(workout.previous);
  const [bests, setBests] = useState<Bests>(workout.bests);
  const [picking, setPicking] = useState(workout.exercises.length === 0);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [ending, setEnding] = useState<"finish" | "discard" | null>(null);
  const [minimized, setMinimized] = useState(false);
  const timer = useRestTimer(workout.id);
  const intervals = useIntervals(workout.id);
  const supersetTickAll = useProfile().data?.supersetTickAll ?? false;
  const { markLogged } = intervals;
  const [sticky, setSticky] = useState<Record<string, string>>(workout.stickyNotes ?? {});
  const stickyTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /** Saves a sticky note a moment after typing stops, retrying on failure. */
  function changeSticky(exerciseId: string, note: string) {
    setSticky((s) => ({ ...s, [exerciseId]: note }));
    const save = async () => {
      try {
        await ok(api.exercises[":id"].note.$put({ param: { id: exerciseId }, json: { note: note.trim() || null } }));
      } catch {
        stickyTimers.current.set(exerciseId, setTimeout(save, 5000));
      }
    };
    clearTimeout(stickyTimers.current.get(exerciseId));
    stickyTimers.current.set(exerciseId, setTimeout(save, 700));
  }

  const send = useCallback(
    async (body: Body) => {
      const saved = await (
        await ok(api.workouts[":id"].$put({ param: { id: workout.id }, json: body }))
      ).json();
      // The draft stays as typed; only what the server adds is taken from the reply.
      setPrevious(saved.previous);
      setBests(saved.bests);
      // Notes of newly added exercises; ones already here keep what is typed.
      setSticky((s) => ({ ...saved.stickyNotes, ...s }));
      queryClient.setQueryData(saved.endedAt ? ["workouts", saved.id] : currentWorkoutKey, saved);
      if (saved.endedAt) {
        void queryClient.invalidateQueries({ queryKey: ["workouts", "history"] });
        void queryClient.invalidateQueries({ queryKey: ["workouts", "recent"] });
        void queryClient.invalidateQueries({ queryKey: ["workouts", "burned"] });
      }
    },
    [workout.id, queryClient],
  );
  const autosave = useAutosave(send);
  const { schedule } = autosave;

  const first = useRef(true);
  useEffect(() => {
    schedule(toBody(draft, unit), first.current);
    first.current = false;
  }, [draft, unit, schedule]);

  useEffect(() => {
    if (autosave.status === "saved") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [autosave.status]);

  const update = (change: (d: Draft) => Draft) => setDraft(change);
  const updateExercise = (id: string, change: (e: DraftExercise) => DraftExercise) =>
    update((d) => ({ ...d, exercises: d.exercises.map((e) => (e.id === id ? change(e) : e)) }));

  /** The set with empty fields filled from last time's same set, or the fields that still don't parse. */
  function filledSet(e: DraftExercise, set: DraftSet): { set: DraftSet } | { problems: Field[] } {
    // Empty fields take last time's value for the same set, as shown beside it.
    const n = e.sets.findIndex((s) => s.id === set.id);
    const before = previous[e.exerciseId]?.sets[n];
    const filled = { ...set };
    if (before) {
      const text = fieldText(before, unit);
      for (const f of fieldsOf(e)) if (!filled[f].trim()) filled[f] = text[f];
    }
    const bad = fieldsOf(e).filter((f) => parseField(f, filled[f], unit) === undefined);
    const missing = REQUIRED[e.trackingType].filter((f) => !filled[f].trim());
    const problems = [...bad, ...(e.trackingType === "distance_duration" && missing.length < 2 ? [] : missing)];
    return problems.length > 0 ? { problems } : { set: filled };
  }

  function toggleDone(index: number, set: DraftSet) {
    const e = draft.exercises[index];
    if (set.completedAt) {
      updateExercise(e.id, (x) => ({
        ...x,
        sets: x.sets.map((s) => (s.id === set.id ? { ...s, completedAt: null } : s)),
      }));
      return;
    }
    const result = filledSet(e, set);
    if ("problems" in result) {
      setInvalid(new Set(result.problems.map((f) => `${set.id}:${f}`)));
      return;
    }
    setInvalid(new Set());
    // Sets ticked while editing a past workout are dated to its end.
    const at = workout.endedAt ?? new Date().toISOString();
    const ticks = new Map([[e.id, { ...result.set, completedAt: at }]]);
    // In a superset, the last exercise's set can tick the same set of the others.
    const next = draft.exercises[index + 1];
    const group = e.supersetGroup;
    const endsSuperset = group !== null && next?.supersetGroup !== group && draft.exercises[index - 1]?.supersetGroup === group;
    if (endsSuperset && supersetTickAll) {
      const n = e.sets.findIndex((s) => s.id === set.id);
      for (let i = index - 1; i >= 0 && draft.exercises[i].supersetGroup === group; i--) {
        const other = draft.exercises[i];
        const same = other.sets[n];
        if (!same || same.completedAt) continue;
        const filled = filledSet(other, same);
        // A set that can't be ticked as it stands is left for the person.
        if ("set" in filled) ticks.set(other.id, { ...filled.set, completedAt: at });
      }
    }
    update((d) => ({
      ...d,
      exercises: d.exercises.map((x) => {
        const tick = ticks.get(x.id);
        return tick ? { ...x, sets: x.sets.map((s) => (s.id === tick.id ? tick : s)) } : x;
      }),
    }));
    if (finished) return;
    // In a superset, rest comes after the last exercise of the round.
    const midSuperset = group !== null && next?.supersetGroup === group;
    if (!midSuperset && !intervals.intervals) timer.start(e.restSeconds ?? DEFAULT_REST);
  }

  function startIntervals(e: DraftExercise, plan: IntervalPlan) {
    timer.stop();
    intervals.start(e.id, e.name, plan);
  }

  /** Ticks a set for each finished work round: the next open sets first, then copies of the last. */
  const loggedTo = useRef<{ id: string; n: number } | null>(null);
  const logRounds = useCallback(
    (done: number) => {
      const iv = intervals.intervals;
      if (!iv) return;
      // Guards against the same rounds being logged twice before state catches up.
      const from = loggedTo.current?.id === iv.id ? Math.max(iv.logged, loggedTo.current.n) : iv.logged;
      if (done <= from) return;
      loggedTo.current = { id: iv.id, n: done };
      const count = done - from;
      markLogged(done);
      const at = new Date().toISOString();
      const duration = formatDuration(iv.work);
      setDraft((d) => ({
        ...d,
        exercises: d.exercises.map((x) => {
          if (x.id !== iv.rowId) return x;
          const sets = [...x.sets];
          for (let i = 0; i < count; i++) {
            const open = sets.findIndex((s) => !s.completedAt);
            if (open >= 0) sets[open] = { ...sets[open], duration, completedAt: at };
            else {
              const prev = sets.at(-1);
              sets.push({ ...(prev ?? emptySet()), id: crypto.randomUUID(), duration, rpe: null, completedAt: at });
            }
          }
          return { ...x, sets };
        }),
      }));
    },
    [intervals.intervals, markLogged],
  );

  const finish = useMutation({
    mutationFn: async () => {
      await autosave.flush();
      return (
        await ok(api.workouts[":id"].finish.$post({ param: { id: workout.id }, json: {} }))
      ).json();
    },
    onSuccess: () => {
      timer.stop();
      intervals.stop();
      queryClient.setQueryData(currentWorkoutKey, null);
      void queryClient.invalidateQueries({ queryKey: ["workouts"] });
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
    },
  });

  const discard = useMutation({
    mutationFn: () => ok(api.workouts[":id"].$delete({ param: { id: workout.id } })),
    onSuccess: () => {
      timer.stop();
      intervals.stop();
      if (finished) {
        queryClient.removeQueries({ queryKey: ["workouts", workout.id] });
        void queryClient.invalidateQueries({ queryKey: ["workouts"] });
        void queryClient.invalidateQueries({ queryKey: ["programs"] });
        router.push("/fitness/history");
      } else {
        queryClient.setQueryData(currentWorkoutKey, null);
      }
    },
  });

  const records = useMemo(() => {
    // An exercise can appear more than once; its records span every appearance.
    const byExercise = new Map<string, { tracking: TrackingType; sets: { id: string; values: Values & { setType: SetType } }[] }>();
    for (const e of draft.exercises) {
      const entry = byExercise.get(e.exerciseId) ?? { tracking: e.trackingType, sets: [] };
      for (const s of e.sets) {
        if (!s.completedAt) continue;
        const value = (f: Field) => parseField(f, s[f], unit) ?? null;
        entry.sets.push({
          id: s.id,
          values: { setType: s.setType, weightKg: value("weight"), reps: value("reps"), durationS: value("duration"), distanceM: value("distance") },
        });
      }
      byExercise.set(e.exerciseId, entry);
    }
    const all = new Map<string, RecordKind[]>();
    for (const [exerciseId, { tracking, sets }] of byExercise) {
      for (const [id, kinds] of recordsBroken(tracking, bests[exerciseId], sets)) all.set(id, kinds);
    }
    return all;
  }, [draft, bests, unit]);

  const [closing, setClosing] = useState(false);
  async function doneEditing() {
    setClosing(true);
    try {
      await autosave.flush();
      onDoneEditing?.();
    } catch {
      // The banner shows the failed save; stay here so nothing is lost.
    } finally {
      setClosing(false);
    }
  }
  const editingPast = finished && onDoneEditing !== undefined;

  const allSets = draft.exercises.flatMap((e) => e.sets);
  const done = allSets.filter((s) => s.completedAt).length;
  const undone = allSets.length - done;

  function move(index: number, by: -1 | 1) {
    update((d) => {
      const exercises = [...d.exercises];
      const [item] = exercises.splice(index, 1);
      // A moved exercise leaves its superset.
      exercises.splice(index + by, 0, { ...item, supersetGroup: null });
      return { ...d, exercises };
    });
  }

  const intervalRow = intervals.intervals && draft.exercises.some((e) => e.id === intervals.intervals!.rowId);
  const restBar = finished ? null : intervalRow ? (
    <IntervalBar
      intervals={intervals.intervals!}
      onRounds={logRounds}
      onPause={intervals.pause}
      onResume={intervals.resume}
      onSkip={intervals.skip}
      onStop={intervals.stop}
    />
  ) : (
    timer.rest && <RestBar rest={timer.rest} onAdjust={timer.adjust} onStop={timer.stop} />
  );

  const endPanel = ending && (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      {ending === "finish" ? (
        <>
          <p className="text-sm">
            {done === 0
              ? "No sets are ticked yet, so nothing would be saved. Discard the workout instead?"
              : undone > 0
                ? `Finish the workout? ${undone} ${undone === 1 ? "set that is" : "sets that are"} not ticked will be dropped.`
                : "Finish the workout?"}
          </p>
          <div className="flex flex-wrap gap-2">
            {done > 0 && (
              <Button type="button" disabled={finish.isPending} onClick={() => finish.mutate()}>
                {finish.isPending ? "Finishing…" : "Finish workout"}
              </Button>
            )}
            {done === 0 && (
              <Button type="button" variant="danger" disabled={discard.isPending} onClick={() => discard.mutate()}>
                Discard workout
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => setEnding(null)}>
              Keep going
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">
            {finished ? "Delete this workout from your history?" : "Discard this workout?"} Everything logged in it
            will be deleted.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="danger" disabled={discard.isPending} onClick={() => discard.mutate()}>
              {discard.isPending ? "Deleting…" : finished ? "Yes, delete" : "Yes, discard"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setEnding(null)}>
              Keep going
            </Button>
          </div>
        </>
      )}
      <ErrorText>
        {(finish.isError && "Could not finish the workout. Check your connection and try again.") ||
          (discard.isError && "Could not delete the workout. Try again.")}
      </ErrorText>
    </div>
  );

  if (minimized) {
    return (
      <div className="flex flex-col gap-6">
        {restBar}
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="flex items-center gap-3 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-left"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold">{draft.name || "Workout"}</span>
            <span className="text-sm text-muted">
              <Elapsed since={workout.startedAt} /> · {done} of {allSets.length} sets done
            </span>
          </span>
          <span className="text-sm font-semibold text-accent">Resume</span>
        </button>
        {aside}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-4 ${restBar ? "pb-28" : "pb-6"}`}>
      <DurationSuggestions />
      {editingPast && (
        // Opaque backing so content scrolling under the sticky bar stays hidden.
        <div className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 bg-background px-4 pt-2 pb-1 md:-mx-8 md:px-8">
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-accent bg-accent-soft px-4 py-3"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold">Editing a past workout</span>
              <span className="text-xs text-muted">
                Changes save automatically · <SaveIndicator status={autosave.status} />
              </span>
            </span>
            <Button type="button" onClick={doneEditing} disabled={closing}>
              {closing ? "Saving…" : "Done"}
            </Button>
          </div>
        </div>
      )}
      {restBar}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <Input
            aria-label="Workout name"
            value={draft.name}
            maxLength={120}
            onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
            className="border-transparent! bg-transparent! px-0 text-2xl font-semibold tracking-tight focus:border-transparent!"
          />
          {!finished && aside && (
            <Button type="button" variant="secondary" onClick={() => setMinimized(true)} title="Show templates">
              Minimize
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {finished ? (
            <span>
              {new Intl.DateTimeFormat(undefined, {
                timeZone,
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              }).format(new Date(workout.startedAt))}
              {" · "}
              {formatDuration(Math.round((Date.parse(workout.endedAt!) - Date.parse(workout.startedAt)) / 1000))}
            </span>
          ) : (
            <Elapsed since={workout.startedAt} />
          )}
          <span>{finished ? `${done} ${done === 1 ? "set" : "sets"}` : `${done} of ${allSets.length} sets done`}</span>
          {records.size > 0 && (
            <span className="font-medium text-accent">
              {records.size} {records.size === 1 ? "record" : "records"}
            </span>
          )}
          {!editingPast && <SaveIndicator status={autosave.status} />}
        </div>
      </div>

      <ClosedNotes filled={!!draft.notes} label="Add workout notes">
        <NoteField
          label="Workout notes"
          placeholder="Workout notes"
          value={draft.notes ?? ""}
          maxLength={2000}
          onChange={(notes) => update((d) => ({ ...d, notes }))}
        />
      </ClosedNotes>

      <ol className="flex flex-col gap-3">
        {draft.exercises.map((e, i) => (
          <li key={e.id}>
            <ExerciseCard
              exercise={e}
              unit={unit}
              previous={previous[e.exerciseId]?.sets ?? []}
              inSuperset={
                e.supersetGroup !== null &&
                (draft.exercises[i - 1]?.supersetGroup === e.supersetGroup ||
                  draft.exercises[i + 1]?.supersetGroup === e.supersetGroup)
              }
              first={i === 0}
              last={i === draft.exercises.length - 1}
              invalid={invalid}
              records={records}
              finished={finished}
              intervalsRunning={!!intervals.intervals}
              onIntervals={(plan) => startIntervals(e, plan)}
              sticky={sticky[e.exerciseId] ?? ""}
              onSticky={(note) => changeSticky(e.exerciseId, note)}
              onChange={(change) => updateExercise(e.id, change)}
              onToggle={(s) => toggleDone(i, s)}
              onMove={(by) => move(i, by)}
              onRemove={() => {
                if (intervals.intervals?.rowId === e.id) intervals.stop();
                update((d) => ({ ...d, exercises: d.exercises.filter((x) => x.id !== e.id) }));
              }}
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
                  loaded: carriesLoad(x.sourceId),
                  supersetGroup: null,
                  restSeconds: null,
                  intervals: null,
                  notes: null,
                  sets: [emptySet()],
                },
              ],
            }))
          }
          onDone={() => setPicking(false)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {!finished && (
            <Button type="button" onClick={() => setEnding("finish")} disabled={finish.isPending}>
              Finish workout
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => setPicking(true)}>
            Add exercises
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={discard.isPending}
            // Nothing logged yet: nothing to lose, so no need to ask.
            onClick={() => (!finished && done === 0 ? discard.mutate() : setEnding("discard"))}
          >
            {finished ? "Delete workout" : "Discard workout"}
          </Button>
        </div>
      )}
      {endPanel}
    </div>
  );
}

function Elapsed({ since }: { since: string }) {
  const now = useNow();
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  return <span className="tabular-nums">{formatDuration(seconds)}</span>;
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "error") {
    return <span className="text-danger">Not saved, retrying…</span>;
  }
  return <span>{status === "saving" ? "Saving…" : "Saved"}</span>;
}

const small =
  "rounded-md px-2 py-1 text-sm text-muted hover:bg-raised hover:text-foreground disabled:opacity-30";
/** For actions that remove something. */
const smallDanger = "rounded-md px-2 py-1 text-sm text-danger hover:bg-danger-soft disabled:opacity-30";

type PreviousSet = Previous[string]["sets"][number];

/** `text` moved by `by`, never below zero, with float noise rounded away. */
function stepped(text: string, fallback: string | undefined, by: number) {
  const n = Number(text.trim() || fallback || 0);
  const base = Number.isFinite(n) ? n : 0;
  return String(Math.max(0, Math.round((base + by) * 100) / 100));
}

function ExerciseCard({
  exercise: e,
  unit,
  previous,
  inSuperset,
  first,
  last,
  invalid,
  records,
  finished,
  intervalsRunning,
  onIntervals,
  sticky,
  onSticky,
  onChange,
  onToggle,
  onMove,
  onRemove,
}: {
  exercise: DraftExercise;
  unit: UnitSystem;
  previous: PreviousSet[];
  inSuperset: boolean;
  first: boolean;
  last: boolean;
  invalid: Set<string>;
  records: Map<string, RecordKind[]>;
  finished: boolean;
  intervalsRunning: boolean;
  onIntervals: (plan: IntervalPlan) => void;
  /** The user's note on this exercise, kept between workouts. */
  sticky: string;
  onSticky: (note: string) => void;
  onChange: (change: (e: DraftExercise) => DraftExercise) => void;
  onToggle: (s: DraftSet) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [options, setOptions] = useState<string | null>(null);
  // Notes start open when there are any; the button hides them again.
  const [showNotes, setShowNotes] = useState(() => !!e.notes || !!sticky);
  // With a sticky note, this workout's note stays out of the way until asked for.
  const [addingNote, setAddingNote] = useState(false);
  const hasNotes = !!e.notes?.trim() || !!sticky.trim();
  const showWorkoutNote = !sticky.trim() || !!e.notes || addingNote;
  const [active, setActive] = useState<{ id: string; field: Field } | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const timed = e.trackingType === "duration" || e.trackingType === "distance_duration";

  const setSet = (id: string, patch: Partial<DraftSet>) =>
    onChange((x) => ({ ...x, sets: x.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  /** Change one field, and the same field on every later set of the same type that is not done yet. */
  const setValue = (id: string, field: Field, value: string) =>
    onChange((x) => {
      const at = x.sets.findIndex((s) => s.id === id);
      const type = x.sets[at]?.setType;
      return {
        ...x,
        sets: x.sets.map((s, n) =>
          n === at || (n > at && !s.completedAt && s.setType === type) ? { ...s, [field]: value } : s,
        ),
      };
    });

  const labels: Record<Field, string> = {
    weight: e.loaded ? `Pack ${weightUnit(unit)}` : weightUnit(unit),
    reps: "Reps",
    duration: "Time",
    distance: distanceUnit(unit),
  };
  const fields = fieldsOf(e);
  const columns = fields.length + 4;

  const describe = (p: PreviousSet) => {
    const t = fieldText(p, unit);
    switch (e.trackingType) {
      case "weight_reps":
        return t.weight ? `${t.weight} ${labels.weight} × ${t.reps || "–"}` : `${t.reps || "–"} reps`;
      case "bodyweight_reps":
        // Weight added (+10) or assistance (-20), when there is any.
        return t.weight && Number(t.weight) !== 0
          ? `${Number(t.weight) > 0 ? "+" : ""}${t.weight} ${labels.weight} × ${t.reps || "–"}`
          : `${t.reps || "–"} reps`;
      case "duration":
        return t.duration || "–";
      case "distance_duration": {
        // Short parts that stack on a phone: "2.5 mi", "49:50", "30 lb".
        const parts = [
          t.distance && `${t.distance} ${labels.distance}`,
          t.duration,
          t.weight && Number(t.weight) !== 0 && `${t.weight} ${weightUnit(unit)}`,
        ].filter(Boolean) as string[];
        if (parts.length < 2) return parts[0] || "–";
        return parts.map((part, i) => (
          <span key={i} className="block whitespace-nowrap sm:inline">
            {i > 0 && <span className="hidden sm:inline"> · </span>}
            {part}
          </span>
        ));
      }
    }
  };

  const restOptions =
    e.restSeconds !== null && !REST_OPTIONS.includes(e.restSeconds)
      ? [...REST_OPTIONS, e.restSeconds].sort((a, b) => a - b)
      : REST_OPTIONS;

  const chip = (on: boolean) =>
    `min-w-9 rounded-md border px-2 py-1 text-sm tabular-nums ${on ? "border-accent bg-accent text-on-accent" : "border-line hover:bg-raised"}`;
  // Keeps the field focused while a step button is pressed.
  const keepFocus = (ev: ReactPointerEvent) => ev.preventDefault();

  let working = 0;

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        inSuperset
          ? "border-l-4 border-line border-l-accent"
          : "border-line"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium">
            <Link href={`/fitness/exercises/${e.exerciseId}`} className="hover:underline">
              {e.name}
            </Link>
          </h3>
          {inSuperset && <p className="text-xs font-medium text-accent">Superset</p>}
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            className={`${small} ${showNotes ? "text-foreground" : ""}`}
            aria-expanded={showNotes}
            title={showNotes ? "Hide notes" : "Show notes"}
            onClick={() => setShowNotes((o) => !o)}
          >
            Notes
            {hasNotes && !showNotes && <span aria-label="(has notes)" className="ml-1 inline-block size-1.5 rounded-full bg-amber-500 align-middle" />}
          </button>
          <button type="button" className={small} disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${e.name} up`}>
            ↑
          </button>
          <button type="button" className={small} disabled={last} onClick={() => onMove(1)} aria-label={`Move ${e.name} down`}>
            ↓
          </button>
          <button type="button" className={smallDanger} onClick={onRemove} aria-label={`Remove ${e.name}`}>
            Remove
          </button>
        </div>
      </div>

      {showNotes && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1 rounded-lg bg-amber-500/15 px-3 py-2">
            <span className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-amber-600">Sticky note</span>
              {sticky && (
                <button type="button" className="text-xs text-muted hover:text-foreground" onClick={() => onSticky("")}>
                  Clear
                </button>
              )}
            </span>
            <textarea
              aria-label={`Sticky note for ${e.name}`}
              value={sticky}
              maxLength={1000}
              rows={1}
              placeholder="Seat height, grip, cues…"
              onChange={(ev) => onSticky(ev.target.value)}
              className="field-sizing-content resize-none bg-transparent text-sm outline-none placeholder:text-muted"
            />
          </div>
          {showWorkoutNote ? (
            <NoteField
              label={`Notes for ${e.name} in this workout`}
              placeholder="Notes for this workout"
              value={e.notes ?? ""}
              maxLength={1000}
              autoFocus={addingNote && !e.notes}
              onChange={(notes) => onChange((x) => ({ ...x, notes }))}
            />
          ) : (
            <button type="button" className="self-start text-sm text-muted hover:text-foreground" onClick={() => setAddingNote(true)}>
              + Note for this workout
            </button>
          )}
        </div>
      )}

      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="w-10 pb-1 font-medium">Set</th>
            <th className="pr-2 pb-1 font-medium">Previous</th>
            {fields.map((f) => (
              <th key={f} className="w-20 pb-1 font-medium">
                {labels[f]}
              </th>
            ))}
            <th className="w-10 pb-1 text-center font-medium">Done</th>
            <th className="w-7" />
          </tr>
        </thead>
        <tbody>
          {e.sets.map((s, n) => {
            const mark = setTypeMarks[s.setType] ?? String(++working);
            const style = setTypeStyles[s.setType];
            const before = previous[n];
            const placeholder = before ? fieldText(before, unit) : undefined;
            const doneRow = !!s.completedAt;
            const steps =
              active?.id === s.id && (active.field === "weight" || active.field === "reps")
                ? active.field === "reps"
                  ? STEPS.reps
                  : STEPS[weightUnit(unit)]
                : null;
            return [
              <tr key={s.id} className={doneRow ? "bg-accent-soft" : style.row}>
                <td className={`py-1 pl-2 ${style.stripe}`}>
                  <button
                    type="button"
                    className={`flex w-8 flex-col items-center rounded-md py-1 leading-tight font-medium tabular-nums hover:bg-raised ${style.mark}`}
                    title={`${setTypeLabels[s.setType]}${s.rpe ? `, RPE ${s.rpe}` : ""}. Tap for type and effort.`}
                    aria-label={`Set ${n + 1}: ${setTypeLabels[s.setType]}. Change type and effort`}
                    aria-expanded={options === s.id}
                    onClick={() => setOptions((o) => (o === s.id ? null : s.id))}
                  >
                    {mark}
                    {s.rpe !== null && <span className="text-[10px] font-normal text-muted">@{s.rpe}</span>}
                  </button>
                </td>
                <td className="py-1 pr-2 text-muted">
                  {before ? describe(before) : "–"}
                  {records.has(s.id) && (
                    <span
                      className="ml-1.5 rounded bg-accent-soft px-1 py-0.5 font-mono text-[10px] font-semibold text-accent"
                      title={`New record: ${records.get(s.id)!.map((k) => RECORD_LABELS[k].toLowerCase()).join(", ")}`}
                    >
                      PR
                    </span>
                  )}
                </td>
                {fields.map((f) => {
                  const bad = invalid.has(`${s.id}:${f}`) || parseField(f, s[f], unit) === undefined;
                  return (
                    <td key={f} className="py-1 pr-2">
                      <Input
                        aria-label={`Set ${n + 1} ${labels[f]}`}
                        aria-invalid={bad || undefined}
                        inputMode={f === "reps" ? "numeric" : "decimal"}
                        list={f === "duration" ? DURATION_LIST_ID : undefined}
                        title={f === "duration" ? "Type 90, 1:30 or 1.30, or pick a time" : undefined}
                        placeholder={placeholder?.[f] || "–"}
                        value={s[f]}
                        enterKeyHint="done"
                        className={`px-2 py-1 text-sm tabular-nums ${bad ? "border-danger!" : ""}`}
                        onFocus={(ev) => {
                          selectAll(ev);
                          setActive({ id: s.id, field: f });
                        }}
                        onBlur={(ev) => {
                          if (!(ev.relatedTarget as HTMLElement | null)?.closest("[data-steps]")) setActive(null);
                        }}
                        onChange={(ev) => setValue(s.id, f, ev.target.value)}
                      />
                    </td>
                  );
                })}
                <td className="py-1 text-center">
                  <button
                    type="button"
                    aria-pressed={doneRow}
                    aria-label={`Set ${n + 1} done`}
                    onClick={() => onToggle(s)}
                    className={`h-8 w-8 rounded-md border text-base font-semibold ${
                      doneRow
                        ? "border-accent bg-accent text-on-accent"
                        : "border-line text-muted hover:bg-raised"
                    }`}
                  >
                    ✓
                  </button>
                </td>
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
              steps && active && (
                <tr key={`${s.id}-steps`}>
                  <td colSpan={columns} className="pb-2">
                    <div data-steps className="flex flex-wrap items-center justify-end gap-1.5">
                      {steps.map((by) => (
                        <button
                          key={by}
                          type="button"
                          className={chip(false)}
                          onPointerDown={keepFocus}
                          onClick={() => setValue(s.id, active.field, stepped(s[active.field], placeholder?.[active.field], by))}
                        >
                          {by > 0 ? "+" : "−"}
                          {Math.abs(by)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={chip(false)}
                        onPointerDown={keepFocus}
                        onClick={() => setValue(s.id, active.field, "")}
                      >
                        Clear
                      </button>
                    </div>
                  </td>
                </tr>
              ),
              options === s.id && (
                <tr key={`${s.id}-options`}>
                  <td colSpan={columns} className="pb-2">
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
                      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Effort (RPE)">
                        <span className="text-xs text-muted" title="Rate of perceived exertion: 10 is all-out">
                          RPE
                        </span>
                        {RPE_OPTIONS.map((r) => (
                          <button
                            key={r}
                            type="button"
                            aria-pressed={s.rpe === r}
                            className={chip(s.rpe === r)}
                            onClick={() => setSet(s.id, { rpe: s.rpe === r ? null : r })}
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
      {e.sets.some((s) => fields.some((f) => invalid.has(`${s.id}:${f}`) || parseField(f, s[f], unit) === undefined)) && (
        <p role="alert" className="text-sm text-danger">
          {fields.includes("duration")
            ? "Fill in the highlighted fields. Times can be 90, 1:30 or 1.30."
            : "Fill in the highlighted fields."}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button
          type="button"
          className="font-medium text-foreground hover:underline"
          onClick={() =>
            onChange((x) => {
              const prev = x.sets.at(-1);
              // A new set copies the last one's values, not whether it was done or how hard it felt.
              const next = prev ? { ...prev, id: crypto.randomUUID(), completedAt: null, rpe: null } : emptySet();
              return { ...x, sets: [...x.sets, next] };
            })
          }
        >
          + Add set
        </button>
        {!finished && (
        <label className="flex items-center gap-2 text-muted">
          Rest
          <Select
            className="w-auto px-2 py-1 text-sm"
            value={e.restSeconds ?? ""}
            onChange={(ev) =>
              onChange((x) => ({ ...x, restSeconds: ev.target.value ? Number(ev.target.value) : null }))
            }
          >
            <option value="">Default ({formatDuration(DEFAULT_REST)})</option>
            {restOptions.map((s) => (
              <option key={s} value={s}>
                {formatDuration(s)}
              </option>
            ))}
          </Select>
        </label>
        )}
        {!finished && timed && !settingUp && (
          <button
            type="button"
            className="text-muted hover:text-foreground disabled:opacity-30"
            disabled={intervalsRunning}
            title={intervalsRunning ? "An interval timer is already running" : undefined}
            onClick={() => setSettingUp(true)}
          >
            Intervals
          </button>
        )}
      </div>
      {settingUp && !finished && (
        <IntervalSetup
          exerciseId={e.exerciseId}
          initial={e.intervals}
          onCancel={() => setSettingUp(false)}
          onStart={(plan) => {
            setSettingUp(false);
            onIntervals(plan);
          }}
        />
      )}
    </div>
  );
}

/** A note that grows with its text, with a button to clear it. */
function NoteField({
  label,
  placeholder,
  value,
  maxLength,
  autoFocus,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  maxLength: number;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="relative">
      <Textarea
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        rows={1}
        autoFocus={autoFocus}
        onChange={(ev) => onChange(ev.target.value)}
        className={`field-sizing-content resize-none text-sm ${value ? "pr-14" : ""}`}
      />
      {value && (
        <button
          type="button"
          className="absolute top-1.5 right-1.5 rounded-md px-2 py-1 text-xs text-muted hover:bg-raised hover:text-foreground"
          onClick={() => onChange("")}
        >
          Clear
        </button>
      )}
    </div>
  );
}

function RestBar({
  rest,
  onAdjust,
  onStop,
}: {
  rest: { endsAt: number; total: number };
  onAdjust: (by: number) => void;
  onStop: () => void;
}) {
  const now = useNow(250);
  const left = Math.max(0, Math.ceil((rest.endsAt - now) / 1000));
  const over = left === 0;

  useEffect(() => {
    if (over) navigator.vibrate?.([200, 100, 200, 100, 400]);
  }, [over]);

  if (over) {
    return (
      <button
        type="button"
        role="alertdialog"
        aria-label="Rest over. Tap to close."
        onClick={onStop}
        className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-accent text-on-accent"
      >
        <span className="text-5xl font-semibold tracking-tight">Rest over</span>
        <span className="text-lg">Time for your next set</span>
        <span className="mt-6 text-sm opacity-80">Tap anywhere to close</span>
      </button>
    );
  }

  return (
    // Floats above the tab bar so it never moves the page when it appears.
    <div data-floating className="fixed inset-x-0 bottom-(--tabbar-h) z-30 px-4 pb-3 md:left-(--sidebar-w) md:px-8 md:pb-6">
      <div className="mx-auto max-w-5xl overflow-hidden rounded-xl border border-line bg-surface shadow-lg shadow-black/20">
        <div
          className="h-1 bg-accent transition-[width] duration-200"
          style={{ width: `${Math.min(100, (left / rest.total) * 100)}%` }}
        />
        <div className="flex items-center gap-2 px-4 py-2">
          <span className="text-sm text-muted">Rest</span>
          <span className="text-2xl font-semibold tabular-nums" role="timer" aria-live="off">
            {formatDuration(left)}
          </span>
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={() => onAdjust(-15)}>
              −15s
            </Button>
            <Button type="button" variant="secondary" onClick={() => onAdjust(15)}>
              +15s
            </Button>
            <Button type="button" onClick={onStop}>
              Skip
            </Button>
          </span>
        </div>
      </div>
    </div>
  );
}
