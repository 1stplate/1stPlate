import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import { formatDistance, formatDuration, distanceUnit, type UnitSystem } from "@/lib/units";

export const PROGRAMS_PATH = "/fitness/programs";

export type ProgramDetail = InferResponseType<(typeof api.programs)[":id"]["$get"], 200>;
export type ProgramSummary = InferResponseType<typeof api.programs.$get, 200>[number];
export type ProgramSession = ProgramDetail["sessions"][number];
export type ScheduledSession = InferResponseType<typeof api.programs.schedule.$get, 200>[number];
export type ProgramBody = InferRequestType<(typeof api.programs)[":id"]["$put"]>["json"];
export type TrainingEvent = InferResponseType<typeof api.events.$get, 200>[number];

export const programsKey = ["programs"] as const;
const eventsKey = ["events"] as const;

export function usePrograms() {
  return useQuery({ queryKey: programsKey, queryFn: async () => (await ok(api.programs.$get())).json() });
}

/** One program, or null when the id is unknown or malformed. */
export function useProgram(id: string) {
  return useQuery({
    queryKey: [...programsKey, id],
    queryFn: async () => {
      const res = await api.programs[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}

/** Program sessions from `from` to `to`. */
export function useProgramSchedule(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: [...programsKey, "schedule", from, to],
    queryFn: async () => (await ok(api.programs.schedule.$get({ query: { from, to } }))).json(),
    enabled,
  });
}

export function useEvents() {
  return useQuery({ queryKey: eventsKey, queryFn: async () => (await ok(api.events.$get())).json() });
}

/** Thrown when an event is closer than a starter's shortest version. */
export class TooSoon extends Error {}

export function useProgramMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: programsKey });
  const refreshAll = () => Promise.all([refresh(), queryClient.invalidateQueries({ queryKey: eventsKey })]);
  return {
    save: useMutation({
      mutationFn: async ({ id, body }: { id?: string; body: ProgramBody }) =>
        id ? (await ok(api.programs[":id"].$put({ param: { id }, json: body }))).json() : (await ok(api.programs.$post({ json: body }))).json(),
      onSuccess: refresh,
    }),
    starter: useMutation({
      mutationFn: async ({ starter, eventId }: { starter: "5k" | "half-marathon" | "marathon" | "strength-meet"; eventId?: string }) => {
        const res = await api.programs.starters[":starter"].$post({ param: { starter }, json: { eventId } });
        // Thrown inside the route, so the typed client does not list it.
        if ((res.status as number) === 400) throw new TooSoon();
        return (await ok(Promise.resolve(res))).json();
      },
      onSuccess: refresh,
    }),
    patch: useMutation({
      mutationFn: async ({ id, ...json }: { id: string; name?: string; startDay?: string | null; eventId?: string | null }) =>
        (await ok(api.programs[":id"].$patch({ param: { id }, json }))).json(),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.programs[":id"].$delete({ param: { id } }));
      },
      onSuccess: refresh,
    }),
    tick: useMutation({
      mutationFn: async ({ programId, sessionId, done }: { programId: string; sessionId: string; done: boolean }) =>
        (await ok(api.programs[":id"].sessions[":sessionId"].done.$put({ param: { id: programId, sessionId }, json: { done } }))).json(),
      onSuccess: refresh,
    }),
    addEvent: useMutation({
      mutationFn: async (json: { name: string; day: string }) => (await ok(api.events.$post({ json }))).json(),
      onSuccess: refreshAll,
    }),
    changeEvent: useMutation({
      mutationFn: async ({ id, ...json }: { id: string; name: string; day: string }) =>
        (await ok(api.events[":id"].$patch({ param: { id }, json }))).json(),
      onSuccess: refreshAll,
    }),
    removeEvent: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.events[":id"].$delete({ param: { id } }));
      },
      onSuccess: refreshAll,
    }),
  };
}

type Block = ProgramSession["blocks"][number];

/** "5 × 5 at 75%", "8 km", "3 × 1:00". */
export function blockTarget(b: Omit<Block, "name" | "trackingType" | "exerciseId" | "notes">, unit: UnitSystem) {
  // Whole-ish distances: 42.195 km reads better as 42.2.
  const distance = b.distanceM && `${Number(Number(formatDistance(b.distanceM, unit)).toFixed(1))} ${distanceUnit(unit)}`;
  const parts = [b.reps && String(b.reps), distance, b.durationS && formatDuration(b.durationS)].filter(Boolean).join(" in ");
  const base = b.sets > 1 ? (parts ? `${b.sets} × ${parts}` : `${b.sets} sets`) : parts;
  return b.percent ? `${base} at ${Math.round(b.percent * 100)}%` : base;
}

/** What a session holds in one line. */
export function sessionLine(s: Pick<ProgramSession, "blocks" | "templateName" | "name">, unit: UnitSystem) {
  if (s.templateName) return s.templateName === s.name ? "Template" : s.templateName;
  // A single run is just its distance; the session's name says the rest.
  if (s.blocks.length === 1 && s.blocks[0]!.distanceM) return blockTarget(s.blocks[0]!, unit);
  return s.blocks.map((b) => `${b.name} ${blockTarget(b, unit)}`.trim()).join(", ");
}
