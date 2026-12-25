import { readFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { createDb } from "./index.ts";
import { exercise, food, foodSearchText, foodServing } from "./schema/index.ts";

type TrackingType = (typeof exercise.$inferInsert)["trackingType"];

type SeedExercise = {
  id: string;
  name: string;
  category: string;
  equipment?: string | null;
  primaryMuscle?: string | null;
  secondaryMuscles?: string[];
  instructions?: string | null;
  /** Set by 1stplate's own entries; free-exercise-db rows get one from their category. */
  trackingType?: TrackingType;
};

/** Seed files and the `source` their rows are recorded under. See seed/README.md. */
const FILES = [
  { file: "exercises.json", source: "free-exercise-db" },
  { file: "activities.json", source: "1stplate" },
];

function trackingTypeFor(e: SeedExercise): TrackingType {
  if (e.trackingType) return e.trackingType;
  if (e.category === "cardio") return "distance_duration";
  if (e.category === "stretching") return "duration";
  if (e.equipment === "body only") return "bodyweight_reps";
  return "weight_reps";
}

/**
 * Load the built-in exercise library, safe on every boot. New rows are added;
 * existing built-in rows only take the seed's name, so a rename in the seed
 * file reaches existing installs.
 */
export async function seedExercises(url: string, seedFolder: string) {
  const db = createDb(url, { max: 1 });
  try {
    for (const { file, source } of FILES) {
      const rows: SeedExercise[] = JSON.parse(await readFile(path.join(seedFolder, file), "utf8"));
      await db
        .insert(exercise)
        .values(
          rows.map((e) => ({
            name: e.name,
            category: e.category,
            equipment: e.equipment ?? null,
            primaryMuscle: e.primaryMuscle ?? null,
            secondaryMuscles: e.secondaryMuscles ?? [],
            instructions: e.instructions ?? null,
            trackingType: trackingTypeFor(e),
            source,
            sourceId: e.id,
          })),
        )
        .onConflictDoNothing({ target: [exercise.source, exercise.sourceId] });
      const names = sql.join(
        rows.map((e) => sql`(${e.id}, ${e.name})`),
        sql`, `,
      );
      await db.execute(sql`
        UPDATE ${exercise} SET name = seed.name, updated_at = now()
        FROM (VALUES ${names}) AS seed(source_id, name)
        WHERE ${exercise.source} = ${source} AND ${exercise.sourceId} = seed.source_id
          AND ${exercise.ownerId} IS NULL AND ${exercise.name} <> seed.name`);
    }
  } finally {
    await db.$client.end();
  }
}

/** A row of seed/foods.json, built by scripts/foods.ts. Nutrients per 100 g; sodium in mg, the rest in g. */
type SeedFood = {
  id: string;
  name: string;
  brand: string | null;
  aliases: string[];
  barcodes: string[];
  per100g: { kcal: number; protein: number; carbs: number; fat: number; fiber?: number; sugar?: number; saturatedFat?: number; sodium?: number };
  servings: { name: string; grams: number }[];
  rank: number;
};

const kg = (grams: number | undefined) => (grams === undefined ? null : grams / 1000);

/** Load the built-in food library and its servings. Existing foods are left untouched. */
export async function seedFoods(url: string, seedFolder: string) {
  const rows: SeedFood[] = JSON.parse(await readFile(path.join(seedFolder, "foods.json"), "utf8"));
  const db = createDb(url, { max: 1 });
  try {
    for (let i = 0; i < rows.length; i += 1000) {
      const batch = rows.slice(i, i + 1000);
      // Together, so a stop halfway doesn't leave foods without servings.
      await db.transaction(async (tx) => {
        const added = await tx
          .insert(food)
          .values(
            batch.map((f) => {
              const [source, sourceId] = [f.id.slice(0, f.id.indexOf(":")), f.id.slice(f.id.indexOf(":") + 1)];
              const n = f.per100g;
              return {
                name: f.name,
                brand: f.brand,
                aliases: f.aliases,
                barcodes: f.barcodes,
                energyKcal: n.kcal,
                proteinKg: n.protein / 1000,
                carbsKg: n.carbs / 1000,
                fatKg: n.fat / 1000,
                fiberKg: kg(n.fiber),
                sugarKg: kg(n.sugar),
                saturatedFatKg: kg(n.saturatedFat),
                sodiumKg: n.sodium === undefined ? null : n.sodium / 1_000_000,
                rank: f.rank,
                search: foodSearchText(f),
                source,
                sourceId,
              };
            }),
          )
          .onConflictDoNothing({ target: [food.source, food.sourceId] })
          .returning({ id: food.id, source: food.source, sourceId: food.sourceId });
        // Servings only for foods added just now.
        const byId = new Map(batch.map((f) => [f.id, f]));
        const servings = added.flatMap((a) =>
          (byId.get(`${a.source}:${a.sourceId}`)?.servings ?? []).map((s, position) => ({ foodId: a.id, name: s.name, massKg: s.grams / 1000, position })),
        );
        if (servings.length) await tx.insert(foodServing).values(servings);
      });
    }
  } finally {
    await db.$client.end();
  }
}
