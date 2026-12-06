-- Rename the built-in rower so "erg" finds it. Only changed if still on the old name.
UPDATE "exercise" SET "name" = 'Rowing Machine (Erg)', "updated_at" = now() WHERE "source" = 'free-exercise-db' AND "source_id" = 'Rowing_Stationary' AND "owner_id" IS NULL AND "name" = 'Rowing, Stationary';
