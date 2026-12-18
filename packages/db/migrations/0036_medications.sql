CREATE TYPE "public"."supplement_kind" AS ENUM('supplement', 'medication');--> statement-breakpoint
ALTER TABLE "supplement" ADD COLUMN "kind" "supplement_kind" DEFAULT 'supplement' NOT NULL;