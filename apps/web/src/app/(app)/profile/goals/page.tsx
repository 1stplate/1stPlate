"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ExercisePicker } from "@/components/exercise-picker";
import { GoalPace } from "@/components/goal-pace";
import { GoalProgress } from "@/components/goal-progress";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Field, Input, PageHeader, Select } from "@/components/ui";
import {
  type Goal,
  type GoalSubject,
  goalTitle,
  inputUnit,
  type NewGoal,
  parseGoalInput,
  subjectOf,
  toInput,
  useGoalMutations,
  useGoals,
} from "@/lib/goals";
import { useLogMeasurement, useMeasurements } from "@/lib/measurements";
import { METRICS, type Metric, SIZE_METRICS } from "@/lib/metrics";
import { isPaceMetric, MAX_PACE, type PaceMetric } from "@/lib/pace";
import { useProfile } from "@/lib/profile";
import { RECORD_KINDS, RECORD_LABELS, type RecordKind, type TrackingType } from "@/lib/records";
import type { UnitSystem } from "@/lib/units";

const GROUPS = [
  { title: "Body", match: (g: Goal) => g.kind === "measurement" && METRICS[g.metric!].group === "body" },
  { title: "Size", match: (g: Goal) => g.kind === "measurement" && METRICS[g.metric!].group === "size" },
  { title: "Lifts", match: (g: Goal) => g.kind === "lift" },
];

export default function GoalsPage() {
  return (
    <Suspense>
      <Goals />
    </Suspense>
  );
}

