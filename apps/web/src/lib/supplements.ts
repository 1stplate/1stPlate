import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { useProfile } from "@/lib/profile";
import { dayKey } from "@/lib/schedule";

export type Supplement = InferResponseType<typeof api.supplements.$get, 200>[number];
export type SupplementBody = InferRequestType<(typeof api.supplements)[":id"]["$put"]>["json"];

export const supplementsKey = ["supplements"] as const;
/** Servings taken; routine ticks change these too. */
export const intakesKey = ["supplements", "intakes"] as const;

/** "5 g", or "" with no dose. */
export const formatDose = (dose: number | null, unit: string | null) =>
  dose === null || unit === null ? "" : `${Number(dose.toFixed(3))} ${unit}`;

export function useSupplements() {
  return useQuery({
    queryKey: supplementsKey,
    queryFn: async () => (await ok(api.supplements.$get({ query: {} }))).json(),
  });
}

/** Create a supplement (no `id`) or replace one. */
export function useSaveSupplement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id?: string; body: SupplementBody }) =>
      id
        ? (await ok(api.supplements[":id"].$put({ param: { id }, json: body }))).json()
        : (await ok(api.supplements.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supplementsKey });
      void queryClient.invalidateQueries({ queryKey: ["routines"] });
    },
  });
}

/** Delete a supplement; routines that include it lose that item. */
export function useDeleteSupplement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ok(api.supplements[":id"].$delete({ param: { id } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supplementsKey });
      void queryClient.invalidateQueries({ queryKey: ["routines"] });
    },
  });
}

/** Servings taken today in the user's time zone, newest first. */
export function useIntakesToday() {
  const timeZone = useProfile().data?.timezone;
  const today = timeZone ? dayKey(new Date(), timeZone) : undefined;
  return useQuery({
    queryKey: [...intakesKey, today],
    queryFn: async () => (await ok(api.supplements.intakes.$get({ query: { from: today!, to: today! } }))).json(),
    enabled: Boolean(today),
  });
}

export function useTakeSupplement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (supplementId: string) =>
      (await ok(api.supplements.intakes.$post({ json: { id: crypto.randomUUID(), supplementId } }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: intakesKey }),
  });
}

export function useRemoveIntake() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ok(api.supplements.intakes[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: intakesKey }),
  });
}
