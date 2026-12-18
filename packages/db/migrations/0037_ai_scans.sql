CREATE TYPE "public"."ai_scan_kind" AS ENUM('label', 'meal');--> statement-breakpoint
CREATE TABLE "ai_scan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" "ai_scan_kind" NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "ai_photos" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_scan" ADD CONSTRAINT "ai_scan_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_scan_user_id_created_at_index" ON "ai_scan" USING btree ("user_id","created_at");