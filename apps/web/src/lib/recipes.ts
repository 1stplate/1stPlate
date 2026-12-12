import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { api, ok } from "@/lib/api";

export type RecipeSummary = InferResponseType<typeof api.recipes.$get, 200>[number];
export type Recipe = InferResponseType<(typeof api.recipes)[":id"]["$get"], 200>;
export type RecipeBody = InferRequestType<(typeof api.recipes)[":id"]["$put"]>["json"];

export const recipesKey = ["recipes"] as const;
/** Where recipe pages live. */
export const RECIPES_PATH = "/nutrition/recipes";

export function useRecipes() {
  return useQuery({ queryKey: recipesKey, queryFn: async () => (await ok(api.recipes.$get())).json() });
}

/** One recipe, or null when the id is unknown or malformed. */
export function useRecipe(id: string) {
  return useQuery({
    queryKey: [...recipesKey, id],
    queryFn: async () => {
      const res = await api.recipes[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}

/** Recipes are foods too, so saving one refreshes food search as well. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: recipesKey }), queryClient.invalidateQueries({ queryKey: ["foods"] })]);
}

/** Create a recipe (no `id`) or replace one. */
export function useSaveRecipe() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ id, body }: { id?: string; body: RecipeBody }) =>
      id
        ? (await ok(api.recipes[":id"].$put({ param: { id }, json: body }))).json()
        : (await ok(api.recipes.$post({ json: body }))).json(),
    onSuccess: refresh,
  });
}

export function useDeleteRecipe() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (id: string) => {
      await ok(api.recipes[":id"].$delete({ param: { id } }));
    },
    onSuccess: refresh,
  });
}
