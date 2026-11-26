import { readFile } from "node:fs/promises";
import path from "node:path";
import { createDb } from "./index.ts";
import { exercise } from "./schema/index.ts";

type SeedExercise = {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  primaryMuscle: string | null;
  secondaryMuscles: string[];
  instructions: string;
};

function trackingTypeFor(e: SeedExercise): (typeof exercise.$inferInsert)["trackingType"] {
  if (e.category === "cardio") return "distance_duration";
  if (e.category === "stretching") return "duration";
  if (e.equipment === "body only") return "bodyweight_reps";
  return "weight_reps";
}

/** Load the built-in exercise library. Existing rows are left untouched, so this is safe on every boot. */
export async function seedExercises(url: string, seedFolder: string) {
  const rows: SeedExercise[] = JSON.parse(
    await readFile(path.join(seedFolder, "exercises.json"), "utf8"),
  );
  const db = createDb(url, { max: 1 });
  try {
    await db
      .insert(exercise)
      .values(
        rows.map((e) => ({
          name: e.name,
          category: e.category,
          equipment: e.equipment,
          primaryMuscle: e.primaryMuscle,
          secondaryMuscles: e.secondaryMuscles,
          instructions: e.instructions,
          trackingType: trackingTypeFor(e),
          source: "free-exercise-db",
          sourceId: e.id,
        })),
      )
      .onConflictDoNothing({ target: [exercise.source, exercise.sourceId] });
  } finally {
    await db.$client.end();
  }
}
