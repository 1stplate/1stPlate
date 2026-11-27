CREATE TYPE "public"."goal_kind" AS ENUM('measurement', 'lift');--> statement-breakpoint
CREATE TABLE "goal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" "goal_kind" NOT NULL,
	"metric" text,
	"exercise_id" uuid,
	"record_kind" text,
	"target" numeric NOT NULL,
	"target_date" date,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "goal_shape" CHECK (("goal"."kind" = 'measurement' and "goal"."metric" is not null and "goal"."exercise_id" is null and "goal"."record_kind" is null)
        or ("goal"."kind" = 'lift' and "goal"."metric" is null and "goal"."exercise_id" is not null and "goal"."record_kind" is not null))
);
--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goal_user_id_index" ON "goal" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "goal_one_per_metric" ON "goal" USING btree ("user_id","metric") WHERE "goal"."kind" = 'measurement' and "goal"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "goal_one_per_lift" ON "goal" USING btree ("user_id","exercise_id","record_kind") WHERE "goal"."kind" = 'lift' and "goal"."deleted_at" is null;