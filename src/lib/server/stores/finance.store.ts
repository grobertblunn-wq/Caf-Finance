import { error } from '@sveltejs/kit';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import {
	fromPence,
	parseNumeric,
	round2,
	toNumericString,
	validateBalancedJournalLines
} from '#lib/domain/calculations';
import type { BranchId } from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type BankStatementRow,
	type BankTransactionRow,
	type ChartOfAccountRow,
	type CompanyDebtRow,
	type ExcludedFileRow,
	type ForecastMonthRow,
	type ForecastScenarioRow,
	type JournalEntryRow,
	type JournalLineRow,
	type MenuItemRow,
	type PayrollHolidayBalanceRow,
	type PayrollRunRow,
	type PayrollStaffLineRow,
	type VerificationCheckRow,
	type WdbGoodsReceivedRow,
	type WdbPettyCashRow,
	type WdbWeekRow
} from '#lib/server/db';
import { writeAuditLog } from './audit';
import type {
	CompanyDebtUpsertInput,
	ForecastScenarioSaveInput,
	LedgerQueryFilters,
	MenuItemUpsertInput,
	PostManualJournalInput,
	StoreActor
} from './types';

// ============================================================================
// 1. P&L Overview (Tab 1)
// ============================================================================

export interface PnlOverviewData {
	transactions: BankTransactionRow[];
	statements: BankStatementRow[];
	closingBalance: number;
	partialMonths: string[];
}

export async function getPnlOverview(actor: StoreActor): Promise<PnlOverviewData> {
	assertStoreAccess(actor, { resource: 'finance', action: 'pnl' });

	const [transactions, statements] = await Promise.all([
		db
			.select()
			.from(schema.bankTransactions)
			.orderBy(asc(schema.bankTransactions.txnDate), asc(schema.bankTransactions.externalTxnId)),
		db.select().from(schema.bankStatements).orderBy(asc(schema.bankStatements.periodStart))
	]);

	const closingBalance =
		statements.length > 0
			? parseNumeric(statements[statements.length - 1].newBalance)
			: transactions.length > 0
				? parseNumeric(transactions[transactions.length - 1].balance)
				: 0;

	return {
		transactions,
		statements,
		closingBalance,
		partialMonths: ['2025-10', '2026-11']
	};
}

// ============================================================================
// 2. Historical WDB Analytics (Tab 2 — branch-scoped!)
// ============================================================================

export interface HistoricalWdbAnalyticsData {
	weeks: WdbWeekRow[];
	goodsReceived: WdbGoodsReceivedRow[];
	pettyCash: WdbPettyCashRow[];
}

export async function getHistoricalWdbAnalytics(
	actor: StoreActor,
	branchFilter?: BranchId
): Promise<HistoricalWdbAnalyticsData> {
	assertStoreAccess(actor, {
		resource: 'finance',
		action: 'wdbAnalytics',
		...(branchFilter ? { branchId: branchFilter } : {})
	});

	const scopedBranch = branchFilter ?? (actor.branchAccess === 'all' ? null : actor.branchAccess);

	const [weeks, goodsReceived, pettyCash] = await Promise.all([
		db
			.select()
			.from(schema.wdbWeeks)
			.where(scopedBranch ? eq(schema.wdbWeeks.branchId, scopedBranch) : undefined)
			.orderBy(asc(schema.wdbWeeks.weekEnding)),
		db
			.select()
			.from(schema.wdbGoodsReceived)
			.where(scopedBranch ? eq(schema.wdbGoodsReceived.branchId, scopedBranch) : undefined)
			.orderBy(desc(schema.wdbGoodsReceived.weekEnding)),
		db
			.select()
			.from(schema.wdbPettyCash)
			.where(scopedBranch ? eq(schema.wdbPettyCash.branchId, scopedBranch) : undefined)
			.orderBy(desc(schema.wdbPettyCash.weekEnding))
	]);

	return { weeks, goodsReceived, pettyCash };
}

// ============================================================================
// 3. Menu & Margin Engine (Tab 3)
// ============================================================================

