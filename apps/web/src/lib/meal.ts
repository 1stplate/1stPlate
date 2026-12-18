import { z } from "zod";
import { labelRead } from "./label.ts";

/** What a vision model sees on a plate: each food and a guess at its weight. */
export const mealRead = z.object({
  /** False when the photo isn't of food. */
  isFood: z.boolean(),
  items: z.array(
    z.object({
      /** As a person would say it, e.g. "Grilled chicken breast". */
      name: z.string(),
      /** One to three plain words to find it in a food database, e.g. "chicken breast". */
      search: z.string(),
      /** Estimated weight as served. */
      grams: z.number(),
    }),
  ),
  /** A nutrition label in the photo, read as a label scan reads one. */
  label: labelRead.omit({ isLabel: true }).nullable(),
});
export type MealRead = z.infer<typeof mealRead>;

/** Most items a plate is read into. */
export const MAX_ITEMS = 12;

/** Grams to kg, kept to a sensible serving: 1 g to 2 kg, to the nearest 5 g above 20 g. */
export function servingKg(grams: number) {
  const g = Math.min(2000, Math.max(1, Number.isFinite(grams) ? grams : 100));
  return (g > 20 ? Math.round(g / 5) * 5 : Math.round(g)) / 1000;
}
