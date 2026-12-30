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

/** Macros per serving and freezer ratings go highest first, unrated last. Ties go by name. */
export function sortRecipes<T extends Sortable>(recipes: T[], by: RecipeSort): T[] {
  if (by === "manual") return recipes;
  const score = (r: T) => (by === "name" ? 0 : by === "freezer" ? (r.freezerRating ?? 0) : perServing(r, `${by}Kg`));
  return recipes.toSorted((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
