CREATE TABLE IF NOT EXISTS "daily_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"date" varchar(10) NOT NULL,
	"weight" real,
	"steps" integer,
	"sleepHours" real,
	"saltyMeals" integer DEFAULT 0 NOT NULL,
	"dietSodas" integer DEFAULT 0 NOT NULL,
	"strength" boolean DEFAULT false NOT NULL,
	"notes" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "daily_logs_userId_date_unique" UNIQUE("userId","date")
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "startWeight" real;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "goalWeight" real;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "daily_logs" ADD CONSTRAINT "daily_logs_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
