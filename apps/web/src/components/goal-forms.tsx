"use client";

import { useState } from "react";
import { GoalPace } from "@/components/goal-pace";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { type Goal, type GoalSubject, inputUnit, parseGoalInput, subjectOf, toInput, useGoalMutations } from "@/lib/goals";
import { useLogMeasurement } from "@/lib/measurements";
import { METRICS, type Metric } from "@/lib/metrics";
import { isPaceMetric, MAX_PACE } from "@/lib/pace";
import type { UnitSystem } from "@/lib/units";

/** Record today's value for a measurement goal. */
export function LogValue({ metric, unit, onClose }: { metric: Metric; unit: UnitSystem; onClose: () => void }) {
  const log = useLogMeasurement();
  const subject: GoalSubject = { kind: "measurement", metric };
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string>();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const value = parseGoalInput(subject, text, unit);
    if (value === undefined) return setProblem(`Enter a ${METRICS[metric].label.toLowerCase()} value.`);
    setProblem(undefined);
    log.mutate({ metric, value }, { onSuccess: onClose, onError: () => setProblem("Could not save. Try again.") });
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted">
        Today ({inputUnit(subject, unit)})
        <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} autoFocus className="w-32 px-2 py-1.5" />
      </label>
      <Button type="submit" disabled={log.isPending} className="px-3 py-1.5">
        {log.isPending ? "Saving…" : "Save"}
      </Button>
      <Button type="button" variant="secondary" onClick={onClose} className="px-3 py-1.5">
        Cancel
      </Button>
      <div className="w-full">
        <ErrorText>{problem}</ErrorText>
      </div>
    </form>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

/** Change the target or date, or remove the goal. */
export function EditGoal({
  goal,
  unit,
  onClose,
  onRemoved,
}: {
  goal: Goal;
  unit: UnitSystem;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const { update, remove, abandon } = useGoalMutations();
  const subject = subjectOf(goal);
  const [target, setTarget] = useState(toInput(subject, goal.target, unit));
  const [date, setDate] = useState(goal.targetDate ?? "");
  const [pace, setPace] = useState<number | null>(goal.pace);
  const [problem, setProblem] = useState<string>();
  const pending = update.isPending || remove.isPending || abandon.isPending;
  const metric = goal.metric;

  function save(e: React.FormEvent) {
    e.preventDefault();
    const value = parseGoalInput(subject, target, unit);
    if (value === undefined) return setProblem("Enter a target.");
    if (pace !== null && pace > MAX_PACE) return setProblem("Choose a slower pace.");
    setProblem(undefined);
    update.mutate(
      { id: goal.id, target: value, targetDate: date || null, ...(isPaceMetric(metric) && { pace }) },
      { onSuccess: onClose, onError: () => setProblem("Could not save. Check the target and try again.") },
    );
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Target (${inputUnit(subject, unit)})`}>
          <Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} autoFocus />
        </Field>
        <Field label="By (optional)">
          <Input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      {isPaceMetric(metric) && (
        <GoalPace
          metric={metric}
          current={goal.current}
          target={parseGoalInput(subject, target, unit)}
          date={date}
          pace={pace}
          unit={unit}
          onPace={setPace}
          onDate={setDate}
        />
      )}
      <ErrorText>{problem ?? ((remove.isError || abandon.isError) && "Could not save. Try again.")}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {update.isPending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        {!goal.achieved && (
          <Button type="button" variant="secondary" disabled={pending} className="ml-auto" onClick={() => abandon.mutate(goal.id, { onSuccess: onClose })}>
            {abandon.isPending ? "Abandoning…" : "Abandon"}
          </Button>
        )}
        <Button type="button" variant="danger" disabled={pending} className={goal.achieved ? "ml-auto" : ""} onClick={() => remove.mutate(goal.id, { onSuccess: onRemoved })}>
          {remove.isPending ? "Removing…" : "Remove goal"}
        </Button>
      </div>
    </form>
  );
}
