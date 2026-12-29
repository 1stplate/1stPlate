"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import Link from "next/link";
import { use, useState } from "react";
import { ProgressChart } from "@/components/progress-chart";
import { Button, ErrorText, Select } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { capitalize, setTypeMarks, trackingTypeLabels } from "@/lib/labels";
import { useProfile } from "@/lib/profile";
import { measure, RECORD_KINDS, RECORD_LABELS, type RecordKind } from "@/lib/records";
import { LEVEL_NAMES } from "@/lib/strength";
import { useStrength } from "@/lib/strength-api";
import {
  distanceScale,
  distanceUnit,
  formatDistance,
  formatDuration,
  formatWeight,
  type UnitSystem,
  weightScale,
  weightUnit,
} from "@/lib/units";

type History = InferResponseType<(typeof api.exercises)[":id"]["history"]["$get"], 200>;
type HistorySet = History["sessions"][number]["sets"][number];
type TrackingType = keyof typeof trackingTypeLabels;

/** A record value in the user's units. */
function formatValue(kind: RecordKind, v: number, unit: UnitSystem) {
  switch (kind) {
    case "weight":
    case "e1rm":
    case "volume":
      return `${Number(formatWeight(v, unit)).toLocaleString(undefined, { maximumFractionDigits: kind === "volume" ? 0 : 1 })} ${weightUnit(unit)}`;
    case "reps":
      return `${v} reps`;
    case "duration":
      return formatDuration(Math.round(v));
    case "distance":
      return `${formatDistance(v, unit)} ${distanceUnit(unit)}`;
  }
}

/** One set as most loggers write it: "60 kg × 8", "12 reps", "5 km in 25:00". */
function describeSet(s: HistorySet, tracking: TrackingType, unit: UnitSystem) {
  const reps = s.reps ?? "–";
  switch (tracking) {
    case "weight_reps":
      return s.weightKg === null ? `${reps} reps` : `${formatWeight(s.weightKg, unit)} ${weightUnit(unit)} × ${reps}`;
    case "bodyweight_reps":
      return s.weightKg ? `${s.weightKg > 0 ? "+" : ""}${formatWeight(s.weightKg, unit)} ${weightUnit(unit)} × ${reps}` : `${reps} reps`;
    case "duration":
      return s.durationS === null ? "–" : formatDuration(s.durationS);
    case "distance_duration":
      return (
        [s.distanceM !== null && `${formatDistance(s.distanceM, unit)} ${distanceUnit(unit)}`, s.durationS !== null && formatDuration(s.durationS)]
          .filter(Boolean)
          .join(" in ") || "–"
      ) + (s.weightKg ? `, ${formatWeight(s.weightKg, unit)} ${weightUnit(unit)} pack` : "");
  }
}

