"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, DURATION_LIST_ID, Input } from "@/components/ui";
import { type IntervalPlan, type IntervalRow, type Intervals, intervalState, MAX_SETS, planLabel, planLength, stepAt } from "@/lib/intervals";
import { formatDuration, parseDuration } from "@/lib/units";
import { useNow } from "@/lib/workouts";
import { useWakeLock } from "@/lib/wake-lock";

let audio: AudioContext | null = null;
/** Call from a tap: browsers only allow sound after one. */
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // No sound; the timer still runs.
  }
}
function beep(long: boolean) {
  if (!audio || audio.state !== "running") return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = long ? 1046 : 784;
  gain.gain.value = 0.15;
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + (long ? 0.45 : 0.12));
}

/** The running interval timer for a workout, kept in localStorage. */
export function useIntervals(workoutId: string) {
  const key = `1stplate.intervals.${workoutId}`;
  const [iv, setIv] = useState<Intervals | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      // One started before supersets had timers names its only exercise directly.
      return saved && !saved.rows ? { ...saved, rows: [{ id: saved.rowId, name: saved.name }] } : saved;
    } catch {
      return null;
    }
  });
  const update = useCallback(
    (change: (x: Intervals | null) => Intervals | null) =>
      setIv((x) => {
        const next = change(x);
        try {
          if (next) localStorage.setItem(key, JSON.stringify(next));
          else localStorage.removeItem(key);
        } catch {
          // Storage is a convenience; the timer still runs without it.
        }
        return next;
      }),
    [key],
  );

  const start = useCallback(
    (rows: IntervalRow[], plan: IntervalPlan) => {
      unlockAudio();
      update(() => ({ ...plan, id: crypto.randomUUID(), rows, startedAt: Date.now(), pausedAt: null, pausedMs: 0, logged: 0 }));
    },
    [update],
  );
  const pause = useCallback(() => update((x) => x && !x.pausedAt ? { ...x, pausedAt: Date.now() } : x), [update]);
  const resume = useCallback(() => {
    unlockAudio();
    update((x) => (x?.pausedAt ? { ...x, pausedMs: x.pausedMs + Date.now() - x.pausedAt, pausedAt: null } : x));
  }, [update]);
  /** Ends the current phase now. */
  const skip = useCallback(
    () =>
      update((x) => {
        if (!x) return x;
        const s = intervalState(x, Date.now());
        return { ...x, startedAt: x.startedAt - s.left * 1000 };
      }),
    [update],
  );
  const markLogged = useCallback((logged: number) => update((x) => (x ? { ...x, logged } : x)), [update]);
  const stop = useCallback(() => update(() => null), [update]);

  return { intervals: iv, start, pause, resume, skip, markLogged, stop };
}

/**
 * The running timer, floating above the tab bar. Calls `onRounds` with the
 * number of work intervals done each time one finishes.
 */
