import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import type { Metric } from "@/lib/metrics";

export type { Metric };

/** Newest first. */
export function useMeasurements(metric: Metric | `blood:${string}`, limit = 60) {
  return useQuery({
    queryKey: ["measurements", metric, limit],
    queryFn: async () =>
      (await ok(api.measurements.$get({ query: { metric, limit: String(limit) } }))).json(),
  });
}

/** Record a weigh-in: body mass in kg and/or body fat as a fraction, at the same moment. */
export function useLogBody() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ weightKg, bodyFat }: { weightKg?: number | null; bodyFat?: number | null }) => {
      const recordedAt = new Date().toISOString();
      const entries: { metric: Metric; value: number }[] = [];
      if (weightKg != null) entries.push({ metric: "body_mass", value: weightKg });
      if (bodyFat != null) entries.push({ metric: "body_fat", value: bodyFat });
      for (const e of entries) {
        await ok(api.measurements.$post({ json: { id: crypto.randomUUID(), ...e, recordedAt } }));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["measurements"] });
      queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

/** Body fat typed as a percentage ("18.5") → fraction; null when empty, undefined when it does not parse. */
export function parseBodyFat(text: string) {
  const t = text.trim().replace(/%$/, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 1 && n <= 75 ? Number((n / 100).toFixed(4)) : undefined;
}

export const formatBodyFat = (ratio: number) => `${Number((ratio * 100).toFixed(1))}%`;

/** Record one value of any metric now, e.g. a tape measurement in metres. */
export function useLogMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ metric, value }: { metric: Metric; value: number }) =>
      (
        await ok(
          api.measurements.$post({
            json: { id: crypto.randomUUID(), metric, value, recordedAt: new Date().toISOString() },
          }),
        )
      ).json(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["measurements"] });
      queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}
