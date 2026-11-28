CREATE TYPE "public"."account_audit_action" AS ENUM('deletion_requested', 'restored', 'purged', 'hold_placed', 'hold_lifted', 'exported');--> statement-breakpoint
CREATE TABLE "account_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"user_email" text NOT NULL,
	"action" "account_audit_action" NOT NULL,
	"actor_id" text,
	"actor_email" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_hold" (
	"user_id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"placed_by_id" text NOT NULL,
	"placed_by_email" text NOT NULL,
	"placed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "deletion_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "legal_hold" ADD CONSTRAINT "legal_hold_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_audit_user_id_created_at_index" ON "account_audit" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "account_audit_created_at_index" ON "account_audit" USING btree ("created_at");