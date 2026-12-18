import { z } from "zod";

/** kJ in one kcal. */
const KJ_PER_KCAL = 4.184;

const grams = z.number().min(0).nullable();

/**
 * What a vision model reads off a nutrition label, in the label's own units.
 * Kept close to the printed panel so the model only copies numbers; the
 * conversion to SI happens in `labelDraft`.
 */
export const labelRead = z.object({
  /** False when the photo isn't a nutrition label. */
  isLabel: z.boolean(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  /** Digits under the barcode, when it shows. */
  barcode: z.string().nullable(),
  /** As printed, e.g. "2 cookies" or "1 cup". */
  servingName: z.string().nullable(),
  servingGrams: grams,
  /** Which column the numbers below come from. */
  basis: z.enum(["serving", "100g"]),
  energyKcal: z.number().min(0).nullable(),
  energyKj: z.number().min(0).nullable(),
  proteinG: grams,
  carbsG: grams,
  fatG: grams,
  fiberG: grams,
  sugarG: grams,
  saturatedFatG: grams,
  sodiumMg: grams,
});
export type LabelRead = z.infer<typeof labelRead>;

const NUTRIENTS = ["protein", "carbs", "fat", "fiber", "sugar", "saturatedFat"] as const;

/** Round away float noise: 4 significant decimals of a kilogram is a tenth of a milligram. */
const tidy = (n: number) => Number(n.toPrecision(6));

/**
 * A label read turned into a draft food, per serving, in SI (kcal for energy).
 * With per-100 g numbers and no serving size, the serving is 100 g. With
 * per-serving numbers and no serving size, `massKg` is null: the person fills it in.
 */
export function labelDraft(read: LabelRead) {
  const servingKg = read.servingGrams && read.servingGrams > 0 ? read.servingGrams / 1000 : null;
  const per100 = read.basis === "100g";
  const serving = per100 && !servingKg ? { name: "100 g", massKg: 0.1 } : { name: read.servingName?.trim() || "1 serving", massKg: servingKg };
  // Per-100 g numbers scale to the serving; per-serving ones are already there.
  const scale = per100 ? serving.massKg! / 0.1 : 1;
  const kcal = read.energyKcal ?? (read.energyKj !== null ? read.energyKj / KJ_PER_KCAL : null);
  const kg = (g: number | null) => (g === null ? null : tidy((g / 1000) * scale));
  const nutrients = Object.fromEntries(NUTRIENTS.map((n) => [`${n}Kg`, kg(read[`${n}G`])])) as Record<`${(typeof NUTRIENTS)[number]}Kg`, number | null>;
  const code = read.barcode?.replace(/\D/g, "") ?? "";
  return {
    name: read.name?.trim() || null,
    brand: read.brand?.trim() || null,
    barcode: code.length >= 8 && code.length <= 14 ? code : null,
    serving,
    perServing: {
      energyKcal: kcal === null ? null : Math.round(kcal * scale),
      ...nutrients,
      sodiumKg: read.sodiumMg === null ? null : tidy((read.sodiumMg / 1e6) * scale),
    },
  };
}
export type LabelDraft = ReturnType<typeof labelDraft>;
