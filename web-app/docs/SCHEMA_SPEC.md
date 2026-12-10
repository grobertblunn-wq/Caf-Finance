# Spill The Beans — PostgreSQL & Drizzle ORM Schema Specification

**Database:** Supabase PostgreSQL 16+  
**ORM:** Drizzle ORM (`drizzle-orm/pg-core`, `drizzle-kit` migrations)  
**Auth:** Better Auth (PostgreSQL Drizzle adapter + Admin/Access Control RBAC plugin)  
**Money Precision:** Use `numeric(12, 2)` (or `integer` pence for double-entry journal lines) — never floating-point `real` for currency.  
**Branch Canonical Enum:** `branch_id` (`'battlefield' | 'shawlands'`) and `branch_scope` (`'all' | 'battlefield' | 'shawlands'`).

---

## 1. PostgreSQL Enums (`src/lib/server/db/schema.ts`)

```ts
export const branchIdEnum = pgEnum('branch_id', ['battlefield', 'shawlands']);
export const branchScopeEnum = pgEnum('branch_scope', ['all', 'battlefield', 'shawlands']);
export const userRoleEnum = pgEnum('user_role', ['admin', 'manager', 'staff']);
export const coldUnitTypeEnum = pgEnum('cold_unit_type', ['fridge', 'drinks', 'freezer']);
export const shiftSlotEnum = pgEnum('shift_slot', ['AM', 'PM']);
export const tempStatusEnum = pgEnum('temp_status', ['pass', 'caution', 'critical']);
export const dayKeyEnum = pgEnum('day_key', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
export const auditSeverityEnum = pgEnum('audit_severity', ['info', 'warning', 'security', 'admin']);
export const supplierGroupEnum = pgEnum('supplier_group', ['food', 'nonfood']);
export const accountTypeEnum = pgEnum('account_type', ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense']);
export const normalBalanceEnum = pgEnum('normal_balance', ['DR', 'CR']);
```

---

## 2. Better Auth Core Tables + Custom RBAC Fields

Better Auth requires `user`, `session`, `account`, and `verification`. We add domain RBAC columns directly to `user` via Better Auth's `additionalFields` config so `event.locals.user` carries `role`, `branchAccess`, `active`, `jobTitle`, and `displayName` on every server request without extra joins.

### 2.1 `user`
| Column | Drizzle Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `text('id')` | `primaryKey()` | Better Auth UUID/nanoid |
| `name` | `text('name')` | `notNull()` | Full legal/staff name |
| `displayName` | `text('display_name')` | `notNull().default('')` | Optional short name shown on rota/UI |
| `email` | `text('email')` | `notNull().unique()` | Login email (canonical lowercase) |
| `emailVerified` | `boolean('email_verified')` | `notNull().default(false)` | Better Auth standard |
| `image` | `text('image')` | nullable | Avatar URL |
| `role` | `userRoleEnum('role')` | `notNull().default('staff')` | `'admin'` (Owner) \| `'manager'` \| `'staff'` |
| `branchAccess` | `branchScopeEnum('branch_access')` | `notNull().default('battlefield')` | `'all'` \| `'battlefield'` \| `'shawlands'` |
| `jobTitle` | `text('job_title')` | `notNull().default('Server / Barista')` | Display title (e.g. `Director`, `Café Manager`, `Shift Supervisor`, `Keyholder`, `Barista`) |
| `phone` | `text('phone')` | `notNull().default('')` | Contact phone |
| `active` | `boolean('active')` | `notNull().default(true)` | Soft-disable without breaking audit/FK history |
| `banned` | `boolean('banned')` | `notNull().default(false)` | Better Auth admin plugin compatibility (kept in sync with `!active`) |
| `banReason` | `text('ban_reason')` | nullable | Better Auth admin plugin |
| `banExpires` | `timestamp('ban_expires')` | nullable | Better Auth admin plugin |
| `customPermissions` | `jsonb('custom_permissions')` | `$type<Record<string, boolean>>().notNull().default({})` | Optional per-user overrides for finance tabs (e.g. granting a Manager `wdb` analytics) |
| `legacyProfileId` | `text('legacy_profile_id')` | `unique()` | Natural key for idempotent migration from `access_profiles.json` |
| `createdAt` | `timestamp('created_at')` | `notNull().defaultNow()` | |
| `updatedAt` | `timestamp('updated_at')` | `notNull().defaultNow()` | |

