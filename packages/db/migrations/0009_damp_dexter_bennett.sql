CREATE TYPE "public"."photo_pose" AS ENUM('front', 'side', 'back', 'other');--> statement-breakpoint
CREATE TYPE "public"."photo_status" AS ENUM('ready', 'removed', 'quarantined');--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'photo_viewed';--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'photo_removed';--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'photo_quarantined';--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'photo_restored';--> statement-breakpoint
CREATE TABLE "progress_photo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"pose" "photo_pose" DEFAULT 'front' NOT NULL,
	"note" text,
	"storage_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"status" "photo_status" DEFAULT 'ready' NOT NULL,
	"status_reason" text,
	"status_by_id" text,
	"status_by_email" text,
	"status_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "progress_photo_storageKey_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
ALTER TABLE "progress_photo" ADD CONSTRAINT "progress_photo_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "progress_photo_user_id_taken_at_index" ON "progress_photo" USING btree ("user_id","taken_at");--> statement-breakpoint
CREATE INDEX "progress_photo_user_id_created_at_index" ON "progress_photo" USING btree ("user_id","created_at");