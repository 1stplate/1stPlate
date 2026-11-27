"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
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

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">History</h1>
      {(workouts.isPending || profile.isPending) && <p className="text-sm text-zinc-500">Loading…</p>}
      <ErrorText>{(workouts.isError || profile.isError) && "Could not load your history. Reload to try again."}</ErrorText>
      {workouts.isSuccess && all.length === 0 && (
        <p className="text-sm text-zinc-500">No finished workouts yet. They show up here once you finish one.</p>
      )}
      {profile.data && <WorkoutList workouts={all} timeZone={profile.data.timezone} />}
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
    </div>
  );
}