### 2.2 `session`
| Column | Drizzle Type | Constraints |
| :--- | :--- | :--- |
| `id` | `text('id')` | `primaryKey()` |
| `expiresAt` | `timestamp('expires_at')` | `notNull()` |
| `token` | `text('token')` | `notNull().unique()` |
| `ipAddress` | `text('ip_address')` | nullable |
| `userAgent` | `text('user_agent')` | nullable |
| `userId` | `text('user_id')` | `notNull().references(() => user.id, { onDelete: 'cascade' })` |
| `impersonatedBy` | `text('impersonated_by')` | nullable (Better Auth admin plugin for Access Review Mode) |
| `createdAt` | `timestamp('created_at')` | `notNull().defaultNow()` |
| `updatedAt` | `timestamp('updated_at')` | `notNull().defaultNow()` |

### 2.3 `account`
| Column | Drizzle Type | Constraints |
| :--- | :--- | :--- |
| `id` | `text('id')` | `primaryKey()` |
| `accountId` | `text('account_id')` | `notNull()` |
| `providerId` | `text('provider_id')` | `notNull()` (`'credential'`) |
| `userId` | `text('user_id')` | `notNull().references(() => user.id, { onDelete: 'cascade' })` |
| `password` | `text('password')` | nullable (scrypt hash managed by Better Auth) |
| `accessToken`, `refreshToken`, `idToken`, `scope` | `text` | nullable |
| `accessTokenExpiresAt`, `refreshTokenExpiresAt` | `timestamp` | nullable |
| `createdAt`, `updatedAt` | `timestamp` | `notNull().defaultNow()` |

### 2.4 `verification`
| Column | Drizzle Type | Constraints |
| :--- | :--- | :--- |
| `id` | `text('id')` | `primaryKey()` |
| `identifier` | `text('identifier')` | `notNull()` |
| `value` | `text('value')` | `notNull()` |
| `expiresAt` | `timestamp('expires_at')` | `notNull()` |
| `createdAt`, `updatedAt` | `timestamp` | `notNull().defaultNow()` |

---

## 3. Core Workspace, Branch & Audit Tables

### 3.1 `branches`
- `id`: `branchIdEnum('id').primaryKey()` (`'battlefield'`, `'shawlands'`)
- `name`: `text('name').notNull()` (`'Battlefield'`, `'Shawlands'`)
- `companyName`: `text('company_name').notNull()`
- `location`: `text('location').notNull()`
- `premises`, `firstAider`, `fireAssembly`, `shutoffs`, `localEho`, `nearestAe`, `gasEmergency`: `text(...).notNull()`
- `updatedAt`: `timestamp('updated_at').notNull().defaultNow()`

### 3.2 `audit_logs`
- `id`: `text('id').primaryKey()` (UUID or legacy `aud_*` ID for idempotent import)
- `occurredAt`: `timestamp('occurred_at').notNull().defaultNow()`
- `eventType`: `text('event_type').notNull()` (`login_success`, `login_failed`, `logout`, `section_view`, `branch_switch`, `temp_logged`, `corrective_action`, `weekly_verify`, `signoff_submitted`, `signoff_verified`, `profile_created`, `profile_updated`, `permissions_updated`, `profile_status_changed`, `profile_deleted`, `wdb_updated`, `rota_updated`, `manual_je_posted`, etc.)
- `severity`: `auditSeverityEnum('severity').notNull().default('info')`
- `actorUserId`: `text('actor_user_id').references(() => user.id, { onDelete: 'set null' })`
- `actorName`: `text('actor_name').notNull()` (denormalized snapshot for permanent compliance audit)
- `actorRole`: `text('actor_role').notNull()`
- `branch`: `branchScopeEnum('branch').notNull().default('all')`
- `targetName`: `text('target_name')`
- `detail`: `text('detail').notNull()`
- `metadata`: `jsonb('metadata').$type<Record<string, unknown>>()`
- **Indexes:** `(occurred_at DESC)`, `(actor_user_id, occurred_at DESC)`, `(severity, occurred_at DESC)`, `(branch, occurred_at DESC)`.

---

## 4. Health & Safety (CookSafe HACCP, Manual, Quizzes & Sign-Off)

### 4.1 `cold_units`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `unitSlug`: `text('unit_slug').notNull()` (`'fridge-1'`..`'freezer-3'`)
- `code`: `text('code').notNull()` (`'FRIDGE 1'`)
- `name`: `text('name').notNull()` (`'Main Kitchen Prep'`)
- `type`: `coldUnitTypeEnum('type').notNull()`
- `targetMin`: `numeric('target_min', { precision: 5, scale: 1 }).notNull()`
- `targetMax`: `numeric('target_max', { precision: 5, scale: 1 }).notNull()`
- `criticalLimit`: `numeric('critical_limit', { precision: 5, scale: 1 }).notNull()`
- `sortOrder`: `integer('sort_order').notNull().default(0)`
- `active`: `boolean('active').notNull().default(true)`
- **Unique:** `unique('cold_units_branch_slug_uidx').on(branchId, unitSlug)`

