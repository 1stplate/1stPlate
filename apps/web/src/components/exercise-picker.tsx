"use client";

import { useMemo, useState } from "react";
import { Button, ErrorText, Input } from "@/components/ui";
import { filterExercises, useExercises } from "@/lib/exercises";
import { capitalize, trackingTypeLabels } from "@/lib/labels";

type TrackingType = keyof typeof trackingTypeLabels;

/** Search the library and add exercises one tap at a time. */
export function ExercisePicker({
  onPick,
  onDone,
}: {
  onPick: (e: { id: string; name: string; trackingType: TrackingType }) => void;
  onDone: () => void;
}) {
  const exercises = useExercises();
  const [search, setSearch] = useState("");
  const [added, setAdded] = useState(0);
  const matches = useMemo(
    () => filterExercises(exercises.data ?? [], search).slice(0, 30),
    [exercises.data, search],
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">Add exercises</h3>
        <Button type="button" variant="secondary" onClick={onDone}>
          Done{added > 0 && ` (${added} added)`}
        </Button>
      </div>
      <Input
        type="search"
        placeholder="Search exercises"
        aria-label="Search exercises"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {exercises.isPending && <p className="text-sm text-zinc-500">Loading exercises…</p>}
      <ErrorText>{exercises.isError && "Could not load exercises."}</ErrorText>
      {exercises.isSuccess && matches.length === 0 && (
        <p className="text-sm text-zinc-500">No exercises match.</p>
      )}
      <ul className="max-h-80 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
        {matches.map((x) => (
          <li key={x.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-900"
              onClick={() => {
                onPick(x);
                setAdded((n) => n + 1);
              }}
            >
              <span>
                <span className="text-sm font-medium">{x.name}</span>
                <span className="block text-xs text-zinc-500">
                  {[x.primaryMuscle, x.equipment].filter(Boolean).map((s) => capitalize(s!)).join(" · ") ||
                    trackingTypeLabels[x.trackingType]}
                </span>
              </span>
              <span className="text-sm text-zinc-500">Add</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
