-- Phase 1 Domain Foundations: Earned Autonomy, Inventory, Commitments & Market Intelligence
-- Idempotent expand-only migration (safe to re-run, zero breaking changes)

DO $$ BEGIN
	CREATE TYPE "public"."competency_tier" AS ENUM('onboarding', 'independent', 'mentor');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
	CREATE TYPE "public"."duty_requirement_level" AS ENUM('guidance', 'operational', 'statutory');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
	CREATE TYPE "public"."commitment_category" AS ENUM('lease', 'utility', 'insurance', 'equipment_finance', 'software', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
	CREATE TYPE "public"."price_observation_source" AS ENUM('supplier_invoice', 'competitor_scrape', 'market_benchmark', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "user"
	ADD COLUMN IF NOT EXISTS "competency_tier" "competency_tier" DEFAULT 'independent' NOT NULL;

ALTER TABLE "check_templates"
	ADD COLUMN IF NOT EXISTS "requirement_level" "duty_requirement_level" DEFAULT 'operational' NOT NULL;

ALTER TABLE "check_templates"
	ADD COLUMN IF NOT EXISTS "authored_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS "duty_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE CASCADE,
	"template_id" uuid NOT NULL REFERENCES "check_templates"("id") ON DELETE CASCADE,
	"author_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
	"author_name" text NOT NULL,
	"feedback_type" text DEFAULT 'suggestion' NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
	"resolution_note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"resolved_at" timestamp
);

CREATE INDEX IF NOT EXISTS "duty_feedback_branch_status_idx"
	ON "duty_feedback" ("branch_id", "status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "duty_feedback_template_idx"
	ON "duty_feedback" ("template_id");

CREATE TABLE IF NOT EXISTS "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE CASCADE,
	"supplier_id" uuid REFERENCES "org_suppliers"("id") ON DELETE SET NULL,
	"sku" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'General' NOT NULL,
	"unit_of_measure" text DEFAULT 'unit' NOT NULL,
	"current_qty" numeric(10, 2) DEFAULT '0' NOT NULL,
	"par_level" numeric(10, 2) DEFAULT '0' NOT NULL,
	"reorder_point" numeric(10, 2) DEFAULT '0' NOT NULL,
	"unit_cost_gbp" numeric(10, 2),
	"last_counted_at" timestamp,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_branch_name_uidx" UNIQUE("branch_id", "name")
);

CREATE INDEX IF NOT EXISTS "inventory_items_branch_active_idx"
	ON "inventory_items" ("branch_id", "active");
CREATE INDEX IF NOT EXISTS "inventory_items_supplier_idx"
	ON "inventory_items" ("supplier_id");

CREATE TABLE IF NOT EXISTS "business_commitments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text REFERENCES "branches"("id") ON DELETE CASCADE,
	"category" "commitment_category" DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"counterparty" text NOT NULL,
	"monthly_cost_gbp" numeric(12, 2) DEFAULT '0' NOT NULL,
	"start_date" date,
	"renewal_date" date,
	"break_clause_date" date,
	"notice_days" integer DEFAULT 30 NOT NULL,
	"auto_renews" boolean DEFAULT false NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "business_commitments_branch_active_idx"
	ON "business_commitments" ("branch_id", "active");
CREATE INDEX IF NOT EXISTS "business_commitments_renewal_idx"
	ON "business_commitments" ("renewal_date");

CREATE TABLE IF NOT EXISTS "price_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "price_observation_source" NOT NULL,
	"inventory_item_id" uuid REFERENCES "inventory_items"("id") ON DELETE SET NULL,
	"menu_item_id" uuid REFERENCES "menu_items"("id") ON DELETE SET NULL,
	"supplier_id" uuid REFERENCES "org_suppliers"("id") ON DELETE SET NULL,
	"entity_name" text NOT NULL,
	"item_label" text NOT NULL,
	"observed_price_gbp" numeric(10, 2) NOT NULL,
	"unit_label" text DEFAULT 'unit' NOT NULL,
	"source_url" text DEFAULT '' NOT NULL,
	"observed_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "price_observations_source_date_idx"
	ON "price_observations" ("source", "observed_at" DESC);
CREATE INDEX IF NOT EXISTS "price_observations_item_idx"
	ON "price_observations" ("inventory_item_id", "observed_at" DESC);