### 4.2 `temp_readings`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `unitId`: `uuid('unit_id').notNull().references(() => coldUnits.id, { onDelete: 'cascade' })`
- `weekCommencing`: `date('week_commencing').notNull()` (snapped to Monday)
- `dayKey`: `dayKeyEnum('day_key').notNull()`
- `readingDate`: `date('reading_date').notNull()` (exact calendar date)
- `shift`: `shiftSlotEnum('shift').notNull()` (`'AM' | 'PM'`)
- `tempC`: `numeric('temp_c', { precision: 5, scale: 1 }).notNull()`
- `status`: `tempStatusEnum('status').notNull()` (`'pass' | 'caution' | 'critical'`)
- `recordedTime`: `text('recorded_time').notNull()` (`'HH:MM'`)
- `initials`: `text('initials').notNull()` (max 4 chars)
- `loggedByUserId`: `text('logged_by_user_id').references(() => user.id, { onDelete: 'set null' })`
- `loggedAt`: `timestamp('logged_at').notNull().defaultNow()`
- **Unique:** `unique('temp_readings_slot_uidx').on(branchId, weekCommencing, dayKey, shift, unitId)`
- **Index:** `(branch_id, week_commencing)`, `(branch_id, reading_date, status)`.

### 4.3 `corrective_actions`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `tempReadingId`: `uuid('temp_reading_id').references(() => tempReadings.id, { onDelete: 'set null' })`
- `unitId`: `uuid('unit_id').notNull().references(() => coldUnits.id, { onDelete: 'cascade' })`
- `unitNameSnapshot`: `text('unit_name_snapshot').notNull()`
- `weekCommencing`: `date('week_commencing').notNull()`
- `incidentDate`: `date('incident_date').notNull()`
- `dayKey`: `dayKeyEnum('day_key').notNull()`
- `shift`: `shiftSlotEnum('shift').notNull()`
- `recordedTempC`: `numeric('recorded_temp_c', { precision: 5, scale: 1 }).notNull()`
- `actionTaken`: `text('action_taken').notNull()`
- `recheckTempC`: `text('recheck_temp_c').notNull().default('')`
- `recheckTime`: `text('recheck_time').notNull().default('')`
- `foodDiscarded`: `boolean('food_discarded').notNull().default(false)`
- `signedByInitials`: `text('signed_by_initials').notNull()`
- `loggedByUserId`: `text('logged_by_user_id').references(() => user.id, { onDelete: 'set null' })`
- `createdAt`: `timestamp('created_at').notNull().defaultNow()`
- **Index:** `(branch_id, week_commencing)`.

### 4.4 `weekly_temp_verifications`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `weekCommencing`: `date('week_commencing').notNull()`
- `managerUserId`: `text('manager_user_id').references(() => user.id, { onDelete: 'set null' })`
- `managerName`: `text('manager_name').notNull()`
- `probeCalibrated`: `boolean('probe_calibrated').notNull().default(true)`
- `notes`: `text('notes').notNull().default('')`
- `signedAt`: `timestamp('signed_at').notNull().defaultNow()`
- **Unique:** `unique('weekly_verif_branch_week_uidx').on(branchId, weekCommencing)`

### 4.5 `manual_sections`, `manual_chapters`, `manual_quiz_questions`
- **`manual_sections`**: `id` (`text` PK e.g. `'sec-01'`), `code` (`text` unique e.g. `'SEC-01'`), `title`, `subtitle`, `category`, `standard`, `version`, `effectiveDate`, `nextReviewDate`, `readMinutes` (`integer`), `passMark` (`integer`, default 80), `mandatoryRoles` (`jsonb<string[]>`), `sortOrder` (`integer`).
- **`manual_chapters`**: `id` (`text` PK e.g. `'sec-01-ch-01'`), `sectionId` (`text` FK → `manual_sections.id` cascade), `sortOrder` (`integer`), `title`, `summary`, `specs` (`jsonb<{label:string,value:string}[]>`), `steps` (`jsonb<string[]>`), `callout` (`jsonb<{type:string,title:string,text:string} | null>`).
- **`manual_quiz_questions`**: `id` (`uuid` PK), `sectionId` (`text` FK → `manual_sections.id` cascade), `questionIndex` (`integer`), `questionText` (`text`), `options` (`jsonb<string[]>`), `correctOptionIndex` (`integer`), `explanation` (`text`).
  - **Unique:** `unique('manual_quiz_sec_idx_uidx').on(sectionId, questionIndex)`.

