CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TABLE "food" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"brand" text,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"barcodes" text[] DEFAULT '{}' NOT NULL,
	"energy_kcal" numeric NOT NULL,
	"protein_kg" numeric NOT NULL,
	"carbs_kg" numeric NOT NULL,
	"fat_kg" numeric NOT NULL,
	"fiber_kg" numeric,
	"sugar_kg" numeric,
	"saturated_fat_kg" numeric,
	"sodium_kg" numeric,
	"rank" integer,
	"search" text NOT NULL,
	"source" text,
	"source_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "food_log_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"meal_id" uuid NOT NULL,
	"day" date NOT NULL,
	"logged_at" timestamp with time zone NOT NULL,
	"food_id" uuid,
	"name" text NOT NULL,
	"brand" text,
	"serving_name" text,
	"quantity" numeric,
	"mass_kg" numeric,
	"energy_kcal" numeric NOT NULL,
	"protein_kg" numeric,
	"carbs_kg" numeric,
	"fat_kg" numeric,
	"fiber_kg" numeric,
	"sugar_kg" numeric,
	"saturated_fat_kg" numeric,
	"sodium_kg" numeric,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "food_serving" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"food_id" uuid NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"mass_kg" numeric NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "meal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "food" ADD CONSTRAINT "food_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_entry" ADD CONSTRAINT "food_log_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_entry" ADD CONSTRAINT "food_log_entry_meal_id_meal_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_log_entry" ADD CONSTRAINT "food_log_entry_food_id_food_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_serving" ADD CONSTRAINT "food_serving_food_id_food_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."food"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_serving" ADD CONSTRAINT "food_serving_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal" ADD CONSTRAINT "meal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_owner_id_index" ON "food" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "food_source_source_id_index" ON "food" USING btree ("source","source_id");--> statement-breakpoint
CREATE INDEX "food_search_trgm" ON "food" USING gin ("search" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "food_barcodes" ON "food" USING gin ("barcodes");--> statement-breakpoint
CREATE INDEX "food_log_entry_user_id_day_index" ON "food_log_entry" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "food_log_entry_user_id_food_id_index" ON "food_log_entry" USING btree ("user_id","food_id");--> statement-breakpoint
CREATE INDEX "food_serving_food_id_index" ON "food_serving" USING btree ("food_id");--> statement-breakpoint
CREATE INDEX "meal_user_id_index" ON "meal" USING btree ("user_id");