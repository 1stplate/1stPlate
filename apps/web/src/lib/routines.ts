import { useQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { addDays, dayKey, occurrenceStatus } from "@/lib/schedule";
import { useNow } from "@/lib/workouts";

export type RoutineSummary = InferResponseType<typeof api.routines.$get, 200>[number];
export type Occurrence = InferResponseType<typeof api.routines.schedule.$get, 200>[number];

export const routinesKey = ["routines"] as const;
export const scheduleKey = ["routines", "schedule"] as const;

/** Every routine, in the user's order. */
export function useRoutines() {
  return useQuery({
    queryKey: routinesKey,
    queryFn: async () => (await ok(api.routines.$get())).json(),
  });
}

/** Scheduled routines from `daysBack` days ago through `daysAhead` days from today, oldest first. */
export function useSchedule(daysBack = 0, daysAhead = 0) {
  const timeZone = useProfile().data?.timezone;
  const today = timeZone ? dayKey(new Date(), timeZone) : undefined;
  const from = today && addDays(today, -daysBack);
  const to = today && addDays(today, daysAhead);
  return useQuery({
    queryKey: [...scheduleKey, from, to],
    queryFn: async () => (await ok(api.routines.schedule.$get({ query: { from: from!, to: to! } }))).json(),
    enabled: Boolean(today),
    refetchInterval: 5 * 60_000,
  });
}

/** How many of today's routines are due now or past due. Rechecked every minute. */
export function useDueCount() {
  const timeZone = useProfile().data?.timezone;
  const schedule = useSchedule();
  const now = useNow(60_000);
  if (!timeZone || !schedule.data) return 0;
  const today = dayKey(new Date(now), timeZone);
  return schedule.data.filter((o) => {
    const status = occurrenceStatus(o, now, today);
    return status === "due" || status === "overdue";
  }).length;
}
