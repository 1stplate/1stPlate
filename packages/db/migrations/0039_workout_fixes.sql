ALTER TABLE "profile" ADD COLUMN "superset_tick_all" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "template_exercise" ADD COLUMN "intervals" jsonb;--> statement-breakpoint
ALTER TABLE "workout_exercise" ADD COLUMN "intervals" jsonb;