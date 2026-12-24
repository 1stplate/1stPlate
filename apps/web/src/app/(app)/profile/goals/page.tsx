"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ExercisePicker } from "@/components/exercise-picker";
import { EditGoal, LogValue } from "@/components/goal-forms";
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
  useGoalMutations,
  useGoals,
} from "@/lib/goals";
import { BLOOD_GROUPS, type BloodGroup, isBloodMetric } from "@/lib/blood";
import { useBloodMarkers } from "@/lib/blood-data";
import { useMeasurements } from "@/lib/measurements";
import { GOAL_METRICS, HEART_METRICS, isHeart, METRICS, type Metric, SIZE_METRICS } from "@/lib/metrics";
import { isPaceMetric, MAX_PACE, type PaceMetric } from "@/lib/pace";
import { useProfile } from "@/lib/profile";
import { RECORD_KINDS, RECORD_LABELS, type RecordKind, type TrackingType } from "@/lib/records";
import type { UnitSystem } from "@/lib/units";

const GROUPS = [
  { title: "Body", match: (g: Goal) => g.kind === "measurement" && !g.marker && METRICS[g.metric!].group === "body" },
  { title: "Size", match: (g: Goal) => g.kind === "measurement" && !g.marker && METRICS[g.metric!].group === "size" },
  { title: "Heart", match: (g: Goal) => g.kind === "measurement" && !g.marker && isHeart(g.metric!) },
  { title: "Blood", match: (g: Goal) => Boolean(g.marker) },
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
  const active = goals.data?.filter((g) => !g.abandonedAt);
  const past = goals.data?.filter((g) => g.abandonedAt) ?? [];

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

      {adding && unit && active && (
        <AddGoal unit={unit} existing={active} onClose={() => setAdding(false)} />
      )}

      {active && unit && timeZone && (
        <>
          {active.length === 0 && !adding && (
            <p className="text-sm text-muted">
              No goals yet. Set a target weight or body fat, a measurement such as waist or bicep, or a lift such as a
              heavier bench press.
            </p>
          )}
          {GROUPS.map(({ title, match }) => {
            const items = active.filter(match);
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
          {past.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="label">Past goals</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {past.map((g) => (
                  <li key={g.id} className="p-4">
                    <GoalProgress goal={g} unit={unit} timeZone={timeZone} />
                  </li>
                ))}
              </ul>
            </section>
          )}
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
              {/* Log on the outside, nearest the thumb. */}
              <button type="button" className={smallAction} onClick={() => setMode("edit")}>
                Edit
              </button>
              {goal.marker ? (
                <Link href="/readiness/blood/new" className={smallAction}>
                  Log
                </Link>
              ) : (
                goal.kind === "measurement" && (
                  <button type="button" className={smallAction} onClick={() => setMode("log")}>
                    Log
                  </button>
                )
              )}
            </>
          )
        }
      />
      {mode === "log" && goal.kind === "measurement" && !goal.marker && (
        <LogValue metric={goal.metric!} unit={unit} onClose={() => setMode("view")} />
      )}
      {mode === "edit" && <EditGoal goal={goal} unit={unit} onClose={() => setMode("view")} />}
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

type Choice = "body_mass" | "body_fat" | "size" | "heart" | "blood" | "lift";

/** Pick what to aim for, then the target and an optional date. */
function AddGoal({ unit, existing, onClose }: { unit: UnitSystem; existing: Goal[]; onClose: () => void }) {
  const { create } = useGoalMutations();
  // "?metric=blood:ldl" or "?metric=vo2_max" starts on that, e.g. from its page.
  const asked = useSearchParams().get("metric");
  const markers = useBloodMarkers();
  const askedMetric = GOAL_METRICS.find((m) => m === asked);
  const [choice, setChoice] = useState<Choice>(() => {
    if (isBloodMetric(asked)) return "blood";
    if (!askedMetric) return "body_mass";
    if (askedMetric === "body_mass" || askedMetric === "body_fat") return askedMetric;
    return isHeart(askedMetric) ? "heart" : "size";
  });
  const [bloodMetric, setBloodMetric] = useState(isBloodMetric(asked) ? asked : "");
  const [size, setSize] = useState<Metric>(askedMetric && SIZE_METRICS.includes(askedMetric) ? askedMetric : "waist_circumference");
  const [heart, setHeart] = useState<Metric>(askedMetric && isHeart(askedMetric) ? askedMetric : "vo2_max");
  const [exercise, setExercise] = useState<{ id: string; name: string; trackingType: TrackingType }>();
  const [picking, setPicking] = useState(false);
  const [recordKind, setRecordKind] = useState<RecordKind>("weight");
  const [target, setTarget] = useState("");
  const [date, setDate] = useState("");
  const [pace, setPace] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();

  const metric: Metric | null = choice === "lift" || choice === "blood" ? null : choice === "size" ? size : choice === "heart" ? heart : choice;
  const marker = choice === "blood" ? markers.data?.find((m) => m.metric === bloodMetric) : undefined;
  const subject: GoalSubject | null = marker
    ? { kind: "blood", marker }
    : metric
      ? { kind: "measurement", metric }
      : choice === "lift" && exercise
        ? { kind: "lift", recordKind }
        : null;
  const replaces = existing.find((g) =>
    marker
      ? g.metric === marker.metric
      : metric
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
    if (!subject) return setProblem(choice === "blood" ? "Choose a marker." : "Choose an exercise.");
    const value = parseGoalInput(subject, target, unit);
    if (value === undefined) return setProblem("Enter a target.");
    if (pace !== null && pace > MAX_PACE) return setProblem("Choose a slower pace.");
    setProblem(undefined);
    const common = { id: crypto.randomUUID(), target: value, targetDate: date || null };
    const body: NewGoal = marker
      ? { ...common, kind: "measurement", metric: marker.metric, pace: null }
      : metric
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
            <option value="heart">Heart (VO2 max, resting heart rate…)</option>
            <option value="blood">A blood marker (LDL, vitamin D…)</option>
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
        {choice === "heart" && (
          <Field label="Reading">
            <Select value={heart} onChange={(e) => setHeart(e.target.value as Metric)}>
              {HEART_METRICS.map((m) => (
                <option key={m} value={m}>
                  {METRICS[m].label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {choice === "blood" && (
          <Field label="Marker">
            <Select value={bloodMetric} onChange={(e) => setBloodMetric(e.target.value)}>
              <option value="" disabled>
                Choose a marker
              </option>
              {(Object.keys(BLOOD_GROUPS) as BloodGroup[]).map((g) => {
                const inGroup = (markers.data ?? []).filter((m) => m.group === g);
                if (inGroup.length === 0) return null;
                return (
                  <optgroup key={g} label={BLOOD_GROUPS[g]}>
                    {inGroup.map((m) => (
                      <option key={m.metric} value={m.metric}>
                        {m.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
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
          {replaces.marker
            ? goalTitle(replaces)
            : replaces.kind === "measurement"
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