export function IntervalBar({
  intervals: iv,
  targetOf,
  onRounds,
  onPause,
  onResume,
  onSkip,
  onStop,
}: {
  intervals: Intervals;
  /** What to do in a round of a superset's exercise, like "10 reps". */
  targetOf: (row: IntervalRow, round: number) => string;
  onRounds: (done: number) => void;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onStop: () => void;
}) {
  const now = useNow(200);
  const s = intervalState(iv, now);
  const left = Math.ceil(s.left);
  const paused = iv.pausedAt !== null;

  useEffect(() => {
    if (s.workDone > iv.logged) onRounds(s.workDone);
  }, [s.workDone, iv.logged, onRounds]);

  // Short beeps for the last three seconds, a long one as each phase starts.
  const last = useRef({ phase: s.phase, step: s.step, left });
  useEffect(() => {
    const was = last.current;
    last.current = { phase: s.phase, step: s.step, left };
    if (paused) return;
    if (was.phase !== s.phase || was.step !== s.step) {
      beep(true);
      navigator.vibrate?.(s.phase === "done" ? [200, 100, 200, 100, 400] : 300);
    } else if (left !== was.left && left <= 3 && left > 0) {
      beep(false);
    }
  }, [s.phase, s.step, left, paused]);

  useWakeLock(!paused && s.phase !== "done");

  const superset = iv.rows.length > 1;
  if (s.phase === "done") {
    return (
      <button
        type="button"
        role="alertdialog"
        aria-label="Intervals done. Tap to close."
        onClick={onStop}
        className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-accent text-on-accent"
      >
        <span className="text-5xl font-semibold tracking-tight">Intervals done</span>
        <span className="text-lg">
          {iv.rounds} {iv.rounds === 1 ? "round" : "rounds"} of {superset ? `${iv.rows.length} exercises` : iv.rows[0].name} logged
        </span>
        <span className="mt-6 text-sm opacity-80">Tap anywhere to close</span>
      </button>
    );
  }

  const label = { ready: "Get ready", work: "Work", rest: "Rest" }[s.phase];
  const working = s.phase === "work";
  const { row, round } = stepAt(iv, s.step);
  const describe = (step: number) => {
    const at = stepAt(iv, step);
    return [at.row.name, targetOf(at.row, at.round)].filter(Boolean).join(" · ");
  };
  // In a superset, the exercise is the headline while working, and the next one is always named.
  const next = s.phase === "ready" ? 0 : s.step + 1;
  const title = paused ? "Paused" : superset && working ? describe(s.step) : label;
  const detail = !superset
    ? `${row.name} · Round ${round + 1} of ${iv.rounds}`
    : [
        paused && working && describe(s.step),
        `Round ${round + 1} of ${iv.rounds}`,
        next < iv.rounds * iv.rows.length && `Next: ${working ? stepAt(iv, next).row.name : describe(next)}`,
      ]
        .filter(Boolean)
        .join(" · ");
  return (
    <div data-floating className="fixed inset-x-0 bottom-(--tabbar-h) z-30 px-4 pb-3 md:left-(--sidebar-w) md:px-8 md:pb-6">
      <div
        className={`mx-auto max-w-5xl overflow-hidden rounded-xl border shadow-lg shadow-black/20 ${
          working ? "border-accent bg-accent text-on-accent" : "border-line bg-surface"
        }`}
      >
        <div
          className={`h-1 transition-[width] duration-200 ${working ? "bg-on-accent/60" : "bg-accent"}`}
          style={{ width: `${Math.min(100, (s.left / Math.max(1, s.length)) * 100)}%` }}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-semibold">{title}</span>
            <span className={`text-xs ${working ? "opacity-80" : "text-muted"}`}>
              {detail}
            </span>
          </span>
          <span className="text-3xl font-semibold tabular-nums" role="timer" aria-live="off">
            {formatDuration(left)}
          </span>
          <span className="ml-auto flex gap-2">
            {paused ? (
              <Button type="button" variant="secondary" onClick={onResume}>
                Resume
              </Button>
            ) : (
              <Button type="button" variant="secondary" onClick={onPause}>
                Pause
              </Button>
            )}
            {!working && (
              <Button type="button" variant="secondary" onClick={onSkip}>
                Skip
              </Button>
            )}
            <Button type="button" variant={working ? "secondary" : "primary"} onClick={onStop}>
              Stop
            </Button>
          </span>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_PLAN: IntervalPlan = { work: 30, rest: 30, rounds: 8 };
/** Every minute on the minute. */
const DEFAULT_SUPERSET_PLAN: IntervalPlan = { work: 60, rest: 0, rounds: 5 };
const planKey = (id: string) => `1stplate.intervals.plan.${id}`;

/**
 * Work, rest and rounds for an exercise, or a superset of `exercises`: the template's plan when it has one,
 * else the last ones used with it. In a template (`saving`) the button saves the plan instead.
 */
export function IntervalSetup({
  exerciseId = "superset",
  exercises = 1,
  initial,
  saving = false,
  onStart,
  onCancel,
}: {
  /** Left out for a superset. */
  exerciseId?: string;
  exercises?: number;
  initial?: IntervalPlan | null;
  saving?: boolean;
  onStart: (plan: IntervalPlan) => void;
  onCancel: () => void;
}) {
  const superset = exercises > 1;
  const maxRounds = superset ? MAX_SETS : 100;
  const [text, setText] = useState(() => {
    const fallback = superset ? DEFAULT_SUPERSET_PLAN : DEFAULT_PLAN;
    let plan = initial ?? fallback;
    if (!initial) {
      try {
        plan = { ...fallback, ...JSON.parse(localStorage.getItem(planKey(exerciseId)) ?? "{}") };
      } catch {
        // Start from the defaults.
      }
    }
    return { work: formatDuration(plan.work), rest: formatDuration(plan.rest), rounds: String(plan.rounds) };
  });
  const work = parseDuration(text.work.trim());
  const rest = text.rest.trim() ? parseDuration(text.rest.trim()) : 0;
  const rounds = Number(text.rounds);
  const ok = {
    work: work !== undefined && work !== null && work > 0 && work <= 3600,
    rest: rest !== undefined && rest !== null && rest <= 3600,
    rounds: Number.isInteger(rounds) && rounds >= 1 && rounds <= maxRounds,
  };
  const valid = ok.work && ok.rest && ok.rounds;
  const total = valid ? planLength({ work: work!, rest: rest!, rounds }, exercises) : null;

  function start() {
    if (!valid) return;
    const plan = { work: work!, rest: rest!, rounds };
    try {
      if (!saving) localStorage.setItem(planKey(exerciseId), JSON.stringify(plan));
    } catch {
      // Not remembered next time; nothing else lost.
    }
    onStart(plan);
  }

  const field = (k: "work" | "rest" | "rounds", label: string) => (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <Input
        value={text[k]}
        inputMode={k === "rounds" ? "numeric" : "decimal"}
        list={k === "rounds" ? undefined : DURATION_LIST_ID}
        title={k === "rounds" ? undefined : "Type 30, 1:30 or 1.30, or pick a time"}
        aria-invalid={!ok[k] || undefined}
        className={`w-24 px-2 py-1 text-sm tabular-nums ${ok[k] ? "" : "border-danger!"}`}
        onChange={(ev) => setText((t) => ({ ...t, [k]: ev.target.value }))}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-end gap-3">
        {field("work", "Work")}
        {field("rest", "Rest")}
        {field("rounds", "Rounds")}
        {total !== null && <span className="pb-1.5 text-sm text-muted">Total {formatDuration(total)}</span>}
      </div>
      {superset && <p className="text-xs text-muted">Each round does every exercise in turn. For every minute on the minute: work 1:00, rest 0.</p>}
      <p className="text-xs text-muted">{saving ? "Filled in when you start intervals in the workout." : "Each work round is logged as a set."}</p>
      <div className="flex gap-2">
        <Button type="button" disabled={!valid} onClick={start}>
          {saving ? "Set intervals" : "Start intervals"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** The interval timer of a superset of `exercises`, shown above its first one. In a template (`saving`) it sets the plan. */
export function SupersetIntervals({
  exercises,
  plan,
  saving = false,
  disabled = false,
  onPlan,
  onRemove,
}: {
  exercises: number;
  plan: IntervalPlan | null;
  saving?: boolean;
  /** Another interval timer is running. */
  disabled?: boolean;
  onPlan: (plan: IntervalPlan) => void;
  onRemove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (open && !disabled) {
    return (
      <IntervalSetup
        exercises={exercises}
        initial={plan}
        saving={saving}
        onCancel={() => setOpen(false)}
        onStart={(p) => {
          setOpen(false);
          onPlan(p);
        }}
      />
    );
  }
  return (
    <span className="flex items-center gap-2 text-sm text-muted">
      <button
        type="button"
        className="hover:text-foreground disabled:opacity-30"
        disabled={disabled}
        title={disabled ? "An interval timer is already running" : undefined}
        onClick={() => setOpen(true)}
      >
        {plan ? `Superset intervals ${planLabel(plan)}` : saving ? "Set superset intervals" : "Superset intervals"}
      </button>
      {plan && onRemove && (
        <button type="button" aria-label="Remove superset intervals" className="text-danger" onClick={onRemove}>
          ×
        </button>
      )}
    </span>
  );
}
