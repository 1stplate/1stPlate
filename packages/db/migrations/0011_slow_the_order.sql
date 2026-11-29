CREATE TABLE "routine_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"routine_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"day" date NOT NULL,
	"from_workout" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "routine_task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "schedule_days" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "schedule_time" text;--> statement-breakpoint
ALTER TABLE "workout" ADD COLUMN "routine_day" date;--> statement-breakpoint
ALTER TABLE "routine_check" ADD CONSTRAINT "routine_check_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_check" ADD CONSTRAINT "routine_check_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_task" ADD CONSTRAINT "routine_task_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routine_check_routine_id_item_id_day_index" ON "routine_check" USING btree ("routine_id","item_id","day");--> statement-breakpoint
CREATE INDEX "routine_check_user_id_day_index" ON "routine_check" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "routine_task_routine_id_index" ON "routine_task" USING btree ("routine_id");