export async function listMenuItems(actor: StoreActor): Promise<MenuItemRow[]> {
	assertStoreAccess(actor, { resource: 'finance', action: 'menu' });
	return db
		.select()
		.from(schema.menuItems)
		.orderBy(asc(schema.menuItems.category), asc(schema.menuItems.item));
}

export async function upsertMenuItem(
	actor: StoreActor,
	input: MenuItemUpsertInput
): Promise<MenuItemRow> {
	assertStoreAccess(actor, { resource: 'finance', action: 'menu' });
	if (input.menuPriceIncVat < 0 || input.estIngredientCost < 0) {
		error(400, 'Menu price and ingredient cost must be non-negative');
	}

	const payload = {
		category: input.category.trim(),
		item: input.item.trim(),
		variant: (input.variant ?? '').trim(),
		primarySupplier: (input.primarySupplier ?? '').trim(),
		dietaryNotes: (input.dietaryNotes ?? '').trim(),
		priceAuditNote: (input.priceAuditNote ?? '').trim(),
		menuPriceIncVat: toNumericString(input.menuPriceIncVat),
		estIngredientCost: toNumericString(input.estIngredientCost),
		active: input.active ?? true,
		updatedAt: new Date()
	};

	const [saved] = input.id
		? await db
				.update(schema.menuItems)
				.set(payload)
				.where(eq(schema.menuItems.id, input.id))
				.returning()
		: await db
				.insert(schema.menuItems)
				.values(payload)
				.onConflictDoUpdate({
					target: [schema.menuItems.category, schema.menuItems.item, schema.menuItems.variant],
					set: payload
				})
				.returning();

	await writeAuditLog({
		actor,
		eventType: 'menu_item_updated',
		severity: 'info',
		branch: 'all',
		targetName: `${saved.item}${saved.variant ? ` (${saved.variant})` : ''}`,
		detail: `Updated menu costing for ${saved.item}: £${saved.menuPriceIncVat} inc VAT / £${saved.estIngredientCost} cost`
	});

	return saved;
}

export async function deleteMenuItem(actor: StoreActor, itemId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'finance', action: 'menu' });
	await db.delete(schema.menuItems).where(eq(schema.menuItems.id, itemId));
}

// ============================================================================
// 4 & 5. Forecast & Hypothetical Scenarios (Tabs 4 & 5)
// ============================================================================

export interface ForecastData {
	months: ForecastMonthRow[];
	scenarios: ForecastScenarioRow[];
	debts: CompanyDebtRow[];
}

export async function getForecastData(
	actor: StoreActor,
	modelType: 'forecast' | 'hypothetical' = 'forecast'
): Promise<ForecastData> {
	assertStoreAccess(actor, { resource: 'finance', action: modelType });

	const [months, scenarios, debts] = await Promise.all([
		db.select().from(schema.forecastMonths).orderBy(asc(schema.forecastMonths.month)),
		db
			.select()
			.from(schema.forecastScenarios)
			.where(eq(schema.forecastScenarios.modelType, modelType))
			.orderBy(asc(schema.forecastScenarios.name)),
		db.select().from(schema.companyDebts).orderBy(asc(schema.companyDebts.creditor))
	]);

	return { months, scenarios, debts };
}

export async function saveForecastScenario(
	actor: StoreActor,
	input: ForecastScenarioSaveInput
): Promise<ForecastScenarioRow> {
	assertStoreAccess(actor, { resource: 'finance', action: input.modelType });

	const name = input.name.trim();
	if (!name) error(400, 'Scenario name is required');

	const [saved] = await db
		.insert(schema.forecastScenarios)
		.values({
			name,
			modelType: input.modelType,
			configJson: input.configJson,
			overridesJson: input.overridesJson,
			updatedByUserId: actor.id,
			updatedAt: new Date()
		})
		.onConflictDoUpdate({
			target: [schema.forecastScenarios.name],
			set: {
				modelType: input.modelType,
				configJson: input.configJson,
				overridesJson: input.overridesJson,
				updatedByUserId: actor.id,
				updatedAt: new Date()
			}
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'forecast_scenario_saved',
		severity: 'info',
		branch: 'all',
		targetName: saved.name,
		detail: `Saved ${saved.modelType} scenario "${saved.name}"`
	});

	return saved;
}