function Goals() {
  const profile = useProfile();
  const goals = useGoals();
  // "?add" opens the form straight away, e.g. from Add goal on Profile.
  const [adding, setAdding] = useState(useSearchParams().has("add"));
  const unit = profile.data?.unitSystem;
  const timeZone = profile.data?.timezone;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <Link href="/profile" className="text-sm text-muted hover:text-foreground">
        ← Profile
      </Link>
      <PageHeader title="Goals">
        {!adding && (
          <Button type="button" onClick={() => setAdding(true)} className="flex items-center gap-1.5">
            <Icon name="plus" size={16} strokeWidth={2} />
            Add goal
          </Button>
        )}
      </PageHeader>

      <ErrorText>{(goals.isError || profile.isError) && "Could not load your goals. Reload to try again."}</ErrorText>
      {(goals.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}

      {adding && unit && goals.data && (
        <AddGoal unit={unit} existing={goals.data} onClose={() => setAdding(false)} />
      )}

      {goals.data && unit && timeZone && (
        <>
          {goals.data.length === 0 && !adding && (
            <p className="text-sm text-muted">
              No goals yet. Set a target weight or body fat, a measurement such as waist or bicep, or a lift such as a
              heavier bench press.
            </p>
          )}
          {GROUPS.map(({ title, match }) => {
            const items = goals.data.filter(match);
            if (items.length === 0) return null;
            return (
              <section key={title} className="flex flex-col gap-3">
                <h2 className="label">{title}</h2>
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                  {items.map((g) => (
                    <li key={g.id} className="p-4">
                      <GoalItem goal={g} unit={unit} timeZone={timeZone} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

const smallAction =
  "-my-1 flex min-h-8 items-center rounded-md px-2 text-xs font-semibold text-accent hover:bg-raised";

/** A goal with its progress; Log and Edit open small forms under it. */
function GoalItem({ goal, unit, timeZone }: { goal: Goal; unit: UnitSystem; timeZone: string }) {
  const [mode, setMode] = useState<"view" | "log" | "edit">("view");
  return (
    <div className="flex flex-col gap-3">
      <GoalProgress
        goal={goal}
        unit={unit}
        timeZone={timeZone}
        actions={
          mode === "view" && (
            <>
              {goal.kind === "measurement" && (
                <button type="button" className={smallAction} onClick={() => setMode("log")}>
                  Log
                </button>
              )}
              <button type="button" className={smallAction} onClick={() => setMode("edit")}>
                Edit
              </button>
            </>
          )
        }
      />
      {mode === "log" && goal.kind === "measurement" && (
        <LogValue metric={goal.metric!} unit={unit} onClose={() => setMode("view")} />
      )}
      {mode === "edit" && <EditGoal goal={goal} unit={unit} onClose={() => setMode("view")} />}
    </div>
  );
}

/** Record today's value for a measurement goal. */
function LogValue({ metric, unit, onClose }: { metric: Metric; unit: UnitSystem; onClose: () => void }) {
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
function EditGoal({ goal, unit, onClose }: { goal: Goal; unit: UnitSystem; onClose: () => void }) {
  const { update, remove } = useGoalMutations();
  const subject = subjectOf(goal);
  const [target, setTarget] = useState(toInput(subject, goal.target, unit));
  const [date, setDate] = useState(goal.targetDate ?? "");
  const [pace, setPace] = useState<number | null>(goal.pace);
  const [problem, setProblem] = useState<string>();
  const pending = update.isPending || remove.isPending;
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
      <ErrorText>{problem ?? (remove.isError && "Could not remove. Try again.")}</ErrorText>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending}>
          {update.isPending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" variant="danger" disabled={pending} className="ml-auto" onClick={() => remove.mutate(goal.id)}>
          {remove.isPending ? "Removing…" : "Remove goal"}
        </Button>
      </div>
    </form>
  );
}

type Choice = "body_mass" | "body_fat" | "size" | "lift";

/** Pick what to aim for, then the target and an optional date. */
function AddGoal({ unit, existing, onClose }: { unit: UnitSystem; existing: Goal[]; onClose: () => void }) {
  const { create } = useGoalMutations();
  const [choice, setChoice] = useState<Choice>("body_mass");
  const [size, setSize] = useState<Metric>("waist_circumference");
  const [exercise, setExercise] = useState<{ id: string; name: string; trackingType: TrackingType }>();
  const [picking, setPicking] = useState(false);
  const [recordKind, setRecordKind] = useState<RecordKind>("weight");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState("");
  const [pace, setPace] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();

  const metric: Metric | null = choice === "lift" ? null : choice === "size" ? size : choice;
  const subject: GoalSubject | null = metric
    ? { kind: "measurement", metric }
    : exercise
      ? { kind: "lift", recordKind }
      : null;
  const replaces = existing.find((g) =>
    metric
      ? g.kind === "measurement" && g.metric === metric
      : g.kind === "lift" && g.exercise?.id === exercise?.id && g.recordKind === recordKind,
  );

  function choose(next: Choice) {
    setChoice(next);
    setPace(null);
  }

  function pickExercise(x: { id: string; name: string; trackingType: TrackingType }) {
    setExercise(x);
    setPicking(false);
    const kinds = RECORD_KINDS[x.trackingType];
    // Heaviest weight is the plainest lifting goal; otherwise the exercise's main record.
    setRecordKind(kinds.includes("weight") ? "weight" : kinds[0]);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!subject) return setProblem("Choose an exercise.");
    const value = parseGoalInput(subject, target, unit);
    if (value === undefined) return setProblem("Enter a target.");
    if (pace !== null && pace > MAX_PACE) return setProblem("Choose a slower pace.");
    setProblem(undefined);
    const common = { id: crypto.randomUUID(), target: value, targetDate: date || null };
    const body: NewGoal = metric
      ? { ...common, kind: "measurement", metric, pace: isPaceMetric(metric) ? pace : null }
      : { ...common, kind: "lift", exerciseId: exercise!.id, recordKind };
    create.mutate(body, {
      onSuccess: onClose,
      onError: () => setProblem("Could not save. Check the target and try again."),
    });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <h2 className="font-medium">New goal</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Goal for">
          <Select value={choice} onChange={(e) => choose(e.target.value as Choice)}>
            <option value="body_mass">Weight</option>
            <option value="body_fat">Body fat</option>
            <option value="size">A measurement (waist, bicep…)</option>
            <option value="lift">A lift or exercise</option>
          </Select>
        </Field>
        {choice === "size" && (
          <Field label="Measurement">
            <Select value={size} onChange={(e) => setSize(e.target.value as Metric)}>
              {SIZE_METRICS.map((m) => (
                <option key={m} value={m}>
                  {METRICS[m].label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {choice === "lift" && exercise && (
          <Field label="Record">
            <Select value={recordKind} onChange={(e) => setRecordKind(e.target.value as RecordKind)}>
              {RECORD_KINDS[exercise.trackingType].map((k) => (
                <option key={k} value={k}>
                  {RECORD_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {choice === "lift" &&
        (picking || !exercise ? (
          picking ? (
            <ExercisePicker single onPick={pickExercise} onDone={() => setPicking(false)} />
          ) : (
            <div>
              <Button type="button" variant="secondary" onClick={() => setPicking(true)}>
                Choose exercise
              </Button>
            </div>
          )
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
            <span className="text-sm font-medium">{exercise.name}</span>
            <button type="button" className={smallAction} onClick={() => setPicking(true)}>
              Change
            </button>
          </div>
        ))}

      {subject && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Target (${inputUnit(subject, unit)})`}>
            <Input
              inputMode={subject.kind === "lift" && subject.recordKind === "duration" ? "text" : "decimal"}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </Field>
          <Field label="By (optional)">
            <Input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
      )}

      {subject && isPaceMetric(metric) && (
        <NewGoalPace
          // A fresh picker per metric: presets and the current value differ.
          key={metric}
          metric={metric}
          target={parseGoalInput(subject, target, unit)}
          date={date}
          pace={pace}
          unit={unit}
          onPace={setPace}
          onDate={setDate}
        />
      )}

      {replaces && (
        <p className="text-xs text-muted">
          This replaces your current{" "}
          {replaces.kind === "measurement"
            ? goalTitle(replaces).toLowerCase()
            : `${goalTitle(replaces)} ${RECORD_LABELS[replaces.recordKind!].toLowerCase()}`}{" "}
          goal.
        </p>
      )}
      <ErrorText>{problem}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={create.isPending || !subject}>
          {create.isPending ? "Saving…" : "Save goal"}
        </Button>
        <Button type="button" variant="secondary" disabled={create.isPending} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The pace picker for a new goal, reading the latest logged value to plan from. */
function NewGoalPace(props: Omit<React.ComponentProps<typeof GoalPace>, "current"> & { metric: PaceMetric }) {
  const latest = useMeasurements(props.metric, 1);
  if (latest.isPending) return null;
  return <GoalPace {...props} current={latest.data?.[0]?.value ?? null} />;
}
