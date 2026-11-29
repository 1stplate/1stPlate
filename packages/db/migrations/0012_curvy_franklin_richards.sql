CREATE TYPE "public"."macro_mode" AS ENUM('grams', 'split');--> statement-breakpoint
CREATE TABLE "nutrition_target" (
	"user_id" text PRIMARY KEY NOT NULL,
	"mode" "macro_mode" DEFAULT 'grams' NOT NULL,
	"energy_kcal" numeric,
	"protein_kg" numeric,
	"carbs_kg" numeric,
	"fat_kg" numeric,
	"protein_share" numeric,
	"carbs_share" numeric,
	"fat_share" numeric,
	"water_l" numeric,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nutrition_target" ADD CONSTRAINT "nutrition_target_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;