// ============================================================================
// 6. Debt & Liabilities (Tab 6)
// ============================================================================

export async function listCompanyDebts(actor: StoreActor): Promise<CompanyDebtRow[]> {
	assertStoreAccess(actor, { resource: 'finance', action: 'debt' });
	return db.select().from(schema.companyDebts).orderBy(asc(schema.companyDebts.creditor));
}

export async function upsertCompanyDebt(
	actor: StoreActor,
	input: CompanyDebtUpsertInput
): Promise<CompanyDebtRow> {
	assertStoreAccess(actor, { resource: 'finance', action: 'debt' });
	if (input.balance < 0 || input.monthlyPayment < 0 || input.apr < 0) {
		error(400, 'Balance, monthly payment, and APR must be non-negative');
	}

	const payload = {
		creditor: input.creditor.trim(),
		category: input.category.trim(),
		priority: input.priority.trim(),
		status: input.status.trim(),
		notes: (input.notes ?? '').trim(),
		balance: toNumericString(input.balance),
		monthlyPayment: toNumericString(input.monthlyPayment),
		apr: toNumericString(input.apr),
		includeInForecast: input.includeInForecast,
		updatedAt: new Date()
	};

	const [saved] = input.id
		? await db
				.update(schema.companyDebts)
				.set(payload)
				.where(eq(schema.companyDebts.id, input.id))
				.returning()
		: await db
				.insert(schema.companyDebts)
				.values(payload)
				.onConflictDoUpdate({
					target: [schema.companyDebts.creditor],
					set: payload
				})
				.returning();

	await writeAuditLog({
		actor,
		eventType: 'debt_updated',
		severity: 'admin',
		branch: 'all',
		targetName: saved.creditor,
		detail: `Updated debt record ${saved.creditor}: balance £${saved.balance}, payment £${saved.monthlyPayment}/mo`
	});

	return saved;
}

export async function deleteCompanyDebt(actor: StoreActor, debtId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'finance', action: 'debt' });
	const [existing] = await db
		.select()
		.from(schema.companyDebts)
		.where(eq(schema.companyDebts.id, debtId))
		.limit(1);
	if (!existing) error(404, 'Debt record not found');

	await db.delete(schema.companyDebts).where(eq(schema.companyDebts.id, debtId));
	await writeAuditLog({
		actor,
		eventType: 'debt_deleted',
		severity: 'admin',
		branch: 'all',
		targetName: existing.creditor,
		detail: `Deleted debt record ${existing.creditor}`
	});
}

// ============================================================================
// 7, 8 & 9. Drivers, Payroll & Suppliers (Tabs 7, 8 & 9)
// ============================================================================

export async function getCostDriversData(actor: StoreActor): Promise<{
	transactions: BankTransactionRow[];
	payrollRuns: PayrollRunRow[];
}> {
	assertStoreAccess(actor, { resource: 'finance', action: 'drivers' });
	const [transactions, payrollRuns] = await Promise.all([
		db.select().from(schema.bankTransactions).orderBy(asc(schema.bankTransactions.txnDate)),
		db.select().from(schema.payrollRuns).orderBy(asc(schema.payrollRuns.payDate))
	]);
	return { transactions, payrollRuns };
}

export interface PayrollOverviewData {
	runs: PayrollRunRow[];
	staffLines: PayrollStaffLineRow[];
	holidayBalances: PayrollHolidayBalanceRow[];
}

export async function getPayrollData(actor: StoreActor): Promise<PayrollOverviewData> {
	assertStoreAccess(actor, { resource: 'finance', action: 'payroll' });

	const [runs, staffLines, holidayBalances] = await Promise.all([
		db.select().from(schema.payrollRuns).orderBy(desc(schema.payrollRuns.payDate)),
		db.select().from(schema.payrollStaffLines).orderBy(asc(schema.payrollStaffLines.employeeName)),
		db
			.select()
			.from(schema.payrollHolidayBalances)
			.orderBy(desc(schema.payrollHolidayBalances.estLiability))
	]);

	return { runs, staffLines, holidayBalances };
}