### 4.6 `quiz_attempts`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `userId`: `text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' })`
- `sectionId`: `text('section_id').notNull().references(() => manualSections.id, { onDelete: 'cascade' })`
- `score`: `integer('score').notNull()`
- `total`: `integer('total').notNull()`
- `pct`: `integer('pct').notNull()`
- `passed`: `boolean('passed').notNull()`
- `answersJson`: `jsonb('answers_json')`
- `completedAt`: `timestamp('completed_at').notNull().defaultNow()`
- **Index:** `(user_id, section_id, completed_at DESC)`.

### 4.7 `staff_signoffs`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `userId`: `text('user_id').references(() => user.id, { onDelete: 'set null' })`
- `staffName`: `text('staff_name').notNull()`
- `roleLabel`: `text('role_label').notNull()`
- `handbookVersion`: `text('handbook_version').notNull().default('v3.0 (2026)')`
- `sectionsPassed`: `jsonb('sections_passed').$type<string[]>().notNull().default([])`
- `declaredAt`: `timestamp('declared_at').notNull().defaultNow()`
- `verifiedByUserId`: `text('verified_by_user_id').references(() => user.id, { onDelete: 'set null' })`
- `verifiedByName`: `text('verified_by_name')`
- `verifiedAt`: `timestamp('verified_at')`
- **Index:** `(branch_id, declared_at DESC)`.

---

## 5. Weekly Day Book (WDB) & Staff Rota Tables

### 5.1 `wdb_weeks` (Unified table for BOTH 61 historical weeks & live interactive workbooks)
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `weekStart`: `date('week_start').notNull()` (Monday)
- `weekEnding`: `date('week_ending').notNull()` (Sunday)
- `month`: `text('month').notNull()` (`'YYYY-MM'`)
- `source`: `text('source').notNull().default('app')` (`'xls' | 'xlsx' | 'google' | 'app'`)
- `sourceFile`: `text('source_file').notNull().default('')`
- `completedBy`: `text('completed_by').notNull().default('')`
- `hasSales`: `boolean('has_sales').notNull().default(false)`
- `hourlyStatus`: `text('hourly_status').notNull().default('EMPTY')` (`'VALID' | 'STALE' | 'EMPTY'`)
- **Rollup columns (kept updated on save & populated from historical CSVs):**
  `forecastSales`, `grossSales`, `netSales`, `vatAmount`, `cardTakings`, `pettyCash`, `cashToBank`, `actualCashBanked`, `cashVariance`, `foodPurchases`, `foodUsage`, `nonFoodPurchases`, `foodGpPct`, `wastageSalesVal`, `wastageOpsCost`, `refundValue`, `rotaForecastHrs`, `rotaActualHrs`, `rotaOperationalHrs` (`numeric(12, 2)`), `refundCount` (`integer`).
- **Interactive workbook structured fields (JSONB for sparse 7-day × N-row grids):**
  - `dailyFigures`: `jsonb` (`salesVat`, `salesNonVat`, `voucherSales`, `cardTakings`, `discountsTill`, `vouchersRedeemed`, `actualCashBanked`, `forecastSales`, `complimentaryDrinks`, `noSalesCount`, `disc10Count/Value`, `disc20Count/Value`, `disc25Count/Value`, `staffDrinksCount` — each keyed `Mon`..`Sun`)
  - `categorySales`: `jsonb<Record<string, Record<DayKey, number>>>` (21 till categories × 7 days)
  - `hourlySales`: `jsonb<Record<string, Record<DayKey, number>>>` (17 hourly slots × 7 days)
- `updatedByUserId`: `text('updated_by_user_id').references(() => user.id, { onDelete: 'set null' })`
- `updatedAt`: `timestamp('updated_at').notNull().defaultNow()`
- **Unique:** `unique('wdb_weeks_branch_we_uidx').on(branchId, weekEnding)`
- **Index:** `(branch_id, month)`, `(week_ending DESC)`.

### 5.2 `wdb_petty_cash`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `wdbWeekId`: `uuid('wdb_week_id').notNull().references(() => wdbWeeks.id, { onDelete: 'cascade' })`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `weekEnding`: `date('week_ending').notNull()`
- `entryDate`: `date('entry_date')`
- `dayKey`: `dayKeyEnum('day_key').notNull()`
- `receiptNo`: `text('receipt_no').notNull().default('')`
- `description`: `text('description').notNull()`
- `category`: `text('category').notNull().default('')`
- `foodStock`: `text('food_stock').notNull().default('')` (`'Yes' | 'No' | ''`)
- `cost`: `numeric('cost', { precision: 10, scale: 2 }).notNull()`
- `sourceRowHash`: `text('source_row_hash').unique()` (natural idempotency key for CSV migration)

