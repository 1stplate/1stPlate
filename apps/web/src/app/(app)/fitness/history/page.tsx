"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { HistoryActions } from "@/components/history-actions";
import { Button, ErrorText } from "@/components/ui";
import { WorkoutList } from "@/components/workout-list";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";

const PAGE = 30;

export default function HistoryPage() {
  const profile = useProfile();
  const workouts = useInfiniteQuery({
    queryKey: ["workouts", "history"],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (await ok(api.workouts.$get({ query: { limit: String(PAGE), before: pageParam } }))).json(),
    getNextPageParam: (last) => (last.length < PAGE ? undefined : last.at(-1)!.startedAt),
  });
  const all = workouts.data?.pages.flat() ?? [];
  // Null while just reading; a set of ids while selecting.
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const toggle = (id: string) =>
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allSelected = selected !== null && all.every((w) => selected.has(w.id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">History</h1>
        {all.length > 0 &&
          (selected ? (
            <Button type="button" variant="secondary" onClick={() => setSelected(new Set(allSelected ? [] : all.map((w) => w.id)))}>
              {allSelected ? "Select none" : workouts.hasNextPage ? "Select all shown" : "Select all"}
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={() => setSelected(new Set())}>
              Select
            </Button>
          ))}
      </div>
      {(workouts.isPending || profile.isPending) && <p className="text-sm text-muted">Loading…</p>}
      <ErrorText>{(workouts.isError || profile.isError) && "Could not load your history. Reload to try again."}</ErrorText>
      {workouts.isSuccess && all.length === 0 && (
        <p className="text-sm text-muted">No finished workouts yet. They show up here once you finish one.</p>
      )}
      {profile.data && (
        <WorkoutList
          workouts={all}
          timeZone={profile.data.timezone}
          selection={selected ? { ids: selected, onToggle: toggle } : undefined}
        />
      )}
      {workouts.hasNextPage && (
        <div>
          <Button
            type="button"
            variant="secondary"
            disabled={workouts.isFetchingNextPage}
            onClick={() => void workouts.fetchNextPage()}
          >
            {workouts.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
      <ErrorText>{workouts.isFetchNextPageError && "Could not load more. Try again."}</ErrorText>
      {selected && all.length > 0 && <HistoryActions ids={[...selected]} onDone={() => setSelected(null)} />}
    </div>
  );
}
