import { readFile } from "node:fs/promises";
import path from "node:path";
import { createDb } from "./index.ts";
import { exercise } from "./schema/index.ts";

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

/** Load the built-in exercise library. Existing rows are left untouched, so this is safe on every boot. */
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
    }
  } finally {
    await db.$client.end();
  }
}
