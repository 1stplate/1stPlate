CREATE TYPE "public"."food_unit" AS ENUM('g', 'oz');--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "food_unit" "food_unit" DEFAULT 'g' NOT NULL;--> statement-breakpoint
-- People already on imperial saw ounces: keep it that way.
UPDATE "profile" SET "food_unit" = 'oz' WHERE "unit_system" = 'imperial';
