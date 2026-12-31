ALTER TABLE "template" ADD COLUMN "supersets" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "workout" ADD COLUMN "supersets" jsonb DEFAULT '[]'::jsonb NOT NULL;