import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferRequestType, InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { api, ok } from "@/lib/api";
import { type FoodUnit, formatFood } from "@/lib/units";

export type Food = InferResponseType<typeof api.foods.$get, 200>[number];
export type FoodBody = InferRequestType<(typeof api.foods)[":id"]["$put"]>["json"];
export type Meal = InferResponseType<typeof api.meals.$get, 200>[number];
export type Entry = InferResponseType<(typeof api)["food-log"]["$get"], 200>[number];
type EntryBody = InferRequestType<(typeof api)["food-log"]["$post"]>["json"];
type EntryPatch = InferRequestType<(typeof api)["food-log"][":id"]["$patch"]>["json"];

export const foodLogKey = ["food-log"] as const;
export const mealsKey = ["meals"] as const;
const foodsKey = ["foods"] as const;
/** Where food pages live. */
export const FOODS_PATH = "/nutrition/foods";

/** Whole kcal. */
export const formatKcal = (kcal: number) => Math.round(kcal).toLocaleString();
/** Grams from kg: one decimal under 10 g, whole above. */
export function formatGrams(kg: number | null) {
  if (kg === null) return "–";
  const g = kg * 1000;
  return g < 10 ? String(Math.round(g * 10) / 10) : String(Math.round(g));
}

/** A food's weight in the user's unit: "150 g" or "5.3 oz". */
export const foodWeight = (kg: number, unit: FoodUnit) => (unit === "oz" ? `${formatFood(kg, unit)} oz` : `${formatGrams(kg)} g`);

/** "1 Tbsp (17 g)", or just "180 g" when the name already says the grams, or just "1 can" when the weight isn't known. */
export const servingLabel = (s: { name: string; massKg: number }, massUnknown = false) =>
  massUnknown || /\d\s*g\b|gram/i.test(s.name) ? s.name : `${s.name} (${formatGrams(s.massKg)} g)`;

/** "Heinz · 1 Tbsp (17 g)", what a food row shows under its name. */
export function foodNote(f: { brand: string | null; massUnknown: boolean; servings: { name: string; massKg: number }[] }) {
  const s = f.servings[0];
  return [f.brand, s ? servingLabel(s, f.massUnknown) : null].filter(Boolean).join(" · ");
}

/** "2 × 1 cup", "150 g" or "5.3 oz": how much an entry was. */
export function entryAmount(e: Pick<Entry, "servingName" | "quantity" | "massKg">, unit: FoodUnit) {
  if (e.servingName && e.quantity !== null) return `${e.quantity === 1 ? "" : `${Number(e.quantity.toFixed(2))} × `}${e.servingName}`;
  if (e.massKg !== null) return foodWeight(e.massKg, unit);
  return "Quick add";
}

/** The meal for the time of day: the first until 11, then the second, and so on. */
export function mealNow<M>(meals: M[], timeZone: string): M | undefined {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const slot = hour < 11 ? 0 : hour < 16 ? 1 : hour < 21 ? 2 : 3;
  return meals[Math.min(slot, meals.length - 1)];
}

/** Calories and macros added up. Missing macros count as zero. */
export function totals(entries: Entry[]) {
  return entries.reduce(
    (t, e) => ({
      kcal: t.kcal + e.energyKcal,
      protein: t.protein + (e.proteinKg ?? 0),
      carbs: t.carbs + (e.carbsKg ?? 0),
      fat: t.fat + (e.fatKg ?? 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

function useDebounced<T>(value: T, ms: number) {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setCurrent(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return current;
}

/** Foods matching the words typed, or recently logged foods while there are none. `mine`: only the person's own foods, all of them while there are no words. */
export function useFoodSearch(text: string, mine = false) {
  const q = useDebounced(text.trim(), 250);
  return useQuery({
    queryKey: [...foodsKey, "search", q, mine],
    queryFn: async () => (await ok(api.foods.$get({ query: { ...(q && { q }), ...(mine && { mine: "true" as const }) } }))).json(),
    placeholderData: keepPreviousData,
  });
}

/** One food, or null when the id is unknown, malformed or deleted. */
export function useFood(id: string) {
  return useQuery({
    queryKey: [...foodsKey, id],
    queryFn: async () => {
      const res = await api.foods[":id"].$get({ param: { id } });
      if (res.ok) return res.json();
      if ([400, 404].includes(res.status)) return null;
      throw new Error(`Request failed (${res.status})`);
    },
  });
}

/** Look a barcode up. */
export async function findBarcode(barcode: string) {
  return (await ok(api.foods.$get({ query: { barcode } }))).json();
}

export function useMeals() {
  return useQuery({ queryKey: mealsKey, queryFn: async () => (await ok(api.meals.$get())).json() });
}

export function useSaveMeals() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (meals: { id?: string; name: string }[]) => (await ok(api.meals.$put({ json: { meals } }))).json(),
    onSuccess: (data) => {
      queryClient.setQueryData(mealsKey, data);
      void queryClient.invalidateQueries({ queryKey: foodLogKey });
    },
  });
}

export function useFoodLog(day: string) {
  return useQuery({
    queryKey: [...foodLogKey, day],
    queryFn: async () => (await ok(api["food-log"].$get({ query: { from: day, to: day } }))).json(),
  });
}

/** Active calories burned in workouts finished on `day`. Under "workouts" so workout changes refresh it. */
export function useBurned(day: string) {
  return useQuery({
    queryKey: ["workouts", "burned", day],
    queryFn: async () => (await ok(api.nutrition.burned.$get({ query: { day } }))).json(),
  });
}

/** Trend weight and energy expenditure. Under "measurements" so a weigh-in refreshes it. */
export const expenditureKey = ["measurements", "expenditure"] as const;
export function useExpenditure() {
  return useQuery({
    queryKey: expenditureKey,
    queryFn: async () => (await ok(api.nutrition.expenditure.$get())).json(),
  });
}

function useInvalidateLog() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: foodLogKey });
    void queryClient.invalidateQueries({ queryKey: expenditureKey });
    // Recent foods change with every entry.
    void queryClient.invalidateQueries({ queryKey: [...foodsKey, "search", ""] });
  };
}

export function useLogFood() {
  const invalidate = useInvalidateLog();
  return useMutation({
    mutationFn: async (body: EntryBody) => (await ok(api["food-log"].$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: invalidate,
  });
}

export function useEditEntry() {
  const invalidate = useInvalidateLog();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: EntryPatch }) =>
      (await ok(api["food-log"][":id"].$patch({ param: { id }, json: body }))).json(),
    onSuccess: invalidate,
  });
}

export function useRemoveEntry() {
  const invalidate = useInvalidateLog();
  return useMutation({
    mutationFn: (id: string) => ok(api["food-log"][":id"].$delete({ param: { id } })),
    onSuccess: invalidate,
  });
}

/** Create a custom food (no `id`) or replace one. */
export function useSaveFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id?: string; body: FoodBody }) =>
      id
        ? (await ok(api.foods[":id"].$put({ param: { id }, json: body }))).json()
        : (await ok(api.foods.$post({ json: { ...body, id: crypto.randomUUID() } }))).json(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: foodsKey }),
  });
}

/** Delete a custom food. Entries already logged keep their copy. */
export function useDeleteFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ok(api.foods[":id"].$delete({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: foodsKey }),
  });
}
