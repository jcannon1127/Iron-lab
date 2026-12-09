ALTER TYPE "public"."sport" ADD VALUE IF NOT EXISTS 'strict_press';--> statement-breakpoint
ALTER TYPE "public"."sport" ADD VALUE IF NOT EXISTS 'squat';--> statement-breakpoint
ALTER TYPE "public"."sport" ADD VALUE IF NOT EXISTS 'hack_squat';--> statement-breakpoint
ALTER TYPE "public"."sport" ADD VALUE IF NOT EXISTS 'leg_press';--> statement-breakpoint
ALTER TABLE "personal_records" ADD COLUMN IF NOT EXISTS "sport" "sport" DEFAULT 'bench_press' NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_templates" ADD COLUMN IF NOT EXISTS "sport" "sport" DEFAULT 'bench_press' NOT NULL;