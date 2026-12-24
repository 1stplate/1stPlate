CREATE TYPE "public"."invite_kind" AS ENUM('buddy', 'coach', 'client');--> statement-breakpoint
CREATE TYPE "public"."link_kind" AS ENUM('buddy', 'coaching');--> statement-breakpoint
CREATE TABLE "person_invite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" "invite_kind" NOT NULL,
	"token_hash" text NOT NULL,
	"shares" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "person_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "link_kind" NOT NULL,
	"a_id" text NOT NULL,
	"b_id" text NOT NULL,
	"shares" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "person_link_two_people" CHECK ("person_link"."a_id" <> "person_link"."b_id"),
	CONSTRAINT "person_link_shares" CHECK (("person_link"."kind" = 'coaching') = ("person_link"."shares" is not null))
);
--> statement-breakpoint
ALTER TABLE "program" ADD COLUMN "coach_link_id" uuid;--> statement-breakpoint
ALTER TABLE "person_invite" ADD CONSTRAINT "person_invite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_link" ADD CONSTRAINT "person_link_a_id_user_id_fk" FOREIGN KEY ("a_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_link" ADD CONSTRAINT "person_link_b_id_user_id_fk" FOREIGN KEY ("b_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_invite_user_id_index" ON "person_invite" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "person_invite_token_hash_index" ON "person_invite" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "person_link_live" ON "person_link" USING btree ("kind","a_id","b_id") WHERE "person_link"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "person_link_a_id_index" ON "person_link" USING btree ("a_id");--> statement-breakpoint
CREATE INDEX "person_link_b_id_index" ON "person_link" USING btree ("b_id");--> statement-breakpoint
ALTER TABLE "program" ADD CONSTRAINT "program_coach_link_id_person_link_id_fk" FOREIGN KEY ("coach_link_id") REFERENCES "public"."person_link"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "program_coach_link_id_index" ON "program" USING btree ("coach_link_id");