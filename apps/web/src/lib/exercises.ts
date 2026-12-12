import { useQuery } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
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

/** Exercises whose name contains every word of `search`, optionally for one muscle and one category. */
export function filterExercises<T extends { name: string; primaryMuscle: string | null; category: string | null }>(
  exercises: T[],
  search: string,
  muscle = "",
  category = "",
) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return exercises.filter((e) => {
    if (muscle && e.primaryMuscle !== muscle) return false;
    if (category && e.category !== category) return false;
    const name = e.name.toLowerCase();
    return words.every((w) => name.includes(w));
  });
}
