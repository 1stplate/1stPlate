ALTER TYPE "public"."routine_item_kind" ADD VALUE 'supplement';--> statement-breakpoint
ALTER TYPE "public"."routine_item_kind" ADD VALUE 'water';--> statement-breakpoint
ALTER TYPE "public"."routine_item_kind" ADD VALUE 'mood';--> statement-breakpoint
ALTER TYPE "public"."routine_item_kind" ADD VALUE 'weight';--> statement-breakpoint
CREATE TABLE "supplement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"dose" numeric,
	"unit" text,
	"notes" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "supplement_intake" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"supplement_id" uuid NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"day" date NOT NULL,
	"dose" numeric,
	"unit" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"source_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "routine_item" DROP CONSTRAINT "routine_item_shape";--> statement-breakpoint
ALTER TABLE "routine_item" ADD COLUMN "supplement_id" uuid;--> statement-breakpoint
ALTER TABLE "routine_item" ADD COLUMN "amount_l" numeric;--> statement-breakpoint
ALTER TABLE "supplement" ADD CONSTRAINT "supplement_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplement_intake" ADD CONSTRAINT "supplement_intake_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplement_intake" ADD CONSTRAINT "supplement_intake_supplement_id_supplement_id_fk" FOREIGN KEY ("supplement_id") REFERENCES "public"."supplement"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplement_user_id_index" ON "supplement" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "supplement_intake_user_id_day_index" ON "supplement_intake" USING btree ("user_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "supplement_intake_user_id_source_source_id_index" ON "supplement_intake" USING btree ("user_id","source","source_id");--> statement-breakpoint
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_supplement_id_supplement_id_fk" FOREIGN KEY ("supplement_id") REFERENCES "public"."supplement"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routine_item_supplement_id_index" ON "routine_item" USING btree ("supplement_id");--> statement-breakpoint
ALTER TABLE "routine_item" ADD CONSTRAINT "routine_item_shape" CHECK (("routine_item"."kind" = 'task' and "routine_item"."name" is not null and "routine_item"."template_id" is null)
        or ("routine_item"."kind" = 'template' and "routine_item"."template_id" is not null)
        or ("routine_item"."kind"::text = 'supplement' and "routine_item"."supplement_id" is not null)
        or ("routine_item"."kind"::text = 'water' and "routine_item"."amount_l" is not null and "routine_item"."amount_l" > 0)
        or "routine_item"."kind"::text in ('mood', 'weight'));