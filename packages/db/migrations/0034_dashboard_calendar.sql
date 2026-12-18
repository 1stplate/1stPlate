ALTER TABLE "profile" ALTER COLUMN "dashboard_hidden" SET DEFAULT '{"mood","stress","calendar"}';--> statement-breakpoint
-- The calendar is opt-in: hide it for everyone who already has an account.
UPDATE "profile" SET "dashboard_hidden" = array_append("dashboard_hidden", 'calendar') WHERE NOT ('calendar' = ANY("dashboard_hidden"));
