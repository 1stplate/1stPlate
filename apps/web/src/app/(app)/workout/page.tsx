"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { WorkoutLogger } from "@/components/workout-logger";
import { Button, ErrorText } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { useCurrentWorkout, useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

export default function WorkoutPage() {
  const profile = useProfile();
  const current = useCurrentWorkout();

  if (current.isError || profile.isError) {
    return <ErrorText>Could not load your workout. Reload to try again.</ErrorText>;
  }
  if (!current.isSuccess || !profile.data) return <p className="text-sm text-zinc-500">Loading…</p>;
  if (current.data) {
    return <WorkoutLogger key={current.data.id} workout={current.data} unit={profile.data.unitSystem} />;
  }
  return <StartScreen timeZone={profile.data.timezone} />;
}

/** "54 min" or "1 h 12 min". */
function formatLength(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}

function StartScreen({ timeZone }: { timeZone: string }) {
  const start = useStartWorkout();
  const routines = useQuery({
    queryKey: ["routines"],
    queryFn: async () => (await ok(api.routines.$get())).json(),
  });
  const recent = useQuery({
    queryKey: ["workouts", "recent"],
    queryFn: async () => (await ok(api.workouts.$get({ query: { limit: "10" } }))).json(),
  });
  const day = new Intl.DateTimeFormat(undefined, { timeZone, weekday: "short", day: "numeric", month: "short" });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Workout</h1>
        <div>
          <Button type="button" disabled={start.isPending} onClick={() => start.mutate(undefined)}>
            Start an empty workout
          </Button>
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
        {routines.isPending && <p className="text-sm text-zinc-500">Loading routines…</p>}
        <ErrorText>{routines.isError && "Could not load routines."}</ErrorText>
        {routines.data?.length === 0 && (
          <p className="text-sm text-zinc-500">
            No routines yet. <Link href="/routines/new" className="underline">Create one</Link> to start
            a workout with its exercises and sets filled in.
          </p>
        )}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {routines.data?.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{r.name}</span>
                <span className="block truncate text-sm text-zinc-500">
                  {r.exercises.length === 0 ? "No exercises" : r.exercises.join(", ")}
                </span>
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={start.isPending}
                onClick={() => start.mutate(r.id)}
              >
                Start
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Recent workouts</h2>
        {recent.isPending && <p className="text-sm text-zinc-500">Loading…</p>}
        <ErrorText>{recent.isError && "Could not load recent workouts."}</ErrorText>
        {recent.data?.length === 0 && <p className="text-sm text-zinc-500">Finished workouts show up here.</p>}
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {recent.data?.map((w) => (
            <li key={w.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{w.name}</span>
                <span className="shrink-0 text-sm text-zinc-500">{day.format(new Date(w.startedAt))}</span>
              </div>
              <p className="truncate text-sm text-zinc-500">
                {formatLength(Date.parse(w.endedAt!) - Date.parse(w.startedAt))} · {w.setCount}{" "}
                {w.setCount === 1 ? "set" : "sets"} · {w.exercises.join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
