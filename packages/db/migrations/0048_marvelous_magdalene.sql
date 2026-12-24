CREATE TYPE "public"."glass_scene" AS ENUM('lake', 'blossom', 'lavender');--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "glass_scene" "glass_scene" DEFAULT 'lake' NOT NULL;