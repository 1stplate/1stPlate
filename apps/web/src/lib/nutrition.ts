/** Shared by the API and the UI: target limits and the calorie maths. */

export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;
export type Macro = keyof typeof KCAL_PER_G;
export const MACROS: Macro[] = ["protein", "carbs", "fat"];
export const macroLabels: Record<Macro, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat" };

export const LIMITS = {
  energyKcal: { min: 800, max: 10_000 },
  /** Per macro, in kg. */
  macroKg: { min: 0, max: 1 },
  waterL: { min: 0.25, max: 10 },
};

type Target = {
  mode: "grams" | "split";
  energyKcal: number | null;
  proteinKg: number | null;
  carbsKg: number | null;
  fatKg: number | null;
  proteinShare: number | null;
  carbsShare: number | null;
  fatShare: number | null;
};

/** Calories and grams for each macro, whichever way the target was set. Null where not set. */
export function resolveTarget(t: Target) {
  if (t.mode === "split") {
    const grams = (m: Macro) => {
      const share = t[`${m}Share`];
      return t.energyKcal === null || share === null ? null : Math.round((t.energyKcal * share) / KCAL_PER_G[m]);
    };
    return { kcal: t.energyKcal, grams: { protein: grams("protein"), carbs: grams("carbs"), fat: grams("fat") } };
  }
  const g = (m: Macro) => (t[`${m}Kg`] === null ? null : Math.round(t[`${m}Kg`]! * 1000));
  const grams = { protein: g("protein"), carbs: g("carbs"), fat: g("fat") };
  const set = MACROS.filter((m) => grams[m] !== null);
  const kcal = set.length === 0 ? null : set.reduce((n, m) => n + grams[m]! * KCAL_PER_G[m], 0);
  return { kcal, grams };
}
