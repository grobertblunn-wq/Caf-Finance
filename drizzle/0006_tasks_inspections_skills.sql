-- Shift Patterns, Task Assignments, Adaptive Skill-Matrix Inspections & Audit Trail

ALTER TABLE "organisation_settings" ADD COLUMN IF NOT EXISTS "skill_grade_config" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "check_templates" ADD COLUMN IF NOT EXISTS "inspection_mode" text DEFAULT 'adaptive' NOT NULL;--> statement-breakpoint
ALTER TABLE "check_templates" ADD COLUMN IF NOT EXISTS "inspection_points" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "check_templates" ADD COLUMN IF NOT EXISTS "quick_notes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "check_templates" ADD COLUMN IF NOT EXISTS "tutorial_steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "shift_patterns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"start_time" text DEFAULT '07:00' NOT NULL,
	"end_time" text DEFAULT '12:00' NOT NULL,
	"days_of_week" jsonb DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "task_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL,
	"template_id" uuid NOT NULL,
	"target_type" text DEFAULT 'shift_pattern' NOT NULL,
	"shift_pattern_id" uuid,
	"role_label" text DEFAULT '' NOT NULL,
	"assigned_user_id" text,
	"days_of_week" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "staff_task_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"template_id" uuid NOT NULL,
	"grade" integer DEFAULT 0 NOT NULL,
	"consecutive_clean" integer DEFAULT 0 NOT NULL,
	"turns_since_inspection" integer DEFAULT 0 NOT NULL,
	"total_completions" integer DEFAULT 0 NOT NULL,
	"total_inspections" integer DEFAULT 0 NOT NULL,
	"last_completed_at" timestamp,
	"last_inspected_at" timestamp,
	"last_tutorial_seen_at" timestamp,
	"last_inspection_tutorial_seen_at" timestamp,
	"manual_override_by_user_id" text,
	"manual_override_note" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "shift_pattern_id" uuid;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "assigned_user_id" text;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "workflow_status" text DEFAULT 'completed' NOT NULL;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "inspection_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "inspection_reason" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "criteria_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "check_completions" ADD COLUMN IF NOT EXISTS "rework_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "task_inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"completion_id" uuid NOT NULL,
	"branch_id" text NOT NULL,
	"template_id" uuid NOT NULL,
	"inspector_user_id" text,
	"inspector_name" text NOT NULL,
	"verdict" text NOT NULL,
	"point_results" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"selected_presets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_self_inspection" boolean DEFAULT false NOT NULL,
	"grade_before" integer DEFAULT 0 NOT NULL,
	"grade_after" integer DEFAULT 0 NOT NULL,
	"inspected_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shift_patterns_branch_id_branches_id_fk') THEN
		ALTER TABLE "shift_patterns" ADD CONSTRAINT "shift_patterns_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;

	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignments_branch_id_branches_id_fk') THEN
		ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignments_template_id_check_templates_id_fk') THEN
		ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_template_id_check_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."check_templates"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignments_shift_pattern_id_shift_patterns_id_fk') THEN
		ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_shift_pattern_id_shift_patterns_id_fk" FOREIGN KEY ("shift_pattern_id") REFERENCES "public"."shift_patterns"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignments_assigned_user_id_user_id_fk') THEN
		ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_assigned_user_id_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignments_created_by_user_id_user_id_fk') THEN
		ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;

	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_task_skills_user_template_uidx') THEN
		ALTER TABLE "staff_task_skills" ADD CONSTRAINT "staff_task_skills_user_template_uidx" UNIQUE("user_id","template_id");
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_task_skills_user_id_user_id_fk') THEN
		ALTER TABLE "staff_task_skills" ADD CONSTRAINT "staff_task_skills_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_task_skills_template_id_check_templates_id_fk') THEN
		ALTER TABLE "staff_task_skills" ADD CONSTRAINT "staff_task_skills_template_id_check_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."check_templates"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_task_skills_manual_override_by_user_id_user_id_fk') THEN
		ALTER TABLE "staff_task_skills" ADD CONSTRAINT "staff_task_skills_manual_override_by_user_id_user_id_fk" FOREIGN KEY ("manual_override_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;

	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_shift_pattern_id_shift_patterns_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_shift_pattern_id_shift_patterns_id_fk" FOREIGN KEY ("shift_pattern_id") REFERENCES "public"."shift_patterns"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_assignment_id_task_assignments_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_assignment_id_task_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."task_assignments"("id") ON DELETE set null ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'check_completions_assigned_user_id_user_id_fk') THEN
		ALTER TABLE "check_completions" ADD CONSTRAINT "check_completions_assigned_user_id_user_id_fk" FOREIGN KEY ("assigned_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;

	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_inspections_completion_id_check_completions_id_fk') THEN
		ALTER TABLE "task_inspections" ADD CONSTRAINT "task_inspections_completion_id_check_completions_id_fk" FOREIGN KEY ("completion_id") REFERENCES "public"."check_completions"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_inspections_branch_id_branches_id_fk') THEN
		ALTER TABLE "task_inspections" ADD CONSTRAINT "task_inspections_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_inspections_template_id_check_templates_id_fk') THEN
		ALTER TABLE "task_inspections" ADD CONSTRAINT "task_inspections_template_id_check_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."check_templates"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_inspections_inspector_user_id_user_id_fk') THEN
		ALTER TABLE "task_inspections" ADD CONSTRAINT "task_inspections_inspector_user_id_user_id_fk" FOREIGN KEY ("inspector_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "shift_patterns_branch_active_idx" ON "shift_patterns" USING btree ("branch_id","active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_assignments_branch_active_idx" ON "task_assignments" USING btree ("branch_id","active");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_assignments_template_idx" ON "task_assignments" USING btree ("template_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_task_skills_template_grade_idx" ON "staff_task_skills" USING btree ("template_id","grade");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_inspections_completion_idx" ON "task_inspections" USING btree ("completion_id","inspected_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_inspections_branch_idx" ON "task_inspections" USING btree ("branch_id","inspected_at" DESC NULLS LAST);--> statement-breakpoint

INSERT INTO "shift_patterns" ("branch_id", "code", "name", "start_time", "end_time", "days_of_week", "sort_order", "active")
SELECT NULL, v.code, v.name, v.start_time, v.end_time, '["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]'::jsonb, v.sort_order, true
FROM (
	VALUES
		('OPEN', 'Opening Shift', '07:00', '12:00', 10),
		('MID', 'Midday Service', '11:00', '16:00', 20),
		('CLOSE', 'Closing Shift', '15:00', '19:00', 30)
) AS v(code, name, start_time, end_time, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM "shift_patterns");
