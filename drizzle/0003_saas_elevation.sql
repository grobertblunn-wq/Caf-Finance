-- SaaS Elevation: organisation settings, recurring check templates & completions, org suppliers, bank classifier rules, and certification expiry

ALTER TABLE "staff_signoffs" ADD COLUMN IF NOT EXISTS "expires_at" timestamp;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "organisation_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"org_name" text DEFAULT 'Spill The Beans' NOT NULL,
	"tagline" text DEFAULT 'Operations & Finance Hub' NOT NULL,
	"currency_code" text DEFAULT 'GBP' NOT NULL,
	"currency_symbol" text DEFAULT '£' NOT NULL,
	"locale" text DEFAULT 'en-GB' NOT NULL,
	"export_prefix" text DEFAULT 'OPS' NOT NULL,
	"compliance_framework" text DEFAULT 'Food Standards Scotland · CookSafe' NOT NULL,
	"handbook_version" text DEFAULT 'v3.0 (2026)' NOT NULL,
	"declaration_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"certification_validity_days" integer DEFAULT 365 NOT NULL,
	"default_bank_account" text DEFAULT '' NOT NULL,
	"default_forecast_levers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "check_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text,
	"title" text NOT NULL,
	"category" text DEFAULT 'Operations' NOT NULL,
	"frequency" text DEFAULT 'daily' NOT NULL,
	"check_type" text DEFAULT 'pass_fail' NOT NULL,
	"unit_label" text DEFAULT '' NOT NULL,
	"target_min" numeric(8, 2),
	"target_max" numeric(8, 2),
	"checklist_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requires_corrective_action" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "check_completions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"branch_id" text NOT NULL,
	"check_date" date NOT NULL,
	"shift_slot" text DEFAULT 'ANY' NOT NULL,
	"status" text NOT NULL,
	"numeric_value" numeric(8, 2),
	"checklist_results" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"corrective_action" text DEFAULT '' NOT NULL,
	"completed_by_user_id" text,
	"completed_by_name" text NOT NULL,
	"completed_at" timestamp DEFAULT now() NOT NULL,
	"verified_by_user_id" text,
	"verified_by_name" text,
	"verified_at" timestamp
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "org_suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"supplier_group" "supplier_group" DEFAULT 'food' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "org_suppliers_name_unique" UNIQUE("name")
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "bank_classification_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_pattern" text NOT NULL,
	"direction" text DEFAULT 'outflow' NOT NULL,
	"flow_type" text NOT NULL,
	"category" text NOT NULL,
	"subcat" text DEFAULT '' NOT NULL,
	"supplier" text DEFAULT '' NOT NULL,
	"cost_behavior" text DEFAULT 'Variable' NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_templates_branch_id_branches_id_fk') THEN
		ALTER TABLE "check_templates" ADD CONSTRAINT "check_templates_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_template_id_check_templates_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_template_id_check_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."check_templates"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_branch_id_branches_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_completed_by_user_id_user_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_completed_by_user_id_user_id_fk" FOREIGN KEY ("completed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_verified_by_user_id_user_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_verified_by_user_id_user_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "check_templates_branch_active_idx" ON "check_templates" USING btree ("branch_id","active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_completions_branch_date_idx" ON "check_completions" USING btree ("branch_id","check_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "check_completions_template_date_idx" ON "check_completions" USING btree ("template_id","check_date" DESC NULLS LAST);--> statement-breakpoint

INSERT INTO "organisation_settings" (
	"id",
	"org_name",
	"tagline",
	"currency_code",
	"currency_symbol",
	"locale",
	"export_prefix",
	"compliance_framework",
	"handbook_version",
	"declaration_points",
	"certification_validity_days",
	"default_bank_account",
	"default_forecast_levers"
)
VALUES (
	'default',
	'Spill The Beans',
	'Operations & Finance Hub',
	'GBP',
	'£',
	'en-GB',
	'STB',
	'Food Standards Scotland · CookSafe',
	'v3.0 (2026)',
	'["I have read and understood the Health & Safety & Food Safety Handbook, including cold storage critical limits and mandatory corrective action procedures.","I understand allergen declaration laws, cross-contamination controls (dedicated equipment & clean utensils), and the strict zero-guess allergen policy.","I will report any vomiting, diarrhoea, or foodborne illness immediately and will NOT return to food handling duties until cleared per statutory rules.","I know the location of my site fire assembly point, fire extinguishers, utility shut-offs, safety data sheets, first aid kit, and appointed first aider.","I understand that accurate scheduled checks, clean-as-you-go sanitising, and honest incident reporting are mandatory conditions of working on shift."]'::jsonb,
	365,
	'19241641',
	'{"salesGrowthPct":0,"cogsPct":26.5,"payrollBasis":"ttm","payrollDeltaPct":0,"quarterlyRent":7000,"electricityMonthly":1650,"utilitiesOtherMonthly":260,"includeNest":false,"nestMonthly":220,"directorDrawMonthly":2300,"includeDirectorErNi":false,"directorErNiMonthly":462,"hmrcPayeMonthly":2640,"includeDebtService":false,"debtServiceMonthly":0}'::jsonb
)
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM "check_templates" LIMIT 1) THEN
		INSERT INTO "check_templates" ("branch_id", "title", "category", "frequency", "check_type", "unit_label", "target_min", "target_max", "checklist_items", "requires_corrective_action", "active", "sort_order")
		VALUES
			(NULL, 'Opening Safety & Readiness Checklist', 'Opening & Closing', 'daily', 'checklist', '', NULL, NULL, '["Floors dry & walkways clear","Hot water & handwash soap stocked","Sanitiser dilution verified","Allergen matrix & probe wipes stocked","Till float counted & POS online"]'::jsonb, true, true, 1),
			(NULL, 'Closing Sanitise & Lock-Up Checklist', 'Opening & Closing', 'daily', 'checklist', '', NULL, NULL, '["All food prep surfaces sanitised","Chilled stock covered, labelled & dated","Coffee machine & steam wands purged/cleaned","Waste bins emptied & bagged","Appliances isolated & doors/windows locked"]'::jsonb, true, true, 2),
			(NULL, 'Probe Calibration (Ice Water Check)', 'Food Safety', 'weekly', 'numeric', '°C', -1.0, 1.0, '[]'::jsonb, true, true, 3),
			(NULL, 'Weekly Deep Clean & Pest Inspection', 'Hygiene & Pest', 'weekly', 'pass_fail', '', NULL, NULL, '[]'::jsonb, true, true, 4);
	END IF;