export async function getSuppliersAnalytics(actor: StoreActor): Promise<{
	transactions: BankTransactionRow[];
	goodsReceived: WdbGoodsReceivedRow[];
}> {
	assertStoreAccess(actor, { resource: 'finance', action: 'suppliers' });
	const [transactions, goodsReceived] = await Promise.all([
		db.select().from(schema.bankTransactions).orderBy(asc(schema.bankTransactions.txnDate)),
		db.select().from(schema.wdbGoodsReceived).orderBy(asc(schema.wdbGoodsReceived.weekEnding))
	]);
	return { transactions, goodsReceived };
}

// ============================================================================
// 10. Server-Paginated Reconciled Bank Ledger (Tab 10)
// ============================================================================

export interface LedgerPageResult {
	items: BankTransactionRow[];
	totalCount: number;
	totalPaidIn: number;
	totalWithdrawn: number;
	page: number;
	pageSize: number;
	facets: {
		months: string[];
		categories: string[];
		subcats: string[];
		flowTypes: string[];
		suppliers: string[];
	};
}

export async function queryBankLedger(
	actor: StoreActor,
	filters: LedgerQueryFilters = {}
): Promise<LedgerPageResult> {
	assertStoreAccess(actor, { resource: 'finance', action: 'ledger' });

	const conditions = [];
	if (filters.month) {
		conditions.push(eq(schema.bankTransactions.month, filters.month));
	} else {
		if (filters.monthFrom) {
			conditions.push(gte(schema.bankTransactions.month, filters.monthFrom));
		}
		if (filters.monthTo) {
			conditions.push(lte(schema.bankTransactions.month, filters.monthTo));
		}
	}
	if (filters.category) conditions.push(eq(schema.bankTransactions.category, filters.category));
	if (filters.subcat) conditions.push(eq(schema.bankTransactions.subcat, filters.subcat));
	if (filters.flowType) conditions.push(eq(schema.bankTransactions.flowType, filters.flowType));
	if (filters.supplier) conditions.push(eq(schema.bankTransactions.supplier, filters.supplier));
	if (filters.search && filters.search.trim()) {
		const pattern = `%${filters.search.trim()}%`;
		conditions.push(
			or(
				ilike(schema.bankTransactions.description, pattern),
				ilike(schema.bankTransactions.supplier, pattern),
				ilike(schema.bankTransactions.category, pattern),
				ilike(schema.bankTransactions.subcat, pattern)
			)
		);
	}

	const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
	const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 10), 250);
	const page = Math.max(filters.page ?? 1, 1);
	const offset = (page - 1) * pageSize;

	const dir = filters.sortDir === 'asc' ? asc : desc;
	const orderColumns =
		filters.sortBy === 'paidIn'
			? [dir(schema.bankTransactions.paidIn), desc(schema.bankTransactions.txnDate)]
			: filters.sortBy === 'withdrawn'
				? [dir(schema.bankTransactions.withdrawn), desc(schema.bankTransactions.txnDate)]
				: filters.sortBy === 'supplier'
					? [dir(schema.bankTransactions.supplier), desc(schema.bankTransactions.txnDate)]
					: filters.sortBy === 'category'
						? [dir(schema.bankTransactions.category), desc(schema.bankTransactions.txnDate)]
						: [dir(schema.bankTransactions.txnDate), dir(schema.bankTransactions.externalTxnId)];

	const [items, totalsRow, facetMonths, facetCategories, facetSubcats, facetFlows, facetSuppliers] =
		await Promise.all([
			db
				.select()
				.from(schema.bankTransactions)
				.where(whereClause)
				.orderBy(...orderColumns)
				.limit(pageSize)
				.offset(offset),
			db
				.select({
					count: sql<number>`count(*)::int`,
					paidIn: sql<string>`coalesce(sum(${schema.bankTransactions.paidIn}), 0)::text`,
					withdrawn: sql<string>`coalesce(sum(${schema.bankTransactions.withdrawn}), 0)::text`
				})
				.from(schema.bankTransactions)
				.where(whereClause),
			db
				.selectDistinct({ val: schema.bankTransactions.month })
				.from(schema.bankTransactions)
				.orderBy(desc(schema.bankTransactions.month)),
			db
				.selectDistinct({ val: schema.bankTransactions.category })
				.from(schema.bankTransactions)
				.orderBy(asc(schema.bankTransactions.category)),
			db
				.selectDistinct({ val: schema.bankTransactions.subcat })
				.from(schema.bankTransactions)
				.orderBy(asc(schema.bankTransactions.subcat)),
			db
				.selectDistinct({ val: schema.bankTransactions.flowType })
				.from(schema.bankTransactions)
				.orderBy(asc(schema.bankTransactions.flowType)),
			db
				.selectDistinct({ val: schema.bankTransactions.supplier })
				.from(schema.bankTransactions)
				.orderBy(asc(schema.bankTransactions.supplier))
		]);

	const totals = totalsRow[0];

	return {
		items,
		totalCount: totals?.count ?? 0,
		totalPaidIn: round2(parseNumeric(totals?.paidIn)),
		totalWithdrawn: round2(parseNumeric(totals?.withdrawn)),
		page,
		pageSize,
		facets: {
			months: facetMonths.map((r) => r.val),
			categories: facetCategories.map((r) => r.val),
			subcats: facetSubcats.map((r) => r.val).filter(Boolean),
			flowTypes: facetFlows.map((r) => r.val),
			suppliers: facetSuppliers.map((r) => r.val)
		}
	};
}

