-- Persistent Task Issues & Manager Notification Inbox

CREATE TABLE IF NOT EXISTS "task_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL,
	"template_id" uuid,
	"completion_id" uuid,
	"title" text NOT NULL,
	"severity" text DEFAULT 'caution' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"reported_by_user_id" text,
	"reported_by_name" text NOT NULL,
	"reported_at" timestamp DEFAULT now() NOT NULL,
	"resolved_by_user_id" text,
	"resolved_by_name" text,
	"resolution_note" text DEFAULT '' NOT NULL,
	"resolved_at" timestamp
);--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_issues_branch_id_branches_id_fk') THEN
		ALTER TABLE "task_issues" ADD CONSTRAINT "task_issues_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_issues_template_id_check_templates_id_fk') THEN
		ALTER TABLE "task_issues" ADD CONSTRAINT "task_issues_template_id_check_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."check_templates"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_issues_completion_id_check_completions_id_fk') THEN
		ALTER TABLE "task_issues" ADD CONSTRAINT "task_issues_completion_id_check_completions_id_fk" FOREIGN KEY ("completion_id") REFERENCES "public"."check_completions"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_issues_reported_by_user_id_user_id_fk') THEN
		ALTER TABLE "task_issues" ADD CONSTRAINT "task_issues_reported_by_user_id_user_id_fk" FOREIGN KEY ("reported_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_issues_resolved_by_user_id_user_id_fk') THEN
		ALTER TABLE "task_issues" ADD CONSTRAINT "task_issues_resolved_by_user_id_user_id_fk" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "task_issues_branch_status_idx" ON "task_issues" USING btree ("branch_id","status","reported_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_issues_status_reported_idx" ON "task_issues" USING btree ("status","reported_at" DESC NULLS LAST);
