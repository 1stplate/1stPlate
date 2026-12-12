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

export const STRESS = [
  { score: -2, label: "Very low" },
  { score: -1, label: "Low" },
  { score: 0, label: "Moderate" },
  { score: 1, label: "High" },
  { score: 2, label: "Very high" },
] as const;

/** A daily check-in: one score a day with an optional note. */
export type CheckInKind = "mood" | "stress";

/** How each kind is scored and shown. */
export const CHECK_INS = {
  mood: {
    title: "Mood",
    options: MOODS,
    format: formatMood,
    /** Mood runs from bad (−2) through okay (0) to good (2). */
    higherIsBetter: true,
    question: (today: boolean) => (today ? "How are you feeling?" : "How were you feeling?"),
    answer: (label: string) => `Feeling ${label.toLowerCase()}`,
  },
  stress: {
    title: "Stress",
    options: STRESS,
    format: formatMood,
    /** Stress runs from very low (−2) through moderate (0) to very high (2). */
    higherIsBetter: false,
    question: (today: boolean) => (today ? "How stressed are you?" : "How stressed were you?"),
    answer: (label: string) => `${label} stress`,
  },
} as const;

export const scoreLabel = (kind: CheckInKind, score: number) =>
  CHECK_INS[kind].options.find((o) => o.score === score)?.label ?? "";

const client = (kind: CheckInKind) => (kind === "mood" ? api.mood : api.stress);
const keyOf = (kind: CheckInKind) => [kind] as const;

/** Today's day key in the user's time zone. */
export function useToday() {
  const timeZone = useProfile().data?.timezone;
  return timeZone ? dayKey(new Date(), timeZone) : undefined;
}

/** Check-ins from `days - 1` days ago through today, oldest first. */
export function useScores(kind: CheckInKind, days = 1) {
  const today = useToday();
  const from = today && addDays(today, -(days - 1));
  return useQuery({
    queryKey: [...keyOf(kind), from, today],
    queryFn: async () => (await ok(client(kind).$get({ query: { from: from!, to: today! } }))).json(),
    enabled: Boolean(today),
  });
}

/** One day's check-in, or null with none. */
export function useScoreOn(kind: CheckInKind, day: string | undefined) {
  return useQuery({
    queryKey: [...keyOf(kind), day, day],
    queryFn: async () => (await ok(client(kind).$get({ query: { from: day!, to: day! } }))).json(),
    enabled: Boolean(day),
    select: (rows) => rows[0] ?? null,
  });
}

export function useSaveScore(kind: CheckInKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ day, score, note }: { day: string; score: number; note?: string | null }) =>
      (await ok(client(kind)[":day"].$put({ param: { day }, json: { score, note: note ?? null } }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keyOf(kind) }),
  });
}

export const useMoods = (days = 1) => useScores("mood", days);
export const useCheckIn = () => useSaveScore("mood");