// ============================================================================
// 11. Double-Entry Bookkeeping (Tab 11 — Dynamic Trial Balance + Manual JE)
// ============================================================================

export interface TrialBalanceLine {
	code: string;
	accountName: string;
	type: ChartOfAccountRow['type'];
	normalBalance: ChartOfAccountRow['normalBalance'];
	accountGroup: string;
	totalDebitPence: number;
	totalCreditPence: number;
	closingDebitPence: number;
	closingCreditPence: number;
}

export interface JournalEntryWithLines extends JournalEntryRow {
	lines: JournalLineRow[];
}

export interface BookkeepingOverviewData {
	book: 'cash' | 'accrual';
	accounts: ChartOfAccountRow[];
	checks: VerificationCheckRow[];
	trialBalance: TrialBalanceLine[];
	journalEntries: JournalEntryWithLines[];
	totalJournalCount: number;
	totalDebitPounds: number;
	totalCreditPounds: number;
}

export async function getBookkeepingData(
	actor: StoreActor,
	opts: { book?: 'cash' | 'accrual'; page?: number; pageSize?: number; accountCode?: string } = {}
): Promise<BookkeepingOverviewData> {
	assertStoreAccess(actor, { resource: 'finance', action: 'bookkeeping' });

	const book = opts.book ?? 'accrual';
	const bookValues = book === 'cash' ? ['cash', 'both'] : ['accrual', 'both'];
	const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 10), 200);
	const page = Math.max(opts.page ?? 1, 1);
	const offset = (page - 1) * pageSize;

	const [accounts, checks, tbAgg, jeCountRow, jeRows] = await Promise.all([
		db.select().from(schema.chartOfAccounts).orderBy(asc(schema.chartOfAccounts.code)),
		db.select().from(schema.verificationChecks).orderBy(asc(schema.verificationChecks.id)),
		db
			.select({
				accountCode: schema.journalLines.accountCode,
				debitPence: sql<number>`coalesce(sum(${schema.journalLines.debitPence}), 0)::int`,
				creditPence: sql<number>`coalesce(sum(${schema.journalLines.creditPence}), 0)::int`
			})
			.from(schema.journalLines)
			.innerJoin(
				schema.journalEntries,
				eq(schema.journalLines.journalEntryId, schema.journalEntries.id)
			)
			.where(inArray(schema.journalEntries.book, bookValues))
			.groupBy(schema.journalLines.accountCode),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.journalEntries)
			.where(inArray(schema.journalEntries.book, bookValues)),
		db
			.select()
			.from(schema.journalEntries)
			.where(inArray(schema.journalEntries.book, bookValues))
			.orderBy(desc(schema.journalEntries.entryDate), desc(schema.journalEntries.journalCode))
			.limit(pageSize)
			.offset(offset)
	]);

	const aggByCode = new Map(tbAgg.map((r) => [r.accountCode, r]));
	let totalClosingDrPence = 0;
	let totalClosingCrPence = 0;

	const trialBalance: TrialBalanceLine[] = accounts
		.map((acc) => {
			const agg = aggByCode.get(acc.code);
			const dr = agg?.debitPence ?? 0;
			const cr = agg?.creditPence ?? 0;
			const net = dr - cr;
			const closingDebitPence = net > 0 ? net : 0;
			const closingCreditPence = net < 0 ? -net : 0;
			totalClosingDrPence += closingDebitPence;
			totalClosingCrPence += closingCreditPence;
			return {
				code: acc.code,
				accountName: acc.accountName,
				type: acc.type,
				normalBalance: acc.normalBalance,
				accountGroup: acc.accountGroup,
				totalDebitPence: dr,
				totalCreditPence: cr,
				closingDebitPence,
				closingCreditPence
			};
		})
		.filter((row) => row.totalDebitPence > 0 || row.totalCreditPence > 0);

	const jeIds = jeRows.map((e) => e.id);
	const lines =
		jeIds.length > 0
			? await db
					.select()
					.from(schema.journalLines)
					.where(inArray(schema.journalLines.journalEntryId, jeIds))
					.orderBy(asc(schema.journalLines.lineNo))
			: [];

	const linesByJe = new Map<string, JournalLineRow[]>();
	for (const l of lines) {
		const list = linesByJe.get(l.journalEntryId) ?? [];
		list.push(l);
		linesByJe.set(l.journalEntryId, list);
	}

	return {
		book,
		accounts,
		checks,
		trialBalance,
		journalEntries: jeRows.map((e) => ({ ...e, lines: linesByJe.get(e.id) ?? [] })),
		totalJournalCount: jeCountRow[0]?.count ?? 0,
		totalDebitPounds: fromPence(totalClosingDrPence),
		totalCreditPounds: fromPence(totalClosingCrPence)
	};
}

