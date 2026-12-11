-- Convert hardcoded branch_id / branch_scope enums to text for dynamic DB-driven branches
ALTER TABLE "cold_units" DROP CONSTRAINT IF EXISTS "cold_units_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "corrective_actions" DROP CONSTRAINT IF EXISTS "corrective_actions_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "rota_entries" DROP CONSTRAINT IF EXISTS "rota_entries_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "staff_signoffs" DROP CONSTRAINT IF EXISTS "staff_signoffs_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "temp_readings" DROP CONSTRAINT IF EXISTS "temp_readings_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "wdb_goods_received" DROP CONSTRAINT IF EXISTS "wdb_goods_received_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "wdb_petty_cash" DROP CONSTRAINT IF EXISTS "wdb_petty_cash_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "wdb_weeks" DROP CONSTRAINT IF EXISTS "wdb_weeks_branch_id_branches_id_fk";--> statement-breakpoint
ALTER TABLE "weekly_temp_verifications" DROP CONSTRAINT IF EXISTS "weekly_temp_verifications_branch_id_branches_id_fk";--> statement-breakpoint

ALTER TABLE "user" ALTER COLUMN "branch_access" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "branch_access" TYPE text USING "branch_access"::text;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "branch_access" SET DEFAULT '';--> statement-breakpoint

ALTER TABLE "audit_logs" ALTER COLUMN "branch" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "audit_logs" ALTER COLUMN "branch" TYPE text USING "branch"::text;--> statement-breakpoint
ALTER TABLE "audit_logs" ALTER COLUMN "branch" SET DEFAULT 'all';--> statement-breakpoint

ALTER TABLE "branches" ALTER COLUMN "id" TYPE text USING "id"::text;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint

ALTER TABLE "cold_units" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "corrective_actions" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "rota_entries" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "staff_signoffs" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "temp_readings" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "wdb_goods_received" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "wdb_petty_cash" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "wdb_weeks" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint
ALTER TABLE "weekly_temp_verifications" ALTER COLUMN "branch_id" TYPE text USING "branch_id"::text;--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cold_units_branch_id_branches_id_fk') THEN
		ALTER TABLE "cold_units" ADD CONSTRAINT "cold_units_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'corrective_actions_branch_id_branches_id_fk') THEN
		ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rota_entries_branch_id_branches_id_fk') THEN
		ALTER TABLE "rota_entries" ADD CONSTRAINT "rota_entries_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_signoffs_branch_id_branches_id_fk') THEN
		ALTER TABLE "staff_signoffs" ADD CONSTRAINT "staff_signoffs_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'temp_readings_branch_id_branches_id_fk') THEN
		ALTER TABLE "temp_readings" ADD CONSTRAINT "temp_readings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wdb_goods_received_branch_id_branches_id_fk') THEN
		ALTER TABLE "wdb_goods_received" ADD CONSTRAINT "wdb_goods_received_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wdb_petty_cash_branch_id_branches_id_fk') THEN
		ALTER TABLE "wdb_petty_cash" ADD CONSTRAINT "wdb_petty_cash_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wdb_weeks_branch_id_branches_id_fk') THEN
		ALTER TABLE "wdb_weeks" ADD CONSTRAINT "wdb_weeks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'weekly_temp_verifications_branch_id_branches_id_fk') THEN
		ALTER TABLE "weekly_temp_verifications" ADD CONSTRAINT "weekly_temp_verifications_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "wdb_petty_cash_branch_week_idx" ON "wdb_petty_cash" USING btree ("branch_id","week_ending");--> statement-breakpoint

DROP TYPE IF EXISTS "public"."branch_id";--> statement-breakpoint
DROP TYPE IF EXISTS "public"."branch_scope";
