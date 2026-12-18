import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ok } from "@/lib/api";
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
  read_failed: "Could not read the label. Try again, or fill it in yourself.",
  busy: "Busy right now. Try again in a moment.",
};

export class ScanError extends Error {}

/** Read a nutrition label photo. Multipart, so it goes through fetch rather than the typed client. */
export function useReadLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File): Promise<LabelDraft> => {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/v1/scan/label", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as LabelDraft & { error?: string };
      if (!res.ok) throw new ScanError(scanErrors[body.error ?? ""] ?? "Could not scan. Try again.");
      return body;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: scanKey }),
  });
}
