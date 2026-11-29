import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { addDays, dayKey } from "@/lib/schedule";

export const MOODS = [
  { score: 1, label: "Awful" },
  { score: 2, label: "Low" },
  { score: 3, label: "Okay" },
  { score: 4, label: "Good" },
  { score: 5, label: "Great" },
] as const;
export const moodLabel = (score: number) => MOODS.find((m) => m.score === score)?.label ?? "";

const moodKey = ["mood"] as const;

/** Today's day key in the user's time zone. */
export function useToday() {
  const timeZone = useProfile().data?.timezone;
  return timeZone ? dayKey(new Date(), timeZone) : undefined;
}

/** Check-ins from `days - 1` days ago through today, oldest first. */
export function useMoods(days = 1) {
  const today = useToday();
  const from = today && addDays(today, -(days - 1));
  return useQuery({
    queryKey: [...moodKey, from, today],
    queryFn: async () => (await ok(api.mood.$get({ query: { from: from!, to: today! } }))).json(),
    enabled: Boolean(today),
  });
}

export function useCheckIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ day, score, note }: { day: string; score: number; note?: string | null }) =>
      (await ok(api.mood[":day"].$put({ param: { day }, json: { score, note: note ?? null } }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: moodKey }),
  });
}
