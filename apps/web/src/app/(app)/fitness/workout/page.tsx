"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PrimaryAction } from "@/components/primary-action";
import { WorkoutLogger } from "@/components/workout-logger";
import { Button, ErrorText } from "@/components/ui";
import { WorkoutList } from "@/components/workout-list";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { useRoutines } from "@/lib/routines";
import { useCurrentWorkout, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

export default function WorkoutPage() {
  const profile = useProfile();
  const current = useCurrentWorkout();

  if (current.isError || profile.isError) {
    return <ErrorText>Could not load your workout. Reload to try again.</ErrorText>;
  }
  if (!current.isSuccess || !profile.data) return <p className="text-sm text-muted">Loading…</p>;
  if (current.data) {
    return (
      <WorkoutLogger
        key={current.data.id}
        workout={current.data}
        unit={profile.data.unitSystem}
        timeZone={profile.data.timezone}
      />
    );
  }
  return <StartScreen timeZone={profile.data.timezone} />;
}

function StartScreen({ timeZone }: { timeZone: string }) {
  const start = useStartWorkout();
  const routines = useRoutines();
  const workoutRoutines = routines.data?.filter((r) => r.exercises.length > 0);
  const recent = useQuery({
    queryKey: ["workouts", "recent"],
    queryFn: async () => (await ok(api.workouts.$get({ query: { limit: "5" } }))).json(),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Workout</h1>
          <PrimaryAction
            label="Start an empty workout"
            short="Start"
            disabled={start.isPending}
            onClick={() => start.mutate(undefined)}
          />
        </div>
        <ErrorText>
          {start.isError &&
            (start.error instanceof WorkoutInProgress
              ? "A workout is already in progress."
              : "Could not start the workout. Try again.")}
        </ErrorText>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Start from a routine</h2>
        {routines.isPending && <p className="text-sm text-muted">Loading routines…</p>}
        <ErrorText>{routines.isError && "Could not load routines."}</ErrorText>
        {workoutRoutines?.length === 0 && (
          <p className="text-sm text-muted">
            No routines yet. <Link href="/dashboard/routines/new" className="underline">Create one</Link> to start
            a workout with its exercises and sets filled in.
          </p>
        )}
        <ul className="divide-y divide-line">
          {workoutRoutines?.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{r.name}</span>
                <span className="block truncate text-sm text-muted">
                  {r.exercises.length === 0 ? "No exercises" : r.exercises.join(", ")}
                </span>
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={start.isPending}
                onClick={() => start.mutate({ routineId: r.id })}
              >
                Start
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Recent workouts</h2>
        {recent.isPending && <p className="text-sm text-muted">Loading…</p>}
        <ErrorText>{recent.isError && "Could not load recent workouts."}</ErrorText>
        {recent.data?.length === 0 && <p className="text-sm text-muted">Finished workouts show up here.</p>}
        {recent.data && recent.data.length > 0 && (
          <>
            <WorkoutList workouts={recent.data} timeZone={timeZone} />
            <Link href="/fitness/history" className="text-sm font-medium hover:underline">
              All workouts →
            </Link>
          </>
        )}
      </section>
    </div>
  );
}
