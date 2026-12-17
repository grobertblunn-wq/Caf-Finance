-- 0013: Procure-to-Pay (Deliveries, Line-Item Invoices, Supplier Catalogue, Smart Orders & Stock Ledger)

ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "ordering_channel" text NOT NULL DEFAULT 'whatsapp';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "order_contact_name" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "order_phone" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "order_email" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "portal_url" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "account_refs" jsonb NOT NULL DEFAULT '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "delivery_days" jsonb NOT NULL DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "cutoff_time" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "lead_time_days" integer NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "min_order_value_gbp" numeric(10, 2) NOT NULL DEFAULT '0';--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "payment_terms_days" integer NOT NULL DEFAULT 30;--> statement-breakpoint
ALTER TABLE "org_suppliers" ADD COLUMN IF NOT EXISTS "notes" text NOT NULL DEFAULT '';--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "supplier_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL REFERENCES "org_suppliers"("id") ON DELETE cascade,
	"alias_name" text NOT NULL,
	"normalized_alias" text NOT NULL UNIQUE,
	"source" text NOT NULL DEFAULT 'manual',
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_aliases_supplier_idx" ON "supplier_aliases" ("supplier_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "supplier_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL REFERENCES "org_suppliers"("id") ON DELETE cascade,
	"inventory_item_id" uuid REFERENCES "inventory_items"("id") ON DELETE set null,
	"supplier_sku" text NOT NULL DEFAULT '',
	"product_name" text NOT NULL,
	"pack_description" text NOT NULL DEFAULT '',
	"pack_units" numeric(10, 3) NOT NULL DEFAULT '1',
	"base_unit" text NOT NULL DEFAULT 'unit',
	"last_unit_price_gbp" numeric(10, 4),
	"last_base_unit_price_gbp" numeric(10, 4),
	"vat_rate_pct" numeric(5, 2) NOT NULL DEFAULT '0',
	"active" boolean NOT NULL DEFAULT true,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_supplier_idx" ON "supplier_products" ("supplier_id", "active");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_inventory_idx" ON "supplier_products" ("inventory_item_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "supplier_sku_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier_id" uuid NOT NULL REFERENCES "org_suppliers"("id") ON DELETE cascade,
	"supplier_product_id" uuid NOT NULL REFERENCES "supplier_products"("id") ON DELETE cascade,
	"raw_description" text NOT NULL,
	"normalized_key" text NOT NULL,
	"confirmed_count" integer NOT NULL DEFAULT 1,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_sku_aliases_sup_key_uidx" UNIQUE("supplier_id", "normalized_key")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_sku_aliases_product_idx" ON "supplier_sku_aliases" ("supplier_product_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"po_number" text NOT NULL UNIQUE,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE cascade,
	"supplier_id" uuid NOT NULL REFERENCES "org_suppliers"("id") ON DELETE restrict,
	"status" text NOT NULL DEFAULT 'draft',
	"dispatch_channel" text NOT NULL DEFAULT 'whatsapp',
	"expected_delivery_date" date,
	"estimated_net_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"estimated_vat_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"estimated_gross_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"notes" text NOT NULL DEFAULT '',
	"sent_at" timestamp,
	"created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
	"created_by_name" text NOT NULL DEFAULT '',
	"approved_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
	"approved_by_name" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "purchase_orders_branch_status_idx" ON "purchase_orders" ("branch_id", "status", "created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "purchase_orders_supplier_idx" ON "purchase_orders" ("supplier_id", "created_at" DESC);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL REFERENCES "purchase_orders"("id") ON DELETE cascade,
	"inventory_item_id" uuid REFERENCES "inventory_items"("id") ON DELETE set null,
	"supplier_product_id" uuid REFERENCES "supplier_products"("id") ON DELETE set null,
	"supplier_sku" text NOT NULL DEFAULT '',
	"item_name" text NOT NULL,
	"pack_description" text NOT NULL DEFAULT '',
	"ordered_qty" numeric(10, 2) NOT NULL DEFAULT '0',
	"received_qty" numeric(10, 2) NOT NULL DEFAULT '0',
	"unit_price_gbp" numeric(10, 4) NOT NULL DEFAULT '0',
	"vat_rate_pct" numeric(5, 2) NOT NULL DEFAULT '0',
	"line_total_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"suggested_qty" numeric(10, 2),
	"spot_count_qty" numeric(10, 2),
	"estimation_basis" text NOT NULL DEFAULT 'velocity'
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "purchase_order_lines_po_idx" ON "purchase_order_lines" ("purchase_order_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "supplier_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE cascade,
	"supplier_id" uuid REFERENCES "org_suppliers"("id") ON DELETE set null,
	"supplier_name_raw" text NOT NULL,
	"purchase_order_id" uuid REFERENCES "purchase_orders"("id") ON DELETE set null,
	"invoice_number" text NOT NULL DEFAULT '',
	"invoice_date" date,
	"due_date" date,
	"delivery_date" date,
	"is_credit_note" boolean NOT NULL DEFAULT false,
	"source" text NOT NULL DEFAULT 'camera',
	"status" text NOT NULL DEFAULT 'needs_review',
	"net_total_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"vat_total_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"gross_total_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"dext_net_gbp" numeric(12, 2),
	"dext_gross_gbp" numeric(12, 2),
	"dext_document_id" text,
	"storage_provider" text NOT NULL DEFAULT 'none',
	"storage_path" text,
	"file_name" text,
	"mime_type" text,
	"file_size_bytes" integer,
	"file_data_base64" text,
	"sha256" text,
	"cooksafe_temp_c" numeric(5, 1),
	"cooksafe_status" text NOT NULL DEFAULT 'na',
	"cooksafe_notes" text NOT NULL DEFAULT '',
	"has_discrepancy" boolean NOT NULL DEFAULT false,
	"credit_note_needed_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"credit_note_notes" text NOT NULL DEFAULT '',
	"posted_to_wdb_at" timestamp,
	"matched_bank_txn_id" uuid REFERENCES "bank_transactions"("id") ON DELETE set null,
	"payment_status" text NOT NULL DEFAULT 'unpaid',
	"extraction_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
	"uploaded_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
	"uploaded_by_name" text NOT NULL DEFAULT '',
	"verified_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
	"verified_by_name" text,
	"verified_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoices_branch_date_idx" ON "supplier_invoices" ("branch_id", "invoice_date" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoices_supplier_idx" ON "supplier_invoices" ("supplier_id", "invoice_date" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoices_status_idx" ON "supplier_invoices" ("status", "created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoices_sha256_idx" ON "supplier_invoices" ("sha256");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "supplier_invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL REFERENCES "supplier_invoices"("id") ON DELETE cascade,
	"line_number" integer NOT NULL DEFAULT 1,
	"supplier_sku" text NOT NULL DEFAULT '',
	"raw_description" text NOT NULL,
	"inventory_item_id" uuid REFERENCES "inventory_items"("id") ON DELETE set null,
	"supplier_product_id" uuid REFERENCES "supplier_products"("id") ON DELETE set null,
	"quantity" numeric(10, 3) NOT NULL DEFAULT '1',
	"pack_description" text NOT NULL DEFAULT '',
	"pack_units" numeric(10, 3) NOT NULL DEFAULT '1',
	"base_unit" text NOT NULL DEFAULT 'unit',
	"unit_price_gbp" numeric(10, 4) NOT NULL DEFAULT '0',
	"base_unit_price_gbp" numeric(10, 4) NOT NULL DEFAULT '0',
	"vat_rate_pct" numeric(5, 2) NOT NULL DEFAULT '0',
	"line_total_gbp" numeric(12, 2) NOT NULL DEFAULT '0',
	"short_delivered_qty" numeric(10, 3) NOT NULL DEFAULT '0',
	"damaged_qty" numeric(10, 3) NOT NULL DEFAULT '0',
	"price_delta_pct" numeric(7, 2),
	"verified" boolean NOT NULL DEFAULT false,
	"notes" text NOT NULL DEFAULT ''
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoice_lines_invoice_idx" ON "supplier_invoice_lines" ("invoice_id", "line_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_invoice_lines_inventory_idx" ON "supplier_invoice_lines" ("inventory_item_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" text NOT NULL REFERENCES "branches"("id") ON DELETE cascade,
	"inventory_item_id" uuid NOT NULL REFERENCES "inventory_items"("id") ON DELETE cascade,
	"movement_type" text NOT NULL,
	"quantity_delta" numeric(10, 3) NOT NULL,
	"resulting_qty" numeric(10, 3),
	"unit_cost_gbp" numeric(10, 4),
	"reference_type" text,
	"reference_id" text,
	"notes" text NOT NULL DEFAULT '',
	"occurred_at" timestamp DEFAULT now() NOT NULL,
	"logged_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
	"logged_by_name" text NOT NULL DEFAULT ''
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_branch_item_idx" ON "stock_movements" ("branch_id", "inventory_item_id", "occurred_at" DESC);--> statement-breakpoint

-- Seed missing regular suppliers observed in WDB/Bank + normalize known supplier aliases
INSERT INTO "org_suppliers" ("name", "supplier_group", "ordering_channel", "sort_order")
VALUES
	('Lynas', 'food', 'portal', 12),
	('Booker Wholesale', 'food', 'portal', 13),
	('Brakes', 'food', 'portal', 14),
	('ABPAC Ltd', 'nonfood', 'portal', 21),
	('Alliance Disposables', 'nonfood', 'portal', 22),
	('J Gas Ltd', 'nonfood', 'phone', 23),
	('Nisbets UK', 'nonfood', 'portal', 24)
ON CONFLICT ("name") DO NOTHING;--> statement-breakpoint

INSERT INTO "supplier_aliases" ("supplier_id", "alias_name", "normalized_alias", "source")
SELECT s.id, v.alias_name, v.norm, 'seed'
FROM (VALUES
	('Lomond Foods', 'Lomond Fine Foods', 'lomondfinefoods'),
	('Lomond Foods', 'Lomond Fine Foods Ltd', 'lomondfinefoodsltd'),
	('JB Foods', 'JB Frozen Foods', 'jbfrozenfoods'),
	('JB Foods', 'JB Foods Scotland', 'jbfoodsscotland'),
	('Italian Aroma', 'Italian Aroma Coffee', 'italianaromacoffee'),
	('Italian Aroma', 'Italian Aroma Coffee Ltd', 'italianaromacoffeelimited'),
	('Fife Creamery', 'Fife Creamery Ltd', 'fifecreameryltd'),
	('Adamsons', 'Adamsons Drinks Ltd', 'adamsonsdrinksltd'),
	('Adamsons', 'Adamson Drinks', 'adamsondrinks'),
	('Grahams', 'Graham''s The Family Dairy', 'grahamsthefamilydairy'),
	('Grahams', 'Grahams Dairy', 'grahamsdairy'),
	('Booker Wholesale', 'Booker', 'booker'),
	('Booker Wholesale', 'Bookers', 'bookers'),
	('Booker Wholesale', 'Booker Ltd', 'bookerltd'),
	('ABPAC Ltd', 'ABPAC', 'abpac'),
	('J Gas Ltd', 'Jgas', 'jgas'),
	('J Gas Ltd', 'J Gas', 'jgasltd'),
	('Lynas', 'Lynas Foodservice', 'lynasfoodservice')
) AS v(canonical_name, alias_name, norm)
JOIN "org_suppliers" s ON s.name = v.canonical_name
ON CONFLICT ("normalized_alias") DO NOTHING;
