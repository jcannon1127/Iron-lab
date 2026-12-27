CREATE TABLE IF NOT EXISTS "challenge_days" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"date" varchar(10) NOT NULL,
	"diet" boolean DEFAULT false NOT NULL,
	"workoutOne" boolean DEFAULT false NOT NULL,
	"workoutTwo" boolean DEFAULT false NOT NULL,
	"waterOz" integer DEFAULT 0 NOT NULL,
	"reading" boolean DEFAULT false NOT NULL,
	"photo" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "challenge_days_userId_date_unique" UNIQUE("userId","date")
);
--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "challengeStart" varchar(10);--> statement-breakpoint
ALTER TABLE "user_profiles" ADD COLUMN IF NOT EXISTS "challengeLength" integer;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "challenge_days" ADD CONSTRAINT "challenge_days_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
