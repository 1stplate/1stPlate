CREATE TABLE "check_in_reminder" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_in_reminder_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "check_in_day" integer DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_setting" ADD COLUMN "check_in_reminders" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "check_in_reminder" ADD CONSTRAINT "check_in_reminder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;