import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";

export type SavedKey = NonNullable<InferResponseType<(typeof api)["ai-key"]["$get"], 200>["key"]>;
export type KeyInput = InferRequestType<(typeof api)["ai-key"]["$put"]>["json"];

const KEY = ["ai-key"];

/** The person's own AI key (never the key itself). */
export function useAiKey() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await ok(api["ai-key"].$get())).json() });
}

/** Why a key wasn't saved: the API's error code and detail. */
export class KeyError extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(code);
  }
}

/** The coach and scans switch keys, so their status reloads too. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: KEY });
    void queryClient.invalidateQueries({ queryKey: ["coach"] });
    void queryClient.invalidateQueries({ queryKey: ["scan"] });
  };
}

export function useSaveAiKey() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (json: KeyInput) => {
      const res = await api["ai-key"].$put({ json });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
        throw new KeyError(body?.error ?? "failed", body?.detail);
      }
      return res.json();
    },
    onSuccess: refresh,
  });
}

export function useRemoveAiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async () => ok(api["ai-key"].$delete()), onSuccess: refresh });
}
