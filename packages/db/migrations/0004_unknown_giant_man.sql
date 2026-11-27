CREATE TYPE "public"."sex" AS ENUM('female', 'male');--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "height_m" numeric;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "sex" "sex";