CREATE TABLE "program" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"weeks" integer NOT NULL,
	"start_day" date,
	"event_id" uuid,
	"phases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "program_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"week" integer NOT NULL,
	"weekday" integer NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"template_id" uuid,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "training_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"day" date NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "workout" ADD COLUMN "program_session_id" uuid;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_event_id_training_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."training_event"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_session" ADD CONSTRAINT "program_session_program_id_program_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."program"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_session" ADD CONSTRAINT "program_session_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_event" ADD CONSTRAINT "training_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "program_user_id_index" ON "program" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "program_event_id_index" ON "program" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "program_session_program_id_week_index" ON "program_session" USING btree ("program_id","week");--> statement-breakpoint
CREATE INDEX "program_session_template_id_index" ON "program_session" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "training_event_user_id_day_index" ON "training_event" USING btree ("user_id","day");--> statement-breakpoint
ALTER TABLE "workout" ADD CONSTRAINT "workout_program_session_id_program_session_id_fk" FOREIGN KEY ("program_session_id") REFERENCES "public"."program_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workout_program_session_id_index" ON "workout" USING btree ("program_session_id");