### 5.3 `wdb_wastage`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `wdbWeekId`: `uuid('wdb_week_id').notNull().references(() => wdbWeeks.id, { onDelete: 'cascade' })`
- `dayKey`: `dayKeyEnum('day_key').notNull()`
- `product`, `category`, `reason`: `text(...).notNull()`
- `qty`: `integer('qty').notNull().default(1)`
- `salesValue`: `numeric('sales_value', { precision: 10, scale: 2 }).notNull().default('0')`
- `opsCost`: `numeric('ops_cost', { precision: 10, scale: 2 }).notNull().default('0')`

### 5.4 `wdb_refunds`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `wdbWeekId`: `uuid('wdb_week_id').notNull().references(() => wdbWeeks.id, { onDelete: 'cascade' })`
- `dayKey`: `dayKeyEnum('day_key').notNull()`
- `receiptRef`, `product`, `reason`, `authorisedBy`: `text(...).notNull()`
- `value`: `numeric('value', { precision: 10, scale: 2 }).notNull()`

### 5.5 `wdb_goods_received`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `wdbWeekId`: `uuid('wdb_week_id').notNull().references(() => wdbWeeks.id, { onDelete: 'cascade' })`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `weekEnding`: `date('week_ending').notNull()`
- `supplier`: `text('supplier').notNull()`
- `supplierGroup`: `supplierGroupEnum('supplier_group').notNull().default('food')`
- `openingStock`: `numeric('opening_stock', { precision: 10, scale: 2 }).notNull().default('0')`
- `deliveries`: `jsonb('deliveries').$type<Record<DayKey, number>>().notNull()`
- `totalAmount`: `numeric('total_amount', { precision: 10, scale: 2 }).notNull().default('0')`
- `stockTransfer`: `numeric('stock_transfer', { precision: 10, scale: 2 }).notNull().default('0')`
- `closingStock`: `numeric('closing_stock', { precision: 10, scale: 2 }).notNull().default('0')`
- **Unique:** `unique('wdb_goods_week_sup_grp_uidx').on(wdbWeekId, supplier, supplierGroup)`

### 5.6 `rota_entries`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `wdbWeekId`: `uuid('wdb_week_id').notNull().references(() => wdbWeeks.id, { onDelete: 'cascade' })`
- `branchId`: `branchIdEnum('branch_id').notNull().references(() => branches.id)`
- `weekEnding`: `date('week_ending').notNull()`
- `staffUserId`: `text('staff_user_id').references(() => user.id, { onDelete: 'set null' })`
- `staffName`: `text('staff_name').notNull()`
- `roleLabel`: `text('role_label').notNull().default('Server')`
- `contractHrs`: `numeric('contract_hrs', { precision: 6, scale: 2 }).notNull().default('0')`
- `shifts`: `jsonb('shifts').$type<Record<DayKey, string>>().notNull()`
- `forecastHrs`: `jsonb('forecast_hrs').$type<Record<DayKey, number>>().notNull()`
- `actualHrs`: `jsonb('actual_hrs').$type<Record<DayKey, number>>().notNull()`
- `sortOrder`: `integer('sort_order').notNull().default(0)`
- **Unique:** `unique('rota_entries_week_staff_uidx').on(wdbWeekId, staffName)`

---

## 6. Finance, Payroll, Menu, Debt, Forecast & Double-Entry Tables

### 6.1 `bank_statements`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `fileName`: `text('file_name').notNull().unique()`
- `accountNumber`: `text('account_number').notNull().default('19241641')`
- `statementDate`: `text('statement_date').notNull()`
- `periodStart`: `date('period_start').notNull()`
- `periodEnd`: `date('period_end').notNull()`
- `prevBalance`, `paidIn`, `withdrawn`, `newBalance`: `numeric(12, 2).notNull()`
- `txnCount`: `integer('txn_count').notNull()`

### 6.2 `excluded_files`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `fileName`: `text('file_name').notNull().unique()`
- `accountLabel`: `text('account_label').notNull()`
- `reason`: `text('reason').notNull()`

### 6.3 `bank_transactions`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `externalTxnId`: `integer('external_txn_id').notNull().unique()` (matches CSV `id` `1..1612`)
- `statementId`: `uuid('statement_id').references(() => bankStatements.id, { onDelete: 'set null' })`
- `txnDate`: `date('txn_date').notNull()`
- `month`: `text('month').notNull()` (`'YYYY-MM'`)
- `stmtLabel`: `text('stmt_label').notNull()`
- `description`: `text('description').notNull()`
- `paidIn`: `numeric('paid_in', { precision: 12, scale: 2 }).notNull().default('0')`
- `withdrawn`: `numeric('withdrawn', { precision: 12, scale: 2 }).notNull().default('0')`
- `balance`: `numeric('balance', { precision: 12, scale: 2 }).notNull()`
- `flowType`, `category`, `subcat`, `supplier`, `costBehavior`: `text(...).notNull()`
- **Indexes:** `(month)`, `(txn_date)`, `(category)`, `(supplier)`, `(flow_type)`.

