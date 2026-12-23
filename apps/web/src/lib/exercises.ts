import { useQuery } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import { searchExercises } from "@/lib/exercise-search";
import { capitalize, trackingTypeLabels } from "@/lib/labels";

/** The whole exercise library, cached for the session. */
export function useExercises() {
  return useQuery({
    queryKey: ["exercises"],
    queryFn: async () => (await ok(api.exercises.$get())).json(),
    staleTime: 5 * 60_000,
  });
}

/** Ids of the exercises in the user's latest workouts, most recent first. */
export function useRecentExercises() {
  return useQuery({
    queryKey: ["exercises", "recent"],
    queryFn: async () => (await ok(api.exercises.recent.$get())).json(),
  });
}

/** The categories in use ("strength", "outdoor", "water sports", ...), sorted, for a filter. */
export const categoriesOf = (exercises: { category: string | null }[]) =>
  [...new Set(exercises.flatMap((e) => (e.category ? [e.category] : [])))].sort();

/** Second line under an exercise's name: muscle and equipment, else its category and what it tracks. */
export const exerciseSubtitle = (e: {
  primaryMuscle: string | null;
  equipment: string | null;
  category: string | null;
  trackingType: keyof typeof trackingTypeLabels;
}) =>
  [e.primaryMuscle, e.equipment].filter(Boolean).map((s) => capitalize(s!)).join(" · ") ||
  [e.category && capitalize(e.category), trackingTypeLabels[e.trackingType]].filter(Boolean).join(" · ");

/** Exercises matching `search` (see searchExercises), optionally for one muscle and one category. */
export function filterExercises<T extends { name: string; primaryMuscle: string | null; category: string | null }>(
  exercises: T[],
  search: string,
  muscle = "",
  category = "",
) {
  return searchExercises(
    exercises.filter((e) => (!muscle || e.primaryMuscle === muscle) && (!category || e.category === category)),
    search,
  );
}