export default function ExerciseProgressPage({ params }: PageProps<"/fitness/exercises/[id]">) {
  const { id } = use(params);
  const profile = useProfile();
  const history = useQuery({
    queryKey: ["exercises", id, "history"],
    queryFn: async () => {
      const res = await api.exercises[":id"].history.$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <Link href="/fitness/exercises" className="text-sm text-muted hover:text-foreground">
        ← Exercises
      </Link>
      {(history.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{(history.isError || profile.isError) && "Could not load this exercise. Reload to try again."}</ErrorText>
      {history.data === null && <p className="text-sm text-muted">This exercise does not exist.</p>}
      {history.data && profile.data && (
        <Progress history={history.data} unit={profile.data.unitSystem} timeZone={profile.data.timezone} />
      )}
    </div>
  );
}

function Progress({ history, unit, timeZone }: { history: History; unit: UnitSystem; timeZone: string }) {
  const { exercise: e, sessions, records } = history;
  const kinds = RECORD_KINDS[e.trackingType];
  const [kind, setKind] = useState<RecordKind>(kinds[0]);
  const day = new Intl.DateTimeFormat(undefined, { timeZone, day: "numeric", month: "short", year: "numeric" });
  const short = new Intl.DateTimeFormat(undefined, { timeZone, day: "numeric", month: "short" });

  // Best of the chosen measure in each session, oldest first.
  const points = [...sessions]
    .reverse()
    .flatMap((s) => {
      const best = Math.max(...s.sets.map((set) => measure(kind, set) ?? -Infinity));
      return best === -Infinity ? [] : [{ date: new Date(s.startedAt), value: best, label: s.workoutName }];
    });

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{e.name}</h1>
        <p className="text-sm text-muted">
          {[e.primaryMuscle, e.equipment].filter(Boolean).map((s) => capitalize(s!)).join(" · ") ||
            trackingTypeLabels[e.trackingType]}
          {e.deleted && " · Deleted"}
        </p>
        <LevelLine exerciseId={e.id} />
      </div>

      {sessions.length === 0 ? (
        <p className="text-sm text-muted">
          No finished workouts include this exercise yet. Records and progress show up here after the first one.
        </p>
      ) : (
        <>
          <section aria-label="Personal records" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {kinds.map((k) => {
              const r = records[k];
              return (
                <div key={k} className="rounded-xl border border-line p-3">
                  <p className="text-xs text-muted">{RECORD_LABELS[k]}</p>
                  <p className="text-lg font-semibold tabular-nums">{r ? formatValue(k, r.value, unit) : "–"}</p>
                  {r && (
                    <Link href={`/fitness/history/${r.workoutId}`} className="text-xs text-muted hover:underline">
                      {k === "e1rm" || k === "volume" ? `${describeSet(r.set, e.trackingType, unit)} · ` : ""}
                      {day.format(new Date(r.startedAt))}
                    </Link>
                  )}
                </div>
              );
            })}
          </section>

          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-medium">{RECORD_LABELS[kind]} per session</h2>
              {kinds.length > 1 && (
                <Select
                  aria-label="Chart measure"
                  className="w-auto! py-1! pl-2! text-sm"
                  value={kind}
                  onChange={(ev) => setKind(ev.target.value as RecordKind)}
                >
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {RECORD_LABELS[k]}
                    </option>
                  ))}
                </Select>
              )}
            </div>
            {points.length === 0 ? (
              <p className="text-sm text-muted">
                No sets count toward this yet{kind === "e1rm" && " (it needs a weight and 1 to 12 reps)"}.
              </p>
            ) : (
              <div className="glass-panel">
                <ProgressChart
                  key={kind}
                  points={points}
                  title={`${RECORD_LABELS[kind]} per session`}
                  format={(v) => formatValue(kind, v, unit)}
                  scale={kind === "distance" ? distanceScale(unit) : kind === "reps" || kind === "duration" ? 1 : weightScale(unit)}
                  formatDate={(d) => short.format(d)}
                />
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="font-medium">Sessions</h2>
            <ul className="glass-panel divide-y divide-line">
              {sessions.map((s) => (
                <li key={s.workoutId} className="py-3">
                  <Link href={`/fitness/history/${s.workoutId}`} className="flex items-baseline justify-between gap-3 hover:underline">
                    <span className="font-medium">{s.workoutName}</span>
                    <span className="shrink-0 text-sm text-muted">{day.format(new Date(s.startedAt))}</span>
                  </Link>
                  <p className="text-sm text-muted">
                    {s.sets
                      .map((set) => `${setTypeMarks[set.setType] ? `${setTypeMarks[set.setType]} ` : ""}${describeSet(set, e.trackingType, unit)}`)
                      .join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <ResetHistory exerciseId={e.id} name={e.name} sessions={sessions.length} />
        </>
      )}

      {e.instructions && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">How to do it</summary>
          <p className="mt-2 whitespace-pre-line leading-6">{e.instructions}</p>
        </details>
      )}
    </>
  );
}

/** Clears every logged set of this exercise, after asking twice. */
function ResetHistory({ exerciseId, name, sessions }: { exerciseId: string; name: string; sessions: number }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const reset = useMutation({
    mutationFn: () => ok(api.exercises[":id"].history.$delete({ param: { id: exerciseId } })),
    onSuccess: () => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["exercises"] });
      void queryClient.invalidateQueries({ queryKey: ["workouts"] });
      void queryClient.invalidateQueries({ queryKey: ["strength"] });
    },
  });
  return (
    <section className="flex flex-col gap-2">
      {confirming ? (
        <>
          <p className="text-sm">
            Remove {name} from {sessions === 1 ? "1 workout" : `${sessions} workouts`}? Its sets and records go, and workouts with nothing else in them are deleted. This
            can&apos;t be undone.
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="danger" disabled={reset.isPending} onClick={() => reset.mutate()}>
              Clear history
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button type="button" variant="danger" onClick={() => setConfirming(true)}>
            Clear history…
          </Button>
        </div>
      )}
      <ErrorText>{reset.isError && "Could not clear the history. Try again."}</ErrorText>
    </section>
  );
}

/** This lift's strength level, when it has a standard. */
function LevelLine({ exerciseId }: { exerciseId: string }) {
  const lift = useStrength().data?.lifts.find((l) => l.exerciseId === exerciseId);
  if (!lift?.open) return null;
  const tag = lift.needsReview ? (lift.verified ? " · Verified" : " · Unverified") : "";
  return (
    <Link href="/fitness/strength" className="mt-1 inline-block text-sm font-medium text-accent">
      {LEVEL_NAMES[lift.open.level]}
      {tag} →
    </Link>
  );
}
