import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { addDays, dayKey } from "@/lib/schedule";

export const MOODS = [
  { score: -2, label: "Awful" },
  { score: -1, label: "Low" },
  { score: 0, label: "Okay" },
  { score: 1, label: "Good" },
  { score: 2, label: "Great" },
] as const;
/** "−2", "0", "+1.4": signed, so the distance from 0 reads at a glance. */
export const formatMood = (score: number, digits = 0) => {
  const s = Math.abs(score).toFixed(digits);
  return Number(s) === 0 ? s : `${score < 0 ? "−" : "+"}${s}`;
};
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

/** One day's check-in, or null with none. */
export function useMoodOn(day: string | undefined) {
  return useQuery({
    queryKey: [...moodKey, day, day],
    queryFn: async () => (await ok(api.mood.$get({ query: { from: day!, to: day! } }))).json(),
    enabled: Boolean(day),
    select: (rows) => rows[0] ?? null,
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
