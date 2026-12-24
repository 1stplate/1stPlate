import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ok } from "@/lib/api";

export type WorkoutDetail = InferResponseType<(typeof api.workouts)[":id"]["$get"], 200>;

export const currentWorkoutKey = ["workouts", "current"] as const;

/** The workout in progress, or null. */
export function useCurrentWorkout() {
  return useQuery({
    queryKey: currentWorkoutKey,
    queryFn: async () => (await ok(api.workouts.current.$get())).json(),
  });
}

/** Thrown when a workout is already in progress. */
export class WorkoutInProgress extends Error {}

/** Start a workout (empty, or from a template) and open the logger. */
export function useStartWorkout() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (from?: { templateId?: string; routineId?: string; routineDay?: string; programSessionId?: string }) => {
      const res = await api.workouts.$post({ json: { id: crypto.randomUUID(), ...from } });
      // Thrown inside the route's transaction, so the typed client does not list it.
      if ((res.status as number) === 409) {
        const body = (await res.clone().json()) as { error?: string };
        if (body.error === "workout_in_progress") throw new WorkoutInProgress();
      }
      return (await ok(Promise.resolve(res))).json();
    },
    onSuccess: (workout) => {
      queryClient.setQueryData(currentWorkoutKey, workout);
      router.push("/fitness/workout");
    },
    onError: (err) => {
      if (err instanceof WorkoutInProgress) void queryClient.invalidateQueries({ queryKey: currentWorkoutKey });
    },
  });
}

/** The current time, refreshed every `ms` milliseconds. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}
