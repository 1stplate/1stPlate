import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";

export type SavedKey = NonNullable<InferResponseType<(typeof api)["ai-key"]["$get"], 200>["key"]>;
export type KeyInput = InferRequestType<(typeof api)["ai-key"]["$put"]>["json"];
export type ModelsInput = InferRequestType<(typeof api)["ai-key"]["models"]["$post"]>["json"];
export type ModelOption = InferResponseType<(typeof api)["ai-key"]["models"]["$post"], 200>["models"][number];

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

async function orKeyError<T extends Response>(res: T) {
  if (res.ok) return res;
  const body = (await res.json().catch(() => null)) as { error?: string; detail?: string } | null;
  throw new KeyError(body?.error ?? "failed", body?.detail);
}

/** The models a key can use. Without a key: the saved one's. */
export async function fetchModels(json: ModelsInput) {
  const res = await orKeyError(await api["ai-key"].models.$post({ json }));
  return ((await res.json()) as { models: ModelOption[] }).models;
}

/** The models the saved key can use. */
export function useSavedModels(saved: SavedKey) {
  return useQuery({
    queryKey: [...KEY, "models", saved.provider, saved.baseUrl, saved.hint],
    queryFn: () => fetchModels({ provider: saved.provider, baseUrl: saved.baseUrl }),
    enabled: saved.readable,
    staleTime: 10 * 60_000,
    retry: false,
  });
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
      await orKeyError(await api["ai-key"].$put({ json }));
    },
    onSuccess: refresh,
  });
}

export function useRemoveAiKey() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: async () => ok(api["ai-key"].$delete()), onSuccess: refresh });
}

const PENDING = "1stplate-openrouter";
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** OpenRouter only sends people back to https or this computer, which is also where hashing works. */
export const canUseOpenRouter = () => window.isSecureContext;

/** Go to OpenRouter to sign in. It comes back to /coach/ai/openrouter with a code. */
export async function goToOpenRouter() {
  const verifier = random();
  const state = random();
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  const query = new URLSearchParams({
    callback_url: `${window.location.origin}/coach/ai/openrouter`,
    code_challenge: challenge,
    code_challenge_method: "S256",
    key_label: "1stPlate",
    state,
  });
  window.location.assign(`https://openrouter.ai/auth?${query}`);
}

/** Finish signing in from the address OpenRouter sent the person back to. Works once, and only in the tab that started it. */
export function useFinishOpenRouter() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (search: string) => {
      const query = new URLSearchParams(search);
      const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? "null") as { verifier: string; state: string } | null;
      sessionStorage.removeItem(PENDING);
      const code = query.get("code");
      if (!code || !pending || query.get("state") !== pending.state) throw new KeyError("sign_in_failed");
      await orKeyError(await api["ai-key"].openrouter.$post({ json: { code, verifier: pending.verifier } }));
    },
    onSuccess: refresh,
  });
}
