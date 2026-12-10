CREATE TYPE "public"."account_type" AS ENUM('Asset', 'Liability', 'Equity', 'Revenue', 'Expense');--> statement-breakpoint
CREATE TYPE "public"."audit_severity" AS ENUM('info', 'warning', 'security', 'admin');--> statement-breakpoint
CREATE TYPE "public"."branch_id" AS ENUM('battlefield', 'shawlands');--> statement-breakpoint
CREATE TYPE "public"."branch_scope" AS ENUM('all', 'battlefield', 'shawlands');--> statement-breakpoint
CREATE TYPE "public"."cold_unit_type" AS ENUM('fridge', 'drinks', 'freezer');--> statement-breakpoint
CREATE TYPE "public"."day_key" AS ENUM('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun');--> statement-breakpoint
CREATE TYPE "public"."normal_balance" AS ENUM('DR', 'CR');--> statement-breakpoint
CREATE TYPE "public"."shift_slot" AS ENUM('AM', 'PM');--> statement-breakpoint
CREATE TYPE "public"."supplier_group" AS ENUM('food', 'nonfood');--> statement-breakpoint
CREATE TYPE "public"."temp_status" AS ENUM('pass', 'caution', 'critical');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'manager', 'staff');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "account_provider_account_uidx" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"occurred_at" timestamp DEFAULT now() NOT NULL,
	"event_type" text NOT NULL,
	"severity" "audit_severity" DEFAULT 'info' NOT NULL,
	"actor_user_id" text,
	"actor_name" text NOT NULL,
	"actor_role" text NOT NULL,
	"branch" "branch_scope" DEFAULT 'all' NOT NULL,
	"target_name" text,
	"detail" text NOT NULL,
	"metadata" jsonb
);
--> statement-breakpoint
CREATE TABLE "bank_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_name" text NOT NULL,
	"account_number" text DEFAULT '19241641' NOT NULL,
	"statement_date" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"prev_balance" numeric(12, 2) NOT NULL,
	"paid_in" numeric(12, 2) NOT NULL,
	"withdrawn" numeric(12, 2) NOT NULL,
	"new_balance" numeric(12, 2) NOT NULL,
	"txn_count" integer NOT NULL,
	CONSTRAINT "bank_statements_file_name_unique" UNIQUE("file_name")
);
--> statement-breakpoint
CREATE TABLE "bank_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_txn_id" integer NOT NULL,
	"statement_id" uuid,
	"txn_date" date NOT NULL,
	"month" text NOT NULL,
	"stmt_label" text NOT NULL,
	"description" text NOT NULL,
	"paid_in" numeric(12, 2) DEFAULT '0' NOT NULL,
	"withdrawn" numeric(12, 2) DEFAULT '0' NOT NULL,
	"balance" numeric(12, 2) NOT NULL,
	"flow_type" text NOT NULL,
	"category" text NOT NULL,
	"subcat" text NOT NULL,
	"supplier" text NOT NULL,
	"cost_behavior" text NOT NULL,
	CONSTRAINT "bank_transactions_external_txn_id_unique" UNIQUE("external_txn_id")
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" "branch_id" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"company_name" text NOT NULL,
	"location" text NOT NULL,
	"premises" text NOT NULL,
	"first_aider" text NOT NULL,
	"fire_assembly" text NOT NULL,
	"shutoffs" text NOT NULL,
	"local_eho" text NOT NULL,
	"nearest_ae" text NOT NULL,
	"gas_emergency" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chart_of_accounts" (
	"code" text PRIMARY KEY NOT NULL,
	"account_name" text NOT NULL,
	"type" "account_type" NOT NULL,
	"normal_balance" "normal_balance" NOT NULL,
	"account_group" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cold_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"unit_slug" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"type" "cold_unit_type" NOT NULL,
	"target_min" numeric(5, 1) NOT NULL,
	"target_max" numeric(5, 1) NOT NULL,
	"critical_limit" numeric(5, 1) NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cold_units_branch_slug_uidx" UNIQUE("branch_id","unit_slug")
);
--> statement-breakpoint
CREATE TABLE "company_debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creditor" text NOT NULL,
	"category" text NOT NULL,
	"priority" text NOT NULL,
	"status" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"balance" numeric(12, 2) DEFAULT '0' NOT NULL,
	"monthly_payment" numeric(12, 2) DEFAULT '0' NOT NULL,
	"apr" numeric(5, 2) DEFAULT '0' NOT NULL,
	"include_in_forecast" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "company_debts_creditor_unique" UNIQUE("creditor")
);
--> statement-breakpoint
CREATE TABLE "corrective_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"temp_reading_id" uuid,
	"unit_id" uuid NOT NULL,
	"unit_name_snapshot" text NOT NULL,
	"week_commencing" date NOT NULL,
	"incident_date" date NOT NULL,
	"day_key" "day_key" NOT NULL,
	"shift" "shift_slot" NOT NULL,
	"recorded_temp_c" numeric(5, 1) NOT NULL,
	"action_taken" text NOT NULL,
	"recheck_temp_c" text DEFAULT '' NOT NULL,
	"recheck_time" text DEFAULT '' NOT NULL,
	"food_discarded" boolean DEFAULT false NOT NULL,
	"signed_by_initials" text NOT NULL,
	"logged_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "excluded_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_name" text NOT NULL,
	"account_label" text NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "excluded_files_file_name_unique" UNIQUE("file_name")
);
--> statement-breakpoint
CREATE TABLE "forecast_months" (
	"month" text PRIMARY KEY NOT NULL,
	"seasonality_idx" numeric(6, 4) NOT NULL,
	"opening_balance" numeric(12, 2) NOT NULL,
	"projected_revenue" numeric(12, 2) NOT NULL,
	"cogs_and_packaging" numeric(12, 2) NOT NULL,
	"payroll" numeric(12, 2) NOT NULL,
	"rent" numeric(12, 2) NOT NULL,
	"utilities_and_waste" numeric(12, 2) NOT NULL,
	"hmrc_and_vat" numeric(12, 2) NOT NULL,
	"fees_and_op_ex" numeric(12, 2) NOT NULL,
	"total_outflows" numeric(12, 2) NOT NULL,
	"operating_cash_profit" numeric(12, 2) NOT NULL,
	"director_take_home" numeric(12, 2) NOT NULL,
	"net_cash_movement" numeric(12, 2) NOT NULL,
	"closing_balance" numeric(12, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forecast_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"model_type" text DEFAULT 'forecast' NOT NULL,
	"config_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"overrides_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forecast_scenarios_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journal_code" text NOT NULL,
	"entry_date" date NOT NULL,
	"source" text NOT NULL,
	"book" text DEFAULT 'both' NOT NULL,
	"reference" text NOT NULL,
	"memo" text DEFAULT '' NOT NULL,
	"is_manual" boolean DEFAULT false NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entries_journal_code_unique" UNIQUE("journal_code")
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"account_code" text NOT NULL,
	"description" text NOT NULL,
	"debit_pence" integer DEFAULT 0 NOT NULL,
	"credit_pence" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "journal_lines_entry_lineno_uidx" UNIQUE("journal_entry_id","line_no")
);
--> statement-breakpoint
CREATE TABLE "manual_chapters" (
	"id" text PRIMARY KEY NOT NULL,
	"section_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"specs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"callout" jsonb
);
--> statement-breakpoint
CREATE TABLE "manual_quiz_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"section_id" text NOT NULL,
	"question_index" integer NOT NULL,
	"question_text" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_option_index" integer NOT NULL,
	"explanation" text NOT NULL,
	CONSTRAINT "manual_quiz_sec_idx_uidx" UNIQUE("section_id","question_index")
);
--> statement-breakpoint
CREATE TABLE "manual_sections" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"subtitle" text NOT NULL,
	"category" text NOT NULL,
	"standard" text NOT NULL,
	"version" text DEFAULT 'v3.0' NOT NULL,
	"effective_date" text NOT NULL,
	"next_review_date" text NOT NULL,
	"read_minutes" integer DEFAULT 10 NOT NULL,
	"pass_mark" integer DEFAULT 80 NOT NULL,
	"mandatory_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "manual_sections_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"item" text NOT NULL,
	"variant" text DEFAULT '' NOT NULL,
	"primary_supplier" text DEFAULT '' NOT NULL,
	"dietary_notes" text DEFAULT '' NOT NULL,
	"price_audit_note" text DEFAULT '' NOT NULL,
	"menu_price_inc_vat" numeric(8, 2) NOT NULL,
	"est_ingredient_cost" numeric(8, 2) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "menu_items_cat_item_var_uidx" UNIQUE("category","item","variant")
);
--> statement-breakpoint
CREATE TABLE "payroll_holiday_balances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_name" text NOT NULL,
	"tax_year" text NOT NULL,
	"carry_over_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"ytd_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"hol_accrued_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"hol_taken_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"hol_balance_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"latest_rate" numeric(8, 2) DEFAULT '0' NOT NULL,
	"est_liability" numeric(12, 2) DEFAULT '0' NOT NULL,
	CONSTRAINT "payroll_hol_emp_ty_uidx" UNIQUE("employee_name","tax_year")
);
--> statement-breakpoint
CREATE TABLE "payroll_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tax_year" text NOT NULL,
	"period" text NOT NULL,
	"source_file" text NOT NULL,
	"status" text NOT NULL,
	"status_note" text DEFAULT '' NOT NULL,
	"pay_date" date NOT NULL,
	"raw_excel_pay_date" date,
	"staff_count" integer DEFAULT 0 NOT NULL,
	"worked_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"supervisor_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"server_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"cleaner_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"holiday_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"holiday_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"gross_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employee_ni" numeric(12, 2) DEFAULT '0' NOT NULL,
	"income_tax" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employee_pension" numeric(12, 2) DEFAULT '0' NOT NULL,
	"net_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employer_ni" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employer_pension" numeric(12, 2) DEFAULT '0' NOT NULL,
	"hmrc_liability" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total_employer_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	"matched_bank_pay_date" date,
	"matched_bank_amount" numeric(12, 2),
	CONSTRAINT "payroll_runs_ty_period_file_uidx" UNIQUE("tax_year","period","source_file")
);
--> statement-breakpoint
CREATE TABLE "payroll_staff_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payroll_run_id" uuid NOT NULL,
	"employee_name" text NOT NULL,
	"role" text NOT NULL,
	"worked_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"supervisor_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"server_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"cleaner_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"holiday_hours" numeric(10, 2) DEFAULT '0' NOT NULL,
	"holiday_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"rate" numeric(8, 2) DEFAULT '0' NOT NULL,
	"gross_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employee_ni" numeric(12, 2) DEFAULT '0' NOT NULL,
	"income_tax" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employee_pension" numeric(12, 2) DEFAULT '0' NOT NULL,
	"net_pay" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employer_ni" numeric(12, 2) DEFAULT '0' NOT NULL,
	"employer_pension" numeric(12, 2) DEFAULT '0' NOT NULL,
	"total_employer_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	CONSTRAINT "payroll_staff_run_emp_uidx" UNIQUE("payroll_run_id","employee_name")
);
--> statement-breakpoint
CREATE TABLE "quiz_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"section_id" text NOT NULL,
	"score" integer NOT NULL,
	"total" integer NOT NULL,
	"pct" integer NOT NULL,
	"passed" boolean NOT NULL,
	"answers_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"completed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rota_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wdb_week_id" uuid NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"week_ending" date NOT NULL,
	"staff_user_id" text,
	"staff_name" text NOT NULL,
	"role_label" text DEFAULT 'Server' NOT NULL,
	"contract_hrs" numeric(6, 2) DEFAULT '0' NOT NULL,
	"shifts" jsonb NOT NULL,
	"forecast_hrs" jsonb NOT NULL,
	"actual_hrs" jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rota_entries_week_staff_uidx" UNIQUE("wdb_week_id","staff_name")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"impersonated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "staff_signoffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"user_id" text,
	"staff_name" text NOT NULL,
	"role_label" text NOT NULL,
	"handbook_version" text DEFAULT 'v3.0 (2026)' NOT NULL,
	"sections_passed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"declared_at" timestamp DEFAULT now() NOT NULL,
	"verified_by_user_id" text,
	"verified_by_name" text,
	"verified_at" timestamp,
	CONSTRAINT "staff_signoffs_branch_name_declared_uidx" UNIQUE("branch_id","staff_name","declared_at")
);
--> statement-breakpoint
CREATE TABLE "temp_readings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"unit_id" uuid NOT NULL,
	"week_commencing" date NOT NULL,
	"day_key" "day_key" NOT NULL,
	"reading_date" date NOT NULL,
	"shift" "shift_slot" NOT NULL,
	"temp_c" numeric(5, 1) NOT NULL,
	"status" "temp_status" NOT NULL,
	"recorded_time" text NOT NULL,
	"initials" text NOT NULL,
	"logged_by_user_id" text,
	"logged_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "temp_readings_slot_uidx" UNIQUE("branch_id","week_commencing","day_key","shift","unit_id")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" "user_role" DEFAULT 'staff' NOT NULL,
	"branch_access" "branch_scope" DEFAULT 'battlefield' NOT NULL,
	"job_title" text DEFAULT 'Server / Barista' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"banned" boolean DEFAULT false NOT NULL,
	"ban_reason" text,
	"ban_expires" timestamp,
	"custom_permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"legacy_profile_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_legacy_profile_id_unique" UNIQUE("legacy_profile_id")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"detail" text NOT NULL,
	"expected" numeric(12, 2) NOT NULL,
	"actual" numeric(12, 2) NOT NULL,
	"variance" numeric(12, 2) NOT NULL,
	"checked_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wdb_goods_received" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wdb_week_id" uuid NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"week_ending" date NOT NULL,
	"supplier" text NOT NULL,
	"supplier_group" "supplier_group" DEFAULT 'food' NOT NULL,
	"opening_stock" numeric(10, 2) DEFAULT '0' NOT NULL,
	"deliveries" jsonb NOT NULL,
	"total_amount" numeric(10, 2) DEFAULT '0' NOT NULL,
	"stock_transfer" numeric(10, 2) DEFAULT '0' NOT NULL,
	"closing_stock" numeric(10, 2) DEFAULT '0' NOT NULL,
	CONSTRAINT "wdb_goods_week_sup_grp_uidx" UNIQUE("wdb_week_id","supplier","supplier_group")
);
--> statement-breakpoint
CREATE TABLE "wdb_petty_cash" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wdb_week_id" uuid NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"week_ending" date NOT NULL,
	"entry_date" date,
	"day_key" "day_key" NOT NULL,
	"receipt_no" text DEFAULT '' NOT NULL,
	"description" text NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"food_stock" text DEFAULT '' NOT NULL,
	"cost" numeric(10, 2) NOT NULL,
	"source_row_hash" text,
	CONSTRAINT "wdb_petty_cash_source_row_hash_unique" UNIQUE("source_row_hash")
);
--> statement-breakpoint
CREATE TABLE "wdb_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wdb_week_id" uuid NOT NULL,
	"day_key" "day_key" NOT NULL,
	"receipt_ref" text NOT NULL,
	"product" text NOT NULL,
	"reason" text NOT NULL,
	"authorised_by" text NOT NULL,
	"value" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wdb_wastage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wdb_week_id" uuid NOT NULL,
	"day_key" "day_key" NOT NULL,
	"product" text NOT NULL,
	"category" text NOT NULL,
	"reason" text NOT NULL,
	"qty" integer DEFAULT 1 NOT NULL,
	"sales_value" numeric(10, 2) DEFAULT '0' NOT NULL,
	"ops_cost" numeric(10, 2) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wdb_weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"week_start" date NOT NULL,
	"week_ending" date NOT NULL,
	"month" text NOT NULL,
	"source" text DEFAULT 'app' NOT NULL,
	"source_file" text DEFAULT '' NOT NULL,
	"completed_by" text DEFAULT '' NOT NULL,
	"has_sales" boolean DEFAULT false NOT NULL,
	"hourly_status" text DEFAULT 'EMPTY' NOT NULL,
	"forecast_sales" numeric(12, 2) DEFAULT '0' NOT NULL,
	"gross_sales" numeric(12, 2) DEFAULT '0' NOT NULL,
	"net_sales" numeric(12, 2) DEFAULT '0' NOT NULL,
	"vat_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"card_takings" numeric(12, 2) DEFAULT '0' NOT NULL,
	"petty_cash" numeric(12, 2) DEFAULT '0' NOT NULL,
	"cash_to_bank" numeric(12, 2) DEFAULT '0' NOT NULL,
	"actual_cash_banked" numeric(12, 2) DEFAULT '0' NOT NULL,
	"cash_variance" numeric(12, 2) DEFAULT '0' NOT NULL,
	"food_purchases" numeric(12, 2) DEFAULT '0' NOT NULL,
	"food_usage" numeric(12, 2) DEFAULT '0' NOT NULL,
	"non_food_purchases" numeric(12, 2) DEFAULT '0' NOT NULL,
	"food_gp_pct" numeric(8, 2) DEFAULT '0' NOT NULL,
	"wastage_sales_val" numeric(12, 2) DEFAULT '0' NOT NULL,
	"wastage_ops_cost" numeric(12, 2) DEFAULT '0' NOT NULL,
	"refund_count" integer DEFAULT 0 NOT NULL,
	"refund_value" numeric(12, 2) DEFAULT '0' NOT NULL,
	"rota_forecast_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"rota_actual_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"rota_operational_hrs" numeric(10, 2) DEFAULT '0' NOT NULL,
	"daily_figures" jsonb,
	"category_sales" jsonb,
	"hourly_sales" jsonb,
	"updated_by_user_id" text,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "wdb_weeks_branch_we_uidx" UNIQUE("branch_id","week_ending")
);
--> statement-breakpoint
CREATE TABLE "weekly_temp_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" "branch_id" NOT NULL,
	"week_commencing" date NOT NULL,
	"manager_user_id" text,
	"manager_name" text NOT NULL,
	"probe_calibrated" boolean DEFAULT true NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"signed_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_verif_branch_week_uidx" UNIQUE("branch_id","week_commencing")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_statement_id_bank_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."bank_statements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cold_units" ADD CONSTRAINT "cold_units_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_temp_reading_id_temp_readings_id_fk" FOREIGN KEY ("temp_reading_id") REFERENCES "public"."temp_readings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_unit_id_cold_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."cold_units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrective_actions" ADD CONSTRAINT "corrective_actions_logged_by_user_id_user_id_fk" FOREIGN KEY ("logged_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "forecast_scenarios" ADD CONSTRAINT "forecast_scenarios_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_entry_id_journal_entries_id_fk" FOREIGN KEY ("journal_entry_id") REFERENCES "public"."journal_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_code_chart_of_accounts_code_fk" FOREIGN KEY ("account_code") REFERENCES "public"."chart_of_accounts"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manual_chapters" ADD CONSTRAINT "manual_chapters_section_id_manual_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."manual_sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manual_quiz_questions" ADD CONSTRAINT "manual_quiz_questions_section_id_manual_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."manual_sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_staff_lines" ADD CONSTRAINT "payroll_staff_lines_payroll_run_id_payroll_runs_id_fk" FOREIGN KEY ("payroll_run_id") REFERENCES "public"."payroll_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_section_id_manual_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."manual_sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rota_entries" ADD CONSTRAINT "rota_entries_wdb_week_id_wdb_weeks_id_fk" FOREIGN KEY ("wdb_week_id") REFERENCES "public"."wdb_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rota_entries" ADD CONSTRAINT "rota_entries_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rota_entries" ADD CONSTRAINT "rota_entries_staff_user_id_user_id_fk" FOREIGN KEY ("staff_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_signoffs" ADD CONSTRAINT "staff_signoffs_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_signoffs" ADD CONSTRAINT "staff_signoffs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_signoffs" ADD CONSTRAINT "staff_signoffs_verified_by_user_id_user_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "temp_readings" ADD CONSTRAINT "temp_readings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "temp_readings" ADD CONSTRAINT "temp_readings_unit_id_cold_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."cold_units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "temp_readings" ADD CONSTRAINT "temp_readings_logged_by_user_id_user_id_fk" FOREIGN KEY ("logged_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_goods_received" ADD CONSTRAINT "wdb_goods_received_wdb_week_id_wdb_weeks_id_fk" FOREIGN KEY ("wdb_week_id") REFERENCES "public"."wdb_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_goods_received" ADD CONSTRAINT "wdb_goods_received_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_petty_cash" ADD CONSTRAINT "wdb_petty_cash_wdb_week_id_wdb_weeks_id_fk" FOREIGN KEY ("wdb_week_id") REFERENCES "public"."wdb_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_petty_cash" ADD CONSTRAINT "wdb_petty_cash_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_refunds" ADD CONSTRAINT "wdb_refunds_wdb_week_id_wdb_weeks_id_fk" FOREIGN KEY ("wdb_week_id") REFERENCES "public"."wdb_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_wastage" ADD CONSTRAINT "wdb_wastage_wdb_week_id_wdb_weeks_id_fk" FOREIGN KEY ("wdb_week_id") REFERENCES "public"."wdb_weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_weeks" ADD CONSTRAINT "wdb_weeks_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wdb_weeks" ADD CONSTRAINT "wdb_weeks_updated_by_user_id_user_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_temp_verifications" ADD CONSTRAINT "weekly_temp_verifications_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_temp_verifications" ADD CONSTRAINT "weekly_temp_verifications_manager_user_id_user_id_fk" FOREIGN KEY ("manager_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs" USING btree ("occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_actor_occurred_idx" ON "audit_logs" USING btree ("actor_user_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_severity_occurred_idx" ON "audit_logs" USING btree ("severity","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_branch_occurred_idx" ON "audit_logs" USING btree ("branch","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "bank_txns_month_idx" ON "bank_transactions" USING btree ("month");--> statement-breakpoint
CREATE INDEX "bank_txns_date_idx" ON "bank_transactions" USING btree ("txn_date");--> statement-breakpoint
CREATE INDEX "bank_txns_category_idx" ON "bank_transactions" USING btree ("category");--> statement-breakpoint
CREATE INDEX "bank_txns_supplier_idx" ON "bank_transactions" USING btree ("supplier");--> statement-breakpoint
CREATE INDEX "bank_txns_flow_type_idx" ON "bank_transactions" USING btree ("flow_type");--> statement-breakpoint
CREATE INDEX "corrective_actions_branch_week_idx" ON "corrective_actions" USING btree ("branch_id","week_commencing");--> statement-breakpoint
CREATE INDEX "journal_entries_date_idx" ON "journal_entries" USING btree ("entry_date");--> statement-breakpoint
CREATE INDEX "journal_entries_source_idx" ON "journal_entries" USING btree ("source");--> statement-breakpoint
CREATE INDEX "journal_lines_account_idx" ON "journal_lines" USING btree ("account_code");--> statement-breakpoint
CREATE INDEX "journal_lines_entry_idx" ON "journal_lines" USING btree ("journal_entry_id");--> statement-breakpoint
CREATE INDEX "manual_chapters_section_idx" ON "manual_chapters" USING btree ("section_id","sort_order");--> statement-breakpoint
CREATE INDEX "payroll_runs_pay_date_idx" ON "payroll_runs" USING btree ("pay_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payroll_staff_emp_idx" ON "payroll_staff_lines" USING btree ("employee_name");--> statement-breakpoint
CREATE INDEX "quiz_attempts_user_section_idx" ON "quiz_attempts" USING btree ("user_id","section_id","completed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "rota_entries_branch_week_idx" ON "rota_entries" USING btree ("branch_id","week_ending");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_signoffs_branch_declared_idx" ON "staff_signoffs" USING btree ("branch_id","declared_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "temp_readings_branch_week_idx" ON "temp_readings" USING btree ("branch_id","week_commencing");--> statement-breakpoint
CREATE INDEX "temp_readings_branch_date_status_idx" ON "temp_readings" USING btree ("branch_id","reading_date","status");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "wdb_goods_branch_week_idx" ON "wdb_goods_received" USING btree ("branch_id","week_ending");--> statement-breakpoint
CREATE INDEX "wdb_petty_cash_week_idx" ON "wdb_petty_cash" USING btree ("wdb_week_id");--> statement-breakpoint
CREATE INDEX "wdb_refunds_week_idx" ON "wdb_refunds" USING btree ("wdb_week_id");--> statement-breakpoint
CREATE INDEX "wdb_wastage_week_idx" ON "wdb_wastage" USING btree ("wdb_week_id");--> statement-breakpoint
CREATE INDEX "wdb_weeks_branch_month_idx" ON "wdb_weeks" USING btree ("branch_id","month");--> statement-breakpoint
CREATE INDEX "wdb_weeks_we_desc_idx" ON "wdb_weeks" USING btree ("week_ending" DESC NULLS LAST);