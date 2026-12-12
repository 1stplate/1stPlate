import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";

export type PhotoList = InferResponseType<typeof api.photos.$get, 200>;
export type Photo = PhotoList["photos"][number];
export type Pose = Photo["pose"];

export const POSES: Pose[] = ["front", "side", "back", "other"];
export const POSE_LABELS: Record<Pose, string> = { front: "Front", side: "Side", back: "Back", other: "Other" };

export const photoSrc = (id: string, size: "thumb" | "full") => `/api/v1/photos/${id}/image?size=${size}`;

export function usePhotos() {
  return useQuery({
    queryKey: ["photos"],
    queryFn: async () => (await ok(api.photos.$get())).json(),
  });
}

const uploadErrors: Record<string, string> = {
  limit_reached: "You've reached today's photo limit.",
  not_an_image: "That file isn't a photo we can read.",
  busy: "Lots of photos are being uploaded right now. Try again in a moment.",
  body_too_large: "That photo is too large (15 MB at most).",
  uploads_unavailable: "Photo uploads aren't available here yet.",
};

export class UploadError extends Error {}

/** Upload one photo. Multipart, so it goes through fetch rather than the typed client. */
export function useUploadPhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, pose, takenAt }: { file: File; pose: Pose; takenAt: string }) => {
      const form = new FormData();
      form.set("file", file);
      form.set("id", crypto.randomUUID());
      form.set("pose", pose);
      form.set("takenAt", takenAt);
      const res = await fetch("/api/v1/photos", { method: "POST", body: form });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new UploadError(uploadErrors[body.error ?? ""] ?? "Could not upload. Try again.");
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["photos"] }),
  });
}

export function useDeletePhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await ok(api.photos[":id"].$delete({ param: { id } }))).json(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["photos"] }),
  });
}

export function useUpdatePhoto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...json }: { id: string; pose?: Pose; takenAt?: string }) =>
      (await ok(api.photos[":id"].$patch({ param: { id }, json }))).json(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["photos"] }),
  });
}

/** The calendar day (YYYY-MM-DD) a moment falls on in a time zone. */
export const dayIn = (iso: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
