import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import { checkInDue, LIFE_AREA_NAMES, type LifeArea } from "@/lib/life-areas";
import { useProfile } from "@/lib/profile";
import { addDays, dayKey } from "@/lib/schedule";

const KEY = ["weekly-check-ins"] as const;
const client = api["weekly-check-ins"];

/** Scores to save: per area a score, or sub-area scores. */
export type CheckInBody = Partial<Record<LifeArea, { score?: number; parts?: Record<string, number> }>>;

/** The last year of weekly check-ins, oldest first. */
export function useWeeklyCheckIns() {
  const timeZone = useProfile().data?.timezone;
  const today = timeZone ? dayKey(new Date(), timeZone) : undefined;
  return useQuery({
    queryKey: [...KEY, today],
    queryFn: async () => (await ok(client.$get({ query: { from: addDays(today!, -366), to: today! } }))).json(),
    enabled: Boolean(today),
  });
}

export type WeeklyCheckIn = NonNullable<ReturnType<typeof useWeeklyCheckIns>["data"]>[number];

/** Whether this week's check-in is still to do, and the day it was due. */
export function useCheckInDue() {
  const profile = useProfile().data;
  const checkIns = useWeeklyCheckIns();
  if (!profile || !checkIns.data) return null;
  const today = dayKey(new Date(), profile.timezone);
  return { today, ...checkInDue(today, profile.checkInDay, checkIns.data.at(-1)?.day) };
}

export function useSaveWeeklyCheckIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ day, body }: { day: string; body: CheckInBody }) =>
      (await ok(client[":day"].$put({ param: { day }, json: body }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

export function useDeleteWeeklyCheckIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (day: string) => ok(client[":day"].$delete({ param: { day } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}

/** "7", "7.3": whole scores stay whole. */
export const formatLife = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "+1.5", "−2", "0": signed change from the previous check-in. */
export function formatChange(n: number) {
  const r = Math.round(n * 10) / 10;
  if (r === 0) return "0";
  return `${r > 0 ? "+" : "−"}${formatLife(Math.abs(r))}`;
}

export { LIFE_AREA_NAMES };
