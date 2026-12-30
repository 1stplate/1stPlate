import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useRouter } from "next/navigation";
import { api, ok } from "@/lib/api";
import type { ProgramBody } from "@/lib/program-data";

export type CoachStatus = InferResponseType<typeof api.coach.$get, 200>;
export type Chat = InferResponseType<(typeof api.coach.chats)[":id"]["$get"], 200>;
export type Change = Chat["messages"][number]["changes"][number];

const STATUS = ["coach"];
const CHATS = ["coach", "chats"];
const chatKey = (id: string) => ["coach", "chats", id];

/** The coach is on and can answer: Pro or Athlete on this instance's key, or the person's own key. */
export const coachReady = (s: CoachStatus) => s.enabled && s.available && (s.ownKey || s.today.limit !== 0);

export function useCoachStatus() {
  return useQuery({ queryKey: STATUS, queryFn: async () => (await ok(api.coach.$get())).json() });
}

export function useSetCoach() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) => (await ok(api.coach.$put({ json: { enabled } }))).json(),
    onSuccess: (status) => queryClient.setQueryData(STATUS, status),
  });
}

export function useChats() {
  return useQuery({ queryKey: CHATS, queryFn: async () => (await ok(api.coach.chats.$get())).json() });
}

/** A chat; polls while a reply is still being written somewhere else (another tab). */
export function useChat(id: string) {
  return useQuery({
    queryKey: chatKey(id),
    queryFn: async () => {
      const res = await api.coach.chats[":id"].$get({ param: { id } });
      if (res.status === 404) return null;
      return (await ok(Promise.resolve(res))).json();
    },
    refetchInterval: (q) => (q.state.data?.running ? 2000 : false),
  });
}

export function useNewChat() {
  const queryClient = useQueryClient();
  return useMutation({
    /** `clientId`: a client the chat is about. */
    mutationFn: async (clientId?: string) => (await ok(api.coach.chats.$post({ json: { clientId } }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHATS }),
  });
}

export function useDeleteChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => ok(api.coach.chats[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHATS }),
  });
}

export function useDeleteAllChats() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => ok(api.coach.chats.$delete()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["coach"] }),
  });
}

/** Undo a change, or confirm or decline a delete. The coach's changes touch any data, so everything reloads. */
export function useSettleChange(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "undo" | "confirm" | "decline" }) => {
      const route = api.coach.changes[":id"];
      const res = await (action === "undo" ? route.undo : action === "confirm" ? route.confirm : route.decline).$post({ param: { id } });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "failed");
      return (await res.json()) as Change;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chatKey(chatId) });
      void queryClient.invalidateQueries({ queryKey: ["coach", "drafts"] });
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "coach" });
    },
  });
}

const draftKey = (id: string) => ["coach", "drafts", id];

/** A program the AI drafted for a client, or null when it's gone. */
export function useProgramDraft(id: string) {
  return useQuery({
    queryKey: draftKey(id),
    queryFn: async () => {
      const res = await api.coach.drafts[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}

/** Save the coach's edits to a draft. */
export function useSaveDraft(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (json: ProgramBody) => (await ok(api.coach.drafts[":id"].$put({ param: { id }, json }))).json(),
    onSuccess: (draft) => {
      queryClient.setQueryData(draftKey(id), draft);
      void queryClient.invalidateQueries({ queryKey: chatKey(draft.chatId) });
    },
  });
}

/** After choosing an AI: turn the coach on and open a first chat. When it was already on, go back to Coach. */
export function useStartCoach() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: async () => {
      const before = await (await ok(api.coach.$get())).json();
      if (before.enabled) return "/coach";
      queryClient.setQueryData(STATUS, await (await ok(api.coach.$put({ json: { enabled: true } }))).json());
      const chat = await (await ok(api.coach.chats.$post({ json: {} }))).json();
      return `/coach/${chat.id}`;
    },
    onSuccess: (path) => {
      void queryClient.invalidateQueries({ queryKey: CHATS });
      router.replace(path);
    },
  });
}

export type CoachEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; title: string }
  | { type: "change"; change: Change }
  | { type: "error"; error: "refused" | "failed" | "too_long" | "own_key_failed" | "own_key_credit" }
  | { type: "done" };

/** Why a message couldn't be sent, from the API's error code. */
export class SendError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * Send a message and hand each streamed event to `onEvent` as it arrives.
 * Resolves when the reply is finished.
 */
export async function sendMessage(chatId: string, text: string, onEvent: (e: CoachEvent) => void, signal?: AbortSignal) {
  const res = await fetch(`/api/v1/coach/chats/${chatId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal,
  });
  if (!res.ok || !res.body) throw new SendError((await res.json().catch(() => null))?.error ?? "failed");
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const chunk = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = chunk
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) onEvent(JSON.parse(data) as CoachEvent);
    }
  }
}

/** Refresh after a reply: the chat, the list, and everything the coach may have changed. */
export function useAfterReply() {
  const queryClient = useQueryClient();
  return async () => {
    void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "coach" });
    await queryClient.invalidateQueries({ queryKey: ["coach"] });
  };
}
