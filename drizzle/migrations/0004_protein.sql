ALTER TABLE "daily_logs" ADD COLUMN IF NOT EXISTS "protein" integer;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "proteinGoal" integer;