END $$;--> statement-breakpoint

INSERT INTO "org_suppliers" ("name", "supplier_group", "sort_order")
VALUES
	('JB Foods', 'food', 1),
	('Grahams', 'food', 2),
	('Crolla', 'food', 3),
	('Italian Aroma', 'food', 4),
	('Adamsons', 'food', 5),
	('Lomond Foods', 'food', 6),
	('Fife Creamery', 'food', 7),
	('Next Day', 'food', 8),
	('Marshall Wilson', 'nonfood', 9),
	('Packaging & Cups', 'nonfood', 10),
	('Cleaning Supplies', 'nonfood', 11)
ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM "bank_classification_rules" LIMIT 1) THEN
		INSERT INTO "bank_classification_rules" ("match_pattern", "direction", "flow_type", "category", "subcat", "supplier", "cost_behavior", "priority")
		VALUES
			('NATWEST TYL|TYL', 'inflow', 'Operating Income', 'Card Takings (NatWest Tyl)', 'POS Card Sales', 'NatWest Tyl', 'Revenue', 10),
			('DOJO', 'inflow', 'Operating Income', 'Card Takings (Dojo)', 'POS Card Sales', 'Dojo', 'Revenue', 20),
			('CASH|DEPOSIT', 'inflow', 'Operating Income', 'Cash Deposits', 'Branch Cash Banked', 'Cash Deposit', 'Revenue', 30),
			('HMRC|VAT|PAYE', 'outflow', 'Operating Expense', 'Taxes & HMRC', 'HMRC Payment', 'HMRC', 'Statutory', 10),
			('RENT|PROPERTY', 'outflow', 'Operating Expense', 'Rent & Property', 'Commercial Rent', 'Landlord / Property', 'Fixed', 20),
			('OCTOPUS|ENERGY|ELECTRIC', 'outflow', 'Operating Expense', 'Utilities & Waste', 'Electricity / Gas', 'Energy Utility', 'Semi-Fixed', 30),
			('NEST|WAGE|PAYROLL', 'outflow', 'Operating Expense', 'Payroll & Wages', 'Staff Payroll', 'Payroll / NEST', 'Semi-Variable', 40);
	END IF;
END $$;
