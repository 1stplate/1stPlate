"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { MoodPicker } from "@/components/mood";
import type { RoutineDetail } from "@/components/routine-editor";
import { Button, ErrorText, Input } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { METRICS } from "@/lib/metrics";
import { formatMood, moodLabel } from "@/lib/mood";
import { scheduleKey } from "@/lib/routines";
import { formatDose, intakesKey } from "@/lib/supplements";
import { formatWater, formatWeight, toKg, type UnitSystem, waterUnit, weightUnit } from "@/lib/units";
import { useCurrentWorkout, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

type Checked = { day: string; checked: string[]; values: Record<string, number> };
type Item = RoutineDetail["items"][number];

/**
 * What an item shows: its name, a line under it, and an icon for the kinds
 * that log something. `value` is what a ticked mood or weight item logged.
 */
export function describeItem(item: Item, unit: UnitSystem, value?: number): { name: string; note: string | null; icon: IconName | null } {
  switch (item.kind) {
    case "task":
      return { name: item.name, note: item.notes, icon: null };
    case "template":
      return { name: item.template.name, note: item.template.exercises.join(", ") || "No exercises", icon: "fitness" };
    case "supplement":
      return { name: item.supplement.name, note: formatDose(item.supplement.dose, item.supplement.unit) || null, icon: "pill" };
    case "water":
      return { name: "Water", note: `${formatWater(item.amountL, unit)} ${waterUnit(unit)}`, icon: "water" };
    case "mood":
      return { name: "Mood", note: value === undefined ? null : `${formatMood(value)} ${moodLabel(value)}`, icon: "readiness" };
    case "weight":
      return { name: "Weigh-in", note: value === undefined ? null : `${formatWeight(value, unit)} ${weightUnit(unit)}`, icon: "weight" };
  }
}

/** Which items of a routine are ticked off on a day, and a way to tick them. */
export function useDayChecks(routineId: string, day: string, enabled = true) {
  const queryClient = useQueryClient();
  const key = ["routines", routineId, "days", day];
  const checks = useQuery({
    queryKey: key,
    queryFn: async () => (await ok(api.routines[":id"].days[":day"].$get({ param: { id: routineId, day } }))).json(),
    enabled,
  });
  const tick = useMutation({
    mutationFn: async ({ itemId, checked, value }: { itemId: string; checked: boolean; value?: number }) =>
      (
        await ok(
          api.routines[":id"].days[":day"].items[":itemId"].$put({
            param: { id: routineId, day, itemId },
            json: { checked, value },
          }),
        )
      ).json(),
    onMutate: ({ itemId, checked, value }) => {
      const prev = queryClient.getQueryData<Checked>(key);
      if (prev) {
        const rest = prev.checked.filter((x) => x !== itemId);
        const values = { ...prev.values };
        if (checked && value !== undefined) values[itemId] = value;
        else delete values[itemId];
        queryClient.setQueryData<Checked>(key, { ...prev, checked: checked ? [...rest, itemId] : rest, values });
      }
      return { prev };
    },
    onError: (_err, _vars, context) => {
      if (context?.prev) queryClient.setQueryData(key, context.prev);
    },
    onSuccess: (data) => queryClient.setQueryData(key, data),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: scheduleKey });
      // Ticking supplement, water, mood and weight items logs them.
      void queryClient.invalidateQueries({ queryKey: intakesKey });
      void queryClient.invalidateQueries({ queryKey: ["measurements"] });
      void queryClient.invalidateQueries({ queryKey: ["mood"] });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
  return { checks, tick };
}

/**
 * A routine's items for one day: tick them off, or start workout templates.
 * Mood and weight items ask for their value before they tick.
 */
export function RoutineChecklist({
  routine,
  day,
  unit,
  checked,
  values,
  onTick,
  tickFailed,
  className = "",
}: {
  routine: RoutineDetail;
  day: string;
  unit: UnitSystem;
  checked: Set<string>;
  values: Record<string, number>;
  onTick: (itemId: string, checked: boolean, value?: number) => void;
  tickFailed: boolean;
  className?: string;
}) {
  const current = useCurrentWorkout();
  const start = useStartWorkout();
  /** The mood or weight item whose value is being entered. */
  const [entering, setEntering] = useState<string>();

  return (
    <>
      <ul className={`divide-y divide-line ${className}`}>
        {routine.items.map((item) => {
          const done = checked.has(item.id);
          const { name, note, icon } = describeItem(item, unit, values[item.id]);
          const asks = item.kind === "mood" || item.kind === "weight";
          return (
            <li key={item.id} className="flex flex-wrap items-center">
              <button
                type="button"
                role="checkbox"
                aria-checked={done}
                aria-expanded={asks && !done ? entering === item.id : undefined}
                onClick={() => {
                  if (asks && !done) return setEntering(entering === item.id ? undefined : item.id);
                  onTick(item.id, !done);
                }}
                className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-raised"
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-md border ${
                    done ? "border-accent bg-accent text-on-accent" : "border-muted"
                  }`}
                >
                  {done && <Icon name="check" size={16} strokeWidth={2.5} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`flex items-center gap-1.5 font-medium ${done ? "text-muted line-through" : ""}`}>
                    {icon && <Icon name={icon} size={14} className="shrink-0 text-muted" />}
                    <span className="truncate">{name}</span>
                  </span>
                  {note && <span className="block truncate text-sm text-muted">{note}</span>}
                </span>
              </button>
              {item.kind === "template" && !done && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={start.isPending || Boolean(current.data)}
                  title={current.data ? "Finish the workout in progress first" : "Finishing it ticks this off"}
                  onClick={() => start.mutate({ templateId: item.templateId, routineId: routine.id, routineDay: day })}
                  className="mr-3 shrink-0 px-3 py-1.5"
                >
                  Start
                </Button>
              )}
              {entering === item.id && !done && (
                <div className="w-full px-4 pb-3 pl-13">
                  {item.kind === "mood" ? (
                    <MoodPicker
                      value={null}
                      compact
                      onPick={(score) => {
                        setEntering(undefined);
                        onTick(item.id, true, score);
                      }}
                    />
                  ) : (
                    <WeightEntry
                      unit={unit}
                      onSave={(kg) => {
                        setEntering(undefined);
                        onTick(item.id, true, kg);
                      }}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <ErrorText>{tickFailed && "Could not save that. Try again."}</ErrorText>
      <ErrorText>
        {start.isError &&
          (start.error instanceof WorkoutInProgress
            ? "A workout is already in progress."
            : "Could not start the workout. Try again.")}
      </ErrorText>
    </>
  );
}

/** A weight in the user's unit, saved as kilograms. */
function WeightEntry({ unit, onSave }: { unit: UnitSystem; onSave: (kg: number) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string>();
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const kg = Number(text) > 0 ? toKg(Number(text), unit) : 0;
        if (!(kg >= METRICS.body_mass.min && kg <= METRICS.body_mass.max)) return setProblem(`Enter your weight in ${weightUnit(unit)}.`);
        onSave(kg);
      }}
    >
      <span className="flex items-center gap-2">
        <Input
          inputMode="decimal"
          autoFocus
          aria-label={`Weight (${weightUnit(unit)})`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-24!"
        />
        <span className="text-sm text-muted">{weightUnit(unit)}</span>
        <Button type="submit" disabled={!text.trim()} className="px-3 py-1.5">
          Save
        </Button>
      </span>
      <ErrorText>{problem}</ErrorText>
    </form>
  );
}
