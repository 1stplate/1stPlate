import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
import type { Food } from "@/lib/food";
import type { LabelDraft } from "@/lib/label";

export const scanKey = ["scan"] as const;

/** Whether photo scans are available and turned on, and today's usage. */
export function useScanStatus() {
  return useQuery({ queryKey: scanKey, queryFn: async () => (await ok(api.scan.$get())).json() });
}

/** Turn photo scans on or off for this account. */
export function useSetScans() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (aiPhotos: boolean) => (await ok(api.profile.$patch({ json: { aiPhotos } }))).json(),
    onSuccess: (data) => {
      queryClient.setQueryData(["profile"], data);
      void queryClient.invalidateQueries({ queryKey: scanKey });
    },
  });
}

const scanErrors: Record<string, string> = {
  not_a_label: "That doesn't look like a nutrition label. Try again closer up.",
  not_an_image: "That file isn't a photo.",
  body_too_large: "That photo is too large (15 MB at most).",
  limit_reached: "You've used today's scans.",
  no_food: "Couldn't see any food in that photo.",
  read_failed: "Could not read the photo. Try again.",
  busy: "Busy right now. Try again in a moment.",
};

export class ScanError extends Error {}

/** Send a photo to be read. Multipart, so it goes through fetch rather than the typed client. */
function useScan<T>(path: "label" | "meal") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<T> => {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/v1/scan/${path}`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new ScanError(scanErrors[body.error ?? ""] ?? "Could not scan. Try again.");
      return body;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: scanKey }),
  });
}

/** Read a nutrition label photo into a draft food. */
export const useReadLabel = () => useScan<LabelDraft>("label");

export type MealItem = { name: string; massKg: number; matches: Food[] };
/** Read a meal photo into foods to log. */
export const useReadMeal = () => useScan<{ items: MealItem[]; label: LabelDraft | null }>("meal");
