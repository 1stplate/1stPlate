-- Routines split into templates (saved workouts) and routines (scheduled checklists of tasks and templates).
-- A routine with no tasks and no schedule was a saved workout: it becomes a template with the same id.
-- Any other routine with exercises keeps its tasks and gets one template item holding those exercises.
CREATE TEMP TABLE pure_routine AS
  SELECT r.id FROM "routine" r
  WHERE r.deleted_at IS NULL
    AND cardinality(r.schedule_days) = 0
    AND NOT EXISTS (SELECT 1 FROM "routine_task" t WHERE t.routine_id = r.id AND t.deleted_at IS NULL);
--> statement-breakpoint
INSERT INTO "template" (id, user_id, name, notes, position, created_at)
  SELECT r.id, r.user_id, r.name, r.notes, r.position, r.created_at FROM "routine" r
  WHERE r.deleted_at IS NULL
    AND (r.id IN (SELECT id FROM pure_routine)
      OR EXISTS (SELECT 1 FROM "routine_exercise" e WHERE e.routine_id = r.id AND e.deleted_at IS NULL));
--> statement-breakpoint
INSERT INTO "template_exercise" (id, template_id, exercise_id, position, superset_group, rest_seconds, notes, created_at)
  SELECT e.id, e.routine_id, e.exercise_id, e.position, e.superset_group, e.rest_seconds, e.notes, e.created_at
  FROM "routine_exercise" e JOIN "template" tp ON tp.id = e.routine_id
  WHERE e.deleted_at IS NULL;
--> statement-breakpoint
INSERT INTO "template_set" (id, template_exercise_id, position, set_type, target_reps_min, target_reps_max,
    target_weight_kg, target_rpe, target_duration_s, target_distance_m, created_at)
  SELECT s.id, s.routine_exercise_id, s.position, s.set_type, s.target_reps_min, s.target_reps_max,
    s.target_weight_kg, s.target_rpe, s.target_duration_s, s.target_distance_m, s.created_at
  FROM "routine_set" s JOIN "template_exercise" te ON te.id = s.routine_exercise_id
  WHERE s.deleted_at IS NULL;
--> statement-breakpoint
INSERT INTO "routine_item" (id, routine_id, position, kind, name, notes, created_at)
  SELECT t.id, t.routine_id, t.position, 'task', t.name, t.notes, t.created_at
  FROM "routine_task" t JOIN "routine" r ON r.id = t.routine_id
  WHERE t.deleted_at IS NULL AND r.deleted_at IS NULL;
--> statement-breakpoint
-- The template item takes the place of the first exercise.
INSERT INTO "routine_item" (id, routine_id, position, kind, template_id)
  SELECT md5(r.id::text || ':template')::uuid, r.id,
    (SELECT min(e.position) FROM "routine_exercise" e WHERE e.routine_id = r.id AND e.deleted_at IS NULL),
    'template', r.id
  FROM "routine" r JOIN "template" tp ON tp.id = r.id
  WHERE r.id NOT IN (SELECT id FROM pure_routine);
--> statement-breakpoint
-- A day with any of the old exercises ticked counts the template item as done.
INSERT INTO "routine_check" (user_id, routine_id, item_id, day, from_workout)
  SELECT c.user_id, c.routine_id, i.id, c.day, bool_or(c.from_workout)
  FROM "routine_check" c
  JOIN "routine_exercise" e ON e.id = c.item_id
  JOIN "routine_item" i ON i.routine_id = c.routine_id AND i.kind = 'template'
  WHERE c.deleted_at IS NULL
  GROUP BY c.user_id, c.routine_id, i.id, c.day
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE "workout" w SET template_id = w.routine_id FROM "template" tp WHERE tp.id = w.routine_id;
--> statement-breakpoint
UPDATE "workout" SET routine_id = NULL, routine_day = NULL WHERE routine_id IN (SELECT id FROM pure_routine);
--> statement-breakpoint
UPDATE "routine" SET deleted_at = now() WHERE id IN (SELECT id FROM pure_routine);
--> statement-breakpoint
DROP TABLE pure_routine;
