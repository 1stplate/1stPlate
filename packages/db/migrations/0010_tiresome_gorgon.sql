CREATE TYPE "public"."lift_review_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'lift_approved';--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'lift_rejected';--> statement-breakpoint
CREATE TABLE "lift_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"exercise_id" uuid NOT NULL,
	"workout_set_id" uuid,
	"weight_kg" numeric(7, 3) NOT NULL,
	"reps" integer NOT NULL,
	"e1rm_kg" numeric(7, 3) NOT NULL,
	"status" "lift_review_status" DEFAULT 'pending' NOT NULL,
	"video_key" text,
	"video_type" text,
	"video_bytes" integer,
	"note" text,
	"reviewed_by_id" text,
	"reviewed_by_email" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lift_review_videoKey_unique" UNIQUE("video_key")
);
--> statement-breakpoint
ALTER TABLE "lift_review" ADD CONSTRAINT "lift_review_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lift_review" ADD CONSTRAINT "lift_review_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lift_review" ADD CONSTRAINT "lift_review_workout_set_id_workout_set_id_fk" FOREIGN KEY ("workout_set_id") REFERENCES "public"."workout_set"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lift_review_user_id_exercise_id_index" ON "lift_review" USING btree ("user_id","exercise_id");--> statement-breakpoint
CREATE INDEX "lift_review_status_created_at_index" ON "lift_review" USING btree ("status","created_at");