CREATE TYPE "public"."theme" AS ENUM('steel', 'graphite', 'patina');--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "theme" "theme" DEFAULT 'steel' NOT NULL;