export async function getAccountLedgerLines(
	actor: StoreActor,
	accountCode: string,
	book: 'cash' | 'accrual' = 'accrual'
) {
	assertStoreAccess(actor, { resource: 'finance', action: 'bookkeeping' });
	const bookValues = book === 'cash' ? ['cash', 'both'] : ['accrual', 'both'];

	return db
		.select({
			lineId: schema.journalLines.id,
			journalCode: schema.journalEntries.journalCode,
			entryDate: schema.journalEntries.entryDate,
			source: schema.journalEntries.source,
			reference: schema.journalEntries.reference,
			description: schema.journalLines.description,
			debitPence: schema.journalLines.debitPence,
			creditPence: schema.journalLines.creditPence
		})
		.from(schema.journalLines)
		.innerJoin(
			schema.journalEntries,
			eq(schema.journalLines.journalEntryId, schema.journalEntries.id)
		)
		.where(
			and(
				eq(schema.journalLines.accountCode, accountCode),
				inArray(schema.journalEntries.book, bookValues)
			)
		)
		.orderBy(asc(schema.journalEntries.entryDate), asc(schema.journalEntries.journalCode));
}

export async function postManualJournalEntry(
	actor: StoreActor,
	input: PostManualJournalInput
): Promise<JournalEntryWithLines> {
	assertStoreAccess(actor, { resource: 'finance', action: 'bookkeepingPost' });

	const validation = validateBalancedJournalLines(input.lines);
	if (!validation.valid) {
		error(400, validation.error ?? 'Journal entry is not balanced');
	}

	const codes = [...new Set(input.lines.map((l) => l.accountCode))];
	const validAccounts = await db
		.select({ code: schema.chartOfAccounts.code })
		.from(schema.chartOfAccounts)
		.where(inArray(schema.chartOfAccounts.code, codes));
	if (validAccounts.length !== codes.length) {
		error(400, 'One or more account codes do not exist in the Chart of Accounts');
	}

	const [manualCountRow] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.journalEntries)
		.where(eq(schema.journalEntries.isManual, true));

	const seq = (manualCountRow?.count ?? 0) + 1;
	const journalCode = `JE-MAN-${String(seq).padStart(4, '0')}`;

	const created = await db.transaction(async (tx) => {
		const [je] = await tx
			.insert(schema.journalEntries)
			.values({
				journalCode,
				entryDate: input.entryDate,
				source: 'MANUAL',
				book: input.book,
				reference: input.reference.trim() || journalCode,
				memo: input.memo.trim(),
				isManual: true,
				createdByUserId: actor.id
			})
			.returning();

		const insertedLines = await tx
			.insert(schema.journalLines)
			.values(
				input.lines.map((l, idx) => ({
					journalEntryId: je.id,
					lineNo: idx + 1,
					accountCode: l.accountCode,
					description: l.description.trim() || input.memo.trim() || 'Manual adjustment',
					debitPence: l.debitPence,
					creditPence: l.creditPence
				}))
			)
			.returning();

		return { ...je, lines: insertedLines };
	});

	await writeAuditLog({
		actor,
		eventType: 'manual_je_posted',
		severity: 'admin',
		branch: 'all',
		targetName: created.journalCode,
		detail: `Posted manual journal ${created.journalCode} (DR/CR £${fromPence(validation.totalDebitPence).toFixed(2)}) — ${created.memo || created.reference}`
	});

	return created;
}