### 6.4 `chart_of_accounts`
- `code`: `text('code').primaryKey()` (`'1000'`..`'7990'`)
- `accountName`: `text('account_name').notNull()`
- `type`: `accountTypeEnum('type').notNull()`
- `normalBalance`: `normalBalanceEnum('normal_balance').notNull()`
- `accountGroup`: `text('account_group').notNull()`

### 6.5 `journal_entries` & `journal_lines`
- **`journal_entries`**:
  - `id`: `uuid('id').defaultRandom().primaryKey()`
  - `journalCode`: `text('journal_code').notNull().unique()` (e.g. `'JE-BNK-0001'`, `'JE-MAN-0001'`)
  - `entryDate`: `date('entry_date').notNull()`
  - `source`: `text('source').notNull()` (`'BANK' | 'PAYROLL' | 'PROVISION' | 'MANUAL'`)
  - `book`: `text('book').notNull().default('both')` (`'cash' | 'accrual' | 'both'`)
  - `reference`: `text('reference').notNull()`
  - `memo`: `text('memo').notNull().default('')`
  - `isManual`: `boolean('is_manual').notNull().default(false)`
  - `createdByUserId`: `text('created_by_user_id').references(() => user.id, { onDelete: 'set null' })`
  - `createdAt`: `timestamp('created_at').notNull().defaultNow()`
- **`journal_lines`**:
  - `id`: `uuid('id').defaultRandom().primaryKey()`
  - `journalEntryId`: `uuid('journal_entry_id').notNull().references(() => journalEntries.id, { onDelete: 'cascade' })`
  - `lineNo`: `integer('line_no').notNull()`
  - `accountCode`: `text('account_code').notNull().references(() => chartOfAccounts.code)`
  - `description`: `text('description').notNull()`
  - `debitPence`: `integer('debit_pence').notNull().default(0)` (exact integer pence for zero-float DR=CR proof)
  - `creditPence`: `integer('credit_pence').notNull().default(0)`
  - **Unique:** `unique('journal_lines_entry_lineno_uidx').on(journalEntryId, lineNo)`
  - **Index:** `(account_code)`, `(journal_entry_id)`.

### 6.6 `verification_checks`
- `id`: `text('id').primaryKey()` (`'CHK-01'`..`'CHK-12'`)
- `category`, `name`, `status` (`'PASS' | 'WARN' | 'FAIL'`), `detail`: `text(...).notNull()`
- `expected`, `actual`, `variance`: `numeric(12, 2).notNull()`
- `checkedAt`: `timestamp('checked_at').notNull().defaultNow()`

### 6.7 `payroll_runs`, `payroll_staff_lines`, `payroll_holiday_balances`
- **`payroll_runs`**: `id` (`uuid` PK), `taxYear`, `period`, `sourceFile`, `status`, `statusNote`, `payDate` (`date`), `rawExcelPayDate` (`date` nullable), `staffCount` (`int`), `workedHours`, `supervisorHours`, `serverHours`, `cleanerHours`, `holidayHours`, `holidayPay`, `grossPay`, `employeeNi`, `incomeTax`, `employeePension`, `netPay`, `employerNi`, `employerPension`, `hmrcLiability`, `totalEmployerCost`, `matchedBankPayDate` (`date` nullable), `matchedBankAmount` (`numeric(12,2)` nullable).
  - **Unique:** `unique('payroll_runs_ty_period_file_uidx').on(taxYear, period, sourceFile)`.
- **`payroll_staff_lines`**: `id` (`uuid` PK), `payrollRunId` (`uuid` FK → `payroll_runs.id` cascade), `employeeName`, `role`, `workedHours`, `supervisorHours`, `serverHours`, `cleanerHours`, `holidayHours`, `holidayPay`, `rate`, `grossPay`, `employeeNi`, `incomeTax`, `employeePension`, `netPay`, `employerNi`, `employerPension`, `totalEmployerCost`.
  - **Unique:** `unique('payroll_staff_run_emp_uidx').on(payrollRunId, employeeName)`.
- **`payroll_holiday_balances`**: `id` (`uuid` PK), `employeeName`, `taxYear`, `carryOverHrs`, `ytdHrs`, `holAccruedHrs`, `holTakenHrs`, `holBalanceHrs`, `latestRate`, `estLiability`.
  - **Unique:** `unique('payroll_hol_emp_ty_uidx').on(employeeName, taxYear)`.

