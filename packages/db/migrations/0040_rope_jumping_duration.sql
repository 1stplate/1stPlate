-- Jump rope is timed, not measured in distance. Matches seed/exercises.json for existing installs.
UPDATE "exercise" SET "tracking_type" = 'duration', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Rope_Jumping' AND "owner_id" IS NULL AND "tracking_type" = 'distance_duration';
