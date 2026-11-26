import { useQuery } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";

/** The whole exercise library, cached for the session. */
export function useExercises() {
  return useQuery({
    queryKey: ["exercises"],
    queryFn: async () => (await ok(api.exercises.$get())).json(),
    staleTime: 5 * 60_000,
  });
}

/** Exercises whose name contains every word of `search`, optionally for one muscle. */
export function filterExercises<T extends { name: string; primaryMuscle: string | null }>(
  exercises: T[],
  search: string,
  muscle = "",
) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return exercises.filter((e) => {
    if (muscle && e.primaryMuscle !== muscle) return false;
    const name = e.name.toLowerCase();
    return words.every((w) => name.includes(w));
  });
}
