type Sortable = { name: string; servingMassKg: number; energyKcal: number; proteinKg: number; carbsKg: number; fatKg: number; freezerRating: number | null };

/** Ways to sort the recipe list. Manual is the user's own order. */
export const RECIPE_SORTS = [
  { value: "manual", label: "Manual" },
  { value: "name", label: "Name" },
  { value: "protein", label: "Protein" },
  { value: "carbs", label: "Carbs" },
  { value: "fat", label: "Fat" },
  { value: "freezer", label: "Freezer" },
] as const;
export type RecipeSort = (typeof RECIPE_SORTS)[number]["value"];

/** What one serving holds of a nutrient listed per 100 g. */
export const perServing = (r: Sortable, key: "energyKcal" | "proteinKg" | "carbsKg" | "fatKg") => (r[key] * r.servingMassKg) / 0.1;

/** Most protein, fewest carbs or least fat per serving first; best freezer rating first, unrated last. Ties go by name. */
export function sortRecipes<T extends Sortable>(recipes: T[], by: RecipeSort): T[] {
  if (by === "manual") return recipes;
  const score = (r: T) => {
    if (by === "name") return 0;
    if (by === "freezer") return r.freezerRating ?? 0;
    const amount = perServing(r, `${by}Kg`);
    return by === "protein" ? amount : -amount;
  };
  return recipes.toSorted((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