// ============================================================================
// 12. Audit & Statements (Tab 12)
// ============================================================================

export async function getAuditAndStatementsData(actor: StoreActor): Promise<{
	statements: BankStatementRow[];
	excludedFiles: ExcludedFileRow[];
	checks: VerificationCheckRow[];
}> {
	assertStoreAccess(actor, { resource: 'finance', action: 'audit' });
	const [statements, excludedFiles, checks] = await Promise.all([
		db.select().from(schema.bankStatements).orderBy(asc(schema.bankStatements.periodStart)),
		db.select().from(schema.excludedFiles).orderBy(asc(schema.excludedFiles.fileName)),
		db.select().from(schema.verificationChecks).orderBy(asc(schema.verificationChecks.id))
	]);
	return { statements, excludedFiles, checks };
}

export interface BankTransactionImportRow {
	externalTxnId: number;
	txnDate: string;
	month: string;
	stmtLabel: string;
	description: string;
	paidIn: number;
	withdrawn: number;
	balance: number;
	flowType: string;
	category: string;
	subcat: string;
	supplier: string;
	costBehavior: string;
}

export async function importBankTransactions(
	actor: StoreActor,
	rows: readonly BankTransactionImportRow[]
): Promise<{ insertedCount: number; skippedCount: number }> {
	assertStoreAccess(actor, { resource: 'finance', action: 'importBankCsv' });
	if (rows.length === 0) {
		return { insertedCount: 0, skippedCount: 0 };
	}

	const inserted = await db
		.insert(schema.bankTransactions)
		.values(
			rows.map((r) => ({
				externalTxnId: r.externalTxnId,
				txnDate: r.txnDate,
				month: r.month,
				stmtLabel: r.stmtLabel,
				description: r.description,
				paidIn: toNumericString(r.paidIn),
				withdrawn: toNumericString(r.withdrawn),
				balance: toNumericString(r.balance),
				flowType: r.flowType,
				category: r.category,
				subcat: r.subcat,
				supplier: r.supplier,
				costBehavior: r.costBehavior
			}))
		)
		.onConflictDoNothing({ target: schema.bankTransactions.externalTxnId })
		.returning({ id: schema.bankTransactions.id });

	await writeAuditLog({
		actor,
		eventType: 'bank_csv_imported',
		severity: 'admin',
		branch: 'all',
		targetName: `${rows.length} rows`,
		detail: `Imported bank statement CSV batch (${inserted.length} new, ${rows.length - inserted.length} existing skipped)`
	});

	return {
		insertedCount: inserted.length,
		skippedCount: rows.length - inserted.length
	};
}
