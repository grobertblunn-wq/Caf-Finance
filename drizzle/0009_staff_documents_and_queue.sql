CREATE TABLE IF NOT EXISTS "staff_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
	"document_type" text DEFAULT 'contract' NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size_bytes" integer NOT NULL,
	"file_data_base64" text NOT NULL,
	"sha256" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"effective_date" date,
	"expires_at" date,
	"extraction_status" text DEFAULT 'pending' NOT NULL,
	"extraction_attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 6 NOT NULL,
	"next_retry_at" timestamp DEFAULT now(),
	"last_attempted_at" timestamp,
	"extracted_at" timestamp,
	"extracted_model" text,
	"extraction_error" text,
	"extracted_terms" jsonb,
	"terms_applied_at" timestamp,
	"uploaded_by_user_id" text REFERENCES "public"."user"("id") ON DELETE set null,
	"uploaded_by_name" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_documents_user_idx" ON "staff_documents" USING btree ("user_id", "created_at" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_documents_queue_idx" ON "staff_documents" USING btree ("extraction_status", "next_retry_at");
