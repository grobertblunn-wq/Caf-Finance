-- ANDON System: configurable thresholds on organisation_settings and closed-loop action resolutions

ALTER TABLE "organisation_settings" ADD COLUMN IF NOT EXISTS "andon_thresholds" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "andon_resolutions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"signal_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"period_key" text NOT NULL,
	"status" text DEFAULT 'acknowledged' NOT NULL,
	"severity_at_log" text NOT NULL,
	"action_taken" text NOT NULL,
	"owner_name" text DEFAULT '' NOT NULL,
	"snooze_until" timestamp,
	"logged_by_user_id" text,
	"logged_by_name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'andon_resolutions_signal_branch_period_uidx') THEN
		ALTER TABLE "andon_resolutions" ADD CONSTRAINT "andon_resolutions_signal_branch_period_uidx" UNIQUE("signal_id","branch_id","period_key");
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'andon_resolutions_logged_by_user_id_user_id_fk') THEN
		ALTER TABLE "andon_resolutions" ADD CONSTRAINT "andon_resolutions_logged_by_user_id_user_id_fk" FOREIGN KEY ("logged_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "andon_resolutions_branch_status_idx" ON "andon_resolutions" USING btree ("branch_id","status");
