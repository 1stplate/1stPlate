import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import type { ShareId, Shares } from "@/lib/people";
import type { ProgramBody } from "@/lib/program-data";

export const PEOPLE_PATH = "/profile/people";
export const peopleKey = ["people"] as const;

const one = api.people[":id"];
export type People = InferResponseType<typeof api.people.$get, 200>;
export type Person = InferResponseType<(typeof one)["$get"], 200>;
export type InviteKind = People["invites"][number]["kind"];

/** The body, or null when it's gone, not shared any more, or a malformed id. */
async function orNull<T>(pending: Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>) {
  const res = await pending;
  if (res.ok) return (await res.json()) as T;
  if ([400, 404].includes(res.status)) return null;
  throw new Error(`Request failed (${res.status})`);
}

export function usePeople() {
  return useQuery({ queryKey: peopleKey, queryFn: async () => (await ok(api.people.$get())).json() });
}

export function usePerson(id: string) {
  return useQuery({ queryKey: [...peopleKey, id], queryFn: () => orNull<Person>(one.$get({ param: { id } })) });
}

export function usePersonWorkouts(id: string) {
  return useQuery({
    queryKey: [...peopleKey, id, "workouts"],
    queryFn: async () => (await ok(one.workouts.$get({ param: { id }, query: {} }))).json(),
  });
}

export function usePersonWorkout(id: string, workoutId: string) {
  return useQuery({
    queryKey: [...peopleKey, id, "workouts", workoutId],
    queryFn: () => orNull<InferResponseType<(typeof one.workouts)[":workoutId"]["$get"], 200>>(one.workouts[":workoutId"].$get({ param: { id, workoutId } })),
  });
}

export function usePersonPrograms(id: string) {
  return useQuery({ queryKey: [...peopleKey, id, "programs"], queryFn: async () => (await ok(one.programs.$get({ param: { id } }))).json() });
}

export function usePersonProgram(id: string, programId: string) {
  return useQuery({
    queryKey: [...peopleKey, id, "programs", programId],
    queryFn: () => orNull<InferResponseType<(typeof one.programs)[":programId"]["$get"], 200>>(one.programs[":programId"].$get({ param: { id, programId } })),
  });
}

/** One of the other shared parts. */
const parts = {
  body: async (id: string) => (await ok(one.body.$get({ param: { id } }))).json(),
  sleep: async (id: string) => (await ok(one.sleep.$get({ param: { id } }))).json(),
  food: async (id: string) => (await ok(one.food.$get({ param: { id } }))).json(),
  mood: async (id: string) => (await ok(one.mood.$get({ param: { id } }))).json(),
  photos: async (id: string) => (await ok(one.photos.$get({ param: { id } }))).json(),
} satisfies Partial<Record<ShareId, unknown>>;

type Part<K extends keyof typeof parts> = Awaited<ReturnType<(typeof parts)[K]>>;

export function usePersonPart<K extends keyof typeof parts>(id: string, part: K) {
  return useQuery<Part<K>>({ queryKey: [...peopleKey, id, part], queryFn: () => parts[part](id) as Promise<Part<K>> });
}

export function usePeopleMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: peopleKey });
  return {
    invite: useMutation({
      mutationFn: async (json: { kind: InviteKind; shares?: Shares }) => (await ok(api.people.invites.$post({ json }))).json(),
      onSuccess: refresh,
    }),
    cancelInvite: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.people.invites[":id"].$delete({ param: { id } }));
      },
      onSuccess: refresh,
    }),
    share: useMutation({
      mutationFn: async ({ id, shares }: { id: string; shares: Shares }) => (await ok(one.$patch({ param: { id }, json: { shares } }))).json(),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        await ok(one.$delete({ param: { id } }));
      },
      onSuccess: refresh,
    }),
    giveTemplate: useMutation({
      mutationFn: async ({ id, templateId }: { id: string; templateId: string }) =>
        (await ok(one.templates.$post({ param: { id }, json: { templateId } }))).json(),
      onSuccess: refresh,
    }),
    giveProgram: useMutation({
      mutationFn: async ({ id, ...json }: { id: string; programId: string; startDay: string | null }) =>
        (await ok(one.programs.$post({ param: { id }, json }))).json(),
      onSuccess: refresh,
    }),
    saveProgram: useMutation({
      mutationFn: async ({ id, programId, body }: { id: string; programId: string; body: ProgramBody }) =>
        (await ok(one.programs[":programId"].$put({ param: { id, programId }, json: body }))).json(),
      onSuccess: refresh,
    }),
    removeProgram: useMutation({
      mutationFn: async ({ id, programId }: { id: string; programId: string }) => {
        await ok(one.programs[":programId"].$delete({ param: { id, programId } }));
      },
      onSuccess: refresh,
    }),
  };
}
