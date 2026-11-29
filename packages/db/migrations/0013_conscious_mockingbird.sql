CREATE TYPE "public"."routine_item_kind" AS ENUM('task', 'template');--> statement-breakpoint
CREATE TABLE "routine_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" "routine_item_kind" NOT NULL,
	"name" text,
	"notes" text,
	"template_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "routine_item_shape" CHECK (("routine_item"."kind" = 'task' and "routine_item"."name" is not null and "routine_item"."template_id" is null)
        or ("routine_item"."kind" = 'template' and "routine_item"."template_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"folder_id" uuid,
	"name" text NOT NULL,
	"notes" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "template_exercise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"superset_group" integer,
	"rest_seconds" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "template_folder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "template_set" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_exercise_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"set_type" "set_type" DEFAULT 'working' NOT NULL,
	"target_reps_min" integer,
	"target_reps_max" integer,
	"target_weight_kg" numeric(7, 3),
	"target_rpe" numeric(3, 1),
	"target_duration_s" integer,
	"target_distance_m" numeric(9, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "workout" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template" ADD CONSTRAINT "template_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template" ADD CONSTRAINT "template_folder_id_template_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."template_folder"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_exercise" ADD CONSTRAINT "template_exercise_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_exercise" ADD CONSTRAINT "template_exercise_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_folder" ADD CONSTRAINT "template_folder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_set" ADD CONSTRAINT "template_set_template_exercise_id_template_exercise_id_fk" FOREIGN KEY ("template_exercise_id") REFERENCES "public"."template_exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_item_routine_id_index" ON "routine_item" USING btree ("routine_id");--> statement-breakpoint
CREATE INDEX "routine_item_template_id_index" ON "routine_item" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "template_user_id_index" ON "template" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "template_exercise_template_id_index" ON "template_exercise" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX "template_folder_user_id_index" ON "template_folder" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "template_set_template_exercise_id_index" ON "template_set" USING btree ("template_exercise_id");--> statement-breakpoint
ALTER TABLE "workout" ADD CONSTRAINT "workout_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE set null ON UPDATE no action;