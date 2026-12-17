-- Till Device Tokens & Branch-Bound Z-Report Sync
-- Idempotent expand-only migration (safe to re-run, zero breaking changes)

CREATE TABLE IF NOT EXISTS "till_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE CASCADE,
	"name" text NOT NULL,
	"token_prefix" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"hostname" text DEFAULT '' NOT NULL,
	"mac_address" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp,
	"last_sync_status" text DEFAULT 'never' NOT NULL,
	"last_sync_message" text DEFAULT '' NOT NULL,
	"created_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "till_devices_branch_active_idx"
	ON "till_devices" ("branch_id", "active");
CREATE INDEX IF NOT EXISTS "till_devices_token_hash_idx"
	ON "till_devices" ("token_hash");