### 6.8 `menu_items`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `category`, `item`, `variant`, `primarySupplier`, `dietaryNotes`, `priceAuditNote`: `text(...).notNull().default('')`
- `menuPriceIncVat`: `numeric('menu_price_inc_vat', { precision: 8, scale: 2 }).notNull()`
- `estIngredientCost`: `numeric('est_ingredient_cost', { precision: 8, scale: 2 }).notNull()`
- `active`: `boolean('active').notNull().default(true)`
- `updatedAt`: `timestamp('updated_at').notNull().defaultNow()`
- **Unique:** `unique('menu_items_cat_item_var_uidx').on(category, item, variant)`

### 6.9 `company_debts`
- `id`: `uuid('id').defaultRandom().primaryKey()`
- `creditor`: `text('creditor').notNull().unique()`
- `category`, `priority`, `status`, `notes`: `text(...).notNull()`
- `balance`, `monthlyPayment`: `numeric(12, 2).notNull().default('0')`
- `apr`: `numeric(5, 2).notNull().default('0')`
- `includeInForecast`: `boolean('include_in_forecast').notNull().default(true)`
- `updatedAt`: `timestamp('updated_at').notNull().defaultNow()`

### 6.10 `forecast_months` & `forecast_scenarios`
- **`forecast_months`**: `month` (`text` PK `'YYYY-MM'`), `seasonalityIdx` (`numeric(6,4)`), `openingBalance`, `projectedRevenue`, `cogsAndPackaging`, `payroll`, `rent`, `utilitiesAndWaste`, `hmrcAndVat`, `feesAndOpEx`, `totalOutflows`, `operatingCashProfit`, `directorTakeHome`, `netCashMovement`, `closingBalance`.
- **`forecast_scenarios`**: `id` (`uuid` PK), `name` (`text` unique), `modelType` (`'forecast' | 'hypothetical'`), `configJson` (`jsonb`), `overridesJson` (`jsonb<Record<string, number>>`), `updatedByUserId` (`text` FK → `user.id`), `updatedAt` (`timestamp`).

---

## 7. Complete Idempotent Data Migration Map

A single idempotent Drizzle seed/migration script (`scripts/seed-from-workspace.ts`) reads the live workspace files (read-only) and populates PostgreSQL using `onConflictDoNothing()` / `onConflictDoUpdate()`.

