"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, ErrorText, Input } from "@/components/ui";
import { exerciseSubtitle, filterExercises, useExercises, useRecentExercises } from "@/lib/exercises";
import type { trackingTypeLabels } from "@/lib/labels";

type TrackingType = keyof typeof trackingTypeLabels;
type Exercise = NonNullable<ReturnType<typeof useExercises>["data"]>[number];

/** How many recent exercises show before searching. */
const RECENT = 8;

/**
 * Search the library and add exercises one tap at a time, with the latest
 * workouts' exercises ready before searching. With `single`, a pick is the
 * whole job: the caller closes the picker in `onPick`.
 */
export function ExercisePicker({
  onPick,
  onDone,
  single = false,
}: {
  onPick: (e: { id: string; name: string; trackingType: TrackingType; sourceId: string | null }) => void;
  onDone: () => void;
  single?: boolean;
}) {
  const exercises = useExercises();
  const recentIds = useRecentExercises();
  const [search, setSearch] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState(0);
  // The library is long; show it only once someone searches or asks to browse.
  const [browsing, setBrowsing] = useState(false);
  const listOpen = browsing || search.trim() !== "";
  const matches = useMemo(
    () => filterExercises(exercises.data ?? [], search).slice(0, 30),
    [exercises.data, search],
  );
  const recent = useMemo(() => {
    const byId = new Map((exercises.data ?? []).map((x) => [x.id, x]));
    return (recentIds.data ?? []).flatMap((id) => byId.get(id) ?? []).slice(0, RECENT);
  }, [exercises.data, recentIds.data]);

  // Opening the picker at the foot of a long page leaves it below the fold:
  // bring it to the top so the search box and list are in view. Focus the
  // search box only with a mouse, so a phone keyboard doesn't cover the list.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    if (window.matchMedia("(pointer: fine)").matches) searchBox.current?.focus({ preventScroll: true });
  }, []);

  const row = (x: Exercise) => (
    <li key={x.id}>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 py-2 text-left hover:bg-surface"
        onClick={() => {
          onPick(x);
          setAdded((n) => n + 1);
          // Ready for the next search without deleting the last one.
          if (search) {
            setSearch("");
            searchBox.current?.focus();
          }
        }}
      >
        <span>
          <span className="text-sm font-medium">{x.name}</span>
          <span className="block text-xs text-muted">{exerciseSubtitle(x)}</span>
        </span>
        <span className="text-sm text-muted">{single ? "Choose" : "Add"}</span>
      </button>
    </li>
  );

  return (
    <div ref={panel} className="flex scroll-mt-4 flex-col gap-3 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">{single ? "Choose an exercise" : "Add exercises"}</h3>
        <Button type="button" variant={!single && added > 0 ? "primary" : "secondary"} onClick={onDone}>
          {single ? "Cancel" : <>Done{added > 0 && ` (${added} added)`}</>}
        </Button>
      </div>
      <Input
        ref={searchBox}
        type="search"
        placeholder="Search exercises"
        aria-label="Search exercises"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ErrorText>{exercises.isError && "Could not load exercises."}</ErrorText>
      {!listOpen ? (
        <>
          {recent.length > 0 && (
            <div className="flex flex-col gap-1">
              <h4 className="label">Recent</h4>
              <ul className="divide-y divide-line">{recent.map(row)}</ul>
            </div>
          )}
          <button
            type="button"
            className="self-start text-sm font-medium text-accent hover:underline"
            onClick={() => setBrowsing(true)}
          >
            Browse all exercises
          </button>
        </>
      ) : (
        <>
          {exercises.isPending && <p className="text-sm text-muted">Loading exercises…</p>}
          {exercises.isSuccess && matches.length === 0 && <p className="text-sm text-muted">No exercises match.</p>}
          <ul className="max-h-80 divide-y divide-line overflow-y-auto">
            {matches.map(row)}
          </ul>
          {browsing && !search.trim() && (
            <button
              type="button"
              className="self-start text-sm font-medium text-muted hover:text-foreground"
              onClick={() => setBrowsing(false)}
            >
              Hide list
            </button>
          )}
        </>
      )}
    </div>
  );
}
