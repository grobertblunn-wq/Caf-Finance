import {
	boolean,
	date,
	index,
	integer,
	jsonb,
	numeric,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid
} from 'drizzle-orm/pg-core';
import type { AndonThresholds } from '../../domain/andon';
import type { StaffContractProfile } from '../../domain/rota-ai';
import type { ExtractedContractTerms } from '../../domain/staff-profile';
import type { InspectionPointDef, SkillGradeConfig, TutorialStepDef } from '../../domain/tasks';
import type {
	DayKey,
	DayNumberMap,
	DayStringMap,
	ForecastScenarioConfig,
	ManualCallout,
	ManualSpec,
	QuizAnswerRecord,
	WdbCategorySales,
	WdbDailyFigures,
	WdbHourlySales
} from '../../domain/types';

// ============================================================================
// 1. PostgreSQL Enums
// ============================================================================

export const userRoleEnum = pgEnum('user_role', ['admin', 'manager', 'staff']);
export const coldUnitTypeEnum = pgEnum('cold_unit_type', ['fridge', 'drinks', 'freezer']);
export const shiftSlotEnum = pgEnum('shift_slot', ['AM', 'PM']);
export const tempStatusEnum = pgEnum('temp_status', ['pass', 'caution', 'critical']);
export const dayKeyEnum = pgEnum('day_key', ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
export const auditSeverityEnum = pgEnum('audit_severity', ['info', 'warning', 'security', 'admin']);
export const supplierGroupEnum = pgEnum('supplier_group', ['food', 'nonfood']);
export const accountTypeEnum = pgEnum('account_type', [
	'Asset',
	'Liability',
	'Equity',
	'Revenue',
	'Expense'
]);
export const normalBalanceEnum = pgEnum('normal_balance', ['DR', 'CR']);
export const competencyTierEnum = pgEnum('competency_tier', [
	'onboarding',
	'independent',
	'mentor'
]);
export const dutyRequirementLevelEnum = pgEnum('duty_requirement_level', [
	'guidance',
	'operational',
	'statutory'
]);
export const commitmentCategoryEnum = pgEnum('commitment_category', [
	'lease',
	'utility',
	'insurance',
	'equipment_finance',
	'software',
	'other'
]);
export const priceObservationSourceEnum = pgEnum('price_observation_source', [
	'supplier_invoice',
	'competitor_scrape',
	'market_benchmark',
	'manual'
]);

// ============================================================================
// 2. Better Auth Core Tables + Custom RBAC Fields
// ============================================================================

export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	displayName: text('display_name').notNull().default(''),
	email: text('email').notNull().unique(),
	emailVerified: boolean('email_verified').notNull().default(false),
	image: text('image'),
	role: userRoleEnum('role').notNull().default('staff'),
	competencyTier: competencyTierEnum('competency_tier').notNull().default('independent'),
	branchAccess: text('branch_access').notNull().default(''),
	jobTitle: text('job_title').notNull().default('Server / Barista'),
	phone: text('phone').notNull().default(''),
	active: boolean('active').notNull().default(true),
	banned: boolean('banned').notNull().default(false),
	banReason: text('ban_reason'),
	banExpires: timestamp('ban_expires'),
	customPermissions: jsonb('custom_permissions')
		.$type<Record<string, boolean>>()
		.notNull()
		.default({}),
	schedulingProfile: jsonb('scheduling_profile').$type<StaffContractProfile | null>(),
	legacyProfileId: text('legacy_profile_id').unique(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const session = pgTable(
	'session',
	{
		id: text('id').primaryKey(),
		expiresAt: timestamp('expires_at').notNull(),
		token: text('token').notNull().unique(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		impersonatedBy: text('impersonated_by'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [index('session_user_id_idx').on(table.userId)]
);

export const account = pgTable(
	'account',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id').notNull(),
		providerId: text('provider_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: timestamp('access_token_expires_at'),
		refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
		scope: text('scope'),
		password: text('password'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('account_user_id_idx').on(table.userId),
		unique('account_provider_account_uidx').on(table.providerId, table.accountId)
	]
);

export const verification = pgTable(
	'verification',
	{
		id: text('id').primaryKey(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: timestamp('expires_at').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [index('verification_identifier_idx').on(table.identifier)]
);

// ============================================================================
// 3. Core Workspace, Branch & Audit Tables
// ============================================================================

export const branches = pgTable('branches', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	companyName: text('company_name').notNull(),
	location: text('location').notNull(),
	premises: text('premises').notNull(),
	firstAider: text('first_aider').notNull(),
	fireAssembly: text('fire_assembly').notNull(),
	shutoffs: text('shutoffs').notNull(),
	localEho: text('local_eho').notNull(),
	nearestAe: text('nearest_ae').notNull(),
	gasEmergency: text('gas_emergency').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const auditLogs = pgTable(
	'audit_logs',
	{
		id: text('id').primaryKey(),
		occurredAt: timestamp('occurred_at').notNull().defaultNow(),
		eventType: text('event_type').notNull(),
		severity: auditSeverityEnum('severity').notNull().default('info'),
		actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
		actorName: text('actor_name').notNull(),
		actorRole: text('actor_role').notNull(),
		branch: text('branch').notNull().default('all'),
		targetName: text('target_name'),
		detail: text('detail').notNull(),
		metadata: jsonb('metadata').$type<Record<string, unknown>>()
	},
	(table) => [
		index('audit_logs_occurred_at_idx').on(table.occurredAt.desc()),
		index('audit_logs_actor_occurred_idx').on(table.actorUserId, table.occurredAt.desc()),
		index('audit_logs_severity_occurred_idx').on(table.severity, table.occurredAt.desc()),
		index('audit_logs_branch_occurred_idx').on(table.branch, table.occurredAt.desc())
	]
);

// ============================================================================
// 4. Health & Safety (CookSafe HACCP, Manual, Quizzes & Sign-Off)
// ============================================================================

export const coldUnits = pgTable(
	'cold_units',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		unitSlug: text('unit_slug').notNull(),
		code: text('code').notNull(),
		name: text('name').notNull(),
		type: coldUnitTypeEnum('type').notNull(),
		targetMin: numeric('target_min', { precision: 5, scale: 1 }).notNull(),
		targetMax: numeric('target_max', { precision: 5, scale: 1 }).notNull(),
		criticalLimit: numeric('critical_limit', { precision: 5, scale: 1 }).notNull(),
		sortOrder: integer('sort_order').notNull().default(0),
		active: boolean('active').notNull().default(true)
	},
	(table) => [unique('cold_units_branch_slug_uidx').on(table.branchId, table.unitSlug)]
);

export const tempReadings = pgTable(
	'temp_readings',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		unitId: uuid('unit_id')
			.notNull()
			.references(() => coldUnits.id, { onDelete: 'cascade' }),
		weekCommencing: date('week_commencing').notNull(),
		dayKey: dayKeyEnum('day_key').notNull(),
		readingDate: date('reading_date').notNull(),
		shift: shiftSlotEnum('shift').notNull(),
		tempC: numeric('temp_c', { precision: 5, scale: 1 }).notNull(),
		status: tempStatusEnum('status').notNull(),
		recordedTime: text('recorded_time').notNull(),
		initials: text('initials').notNull(),
		loggedByUserId: text('logged_by_user_id').references(() => user.id, { onDelete: 'set null' }),
		loggedAt: timestamp('logged_at').notNull().defaultNow()
	},
	(table) => [
		unique('temp_readings_slot_uidx').on(
			table.branchId,
			table.weekCommencing,
			table.dayKey,
			table.shift,
			table.unitId
		),
		index('temp_readings_branch_week_idx').on(table.branchId, table.weekCommencing),
		index('temp_readings_branch_date_status_idx').on(
			table.branchId,
			table.readingDate,
			table.status
		)
	]
);

export const correctiveActions = pgTable(
	'corrective_actions',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		tempReadingId: uuid('temp_reading_id').references(() => tempReadings.id, {
			onDelete: 'set null'
		}),
		unitId: uuid('unit_id')
			.notNull()
			.references(() => coldUnits.id, { onDelete: 'cascade' }),
		unitNameSnapshot: text('unit_name_snapshot').notNull(),
		weekCommencing: date('week_commencing').notNull(),
		incidentDate: date('incident_date').notNull(),
		dayKey: dayKeyEnum('day_key').notNull(),
		shift: shiftSlotEnum('shift').notNull(),
		recordedTempC: numeric('recorded_temp_c', { precision: 5, scale: 1 }).notNull(),
		actionTaken: text('action_taken').notNull(),
		recheckTempC: text('recheck_temp_c').notNull().default(''),
		recheckTime: text('recheck_time').notNull().default(''),
		foodDiscarded: boolean('food_discarded').notNull().default(false),
		signedByInitials: text('signed_by_initials').notNull(),
		loggedByUserId: text('logged_by_user_id').references(() => user.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => [index('corrective_actions_branch_week_idx').on(table.branchId, table.weekCommencing)]
);

export const weeklyTempVerifications = pgTable(
	'weekly_temp_verifications',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		weekCommencing: date('week_commencing').notNull(),
		managerUserId: text('manager_user_id').references(() => user.id, { onDelete: 'set null' }),
		managerName: text('manager_name').notNull(),
		probeCalibrated: boolean('probe_calibrated').notNull().default(true),
		notes: text('notes').notNull().default(''),
		signedAt: timestamp('signed_at').notNull().defaultNow()
	},
	(table) => [unique('weekly_verif_branch_week_uidx').on(table.branchId, table.weekCommencing)]
);

export const manualSections = pgTable('manual_sections', {
	id: text('id').primaryKey(),
	code: text('code').notNull().unique(),
	title: text('title').notNull(),
	subtitle: text('subtitle').notNull(),
	category: text('category').notNull(),
	standard: text('standard').notNull(),
	version: text('version').notNull().default('v3.0'),
	effectiveDate: text('effective_date').notNull(),
	nextReviewDate: text('next_review_date').notNull(),
	readMinutes: integer('read_minutes').notNull().default(10),
	passMark: integer('pass_mark').notNull().default(80),
	mandatoryRoles: jsonb('mandatory_roles').$type<string[]>().notNull().default([]),
	sortOrder: integer('sort_order').notNull().default(0)
});

export const manualChapters = pgTable(
	'manual_chapters',
	{
		id: text('id').primaryKey(),
		sectionId: text('section_id')
			.notNull()
			.references(() => manualSections.id, { onDelete: 'cascade' }),
		sortOrder: integer('sort_order').notNull().default(0),
		title: text('title').notNull(),
		summary: text('summary').notNull(),
		specs: jsonb('specs').$type<ManualSpec[]>().notNull().default([]),
		steps: jsonb('steps').$type<string[]>().notNull().default([]),
		callout: jsonb('callout').$type<ManualCallout | null>()
	},
	(table) => [index('manual_chapters_section_idx').on(table.sectionId, table.sortOrder)]
);

export const manualQuizQuestions = pgTable(
	'manual_quiz_questions',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		sectionId: text('section_id')
			.notNull()
			.references(() => manualSections.id, { onDelete: 'cascade' }),
		questionIndex: integer('question_index').notNull(),
		questionText: text('question_text').notNull(),
		options: jsonb('options').$type<string[]>().notNull(),
		correctOptionIndex: integer('correct_option_index').notNull(),
		explanation: text('explanation').notNull()
	},
	(table) => [unique('manual_quiz_sec_idx_uidx').on(table.sectionId, table.questionIndex)]
);

export const quizAttempts = pgTable(
	'quiz_attempts',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		sectionId: text('section_id')
			.notNull()
			.references(() => manualSections.id, { onDelete: 'cascade' }),
		score: integer('score').notNull(),
		total: integer('total').notNull(),
		pct: integer('pct').notNull(),
		passed: boolean('passed').notNull(),
		answersJson: jsonb('answers_json').$type<QuizAnswerRecord[]>().notNull().default([]),
		completedAt: timestamp('completed_at').notNull().defaultNow()
	},
	(table) => [
		index('quiz_attempts_user_section_idx').on(
			table.userId,
			table.sectionId,
			table.completedAt.desc()
		)
	]
);

export const staffSignoffs = pgTable(
	'staff_signoffs',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
		staffName: text('staff_name').notNull(),
		roleLabel: text('role_label').notNull(),
		handbookVersion: text('handbook_version').notNull().default('v3.0 (2026)'),
		sectionsPassed: jsonb('sections_passed').$type<string[]>().notNull().default([]),
		declaredAt: timestamp('declared_at').notNull().defaultNow(),
		expiresAt: timestamp('expires_at'),
		verifiedByUserId: text('verified_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		verifiedByName: text('verified_by_name'),
		verifiedAt: timestamp('verified_at')
	},
	(table) => [
		index('staff_signoffs_branch_declared_idx').on(table.branchId, table.declaredAt.desc()),
		unique('staff_signoffs_branch_name_declared_uidx').on(
			table.branchId,
			table.staffName,
			table.declaredAt
		)
	]
);

// ============================================================================
// 5. Weekly Day Book (WDB) & Staff Rota Tables
// ============================================================================

export const wdbWeeks = pgTable(
	'wdb_weeks',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		weekStart: date('week_start').notNull(),
		weekEnding: date('week_ending').notNull(),
		month: text('month').notNull(),
		source: text('source').notNull().default('app'),
		sourceFile: text('source_file').notNull().default(''),
		completedBy: text('completed_by').notNull().default(''),
		hasSales: boolean('has_sales').notNull().default(false),
		hourlyStatus: text('hourly_status').notNull().default('EMPTY'),
		forecastSales: numeric('forecast_sales', { precision: 12, scale: 2 }).notNull().default('0'),
		grossSales: numeric('gross_sales', { precision: 12, scale: 2 }).notNull().default('0'),
		netSales: numeric('net_sales', { precision: 12, scale: 2 }).notNull().default('0'),
		vatAmount: numeric('vat_amount', { precision: 12, scale: 2 }).notNull().default('0'),
		cardTakings: numeric('card_takings', { precision: 12, scale: 2 }).notNull().default('0'),
		pettyCash: numeric('petty_cash', { precision: 12, scale: 2 }).notNull().default('0'),
		cashToBank: numeric('cash_to_bank', { precision: 12, scale: 2 }).notNull().default('0'),
		actualCashBanked: numeric('actual_cash_banked', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		cashVariance: numeric('cash_variance', { precision: 12, scale: 2 }).notNull().default('0'),
		foodPurchases: numeric('food_purchases', { precision: 12, scale: 2 }).notNull().default('0'),
		foodUsage: numeric('food_usage', { precision: 12, scale: 2 }).notNull().default('0'),
		nonFoodPurchases: numeric('non_food_purchases', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		foodGpPct: numeric('food_gp_pct', { precision: 8, scale: 2 }).notNull().default('0'),
		wastageSalesVal: numeric('wastage_sales_val', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		wastageOpsCost: numeric('wastage_ops_cost', { precision: 12, scale: 2 }).notNull().default('0'),
		refundCount: integer('refund_count').notNull().default(0),
		refundValue: numeric('refund_value', { precision: 12, scale: 2 }).notNull().default('0'),
		rotaForecastHrs: numeric('rota_forecast_hrs', { precision: 10, scale: 2 })
			.notNull()
			.default('0'),
		rotaActualHrs: numeric('rota_actual_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		rotaOperationalHrs: numeric('rota_operational_hrs', { precision: 10, scale: 2 })
			.notNull()
			.default('0'),
		dailyFigures: jsonb('daily_figures').$type<WdbDailyFigures | null>(),
		categorySales: jsonb('category_sales').$type<WdbCategorySales | null>(),
		hourlySales: jsonb('hourly_sales').$type<WdbHourlySales | null>(),
		updatedByUserId: text('updated_by_user_id').references(() => user.id, { onDelete: 'set null' }),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		unique('wdb_weeks_branch_we_uidx').on(table.branchId, table.weekEnding),
		index('wdb_weeks_branch_month_idx').on(table.branchId, table.month),
		index('wdb_weeks_we_desc_idx').on(table.weekEnding.desc())
	]
);

export const wdbPettyCash = pgTable(
	'wdb_petty_cash',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		wdbWeekId: uuid('wdb_week_id')
			.notNull()
			.references(() => wdbWeeks.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		weekEnding: date('week_ending').notNull(),
		entryDate: date('entry_date'),
		dayKey: dayKeyEnum('day_key').notNull(),
		receiptNo: text('receipt_no').notNull().default(''),
		description: text('description').notNull(),
		category: text('category').notNull().default(''),
		foodStock: text('food_stock').notNull().default(''),
		cost: numeric('cost', { precision: 10, scale: 2 }).notNull(),
		sourceRowHash: text('source_row_hash').unique()
	},
	(table) => [
		index('wdb_petty_cash_week_idx').on(table.wdbWeekId),
		index('wdb_petty_cash_branch_week_idx').on(table.branchId, table.weekEnding)
	]
);

export const wdbWastage = pgTable(
	'wdb_wastage',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		wdbWeekId: uuid('wdb_week_id')
			.notNull()
			.references(() => wdbWeeks.id, { onDelete: 'cascade' }),
		dayKey: dayKeyEnum('day_key').notNull(),
		product: text('product').notNull(),
		category: text('category').notNull(),
		reason: text('reason').notNull(),
		qty: integer('qty').notNull().default(1),
		salesValue: numeric('sales_value', { precision: 10, scale: 2 }).notNull().default('0'),
		opsCost: numeric('ops_cost', { precision: 10, scale: 2 }).notNull().default('0')
	},
	(table) => [index('wdb_wastage_week_idx').on(table.wdbWeekId)]
);

export const wdbRefunds = pgTable(
	'wdb_refunds',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		wdbWeekId: uuid('wdb_week_id')
			.notNull()
			.references(() => wdbWeeks.id, { onDelete: 'cascade' }),
		dayKey: dayKeyEnum('day_key').notNull(),
		receiptRef: text('receipt_ref').notNull(),
		product: text('product').notNull(),
		reason: text('reason').notNull(),
		authorisedBy: text('authorised_by').notNull(),
		value: numeric('value', { precision: 10, scale: 2 }).notNull()
	},
	(table) => [index('wdb_refunds_week_idx').on(table.wdbWeekId)]
);

export const wdbGoodsReceived = pgTable(
	'wdb_goods_received',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		wdbWeekId: uuid('wdb_week_id')
			.notNull()
			.references(() => wdbWeeks.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		weekEnding: date('week_ending').notNull(),
		supplier: text('supplier').notNull(),
		supplierGroup: supplierGroupEnum('supplier_group').notNull().default('food'),
		openingStock: numeric('opening_stock', { precision: 10, scale: 2 }).notNull().default('0'),
		deliveries: jsonb('deliveries').$type<DayNumberMap>().notNull(),
		totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull().default('0'),
		stockTransfer: numeric('stock_transfer', { precision: 10, scale: 2 }).notNull().default('0'),
		closingStock: numeric('closing_stock', { precision: 10, scale: 2 }).notNull().default('0')
	},
	(table) => [
		unique('wdb_goods_week_sup_grp_uidx').on(table.wdbWeekId, table.supplier, table.supplierGroup),
		index('wdb_goods_branch_week_idx').on(table.branchId, table.weekEnding)
	]
);

export const rotaEntries = pgTable(
	'rota_entries',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		wdbWeekId: uuid('wdb_week_id')
			.notNull()
			.references(() => wdbWeeks.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id),
		weekEnding: date('week_ending').notNull(),
		staffUserId: text('staff_user_id').references(() => user.id, { onDelete: 'set null' }),
		staffName: text('staff_name').notNull(),
		roleLabel: text('role_label').notNull().default('Server'),
		contractHrs: numeric('contract_hrs', { precision: 6, scale: 2 }).notNull().default('0'),
		shifts: jsonb('shifts').$type<DayStringMap>().notNull(),
		forecastHrs: jsonb('forecast_hrs').$type<DayNumberMap>().notNull(),
		actualHrs: jsonb('actual_hrs').$type<DayNumberMap>().notNull(),
		sortOrder: integer('sort_order').notNull().default(0)
	},
	(table) => [
		unique('rota_entries_week_staff_uidx').on(table.wdbWeekId, table.staffName),
		index('rota_entries_branch_week_idx').on(table.branchId, table.weekEnding)
	]
);

// ============================================================================
// 6. Finance, Payroll, Menu, Debt, Forecast & Double-Entry Tables
// ============================================================================

export const bankStatements = pgTable('bank_statements', {
	id: uuid('id').defaultRandom().primaryKey(),
	fileName: text('file_name').notNull().unique(),
	accountNumber: text('account_number').notNull().default('19241641'),
	statementDate: text('statement_date').notNull(),
	periodStart: date('period_start').notNull(),
	periodEnd: date('period_end').notNull(),
	prevBalance: numeric('prev_balance', { precision: 12, scale: 2 }).notNull(),
	paidIn: numeric('paid_in', { precision: 12, scale: 2 }).notNull(),
	withdrawn: numeric('withdrawn', { precision: 12, scale: 2 }).notNull(),
	newBalance: numeric('new_balance', { precision: 12, scale: 2 }).notNull(),
	txnCount: integer('txn_count').notNull()
});

export const excludedFiles = pgTable('excluded_files', {
	id: uuid('id').defaultRandom().primaryKey(),
	fileName: text('file_name').notNull().unique(),
	accountLabel: text('account_label').notNull(),
	reason: text('reason').notNull()
});

export const bankTransactions = pgTable(
	'bank_transactions',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		externalTxnId: integer('external_txn_id').notNull().unique(),
		statementId: uuid('statement_id').references(() => bankStatements.id, { onDelete: 'set null' }),
		txnDate: date('txn_date').notNull(),
		month: text('month').notNull(),
		stmtLabel: text('stmt_label').notNull(),
		description: text('description').notNull(),
		paidIn: numeric('paid_in', { precision: 12, scale: 2 }).notNull().default('0'),
		withdrawn: numeric('withdrawn', { precision: 12, scale: 2 }).notNull().default('0'),
		balance: numeric('balance', { precision: 12, scale: 2 }).notNull(),
		flowType: text('flow_type').notNull(),
		category: text('category').notNull(),
		subcat: text('subcat').notNull(),
		supplier: text('supplier').notNull(),
		costBehavior: text('cost_behavior').notNull()
	},
	(table) => [
		index('bank_txns_month_idx').on(table.month),
		index('bank_txns_date_idx').on(table.txnDate),
		index('bank_txns_category_idx').on(table.category),
		index('bank_txns_supplier_idx').on(table.supplier),
		index('bank_txns_flow_type_idx').on(table.flowType)
	]
);

export const chartOfAccounts = pgTable('chart_of_accounts', {
	code: text('code').primaryKey(),
	accountName: text('account_name').notNull(),
	type: accountTypeEnum('type').notNull(),
	normalBalance: normalBalanceEnum('normal_balance').notNull(),
	accountGroup: text('account_group').notNull()
});

export const journalEntries = pgTable(
	'journal_entries',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		journalCode: text('journal_code').notNull().unique(),
		entryDate: date('entry_date').notNull(),
		source: text('source').notNull(),
		book: text('book').notNull().default('both'),
		reference: text('reference').notNull(),
		memo: text('memo').notNull().default(''),
		isManual: boolean('is_manual').notNull().default(false),
		createdByUserId: text('created_by_user_id').references(() => user.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => [
		index('journal_entries_date_idx').on(table.entryDate),
		index('journal_entries_source_idx').on(table.source)
	]
);

export const journalLines = pgTable(
	'journal_lines',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		journalEntryId: uuid('journal_entry_id')
			.notNull()
			.references(() => journalEntries.id, { onDelete: 'cascade' }),
		lineNo: integer('line_no').notNull(),
		accountCode: text('account_code')
			.notNull()
			.references(() => chartOfAccounts.code),
		description: text('description').notNull(),
		debitPence: integer('debit_pence').notNull().default(0),
		creditPence: integer('credit_pence').notNull().default(0)
	},
	(table) => [
		unique('journal_lines_entry_lineno_uidx').on(table.journalEntryId, table.lineNo),
		index('journal_lines_account_idx').on(table.accountCode),
		index('journal_lines_entry_idx').on(table.journalEntryId)
	]
);

export const verificationChecks = pgTable('verification_checks', {
	id: text('id').primaryKey(),
	category: text('category').notNull(),
	name: text('name').notNull(),
	status: text('status').notNull(),
	detail: text('detail').notNull(),
	expected: numeric('expected', { precision: 12, scale: 2 }).notNull(),
	actual: numeric('actual', { precision: 12, scale: 2 }).notNull(),
	variance: numeric('variance', { precision: 12, scale: 2 }).notNull(),
	checkedAt: timestamp('checked_at').notNull().defaultNow()
});

export const payrollRuns = pgTable(
	'payroll_runs',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		taxYear: text('tax_year').notNull(),
		period: text('period').notNull(),
		sourceFile: text('source_file').notNull(),
		status: text('status').notNull(),
		statusNote: text('status_note').notNull().default(''),
		payDate: date('pay_date').notNull(),
		rawExcelPayDate: date('raw_excel_pay_date'),
		staffCount: integer('staff_count').notNull().default(0),
		workedHours: numeric('worked_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		supervisorHours: numeric('supervisor_hours', { precision: 10, scale: 2 })
			.notNull()
			.default('0'),
		serverHours: numeric('server_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		cleanerHours: numeric('cleaner_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		holidayHours: numeric('holiday_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		holidayPay: numeric('holiday_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		grossPay: numeric('gross_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		employeeNi: numeric('employee_ni', { precision: 12, scale: 2 }).notNull().default('0'),
		incomeTax: numeric('income_tax', { precision: 12, scale: 2 }).notNull().default('0'),
		employeePension: numeric('employee_pension', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		netPay: numeric('net_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		employerNi: numeric('employer_ni', { precision: 12, scale: 2 }).notNull().default('0'),
		employerPension: numeric('employer_pension', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		hmrcLiability: numeric('hmrc_liability', { precision: 12, scale: 2 }).notNull().default('0'),
		totalEmployerCost: numeric('total_employer_cost', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		matchedBankPayDate: date('matched_bank_pay_date'),
		matchedBankAmount: numeric('matched_bank_amount', { precision: 12, scale: 2 })
	},
	(table) => [
		unique('payroll_runs_ty_period_file_uidx').on(table.taxYear, table.period, table.sourceFile),
		index('payroll_runs_pay_date_idx').on(table.payDate.desc())
	]
);

export const payrollStaffLines = pgTable(
	'payroll_staff_lines',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		payrollRunId: uuid('payroll_run_id')
			.notNull()
			.references(() => payrollRuns.id, { onDelete: 'cascade' }),
		employeeName: text('employee_name').notNull(),
		role: text('role').notNull(),
		workedHours: numeric('worked_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		supervisorHours: numeric('supervisor_hours', { precision: 10, scale: 2 })
			.notNull()
			.default('0'),
		serverHours: numeric('server_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		cleanerHours: numeric('cleaner_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		holidayHours: numeric('holiday_hours', { precision: 10, scale: 2 }).notNull().default('0'),
		holidayPay: numeric('holiday_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		rate: numeric('rate', { precision: 8, scale: 2 }).notNull().default('0'),
		grossPay: numeric('gross_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		employeeNi: numeric('employee_ni', { precision: 12, scale: 2 }).notNull().default('0'),
		incomeTax: numeric('income_tax', { precision: 12, scale: 2 }).notNull().default('0'),
		employeePension: numeric('employee_pension', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		netPay: numeric('net_pay', { precision: 12, scale: 2 }).notNull().default('0'),
		employerNi: numeric('employer_ni', { precision: 12, scale: 2 }).notNull().default('0'),
		employerPension: numeric('employer_pension', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		totalEmployerCost: numeric('total_employer_cost', { precision: 12, scale: 2 })
			.notNull()
			.default('0')
	},
	(table) => [
		unique('payroll_staff_run_emp_uidx').on(table.payrollRunId, table.employeeName),
		index('payroll_staff_emp_idx').on(table.employeeName)
	]
);

export const payrollHolidayBalances = pgTable(
	'payroll_holiday_balances',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		employeeName: text('employee_name').notNull(),
		taxYear: text('tax_year').notNull(),
		carryOverHrs: numeric('carry_over_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		ytdHrs: numeric('ytd_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		holAccruedHrs: numeric('hol_accrued_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		holTakenHrs: numeric('hol_taken_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		holBalanceHrs: numeric('hol_balance_hrs', { precision: 10, scale: 2 }).notNull().default('0'),
		latestRate: numeric('latest_rate', { precision: 8, scale: 2 }).notNull().default('0'),
		estLiability: numeric('est_liability', { precision: 12, scale: 2 }).notNull().default('0')
	},
	(table) => [unique('payroll_hol_emp_ty_uidx').on(table.employeeName, table.taxYear)]
);

export const menuItems = pgTable(
	'menu_items',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		category: text('category').notNull(),
		item: text('item').notNull(),
		variant: text('variant').notNull().default(''),
		primarySupplier: text('primary_supplier').notNull().default(''),
		dietaryNotes: text('dietary_notes').notNull().default(''),
		priceAuditNote: text('price_audit_note').notNull().default(''),
		menuPriceIncVat: numeric('menu_price_inc_vat', { precision: 8, scale: 2 }).notNull(),
		estIngredientCost: numeric('est_ingredient_cost', { precision: 8, scale: 2 }).notNull(),
		active: boolean('active').notNull().default(true),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [unique('menu_items_cat_item_var_uidx').on(table.category, table.item, table.variant)]
);

export const companyDebts = pgTable('company_debts', {
	id: uuid('id').defaultRandom().primaryKey(),
	creditor: text('creditor').notNull().unique(),
	category: text('category').notNull(),
	priority: text('priority').notNull(),
	status: text('status').notNull(),
	notes: text('notes').notNull().default(''),
	balance: numeric('balance', { precision: 12, scale: 2 }).notNull().default('0'),
	monthlyPayment: numeric('monthly_payment', { precision: 12, scale: 2 }).notNull().default('0'),
	apr: numeric('apr', { precision: 5, scale: 2 }).notNull().default('0'),
	includeInForecast: boolean('include_in_forecast').notNull().default(true),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const forecastMonths = pgTable('forecast_months', {
	month: text('month').primaryKey(),
	seasonalityIdx: numeric('seasonality_idx', { precision: 6, scale: 4 }).notNull(),
	openingBalance: numeric('opening_balance', { precision: 12, scale: 2 }).notNull(),
	projectedRevenue: numeric('projected_revenue', { precision: 12, scale: 2 }).notNull(),
	cogsAndPackaging: numeric('cogs_and_packaging', { precision: 12, scale: 2 }).notNull(),
	payroll: numeric('payroll', { precision: 12, scale: 2 }).notNull(),
	rent: numeric('rent', { precision: 12, scale: 2 }).notNull(),
	utilitiesAndWaste: numeric('utilities_and_waste', { precision: 12, scale: 2 }).notNull(),
	hmrcAndVat: numeric('hmrc_and_vat', { precision: 12, scale: 2 }).notNull(),
	feesAndOpEx: numeric('fees_and_op_ex', { precision: 12, scale: 2 }).notNull(),
	totalOutflows: numeric('total_outflows', { precision: 12, scale: 2 }).notNull(),
	operatingCashProfit: numeric('operating_cash_profit', { precision: 12, scale: 2 }).notNull(),
	directorTakeHome: numeric('director_take_home', { precision: 12, scale: 2 }).notNull(),
	netCashMovement: numeric('net_cash_movement', { precision: 12, scale: 2 }).notNull(),
	closingBalance: numeric('closing_balance', { precision: 12, scale: 2 }).notNull()
});

export const forecastScenarios = pgTable('forecast_scenarios', {
	id: uuid('id').defaultRandom().primaryKey(),
	name: text('name').notNull().unique(),
	modelType: text('model_type').notNull().default('forecast'),
	configJson: jsonb('config_json').$type<ForecastScenarioConfig>().notNull().default({}),
	overridesJson: jsonb('overrides_json').$type<Record<string, number>>().notNull().default({}),
	updatedByUserId: text('updated_by_user_id').references(() => user.id, { onDelete: 'set null' }),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

// ============================================================================
// 7. SaaS Configuration, Recurring Checks & Master Data Tables
// ============================================================================

export const organisationSettings = pgTable('organisation_settings', {
	id: text('id').primaryKey(),
	orgName: text('org_name').notNull().default('Spill The Beans'),
	tagline: text('tagline').notNull().default('Operations & Finance Hub'),
	currencyCode: text('currency_code').notNull().default('GBP'),
	currencySymbol: text('currency_symbol').notNull().default('£'),
	locale: text('locale').notNull().default('en-GB'),
	exportPrefix: text('export_prefix').notNull().default('OPS'),
	complianceFramework: text('compliance_framework')
		.notNull()
		.default('Food Standards Scotland · CookSafe'),
	handbookVersion: text('handbook_version').notNull().default('v3.0 (2026)'),
	declarationPoints: jsonb('declaration_points').$type<string[]>().notNull().default([]),
	certificationValidityDays: integer('certification_validity_days').notNull().default(365),
	defaultBankAccount: text('default_bank_account').notNull().default(''),
	defaultForecastLevers: jsonb('default_forecast_levers')
		.$type<Record<string, number | string | boolean>>()
		.notNull()
		.default({}),
	andonThresholds: jsonb('andon_thresholds')
		.$type<Partial<AndonThresholds>>()
		.notNull()
		.default({}),
	skillGradeConfig: jsonb('skill_grade_config')
		.$type<SkillGradeConfig>()
		.notNull()
		.default({}),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const checkTemplates = pgTable(
	'check_templates',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		category: text('category').notNull().default('Operations'),
		frequency: text('frequency').notNull().default('daily'),
		checkType: text('check_type').notNull().default('pass_fail'),
		unitLabel: text('unit_label').notNull().default(''),
		targetMin: numeric('target_min', { precision: 8, scale: 2 }),
		targetMax: numeric('target_max', { precision: 8, scale: 2 }),
		checklistItems: jsonb('checklist_items').$type<string[]>().notNull().default([]),
		requiresCorrectiveAction: boolean('requires_corrective_action').notNull().default(true),
		inspectionMode: text('inspection_mode').notNull().default('adaptive'),
		inspectionPoints: jsonb('inspection_points')
			.$type<InspectionPointDef[]>()
			.notNull()
			.default([]),
		quickNotes: jsonb('quick_notes').$type<string[]>().notNull().default([]),
		tutorialSteps: jsonb('tutorial_steps').$type<TutorialStepDef[]>().notNull().default([]),
		requirementLevel: dutyRequirementLevelEnum('requirement_level')
			.notNull()
			.default('operational'),
		authoredByUserId: text('authored_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		active: boolean('active').notNull().default(true),
		sortOrder: integer('sort_order').notNull().default(0),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('check_templates_branch_active_idx').on(table.branchId, table.active, table.sortOrder)
	]
);

export const shiftPatterns = pgTable(
	'shift_patterns',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
		code: text('code').notNull(),
		name: text('name').notNull(),
		startTime: text('start_time').notNull().default('07:00'),
		endTime: text('end_time').notNull().default('12:00'),
		daysOfWeek: jsonb('days_of_week')
			.$type<DayKey[]>()
			.notNull()
			.default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
		sortOrder: integer('sort_order').notNull().default(0),
		active: boolean('active').notNull().default(true),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('shift_patterns_branch_active_idx').on(table.branchId, table.active, table.sortOrder)
	]
);

export const taskAssignments = pgTable(
	'task_assignments',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		templateId: uuid('template_id')
			.notNull()
			.references(() => checkTemplates.id, { onDelete: 'cascade' }),
		targetType: text('target_type').notNull().default('shift_pattern'),
		shiftPatternId: uuid('shift_pattern_id').references(() => shiftPatterns.id, {
			onDelete: 'set null'
		}),
		roleLabel: text('role_label').notNull().default(''),
		assignedUserId: text('assigned_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		daysOfWeek: jsonb('days_of_week').$type<DayKey[]>().notNull().default([]),
		active: boolean('active').notNull().default(true),
		createdByUserId: text('created_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('task_assignments_branch_active_idx').on(table.branchId, table.active),
		index('task_assignments_template_idx').on(table.templateId)
	]
);

export const staffTaskSkills = pgTable(
	'staff_task_skills',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		templateId: uuid('template_id')
			.notNull()
			.references(() => checkTemplates.id, { onDelete: 'cascade' }),
		grade: integer('grade').notNull().default(0),
		consecutiveClean: integer('consecutive_clean').notNull().default(0),
		turnsSinceInspection: integer('turns_since_inspection').notNull().default(0),
		totalCompletions: integer('total_completions').notNull().default(0),
		totalInspections: integer('total_inspections').notNull().default(0),
		lastCompletedAt: timestamp('last_completed_at'),
		lastInspectedAt: timestamp('last_inspected_at'),
		lastTutorialSeenAt: timestamp('last_tutorial_seen_at'),
		lastInspectionTutorialSeenAt: timestamp('last_inspection_tutorial_seen_at'),
		manualOverrideByUserId: text('manual_override_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		manualOverrideNote: text('manual_override_note').notNull().default(''),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		unique('staff_task_skills_user_template_uidx').on(table.userId, table.templateId),
		index('staff_task_skills_template_grade_idx').on(table.templateId, table.grade)
	]
);

export const checkCompletions = pgTable(
	'check_completions',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		templateId: uuid('template_id')
			.notNull()
			.references(() => checkTemplates.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		checkDate: date('check_date').notNull(),
		shiftSlot: text('shift_slot').notNull().default('ANY'),
		shiftPatternId: uuid('shift_pattern_id').references(() => shiftPatterns.id, {
			onDelete: 'set null'
		}),
		assignmentId: uuid('assignment_id').references(() => taskAssignments.id, {
			onDelete: 'set null'
		}),
		assignedUserId: text('assigned_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		status: text('status').notNull(),
		workflowStatus: text('workflow_status').notNull().default('completed'),
		inspectionRequired: boolean('inspection_required').notNull().default(false),
		inspectionReason: text('inspection_reason').notNull().default('none'),
		criteriaSnapshot: jsonb('criteria_snapshot')
			.$type<InspectionPointDef[]>()
			.notNull()
			.default([]),
		reworkCount: integer('rework_count').notNull().default(0),
		numericValue: numeric('numeric_value', { precision: 8, scale: 2 }),
		checklistResults: jsonb('checklist_results')
			.$type<Record<string, boolean>>()
			.notNull()
			.default({}),
		notes: text('notes').notNull().default(''),
		correctiveAction: text('corrective_action').notNull().default(''),
		completedByUserId: text('completed_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		completedByName: text('completed_by_name').notNull(),
		completedAt: timestamp('completed_at').notNull().defaultNow(),
		verifiedByUserId: text('verified_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		verifiedByName: text('verified_by_name'),
		verifiedAt: timestamp('verified_at')
	},
	(table) => [
		index('check_completions_branch_date_idx').on(table.branchId, table.checkDate.desc()),
		index('check_completions_template_date_idx').on(table.templateId, table.checkDate.desc())
	]
);

export const taskInspections = pgTable(
	'task_inspections',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		completionId: uuid('completion_id')
			.notNull()
			.references(() => checkCompletions.id, { onDelete: 'cascade' }),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		templateId: uuid('template_id')
			.notNull()
			.references(() => checkTemplates.id, { onDelete: 'cascade' }),
		inspectorUserId: text('inspector_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		inspectorName: text('inspector_name').notNull(),
		verdict: text('verdict').notNull(),
		pointResults: jsonb('point_results')
			.$type<Record<string, boolean>>()
			.notNull()
			.default({}),
		selectedPresets: jsonb('selected_presets').$type<string[]>().notNull().default([]),
		notes: text('notes').notNull().default(''),
		isSelfInspection: boolean('is_self_inspection').notNull().default(false),
		gradeBefore: integer('grade_before').notNull().default(0),
		gradeAfter: integer('grade_after').notNull().default(0),
		inspectedAt: timestamp('inspected_at').notNull().defaultNow()
	},
	(table) => [
		index('task_inspections_completion_idx').on(table.completionId, table.inspectedAt.desc()),
		index('task_inspections_branch_idx').on(table.branchId, table.inspectedAt.desc())
	]
);

export const taskIssues = pgTable(
	'task_issues',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		templateId: uuid('template_id').references(() => checkTemplates.id, {
			onDelete: 'set null'
		}),
		completionId: uuid('completion_id').references(() => checkCompletions.id, {
			onDelete: 'set null'
		}),
		title: text('title').notNull(),
		severity: text('severity').notNull().default('caution'),
		status: text('status').notNull().default('open'),
		summary: text('summary').notNull().default(''),
		reportedByUserId: text('reported_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		reportedByName: text('reported_by_name').notNull(),
		reportedAt: timestamp('reported_at').notNull().defaultNow(),
		resolvedByUserId: text('resolved_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		resolvedByName: text('resolved_by_name'),
		resolutionNote: text('resolution_note').notNull().default(''),
		resolvedAt: timestamp('resolved_at')
	},
	(table) => [
		index('task_issues_branch_status_idx').on(table.branchId, table.status, table.reportedAt.desc()),
		index('task_issues_status_reported_idx').on(table.status, table.reportedAt.desc())
	]
);

export const orgSuppliers = pgTable('org_suppliers', {
	id: uuid('id').defaultRandom().primaryKey(),
	name: text('name').notNull().unique(),
	supplierGroup: supplierGroupEnum('supplier_group').notNull().default('food'),
	orderingChannel: text('ordering_channel').notNull().default('whatsapp'),
	orderContactName: text('order_contact_name').notNull().default(''),
	orderPhone: text('order_phone').notNull().default(''),
	orderEmail: text('order_email').notNull().default(''),
	portalUrl: text('portal_url').notNull().default(''),
	accountRefs: jsonb('account_refs').$type<Record<string, string>>().notNull().default({}),
	deliveryDays: jsonb('delivery_days').$type<DayKey[]>().notNull().default([]),
	cutoffTime: text('cutoff_time').notNull().default(''),
	leadTimeDays: integer('lead_time_days').notNull().default(1),
	minOrderValueGbp: numeric('min_order_value_gbp', { precision: 10, scale: 2 })
		.notNull()
		.default('0'),
	paymentTermsDays: integer('payment_terms_days').notNull().default(30),
	notes: text('notes').notNull().default(''),
	active: boolean('active').notNull().default(true),
	sortOrder: integer('sort_order').notNull().default(0),
	createdAt: timestamp('created_at').notNull().defaultNow()
});

export const bankClassificationRules = pgTable('bank_classification_rules', {
	id: uuid('id').defaultRandom().primaryKey(),
	matchPattern: text('match_pattern').notNull(),
	direction: text('direction').notNull().default('outflow'),
	flowType: text('flow_type').notNull(),
	category: text('category').notNull(),
	subcat: text('subcat').notNull().default(''),
	supplier: text('supplier').notNull().default(''),
	costBehavior: text('cost_behavior').notNull().default('Variable'),
	priority: integer('priority').notNull().default(100),
	active: boolean('active').notNull().default(true)
});

export const andonResolutions = pgTable(
	'andon_resolutions',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		signalId: text('signal_id').notNull(),
		branchId: text('branch_id').notNull(),
		periodKey: text('period_key').notNull(),
		status: text('status').notNull().default('acknowledged'),
		severityAtLog: text('severity_at_log').notNull(),
		actionTaken: text('action_taken').notNull(),
		ownerName: text('owner_name').notNull().default(''),
		snoozeUntil: timestamp('snooze_until'),
		loggedByUserId: text('logged_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		loggedByName: text('logged_by_name').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		unique('andon_resolutions_signal_branch_period_uidx').on(
			table.signalId,
			table.branchId,
			table.periodKey
		),
		index('andon_resolutions_branch_status_idx').on(table.branchId, table.status)
	]
);

// ============================================================================
// 8. Inferred Row Types
// ============================================================================

export type UserRow = typeof user.$inferSelect;
export type SessionRow = typeof session.$inferSelect;
export type BranchRow = typeof branches.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type ColdUnitRow = typeof coldUnits.$inferSelect;
export type TempReadingRow = typeof tempReadings.$inferSelect;
export type CorrectiveActionRow = typeof correctiveActions.$inferSelect;
export type WeeklyTempVerificationRow = typeof weeklyTempVerifications.$inferSelect;
export type ManualSectionRow = typeof manualSections.$inferSelect;
export type ManualChapterRow = typeof manualChapters.$inferSelect;
export type ManualQuizQuestionRow = typeof manualQuizQuestions.$inferSelect;
export type QuizAttemptRow = typeof quizAttempts.$inferSelect;
export type StaffSignoffRow = typeof staffSignoffs.$inferSelect;
export type WdbWeekRow = typeof wdbWeeks.$inferSelect;
export type WdbPettyCashRow = typeof wdbPettyCash.$inferSelect;
export type WdbWastageRow = typeof wdbWastage.$inferSelect;
export type WdbRefundRow = typeof wdbRefunds.$inferSelect;
export type WdbGoodsReceivedRow = typeof wdbGoodsReceived.$inferSelect;
export type RotaEntryRow = typeof rotaEntries.$inferSelect;
export type BankStatementRow = typeof bankStatements.$inferSelect;
export type ExcludedFileRow = typeof excludedFiles.$inferSelect;
export type BankTransactionRow = typeof bankTransactions.$inferSelect;
export type ChartOfAccountRow = typeof chartOfAccounts.$inferSelect;
export type JournalEntryRow = typeof journalEntries.$inferSelect;
export type JournalLineRow = typeof journalLines.$inferSelect;
export type VerificationCheckRow = typeof verificationChecks.$inferSelect;
export type PayrollRunRow = typeof payrollRuns.$inferSelect;
export type PayrollStaffLineRow = typeof payrollStaffLines.$inferSelect;
export type PayrollHolidayBalanceRow = typeof payrollHolidayBalances.$inferSelect;
export type MenuItemRow = typeof menuItems.$inferSelect;
export type CompanyDebtRow = typeof companyDebts.$inferSelect;
export type ForecastMonthRow = typeof forecastMonths.$inferSelect;
export type ForecastScenarioRow = typeof forecastScenarios.$inferSelect;
export type OrganisationSettingsRow = typeof organisationSettings.$inferSelect;
export type CheckTemplateRow = typeof checkTemplates.$inferSelect;
export type ShiftPatternRow = typeof shiftPatterns.$inferSelect;
export type TaskAssignmentRow = typeof taskAssignments.$inferSelect;
export type StaffTaskSkillRow = typeof staffTaskSkills.$inferSelect;
export type CheckCompletionRow = typeof checkCompletions.$inferSelect;
export type TaskInspectionRow = typeof taskInspections.$inferSelect;
export type TaskIssueRow = typeof taskIssues.$inferSelect;
export type OrgSupplierRow = typeof orgSuppliers.$inferSelect;
export type BankClassificationRuleRow = typeof bankClassificationRules.$inferSelect;
export const staffDocuments = pgTable(
	'staff_documents',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		documentType: text('document_type').notNull().default('contract'),
		title: text('title').notNull(),
		fileName: text('file_name').notNull(),
		mimeType: text('mime_type').notNull(),
		fileSizeBytes: integer('file_size_bytes').notNull(),
		fileDataBase64: text('file_data_base64').notNull(),
		sha256: text('sha256').notNull(),
		version: integer('version').notNull().default(1),
		effectiveDate: date('effective_date'),
		expiresAt: date('expires_at'),
		extractionStatus: text('extraction_status').notNull().default('pending'),
		extractionAttempts: integer('extraction_attempts').notNull().default(0),
		maxAttempts: integer('max_attempts').notNull().default(6),
		nextRetryAt: timestamp('next_retry_at').defaultNow(),
		lastAttemptedAt: timestamp('last_attempted_at'),
		extractedAt: timestamp('extracted_at'),
		extractedModel: text('extracted_model'),
		extractionError: text('extraction_error'),
		extractedTerms: jsonb('extracted_terms').$type<ExtractedContractTerms | null>(),
		termsAppliedAt: timestamp('terms_applied_at'),
		uploadedByUserId: text('uploaded_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		uploadedByName: text('uploaded_by_name').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('staff_documents_user_idx').on(table.userId, table.createdAt),
		index('staff_documents_queue_idx').on(table.extractionStatus, table.nextRetryAt)
	]
);

export type AndonResolutionRow = typeof andonResolutions.$inferSelect;
export type StaffDocumentRow = typeof staffDocuments.$inferSelect;

// ============================================================================
// 9. Phase 1 Generic Domain Tables (Earned Autonomy, Inventory, Commitments, Market Intel)
// ============================================================================

export const dutyFeedback = pgTable(
	'duty_feedback',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		templateId: uuid('template_id')
			.notNull()
			.references(() => checkTemplates.id, { onDelete: 'cascade' }),
		authorUserId: text('author_user_id').references(() => user.id, { onDelete: 'set null' }),
		authorName: text('author_name').notNull(),
		feedbackType: text('feedback_type').notNull().default('suggestion'),
		message: text('message').notNull(),
		status: text('status').notNull().default('open'),
		resolvedByUserId: text('resolved_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		resolutionNote: text('resolution_note').notNull().default(''),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		resolvedAt: timestamp('resolved_at')
	},
	(table) => [
		index('duty_feedback_branch_status_idx').on(table.branchId, table.status, table.createdAt.desc()),
		index('duty_feedback_template_idx').on(table.templateId)
	]
);

export const inventoryItems = pgTable(
	'inventory_items',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		supplierId: uuid('supplier_id').references(() => orgSuppliers.id, { onDelete: 'set null' }),
		sku: text('sku').notNull().default(''),
		name: text('name').notNull(),
		category: text('category').notNull().default('General'),
		unitOfMeasure: text('unit_of_measure').notNull().default('unit'),
		currentQty: numeric('current_qty', { precision: 10, scale: 2 }).notNull().default('0'),
		parLevel: numeric('par_level', { precision: 10, scale: 2 }).notNull().default('0'),
		reorderPoint: numeric('reorder_point', { precision: 10, scale: 2 }).notNull().default('0'),
		unitCostGbp: numeric('unit_cost_gbp', { precision: 10, scale: 2 }),
		lastCountedAt: timestamp('last_counted_at'),
		active: boolean('active').notNull().default(true),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		unique('inventory_items_branch_name_uidx').on(table.branchId, table.name),
		index('inventory_items_branch_active_idx').on(table.branchId, table.active),
		index('inventory_items_supplier_idx').on(table.supplierId)
	]
);

export const businessCommitments = pgTable(
	'business_commitments',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
		category: commitmentCategoryEnum('category').notNull().default('other'),
		title: text('title').notNull(),
		counterparty: text('counterparty').notNull(),
		monthlyCostGbp: numeric('monthly_cost_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		startDate: date('start_date'),
		renewalDate: date('renewal_date'),
		breakClauseDate: date('break_clause_date'),
		noticeDays: integer('notice_days').notNull().default(30),
		autoRenews: boolean('auto_renews').notNull().default(false),
		notes: text('notes').notNull().default(''),
		active: boolean('active').notNull().default(true),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('business_commitments_branch_active_idx').on(table.branchId, table.active),
		index('business_commitments_renewal_idx').on(table.renewalDate)
	]
);

export const priceObservations = pgTable(
	'price_observations',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		source: priceObservationSourceEnum('source').notNull(),
		inventoryItemId: uuid('inventory_item_id').references(() => inventoryItems.id, {
			onDelete: 'set null'
		}),
		menuItemId: uuid('menu_item_id').references(() => menuItems.id, { onDelete: 'set null' }),
		supplierId: uuid('supplier_id').references(() => orgSuppliers.id, { onDelete: 'set null' }),
		entityName: text('entity_name').notNull(),
		itemLabel: text('item_label').notNull(),
		observedPriceGbp: numeric('observed_price_gbp', { precision: 10, scale: 2 }).notNull(),
		unitLabel: text('unit_label').notNull().default('unit'),
		sourceUrl: text('source_url').notNull().default(''),
		observedAt: timestamp('observed_at').notNull().defaultNow()
	},
	(table) => [
		index('price_observations_source_date_idx').on(table.source, table.observedAt.desc()),
		index('price_observations_item_idx').on(table.inventoryItemId, table.observedAt.desc())
	]
);

export const tillDevices = pgTable(
	'till_devices',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		tokenPrefix: text('token_prefix').notNull(),
		tokenHash: text('token_hash').notNull().unique(),
		hostname: text('hostname').notNull().default(''),
		macAddress: text('mac_address').notNull().default(''),
		active: boolean('active').notNull().default(true),
		lastSeenAt: timestamp('last_seen_at'),
		lastSyncStatus: text('last_sync_status').notNull().default('never'),
		lastSyncMessage: text('last_sync_message').notNull().default(''),
		createdByUserId: text('created_by_user_id').references(() => user.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('till_devices_branch_active_idx').on(table.branchId, table.active),
		index('till_devices_token_hash_idx').on(table.tokenHash)
	]
);

export type DutyFeedbackRow = typeof dutyFeedback.$inferSelect;
export type InventoryItemRow = typeof inventoryItems.$inferSelect;
export type BusinessCommitmentRow = typeof businessCommitments.$inferSelect;
export type PriceObservationRow = typeof priceObservations.$inferSelect;
export type TillDeviceRow = typeof tillDevices.$inferSelect;

// ============================================================================
// 10. Procure-to-Pay: Deliveries, Line-Item Invoices, Catalogue & Smart Orders
// ============================================================================

export const supplierAliases = pgTable(
	'supplier_aliases',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		supplierId: uuid('supplier_id')
			.notNull()
			.references(() => orgSuppliers.id, { onDelete: 'cascade' }),
		aliasName: text('alias_name').notNull(),
		normalizedAlias: text('normalized_alias').notNull().unique(),
		source: text('source').notNull().default('manual'),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => [index('supplier_aliases_supplier_idx').on(table.supplierId)]
);

export const supplierProducts = pgTable(
	'supplier_products',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		supplierId: uuid('supplier_id')
			.notNull()
			.references(() => orgSuppliers.id, { onDelete: 'cascade' }),
		inventoryItemId: uuid('inventory_item_id').references(() => inventoryItems.id, {
			onDelete: 'set null'
		}),
		supplierSku: text('supplier_sku').notNull().default(''),
		productName: text('product_name').notNull(),
		packDescription: text('pack_description').notNull().default(''),
		packUnits: numeric('pack_units', { precision: 10, scale: 3 }).notNull().default('1'),
		baseUnit: text('base_unit').notNull().default('unit'),
		lastUnitPriceGbp: numeric('last_unit_price_gbp', { precision: 10, scale: 4 }),
		lastBaseUnitPriceGbp: numeric('last_base_unit_price_gbp', { precision: 10, scale: 4 }),
		vatRatePct: numeric('vat_rate_pct', { precision: 5, scale: 2 }).notNull().default('0'),
		active: boolean('active').notNull().default(true),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('supplier_products_supplier_idx').on(table.supplierId, table.active),
		index('supplier_products_inventory_idx').on(table.inventoryItemId)
	]
);

export const supplierSkuAliases = pgTable(
	'supplier_sku_aliases',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		supplierId: uuid('supplier_id')
			.notNull()
			.references(() => orgSuppliers.id, { onDelete: 'cascade' }),
		supplierProductId: uuid('supplier_product_id')
			.notNull()
			.references(() => supplierProducts.id, { onDelete: 'cascade' }),
		rawDescription: text('raw_description').notNull(),
		normalizedKey: text('normalized_key').notNull(),
		confirmedCount: integer('confirmed_count').notNull().default(1),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => [
		unique('supplier_sku_aliases_sup_key_uidx').on(table.supplierId, table.normalizedKey),
		index('supplier_sku_aliases_product_idx').on(table.supplierProductId)
	]
);

export const purchaseOrders = pgTable(
	'purchase_orders',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		poNumber: text('po_number').notNull().unique(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		supplierId: uuid('supplier_id')
			.notNull()
			.references(() => orgSuppliers.id, { onDelete: 'restrict' }),
		status: text('status').notNull().default('draft'),
		dispatchChannel: text('dispatch_channel').notNull().default('whatsapp'),
		expectedDeliveryDate: date('expected_delivery_date'),
		estimatedNetGbp: numeric('estimated_net_gbp', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		estimatedVatGbp: numeric('estimated_vat_gbp', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		estimatedGrossGbp: numeric('estimated_gross_gbp', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		notes: text('notes').notNull().default(''),
		sentAt: timestamp('sent_at'),
		createdByUserId: text('created_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		createdByName: text('created_by_name').notNull().default(''),
		approvedByUserId: text('approved_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		approvedByName: text('approved_by_name'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('purchase_orders_branch_status_idx').on(table.branchId, table.status, table.createdAt.desc()),
		index('purchase_orders_supplier_idx').on(table.supplierId, table.createdAt.desc())
	]
);

export const purchaseOrderLines = pgTable(
	'purchase_order_lines',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		purchaseOrderId: uuid('purchase_order_id')
			.notNull()
			.references(() => purchaseOrders.id, { onDelete: 'cascade' }),
		inventoryItemId: uuid('inventory_item_id').references(() => inventoryItems.id, {
			onDelete: 'set null'
		}),
		supplierProductId: uuid('supplier_product_id').references(() => supplierProducts.id, {
			onDelete: 'set null'
		}),
		supplierSku: text('supplier_sku').notNull().default(''),
		itemName: text('item_name').notNull(),
		packDescription: text('pack_description').notNull().default(''),
		orderedQty: numeric('ordered_qty', { precision: 10, scale: 2 }).notNull().default('0'),
		receivedQty: numeric('received_qty', { precision: 10, scale: 2 }).notNull().default('0'),
		unitPriceGbp: numeric('unit_price_gbp', { precision: 10, scale: 4 }).notNull().default('0'),
		vatRatePct: numeric('vat_rate_pct', { precision: 5, scale: 2 }).notNull().default('0'),
		lineTotalGbp: numeric('line_total_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		suggestedQty: numeric('suggested_qty', { precision: 10, scale: 2 }),
		spotCountQty: numeric('spot_count_qty', { precision: 10, scale: 2 }),
		estimationBasis: text('estimation_basis').notNull().default('velocity')
	},
	(table) => [index('purchase_order_lines_po_idx').on(table.purchaseOrderId)]
);

export const supplierInvoices = pgTable(
	'supplier_invoices',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		supplierId: uuid('supplier_id').references(() => orgSuppliers.id, { onDelete: 'set null' }),
		supplierNameRaw: text('supplier_name_raw').notNull(),
		purchaseOrderId: uuid('purchase_order_id').references(() => purchaseOrders.id, {
			onDelete: 'set null'
		}),
		invoiceNumber: text('invoice_number').notNull().default(''),
		invoiceDate: date('invoice_date'),
		dueDate: date('due_date'),
		deliveryDate: date('delivery_date'),
		isCreditNote: boolean('is_credit_note').notNull().default(false),
		source: text('source').notNull().default('camera'),
		status: text('status').notNull().default('needs_review'),
		netTotalGbp: numeric('net_total_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		vatTotalGbp: numeric('vat_total_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		grossTotalGbp: numeric('gross_total_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		dextNetGbp: numeric('dext_net_gbp', { precision: 12, scale: 2 }),
		dextGrossGbp: numeric('dext_gross_gbp', { precision: 12, scale: 2 }),
		dextDocumentId: text('dext_document_id'),
		storageProvider: text('storage_provider').notNull().default('none'),
		storagePath: text('storage_path'),
		fileName: text('file_name'),
		mimeType: text('mime_type'),
		fileSizeBytes: integer('file_size_bytes'),
		fileDataBase64: text('file_data_base64'),
		sha256: text('sha256'),
		cooksafeTempC: numeric('cooksafe_temp_c', { precision: 5, scale: 1 }),
		cooksafeStatus: text('cooksafe_status').notNull().default('na'),
		cooksafeNotes: text('cooksafe_notes').notNull().default(''),
		hasDiscrepancy: boolean('has_discrepancy').notNull().default(false),
		creditNoteNeededGbp: numeric('credit_note_needed_gbp', { precision: 12, scale: 2 })
			.notNull()
			.default('0'),
		creditNoteNotes: text('credit_note_notes').notNull().default(''),
		postedToWdbAt: timestamp('posted_to_wdb_at'),
		matchedBankTxnId: uuid('matched_bank_txn_id').references(() => bankTransactions.id, {
			onDelete: 'set null'
		}),
		paymentStatus: text('payment_status').notNull().default('unpaid'),
		extractionNotes: jsonb('extraction_notes').$type<string[]>().notNull().default([]),
		uploadedByUserId: text('uploaded_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		uploadedByName: text('uploaded_by_name').notNull().default(''),
		verifiedByUserId: text('verified_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		verifiedByName: text('verified_by_name'),
		verifiedAt: timestamp('verified_at'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		index('supplier_invoices_branch_date_idx').on(table.branchId, table.invoiceDate.desc()),
		index('supplier_invoices_supplier_idx').on(table.supplierId, table.invoiceDate.desc()),
		index('supplier_invoices_status_idx').on(table.status, table.createdAt.desc()),
		index('supplier_invoices_sha256_idx').on(table.sha256)
	]
);

export const supplierInvoiceLines = pgTable(
	'supplier_invoice_lines',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		invoiceId: uuid('invoice_id')
			.notNull()
			.references(() => supplierInvoices.id, { onDelete: 'cascade' }),
		lineNumber: integer('line_number').notNull().default(1),
		supplierSku: text('supplier_sku').notNull().default(''),
		rawDescription: text('raw_description').notNull(),
		inventoryItemId: uuid('inventory_item_id').references(() => inventoryItems.id, {
			onDelete: 'set null'
		}),
		supplierProductId: uuid('supplier_product_id').references(() => supplierProducts.id, {
			onDelete: 'set null'
		}),
		quantity: numeric('quantity', { precision: 10, scale: 3 }).notNull().default('1'),
		packDescription: text('pack_description').notNull().default(''),
		packUnits: numeric('pack_units', { precision: 10, scale: 3 }).notNull().default('1'),
		baseUnit: text('base_unit').notNull().default('unit'),
		unitPriceGbp: numeric('unit_price_gbp', { precision: 10, scale: 4 }).notNull().default('0'),
		baseUnitPriceGbp: numeric('base_unit_price_gbp', { precision: 10, scale: 4 })
			.notNull()
			.default('0'),
		vatRatePct: numeric('vat_rate_pct', { precision: 5, scale: 2 }).notNull().default('0'),
		lineTotalGbp: numeric('line_total_gbp', { precision: 12, scale: 2 }).notNull().default('0'),
		shortDeliveredQty: numeric('short_delivered_qty', { precision: 10, scale: 3 })
			.notNull()
			.default('0'),
		damagedQty: numeric('damaged_qty', { precision: 10, scale: 3 }).notNull().default('0'),
		priceDeltaPct: numeric('price_delta_pct', { precision: 7, scale: 2 }),
		verified: boolean('verified').notNull().default(false),
		notes: text('notes').notNull().default('')
	},
	(table) => [
		index('supplier_invoice_lines_invoice_idx').on(table.invoiceId, table.lineNumber),
		index('supplier_invoice_lines_inventory_idx').on(table.inventoryItemId)
	]
);

export const stockMovements = pgTable(
	'stock_movements',
	{
		id: uuid('id').defaultRandom().primaryKey(),
		branchId: text('branch_id')
			.notNull()
			.references(() => branches.id, { onDelete: 'cascade' }),
		inventoryItemId: uuid('inventory_item_id')
			.notNull()
			.references(() => inventoryItems.id, { onDelete: 'cascade' }),
		movementType: text('movement_type').notNull(),
		quantityDelta: numeric('quantity_delta', { precision: 10, scale: 3 }).notNull(),
		resultingQty: numeric('resulting_qty', { precision: 10, scale: 3 }),
		unitCostGbp: numeric('unit_cost_gbp', { precision: 10, scale: 4 }),
		referenceType: text('reference_type'),
		referenceId: text('reference_id'),
		notes: text('notes').notNull().default(''),
		occurredAt: timestamp('occurred_at').notNull().defaultNow(),
		loggedByUserId: text('logged_by_user_id').references(() => user.id, {
			onDelete: 'set null'
		}),
		loggedByName: text('logged_by_name').notNull().default('')
	},
	(table) => [
		index('stock_movements_branch_item_idx').on(
			table.branchId,
			table.inventoryItemId,
			table.occurredAt.desc()
		)
	]
);

export type SupplierAliasRow = typeof supplierAliases.$inferSelect;
export type SupplierProductRow = typeof supplierProducts.$inferSelect;
export type SupplierSkuAliasRow = typeof supplierSkuAliases.$inferSelect;
export type PurchaseOrderRow = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderLineRow = typeof purchaseOrderLines.$inferSelect;
export type SupplierInvoiceRow = typeof supplierInvoices.$inferSelect;
export type SupplierInvoiceLineRow = typeof supplierInvoiceLines.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
