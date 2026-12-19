DROP INDEX "goal_one_per_metric";--> statement-breakpoint
DROP INDEX "goal_one_per_lift";--> statement-breakpoint
ALTER TABLE "goal" ADD COLUMN "abandoned_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "goal_one_per_metric" ON "goal" USING btree ("user_id","metric") WHERE "goal"."kind" = 'measurement' and "goal"."deleted_at" is null and "goal"."abandoned_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "goal_one_per_lift" ON "goal" USING btree ("user_id","exercise_id","record_kind") WHERE "goal"."kind" = 'lift' and "goal"."deleted_at" is null and "goal"."abandoned_at" is null;