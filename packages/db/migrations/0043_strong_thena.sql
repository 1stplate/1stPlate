CREATE TYPE "public"."coach_change_status" AS ENUM('done', 'undone', 'confirm', 'declined');--> statement-breakpoint
CREATE TYPE "public"."coach_chat_kind" AS ENUM('chat', 'goal_check_in', 'weekly_review');--> statement-breakpoint
CREATE TYPE "public"."coach_role" AS ENUM('user', 'assistant');--> statement-breakpoint
CREATE TYPE "public"."coach_source" AS ENUM('hosted', 'own_key');--> statement-breakpoint
CREATE TABLE "coach_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"tool_use_id" text NOT NULL,
	"tool" text NOT NULL,
	"summary" text NOT NULL,
	"status" "coach_change_status" NOT NULL,
	"apply" jsonb,
	"undo" jsonb,
	"told" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "coach_chat" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" "coach_chat_kind" DEFAULT 'chat' NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "coach_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "coach_role" NOT NULL,
	"content" jsonb NOT NULL,
	"text" text,
	"source" "coach_source",
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "coach_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "coach_change" ADD CONSTRAINT "coach_change_chat_id_coach_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."coach_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_change" ADD CONSTRAINT "coach_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_chat" ADD CONSTRAINT "coach_chat_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_message" ADD CONSTRAINT "coach_message_chat_id_coach_chat_id_fk" FOREIGN KEY ("chat_id") REFERENCES "public"."coach_chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_message" ADD CONSTRAINT "coach_message_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coach_change_chat_id_index" ON "coach_change" USING btree ("chat_id");--> statement-breakpoint
CREATE INDEX "coach_chat_user_id_updated_at_index" ON "coach_chat" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "coach_message_chat_id_created_at_index" ON "coach_message" USING btree ("chat_id","created_at");--> statement-breakpoint
CREATE INDEX "coach_message_user_id_created_at_index" ON "coach_message" USING btree ("user_id","created_at");