| Target Table(s) | Exact Source File Path (Read-Only) | Observed Count | Natural Idempotency Key | Transformation Notes |
| :--- | :--- | :---: | :--- | :--- |
| `branches` | `05_Health_and_Safety/hs_state.json` (`quickRef`) | **2** (`battlefield`, `shawlands`) | `branches.id` | Battlefield from `quickRef`; Shawlands derived with Shawlands premises & strings |
| `cold_units` | `web-app_original/src/data/dataLoader.ts` (`defaultColdUnits`) | **20** (10 × 2 branches) | `(branch_id, unit_slug)` | Seed 5 food fridges, 2 drinks chillers, 3 freezers per branch |
| `user` + `account` | `05_Health_and_Safety/access_profiles.json` (`profiles`) | **3** | `user.legacy_profile_id` / `user.email` | Map `owner`→`admin` (`branchAccess='all'`), `manager`→`manager` (`battlefield`), `server`→`staff` (`battlefield`). Generate Better Auth scrypt password hashes (initial temporary password from env/seed log; never store plaintext PINs). For `staff_barista_demo` (blank email), assign `barista@spillthebeans.local`. |
| `audit_logs` | `05_Health_and_Safety/access_audit_log.json` (`entries`) | **53** | `audit_logs.id` | Resolve `actorId` → `user.id` via `legacyProfileId`; map branch `'All'`→`'all'`, `'Battlefield'`→`'battlefield'`, `'Shawlands'`→`'shawlands'`. |
| `manual_sections`, `manual_chapters`, `manual_quiz_questions` | `05_Health_and_Safety/hs_state.json` (`manuals`) | **10** sections, **43** chapters, **180** questions | `manual_sections.id`, `manual_chapters.id`, `(section_id, question_index)` | Strip empty `imageData`; preserve `specs`, `steps`, `callout`, `options`, `answer`, `explain`. |
| `staff_signoffs` | `05_Health_and_Safety/hs_state.json` (`signoffs`) | **0** | `(branch_id, staff_name, declared_at)` | Ready if signoffs are added before cutover. |
| `bank_statements` | `04_Exports_and_Data/Spill_The_Beans_Statements_Audit.csv` | **14** | `bank_statements.file_name` | Period `2025-09-26` to `2026-11-18`; final balance `£8,507.62`. |
| `excluded_files` | `web-app_original/public/business-dashboard.html` (`RAW_DATA.excluded`) | **5** | `excluded_files.file_name` | 3 personal RBS `10997085` statements + 2 quarantined duplicates. |
| `bank_transactions` | `04_Exports_and_Data/Spill_The_Beans_Transactions_Reconciled.csv` | **1,612** | `bank_transactions.external_txn_id` | Link `statementId` via `stmt` period match. |
| `chart_of_accounts` | `04_Exports_and_Data/Spill_The_Beans_Chart_Of_Accounts.csv` | **42** | `chart_of_accounts.code` | Codes `1000`–`7990`. |
| `journal_entries` + `journal_lines` | `04_Exports_and_Data/Spill_The_Beans_General_Journal.csv` | **3,444** lines (~1,693 JEs) | `journal_entries.journal_code`, `(journal_entry_id, line_no)` | Group rows by `JournalID`; convert `Debit`/`Credit` to exact integer pence (`Math.round(val * 100)`); assert `SUM(debit) === SUM(credit)` per JE. |
| `verification_checks` | `04_Exports_and_Data/Spill_The_Beans_Verification_Audit.csv` | **12** | `verification_checks.id` | `CHK-01`..`CHK-12` (8 PASS, 4 WARN, 0 FAIL). |
| `wdb_weeks` | `04_Exports_and_Data/Spill_The_Beans_WDB_Weekly.csv` + `RAW_DATA.wdb.weeks` | **61** | `(branch_id, week_ending)` | All 61 currently `battlefield` (`2025-10-05` to `2026-11-29`). Hydrate `hourlySales` (`hrG`) and `dailyFigures` (`dS,dC,dE,dK,dFc`) from `RAW_DATA.wdb.weeks` where present. |
| `rota_entries` | `web-app_original/public/business-dashboard.html` (`RAW_DATA.wdb.weeks[*].rStaff`) | ~**600+** staff-week rows across 61 weeks | `(wdb_week_id, staff_name)` | Parse `sh[0..6]` array into `Mon..Sun` shift map and store historical forecast/actual totals. |
| `wdb_goods_received` | `04_Exports_and_Data/Spill_The_Beans_WDB_GoodsReceived.csv` | **409** | `(wdb_week_id, supplier, supplier_group)` | Map `Type === 'Food & Drink'` → `'food'`, else `'nonfood'`. |
| `wdb_petty_cash` | `04_Exports_and_Data/Spill_The_Beans_WDB_PettyCash.csv` | **1,162** | `wdb_petty_cash.source_row_hash` | Deterministic SHA-256 of `(we, store, dt, day, desc, cat, cost, rowIndex)` to preserve identical legitimate same-day receipts without duplicating on re-seed. |
| `payroll_runs` | `04_Exports_and_Data/Spill_The_Beans_Payroll_Runs.csv` | **27** | `(tax_year, period, source_file)` | Preserves `2025-2026` & `2026-2027` runs and `StatusNote`. |
| `payroll_staff_lines` | `04_Exports_and_Data/Spill_The_Beans_Payroll_Staff.csv` | **283** | `(payroll_run_id, employee_name)` | Joined to `payroll_runs` on `(TaxYear, Period, PayDate)`. |
| `payroll_holiday_balances` | `web-app_original/public/business-dashboard.html` (`RAW_DATA.payroll.holidayBalances`) | **10** | `(employee_name, tax_year)` | Off-statement accrued holiday pay provision (`£8,608.44` total). |
| `menu_items` | `04_Exports_and_Data/Spill_The_Beans_Menu_Costing.csv` | **64** | `(category, item, variant)` | Preserves `MenuPriceIncVat`, `EstIngredientCost`, `PrimarySupplier`, `DietaryNotes`, `PriceAuditNote`. |
| `company_debts` | `04_Exports_and_Data/Spill_The_Beans_Company_Debt.csv` | **7** | `company_debts.creditor` | Preserves APRs, priority, status, `IncludeInForecast`, notes. |
| `forecast_months` | `04_Exports_and_Data/Spill_The_Beans_12M_Forecast_New_Menu.csv` | **12** | `forecast_months.month` | `2026-12` through `2027-11`. |

> **Note on `Spill_The_Beans_Trial_Balance.csv` (36 rows):** Computed dynamically from `journal_lines` + `chart_of_accounts` in PostgreSQL (`SUM(debit_pence)`, `SUM(credit_pence)`), verified against the CSV during seed self-check rather than duplicated as stale mutable data.
