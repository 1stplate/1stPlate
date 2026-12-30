import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { useToday } from "@/lib/mood";
import { addDays } from "@/lib/schedule";
import type { Span } from "@/lib/trend";

export type Night = InferResponseType<typeof api.sleep.$get, 200>[number];
export type NewNight = InferRequestType<(typeof api.sleep)[":day"]["$put"]>["json"];

/** Nights from the last `days` days, oldest first. */
export function useNights(days: number) {
  const today = useToday();
  const from = today && addDays(today, -(days - 1));
  return useQuery({
    queryKey: ["sleep", from, today],
    queryFn: async () => (await ok(api.sleep.$get({ query: { from: from!, to: today! } }))).json(),
    enabled: Boolean(today),
  });
}

/** Nights between two days, oldest first. The last range stays up while a new one loads. */
export function useNightsIn({ from, to }: Span) {
  return useQuery({
    queryKey: ["sleep", from, to],
    queryFn: async () => (await ok(api.sleep.$get({ query: { from, to } }))).json(),
    placeholderData: keepPreviousData,
  });
}

/** The night someone woke from on `day`, or null when it isn't logged. */
export function useNightOn(day: string) {
  return useQuery({
    queryKey: ["sleep", day, day],
    queryFn: async () => (await ok(api.sleep.$get({ query: { from: day, to: day } }))).json(),
    select: (rows) => rows[0] ?? null,
  });
}

export function useSleepMutations() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["sleep"] });
  return {
    save: useMutation({
      mutationFn: async ({ day, night }: { day: string; night: NewNight }) =>
        (await ok(api.sleep[":day"].$put({ param: { day }, json: night }))).json(),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: async (day: string) => {
        await ok(api.sleep[":day"].$delete({ param: { day } }));
      },
      onSuccess,
    }),
  };
}
