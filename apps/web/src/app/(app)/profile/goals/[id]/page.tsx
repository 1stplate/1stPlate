"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { EditGoal, LogValue } from "@/components/goal-forms";
import { GoalProgress } from "@/components/goal-progress";
import { type Point, ProgressChart } from "@/components/progress-chart";
import { Button, ErrorText } from "@/components/ui";
import { api } from "@/lib/api";
import {
  displayScale,
  formatDay,
  formatGoalValue,
  type Goal,
  goalDetail,
  goalTitle,
  subjectOf,
  useGoalMutations,
  useGoals,
} from "@/lib/goals";
import { useMeasurements } from "@/lib/measurements";
import { measure } from "@/lib/records";
import { useProfile } from "@/lib/profile";
import type { UnitSystem } from "@/lib/units";

/** One goal: start, current and target, a chart of the way there, and Log / Edit. */
export default function GoalPage() {
  const { id } = useParams<{ id: string }>();
  const goals = useGoals();
  const profile = useProfile();
  const goal = goals.data?.find((g) => g.id === id);
  const unit = profile.data?.unitSystem;
  const timeZone = profile.data?.timezone;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/profile/goals" className="text-sm text-muted hover:text-foreground">
        ← Goals
      </Link>
      <ErrorText>{(goals.isError || profile.isError) && "Could not load this goal. Reload to try again."}</ErrorText>
      {(goals.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      {goals.data && !goal && <p className="text-sm text-muted">This goal no longer exists.</p>}
      {goal && unit && timeZone && <Detail goal={goal} unit={unit} timeZone={timeZone} />}
    </div>
  );
}

const dateTime = (iso: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone, day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

function Detail({ goal, unit, timeZone }: { goal: Goal; unit: UnitSystem; timeZone: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "log" | "edit">("view");
  const subject = subjectOf(goal);
  const value = (v: number | null) => (v === null ? "–" : formatGoalValue(subject, v, unit));
  const { update, remove } = useGoalMutations();

  const stats = [
    { label: "Start", value: value(goal.start), note: `Set ${dateTime(goal.startedAt, timeZone)}` },
    {
      label: "Current",
      value: value(goal.current),
      note: goal.currentAt ? dateTime(goal.currentAt, timeZone) : goal.current === null ? "Nothing logged yet" : "Best so far",
    },
    { label: "Target", value: value(goal.target), note: goal.targetDate ? `By ${formatDay(goal.targetDate)}` : "No date set" },
  ];

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{goalTitle(goal)}</h1>
        {goalDetail(goal) && <p className="text-sm text-muted">{goalDetail(goal)}</p>}
      </div>

      <section className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-surface p-3">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="font-mono text-lg font-semibold tabular-nums">{s.value}</p>
            <p className="text-xs text-muted">{s.note}</p>
          </div>
        ))}
      </section>

      <GoalProgress
        goal={goal}
        unit={unit}
        timeZone={timeZone}
        link={false}
        onUseProjection={(day) => update.mutate({ id: goal.id, targetDate: day })}
      />
      <ErrorText>{update.isError && "Could not set the target date. Try again."}</ErrorText>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Progress</h2>
        {goal.kind === "measurement" ? <MeasurementChart goal={goal} unit={unit} timeZone={timeZone} /> : <LiftChart goal={goal} unit={unit} timeZone={timeZone} />}
      </section>

      {goal.abandonedAt && (
        <div className="flex flex-col gap-2">
          <ErrorText>{remove.isError && "Could not remove. Try again."}</ErrorText>
          <Button variant="danger" className="self-start" disabled={remove.isPending} onClick={() => remove.mutate(goal.id, { onSuccess: () => router.push("/profile/goals") })}>
            {remove.isPending ? "Removing…" : "Remove goal"}
          </Button>
        </div>
      )}
      {mode === "view" && !goal.abandonedAt && (
        <div className="flex gap-2">
          {goal.marker ? (
            <Link href="/readiness/blood/new" className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:opacity-90">
              Log
            </Link>
          ) : (
            goal.kind === "measurement" && <Button onClick={() => setMode("log")}>Log</Button>
          )}
          <Button variant="secondary" onClick={() => setMode("edit")}>
            Edit
          </Button>
        </div>
      )}
      {mode === "log" && goal.kind === "measurement" && <LogValue metric={goal.metric!} unit={unit} onClose={() => setMode("view")} />}
      {mode === "edit" && (
        <EditGoal goal={goal} unit={unit} onClose={() => setMode("view")} onRemoved={() => router.push("/profile/goals")} />
      )}
    </>
  );
}

/** From the last point at or before the goal was set, so the line starts where the goal did. */
function sinceStart(points: Point[], startedAt: string) {
  const start = Date.parse(startedAt);
  const before = points.findLastIndex((p) => p.date.getTime() <= start);
  return points.slice(Math.max(0, before));
}

function Chart({ goal, points, unit, timeZone }: { goal: Goal; points: Point[]; unit: UnitSystem; timeZone: string }) {
  if (points.length === 0) return <p className="text-sm text-muted">Nothing logged since this goal was set.</p>;
  const short = new Intl.DateTimeFormat(undefined, { timeZone, day: "numeric", month: "short" });
  return (
    <ProgressChart
      points={points}
      goal={goal.target}
      title={goalTitle(goal)}
      format={(v) => formatGoalValue(subjectOf(goal), v, unit)}
      scale={displayScale(subjectOf(goal), unit)}
      formatDate={(d) => short.format(d)}
    />
  );
}

function MeasurementChart({ goal, unit, timeZone }: { goal: Goal; unit: UnitSystem; timeZone: string }) {
  const rows = useMeasurements(goal.metric!, 500);
  if (rows.isPending) return <p className="text-sm text-muted">Loading…</p>;
  if (rows.isError) return <ErrorText>Could not load the history.</ErrorText>;
  // Newest first from the API.
  const points = [...rows.data].reverse().map((m) => ({ date: new Date(m.recordedAt), value: m.value, label: "Logged" }));
  return <Chart goal={goal} points={sinceStart(points, goal.startedAt)} unit={unit} timeZone={timeZone} />;
}

function LiftChart({ goal, unit, timeZone }: { goal: Goal; unit: UnitSystem; timeZone: string }) {
  const id = goal.exercise!.id;
  // Same query as the exercise page, so the two share a cache.
  const history = useQuery({
    queryKey: ["exercises", id, "history"],
    queryFn: async () => {
      const res = await api.exercises[":id"].history.$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
  if (history.isPending) return <p className="text-sm text-muted">Loading…</p>;
  if (history.isError || !history.data) return <ErrorText>Could not load the history.</ErrorText>;
  const kind = goal.recordKind!;
  // Best of the goal's record in each session, oldest first.
  const points = [...history.data.sessions].reverse().flatMap((s) => {
    const best = Math.max(...s.sets.map((set) => measure(kind, set) ?? -Infinity));
    return best === -Infinity ? [] : [{ date: new Date(s.startedAt), value: best, label: s.workoutName }];
  });
  return <Chart goal={goal} points={sinceStart(points, goal.startedAt)} unit={unit} timeZone={timeZone} />;
}
