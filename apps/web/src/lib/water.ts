import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { addDays, dayKey, zonedInstant } from "@/lib/schedule";

export type NutritionTarget = InferResponseType<typeof api.nutrition.target.$get, 200>;
export const targetKey = ["nutrition", "target"] as const;
export const waterKey = ["measurements", "water"] as const;

export function useNutritionTarget() {
  return useQuery({
    queryKey: targetKey,
    queryFn: async () => (await ok(api.nutrition.target.$get())).json(),
  });
}

/** Today's drinks in the user's time zone, newest first, and their total in litres. */
export function useWaterToday() {
  const timeZone = useProfile().data?.timezone;
  const today = timeZone ? dayKey(new Date(), timeZone) : undefined;
  const query = useQuery({
    queryKey: [...waterKey, today],
    queryFn: async () => {
      const from = zonedInstant(today!, "00:00", timeZone!).toISOString();
      const to = zonedInstant(addDays(today!, 1), "00:00", timeZone!).toISOString();
      return (await ok(api.measurements.$get({ query: { metric: "water", limit: "200", from, to } }))).json();
    },
    enabled: Boolean(today),
  });
  const total = (query.data ?? []).reduce((n, d) => n + d.value, 0);
  return { ...query, total };
}

export function useLogWater() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (litres: number) =>
      (
        await ok(
          api.measurements.$post({
            json: { id: crypto.randomUUID(), metric: "water", value: litres, recordedAt: new Date().toISOString() },
          }),
        )
      ).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: waterKey }),
  });
}

export function useRemoveWater() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ok(api.measurements[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: waterKey }),
  });
}
