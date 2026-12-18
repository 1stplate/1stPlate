"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, DURATION_LIST_ID, Input } from "@/components/ui";
import { formatDuration, parseDuration } from "@/lib/units";
import { useNow } from "@/lib/workouts";

/** Countdown before the first round. */
const READY_S = 5;

export type IntervalPlan = { work: number; rest: number; rounds: number };

/** A running interval timer. Times are epoch ms, so a reload picks up where it was. */
export type Intervals = IntervalPlan & {
  id: string;
  /** The workout exercise row that finished rounds are logged to. */
  rowId: string;
  name: string;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  /** Work rounds already logged as sets. */
  logged: number;
};

type Phase = "ready" | "work" | "rest" | "done";

/** Where the timer is at `now`: the phase, its seconds left and how many work rounds are done. */
export function intervalState(iv: Intervals, now: number) {
  const t = ((iv.pausedAt ?? now) - iv.startedAt - iv.pausedMs) / 1000;
  if (t < READY_S) return { phase: "ready" as Phase, round: 1, left: READY_S - t, length: READY_S, workDone: 0 };
  const x = t - READY_S;
  const cycle = iv.work + iv.rest;
  // The last round has no rest after it.
  if (x >= iv.rounds * iv.work + (iv.rounds - 1) * iv.rest) {
    return { phase: "done" as Phase, round: iv.rounds, left: 0, length: 0, workDone: iv.rounds };
  }
  const n = Math.floor(x / cycle);
  const within = x - n * cycle;
  return within < iv.work
    ? { phase: "work" as Phase, round: n + 1, left: iv.work - within, length: iv.work, workDone: n }
    : { phase: "rest" as Phase, round: n + 1, left: cycle - within, length: iv.rest, workDone: n + 1 };
}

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
      return JSON.parse(localStorage.getItem(key) ?? "null");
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
    (rowId: string, name: string, plan: IntervalPlan) => {
      unlockAudio();
      update(() => ({ ...plan, id: crypto.randomUUID(), rowId, name, startedAt: Date.now(), pausedAt: null, pausedMs: 0, logged: 0 }));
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
 * number of work rounds done each time one finishes.
 */
export function IntervalBar({
  intervals: iv,
  onRounds,
  onPause,
  onResume,
  onSkip,
  onStop,
}: {
  intervals: Intervals;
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
  const last = useRef({ phase: s.phase, round: s.round, left });
  useEffect(() => {
    const was = last.current;
    last.current = { phase: s.phase, round: s.round, left };
    if (paused) return;
    if (was.phase !== s.phase || was.round !== s.round) {
      beep(true);
      navigator.vibrate?.(s.phase === "done" ? [200, 100, 200, 100, 400] : 300);
    } else if (left !== was.left && left <= 3 && left > 0) {
      beep(false);
    }
  }, [s.phase, s.round, left, paused]);

  // Keeps the screen on while the timer runs.
  useEffect(() => {
    if (paused || s.phase === "done" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    navigator.wakeLock
      .request("screen")
      .then((l) => (gone ? void l.release() : (lock = l)))
      .catch(() => {});
    return () => {
      gone = true;
      void lock?.release();
    };
  }, [paused, s.phase]);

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
          {iv.rounds} {iv.rounds === 1 ? "round" : "rounds"} of {iv.name} logged
        </span>
        <span className="mt-6 text-sm opacity-80">Tap anywhere to close</span>
      </button>
    );
  }

  const label = { ready: "Get ready", work: "Work", rest: "Rest" }[s.phase];
  const working = s.phase === "work";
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
            <span className="text-sm font-semibold">{paused ? "Paused" : label}</span>
            <span className={`text-xs ${working ? "opacity-80" : "text-muted"}`}>
              {iv.name} · Round {s.round} of {iv.rounds}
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
const planKey = (exerciseId: string) => `1stplate.intervals.plan.${exerciseId}`;

/**
 * Work, rest and rounds for an exercise: the template's plan when it has one,
 * else the last ones used with it. In a template (`saving`) the button saves the plan instead.
 */
export function IntervalSetup({
  exerciseId,
  initial,
  saving = false,
  onStart,
  onCancel,
}: {
  exerciseId: string;
  initial?: IntervalPlan | null;
  saving?: boolean;
  onStart: (plan: IntervalPlan) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(() => {
    let plan = initial ?? DEFAULT_PLAN;
    if (!initial) {
      try {
        plan = { ...DEFAULT_PLAN, ...JSON.parse(localStorage.getItem(planKey(exerciseId)) ?? "{}") };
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
    rounds: Number.isInteger(rounds) && rounds >= 1 && rounds <= 100,
  };
  const valid = ok.work && ok.rest && ok.rounds;
  const total = valid ? rounds * work! + (rounds - 1) * rest! : null;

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
