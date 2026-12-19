import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";
import type { Flag, MarkerInfo } from "@/lib/blood";

export type BloodDraw = InferResponseType<typeof api.blood.draws.$get, 200>[number];
export type BloodResult = BloodDraw["results"][number];
export type DrawBody = InferRequestType<typeof api.blood.draws.$post>["json"];
export type BloodMarker = MarkerInfo & { id?: string };

const bloodKey = ["blood"] as const;
const markersKey = [...bloodKey, "markers"] as const;
const drawsKey = [...bloodKey, "draws"] as const;

export function useBloodMarkers() {
  return useQuery({ queryKey: markersKey, queryFn: async (): Promise<BloodMarker[]> => (await ok(api.blood.markers.$get())).json() });
}

/** Every blood test, newest first. */
export function useBloodDraws() {
  return useQuery({ queryKey: drawsKey, queryFn: async () => (await ok(api.blood.draws.$get())).json() });
}

export function useBloodMutations() {
  const queryClient = useQueryClient();
  // Results are measurements, and goals read them.
  const onSuccess = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: bloodKey }),
      queryClient.invalidateQueries({ queryKey: ["measurements"] }),
      queryClient.invalidateQueries({ queryKey: ["goals"] }),
    ]);
  return {
    save: useMutation({
      mutationFn: async ({ id, ...json }: DrawBody & { id: string; isNew: boolean }) => {
        const { isNew, ...body } = json;
        return isNew
          ? (await ok(api.blood.draws.$post({ json: { id, ...body } }))).json()
          : (await ok(api.blood.draws[":id"].$put({ param: { id }, json: body }))).json();
      },
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.blood.draws[":id"].$delete({ param: { id } }));
      },
      onSuccess,
    }),
    addMarker: useMutation({
      mutationFn: async (json: InferRequestType<typeof api.blood.markers.$post>["json"]): Promise<BloodMarker> =>
        (await ok(api.blood.markers.$post({ json }))).json(),
      onSuccess,
    }),
    removeMarker: useMutation({
      mutationFn: async (id: string) => {
        await ok(api.blood.markers[":id"].$delete({ param: { id } }));
      },
      onSuccess,
    }),
  };
}

/** Each marker's results across all draws, oldest first, for markers with any. */
export function seriesByMarker(draws: BloodDraw[]) {
  const map = new Map<string, { day: string; drawId: string; result: BloodResult }[]>();
  for (const d of [...draws].reverse()) {
    for (const r of d.results) {
      const list = map.get(r.metric) ?? [];
      list.push({ day: d.day, drawId: d.id, result: r });
      map.set(r.metric, list);
    }
  }
  return map;
}

export const flagStyles: Record<Flag, string> = {
  low: "border-accent text-accent",
  normal: "border-line text-muted",
  high: "border-danger text-danger",
};
export const flagLabels: Record<Flag, string> = { low: "Low", normal: "Normal", high: "High" };

/** The path of a marker's page. */
export const markerHref = (metric: string) => `/readiness/blood/marker/${encodeURIComponent(metric)}`;
