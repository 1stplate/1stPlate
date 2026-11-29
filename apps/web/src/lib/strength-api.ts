import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";

export type StrengthSummary = InferResponseType<typeof api.strength.$get, 200>;
export type StrengthLift = StrengthSummary["lifts"][number];

export function useStrength() {
  return useQuery({
    queryKey: ["strength"],
    queryFn: async () => (await ok(api.strength.$get())).json(),
  });
}

const videoErrors: Record<string, string> = {
  not_a_video: "Use an MP4, MOV or WebM video.",
  body_too_large: "That video is too large (200 MB at most). Trim it to the set.",
  already_pending: "This lift is already waiting for review.",
  not_elite: "This set isn't at Elite level.",
  uploads_unavailable: "Video uploads aren't available here yet.",
};

/** Send a video of an Elite set. Raw body, so it goes through fetch rather than the typed client. */
export function useSubmitReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ setId, file }: { setId: string; file: File }) => {
      const res = await fetch(`/api/v1/strength/reviews?setId=${encodeURIComponent(setId)}`, {
        method: "POST",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(videoErrors[body.error ?? ""] ?? "Could not upload. Try again.");
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["strength"] }),
  });
}

export function useWithdrawReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await ok(api.strength.reviews[":id"].$delete({ param: { id } }))).json(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["strength"] }),
  });
}
