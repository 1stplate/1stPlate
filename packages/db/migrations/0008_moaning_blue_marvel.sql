CREATE TYPE "public"."plan_source" AS ENUM('manual', 'key', 'billing');--> statement-breakpoint
CREATE TYPE "public"."plan_tier" AS ENUM('free', 'pro', 'athlete');--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'plan_changed';--> statement-breakpoint
ALTER TYPE "public"."account_audit_action" ADD VALUE 'license_issued';--> statement-breakpoint
CREATE TABLE "plan" (
	"user_id" text PRIMARY KEY NOT NULL,
	"tier" "plan_tier" NOT NULL,
	"source" "plan_source" NOT NULL,
	"expires_at" timestamp with time zone,
	"note" text,
	"license_key" text,
	"granted_by_id" text,
	"granted_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plan_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;