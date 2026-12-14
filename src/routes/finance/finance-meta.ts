import type { FinanceTabKey } from '#lib/permissions';
import { round2 } from '#lib/domain/calculations';

export type FinanceTabGroup = 'accounting' | 'planning' | 'operations';

export interface FinanceTabMeta {
	key: FinanceTabKey;
	num: number;
	group: FinanceTabGroup;
	label: string;
	shortLabel: string;
	href: string;
	subtitle: string;
}

export const FINANCE_TABS: readonly FinanceTabMeta[] = [
	{
		key: 'pnl',
		num: 1,
		group: 'accounting',
		label: 'Money In & Out (P&L)',
		shortLabel: '1. P&L',
		href: '/finance/pnl',
		subtitle: 'Monthly cash-basis P&L matrix, TTM vs All Months, and drill-to-ledger'
	},
	{
		key: 'wdb',
		num: 2,
		group: 'operations',
		label: 'Daily Ops & Rota',
		shortLabel: '2. Ops & Rota',
		href: '/finance/wdb',
		subtitle: 'Historical trading weeks, hourly sales heatmap, goods, petty cash & bank recon'
	},
	{
		key: 'menu',
		num: 3,
		group: 'operations',
		label: 'Menu & Margins',
		shortLabel: '3. Menu',
		href: '/finance/menu',
		subtitle: 'Menu item costing, net-of-VAT GP%, repricing & cost inflation simulator'
	},
	{
		key: 'forecast',
		num: 4,
		group: 'planning',
		label: '12M Forecast',
		shortLabel: '4. Forecast',
		href: '/finance/forecast',
		subtitle: '12-month cashflow levers, presets & inline cell overrides'
	},
	{
		key: 'hypothetical',
		num: 5,
		group: 'planning',
		label: 'Scenario Lab',
		shortLabel: '5. Scenarios',
		href: '/finance/hypothetical',
		subtitle: 'Stress/turnaround presets & opening-hours profitability analyzer'
	},
	{
		key: 'debt',
		num: 6,
		group: 'planning',
		label: 'Debt & Liabilities',
		shortLabel: '6. Debt',
		href: '/finance/debt',
		subtitle: 'Creditor schedule, debt editor & 60-month repayment simulator'
	},
	{
		key: 'drivers',
		num: 7,
		group: 'operations',
		label: 'Cost Drivers',
		shortLabel: '7. Drivers',
		href: '/finance/drivers',
		subtitle: 'Ranked outflow categories vs hospitality cost health benchmarks'
	},
	{
		key: 'payroll',
		num: 8,
		group: 'operations',
		label: 'Payroll & Workforce',
		shortLabel: '8. Payroll',
		href: '/finance/payroll',
		subtitle: 'Payroll runs, accrued holiday liability & employee timeline'
	},
	{
		key: 'suppliers',
		num: 9,
		group: 'operations',
		label: 'Suppliers & Creep',
		shortLabel: '9. Suppliers',
		href: '/finance/suppliers',
		subtitle: 'Supplier spend scorecard, price creep alerts & invoice history'
	},
	{
		key: 'ledger',
		num: 10,
		group: 'accounting',
		label: 'Bank Ledger',
		shortLabel: '10. Ledger',
		href: '/finance/ledger',
		subtitle: 'Reconciled bank transactions with search & category filters'
	},
	{
		key: 'bookkeeping',
		num: 11,
		group: 'accounting',
		label: 'Double-Entry Books',
		shortLabel: '11. Books',
		href: '/finance/bookkeeping',
		subtitle: 'General Ledger, verification checks, Trial Balance, BS/P&L, T-accounts & manual JEs'
	},
	{
		key: 'audit',
		num: 12,
		group: 'accounting',
		label: 'Audit & Import',
		shortLabel: '12. Audit',
		href: '/finance/audit',
		subtitle: 'Bank statement penny reconciliation, excluded files log & CSV quick-import'
	}
];

export const FINANCE_TAB_BY_KEY: Record<FinanceTabKey, FinanceTabMeta> = Object.fromEntries(
	FINANCE_TABS.map((t) => [t.key, t])
) as Record<FinanceTabKey, FinanceTabMeta>;

export function formatMonthShort(ym: string): string {
	const [y, m] = ym.split('-').map(Number);
	if (!y || !m) return ym;
	const months = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec'
	];
	return `${months[m - 1] ?? m} ${String(y).slice(2)}`;
}

// ============================================================================
// 12-Month Cashflow Forecast & Hypothetical Engine (Pure Calculations)
// ============================================================================

export interface ForecastLevers {
	salesGrowthPct: number;
	cogsPct: number;
	payrollBasis: 'ttm' | 'roster';
	payrollDeltaPct: number;
	quarterlyRent: number;
	electricityMonthly: number;
	utilitiesOtherMonthly: number;
	includeNest: boolean;
	nestMonthly: number;
	directorDrawMonthly: number;
	includeDirectorErNi: boolean;
	directorErNiMonthly: number;
	hmrcPayeMonthly: number;
	includeDebtService: boolean;
	debtServiceMonthly: number;
}

export const DEFAULT_FORECAST_LEVERS: ForecastLevers = {
	salesGrowthPct: 0,
	cogsPct: 26.5,
	payrollBasis: 'ttm',
	payrollDeltaPct: 0,
	quarterlyRent: 7000,
	electricityMonthly: 1650,
	utilitiesOtherMonthly: 260,
	includeNest: false,
	nestMonthly: 220,
	directorDrawMonthly: 2300,
	includeDirectorErNi: false,
	directorErNiMonthly: 462,
	hmrcPayeMonthly: 2640,
	includeDebtService: false,
	debtServiceMonthly: 0
};

export interface ForecastBaseMonth {
	month: string;
	seasonalityIdx: number;
	openingBalance: number;
	projectedRevenue: number;
	cogsAndPackaging: number;
	payroll: number;
	rent: number;
	utilitiesAndWaste: number;
	hmrcAndVat: number;
	feesAndOpEx: number;
	directorTakeHome: number;
}

export interface ForecastProjectedRow {
	month: string;
	seasonalityIdx: number;
	openingBalance: number;
	revenue: number;
	cogs: number;
	payroll: number;
	rent: number;
	utilities: number;
	hmrcAndVat: number;
	feesAndOpEx: number;
	debtService: number;
	totalOutflows: number;
	operatingCashProfit: number;
	directorDraw: number;
	netCashMovement: number;
	closingBalance: number;
}

const QUARTERLY_RENT_MONTHS = new Set(['12', '03', '06', '09']);

export function computeForecastProjection(
	baseMonths: readonly ForecastBaseMonth[],
	levers: ForecastLevers,
	overrides: Readonly<Record<string, number>> = {}
): ForecastProjectedRow[] {
	const rows: ForecastProjectedRow[] = [];
	let runningBalance = baseMonths.length > 0 ? baseMonths[0].openingBalance : 8507.62;

	for (const base of baseMonths) {
		const mm = base.month.slice(5, 7);
		const openingBalance = round2(runningBalance);

		const defaultRev = round2(base.projectedRevenue * (1 + levers.salesGrowthPct / 100));
		const revenue = overrides[`${base.month}|revenue`] ?? defaultRev;

		const defaultCogs = round2(revenue * (levers.cogsPct / 100));
		const cogs = overrides[`${base.month}|cogs`] ?? defaultCogs;

		const rosterFactor = levers.payrollBasis === 'roster' ? 0.92 : 1.0;
		const nestAdd = levers.includeNest ? levers.nestMonthly : 0;
		const dirErNiAdd = levers.includeDirectorErNi ? levers.directorErNiMonthly : 0;
		const defaultPayroll = round2(
			base.payroll * rosterFactor * (1 + levers.payrollDeltaPct / 100) + nestAdd + dirErNiAdd
		);
		const payroll = overrides[`${base.month}|payroll`] ?? defaultPayroll;

		const defaultRent = QUARTERLY_RENT_MONTHS.has(mm) ? levers.quarterlyRent : 0;
		const rent = overrides[`${base.month}|rent`] ?? defaultRent;

		const defaultUtilities = round2(levers.electricityMonthly + levers.utilitiesOtherMonthly);
		const utilities = overrides[`${base.month}|utilities`] ?? defaultUtilities;

		// HMRC PAYE base + incremental VAT scaled by revenue delta from base
		const revDelta = revenue - base.projectedRevenue;
		const baseVatPortion = Math.max(0, base.hmrcAndVat - 2640);
		const defaultHmrc = round2(
			Math.max(0, levers.hmrcPayeMonthly + baseVatPortion + revDelta * 0.1)
		);
		const hmrcAndVat = overrides[`${base.month}|hmrcAndVat`] ?? defaultHmrc;

		const revRatio = base.projectedRevenue > 0 ? revenue / base.projectedRevenue : 1;
		const defaultFees = round2(base.feesAndOpEx * (0.65 + 0.35 * revRatio));
		const feesAndOpEx = overrides[`${base.month}|feesAndOpEx`] ?? defaultFees;

		const defaultDebt = levers.includeDebtService ? levers.debtServiceMonthly : 0;
		const debtService = overrides[`${base.month}|debtService`] ?? defaultDebt;

		const totalOutflows = round2(
			cogs + payroll + rent + utilities + hmrcAndVat + feesAndOpEx + debtService
		);
		const operatingCashProfit = round2(revenue - totalOutflows);

		const directorDraw = overrides[`${base.month}|directorDraw`] ?? levers.directorDrawMonthly;
		const netCashMovement = round2(operatingCashProfit - directorDraw);
		const closingBalance = round2(openingBalance + netCashMovement);

		rows.push({
			month: base.month,
			seasonalityIdx: base.seasonalityIdx,
			openingBalance,
			revenue,
			cogs,
			payroll,
			rent,
			utilities,
			hmrcAndVat,
			feesAndOpEx,
			debtService,
			totalOutflows,
			operatingCashProfit,
			directorDraw,
			netCashMovement,
			closingBalance
		});

		runningBalance = closingBalance;
	}

	return rows;
}

// ============================================================================
// Hypothetical Scenario Presets (7 Canonical Scenarios)
// ============================================================================

export type HypotheticalPresetId =
	'base' | 'control' | 'rota10' | 'breakeven' | 'full_fix' | 'full_stress' | 'old_pricing';

export interface HypotheticalLevers {
	revenueDeltaPct: number;
	pricingDeltaPct: number;
	foodGpPct: number;
	labourDeltaPct: number;
	quarterlyRent: number;
	utilitiesMonthly: number;
	debtMonthly: number;
	directorDrawMonthly: number;
}

export interface HypotheticalPreset {
	id: HypotheticalPresetId;
	name: string;
	tagline: string;
	color: string;
	levers: HypotheticalLevers;
}

export const HYPOTHETICAL_PRESETS: readonly HypotheticalPreset[] = [
	{
		id: 'base',
		name: 'Base (New Menu)',
		tagline: 'Current 12-month forecast run-rate',
		color: '#23372F',
		levers: {
			revenueDeltaPct: 0,
			pricingDeltaPct: 0,
			foodGpPct: 73.5,
			labourDeltaPct: 0,
			quarterlyRent: 7000,
			utilitiesMonthly: 1910,
			debtMonthly: 0,
			directorDrawMonthly: 2300
		}
	},
	{
		id: 'control',
		name: 'Tight Cost Control',
		tagline: 'Target 76% Food GP + 5% rota discipline',
		color: '#2E6F56',
		levers: {
			revenueDeltaPct: 2,
			pricingDeltaPct: 0,
			foodGpPct: 76.0,
			labourDeltaPct: -5,
			quarterlyRent: 7000,
			utilitiesMonthly: 1750,
			debtMonthly: 0,
			directorDrawMonthly: 2300
		}
	},
	{
		id: 'rota10',
		name: 'Rota −10% Trim',
		tagline: 'Trim unproductive shoulder-hour shifts by 10%',
		color: '#4A9477',
		levers: {
			revenueDeltaPct: 0,
			pricingDeltaPct: 0,
			foodGpPct: 74.0,
			labourDeltaPct: -10,
			quarterlyRent: 7000,
			utilitiesMonthly: 1910,
			debtMonthly: 0,
			directorDrawMonthly: 2300
		}
	},
	{
		id: 'breakeven',
		name: 'Cash Breakeven',
		tagline: 'Minimum uplift + rota control to keep cash flat',
		color: '#225E8A',
		levers: {
			revenueDeltaPct: 6,
			pricingDeltaPct: 3,
			foodGpPct: 75.5,
			labourDeltaPct: -7,
			quarterlyRent: 7000,
			utilitiesMonthly: 1850,
			debtMonthly: 0,
			directorDrawMonthly: 2000
		}
	},
	{
		id: 'full_fix',
		name: 'Full Turnaround',
		tagline: '+8% covers, +4% menu repricing, 77% GP, −10% rota',
		color: '#147852',
		levers: {
			revenueDeltaPct: 8,
			pricingDeltaPct: 4,
			foodGpPct: 77.0,
			labourDeltaPct: -10,
			quarterlyRent: 7000,
			utilitiesMonthly: 1700,
			debtMonthly: 800,
			directorDrawMonthly: 2300
		}
	},
	{
		id: 'full_stress',
		name: 'Full Stress Test',
		tagline: '−10% footfall, 69% GP, +5% wage inflation, debt active',
		color: '#C0322B',
		levers: {
			revenueDeltaPct: -10,
			pricingDeltaPct: 0,
			foodGpPct: 69.0,
			labourDeltaPct: 5,
			quarterlyRent: 7000,
			utilitiesMonthly: 2150,
			debtMonthly: 1200,
			directorDrawMonthly: 2300
		}
	},
	{
		id: 'old_pricing',
		name: 'Old Menu Pricing',
		tagline: 'What-if comparison if 2025 pricing had not been increased (−6%)',
		color: '#B86E08',
		levers: {
			revenueDeltaPct: 0,
			pricingDeltaPct: -6,
			foodGpPct: 71.0,
			labourDeltaPct: 0,
			quarterlyRent: 7000,
			utilitiesMonthly: 1910,
			debtMonthly: 0,
			directorDrawMonthly: 2300
		}
	}
];

export function projectHypothetical(
	baseMonths: readonly ForecastBaseMonth[],
	h: HypotheticalLevers
): ForecastProjectedRow[] {
	const effectiveSalesGrowth = round2(
		((1 + h.revenueDeltaPct / 100) * (1 + h.pricingDeltaPct / 100) - 1) * 100
	);
	const cogsPct = round2(Math.max(10, Math.min(55, 100 - h.foodGpPct)));
	const levers: ForecastLevers = {
		salesGrowthPct: effectiveSalesGrowth,
		cogsPct,
		payrollBasis: 'ttm',
		payrollDeltaPct: h.labourDeltaPct,
		quarterlyRent: h.quarterlyRent,
		electricityMonthly: round2(h.utilitiesMonthly * 0.85),
		utilitiesOtherMonthly: round2(h.utilitiesMonthly * 0.15),
		includeNest: false,
		nestMonthly: 220,
		directorDrawMonthly: h.directorDrawMonthly,
		includeDirectorErNi: false,
		directorErNiMonthly: 462,
		hmrcPayeMonthly: 2640,
		includeDebtService: h.debtMonthly > 0,
		debtServiceMonthly: h.debtMonthly
	};
	return computeForecastProjection(baseMonths, levers);
}

// ============================================================================
// RBS CSV Statement Parser (Client & Server Safe)
// ============================================================================

export interface ParsedRbsCsvRow {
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

function splitCsvLine(line: string): string[] {
	const cols: string[] = [];
	let current = '';
	let inQuotes = false;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '"') {
			if (inQuotes && line[i + 1] === '"') {
				current += '"';
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (ch === ',' && !inQuotes) {
			cols.push(current.trim());
			current = '';
		} else {
			current += ch;
		}
	}
	cols.push(current.trim());
	return cols;
}

function normalizeRbsDate(raw: string): string {
	const trimmed = raw.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
	const ukMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
	if (ukMatch) {
		const dd = ukMatch[1].padStart(2, '0');
		const mm = ukMatch[2].padStart(2, '0');
		const yyyy = ukMatch[3].length === 2 ? `20${ukMatch[3]}` : ukMatch[3];
		return `${yyyy}-${mm}-${dd}`;
	}
	const d = new Date(trimmed);
	if (!Number.isNaN(d.getTime())) {
		return d.toISOString().slice(0, 10);
	}
	return '';
}

export interface BankClassifierRule {
	matchPattern: string;
	direction: string;
	flowType: string;
	category: string;
	subcat: string;
	supplier: string;
	costBehavior: string;
}

export function autoClassifyBankRow(
	desc: string,
	paidIn: number,
	withdrawn: number,
	rules?: readonly BankClassifierRule[]
): { flowType: string; category: string; subcat: string; supplier: string; costBehavior: string } {
	const upper = desc.toUpperCase();
	const dir = paidIn > 0 ? 'inflow' : 'outflow';

	if (rules && rules.length > 0) {
		for (const rule of rules) {
			if (rule.direction !== dir) continue;
			const tokens = rule.matchPattern
				.split('|')
				.map((t) => t.trim().toUpperCase())
				.filter(Boolean);
			if (tokens.some((tok) => upper.includes(tok))) {
				return {
					flowType: rule.flowType,
					category: rule.category,
					subcat: rule.subcat,
					supplier: rule.supplier || desc.slice(0, 32) || 'Imported',
					costBehavior: rule.costBehavior
				};
			}
		}
	}

	if (paidIn > 0) {
		if (upper.includes('CARD') || upper.includes('TYL') || upper.includes('DOJO') || upper.includes('STRIPE') || upper.includes('SQUARE')) {
			return {
				flowType: 'Operating Income',
				category: 'Card Takings',
				subcat: 'POS Card Sales',
				supplier: 'Card Settlement',
				costBehavior: 'Revenue'
			};
		}
		if (upper.includes('CASH') || upper.includes('DEPOSIT')) {
			return {
				flowType: 'Operating Income',
				category: 'Cash Deposits',
				subcat: 'Branch Cash Banked',
				supplier: 'Cash Deposit',
				costBehavior: 'Revenue'
			};
		}
		return {
			flowType: 'Non-Operating Inflow',
			category: 'Other Credits',
			subcat: 'Other Credit',
			supplier: desc.slice(0, 32) || 'Bank Credit',
			costBehavior: 'Non-Operating'
		};
	}

	if (upper.includes('HMRC') || upper.includes('VAT') || upper.includes('PAYE') || upper.includes('TAX')) {
		return {
			flowType: 'Operating Expense',
			category: 'Taxes & Statutory',
			subcat: 'Tax Payment',
			supplier: 'Tax Authority',
			costBehavior: 'Statutory'
		};
	}
	if (upper.includes('RENT') || upper.includes('PROPERTY')) {
		return {
			flowType: 'Operating Expense',
			category: 'Rent & Property',
			subcat: 'Commercial Rent',
			supplier: 'Landlord / Property',
			costBehavior: 'Fixed'
		};
	}
	if (upper.includes('ENERGY') || upper.includes('ELECTRIC') || upper.includes('GAS') || upper.includes('WATER')) {
		return {
			flowType: 'Operating Expense',
			category: 'Utilities & Waste',
			subcat: 'Energy Utility',
			supplier: 'Utility Provider',
			costBehavior: 'Semi-Fixed'
		};
	}
	if (upper.includes('WAGE') || upper.includes('PAYROLL') || upper.includes('PENSION')) {
		return {
			flowType: 'Operating Expense',
			category: 'Payroll & Wages',
			subcat: 'Staff Payroll',
			supplier: 'Payroll',
			costBehavior: 'Semi-Variable'
		};
	}
	return {
		flowType: withdrawn > 0 ? 'Operating Expense' : 'Non-Operating Outflow',
		category: 'Cost of Goods Sold',
		subcat: 'CSV Imported Expense',
		supplier: desc.slice(0, 36) || 'Imported Supplier',
		costBehavior: 'Variable'
	};
}

function stableHashInt(input: string): number {
	let hash = 2166136261;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	// Put CSV imports into high positive range (100,000 - 1,999,999,999) so they never collide with 1..1612
	return 100_000 + (Math.abs(hash) % 1_900_000_000);
}

export function parseRbsStatementCsv(
	csvText: string,
	stmtLabelOverride = '',
	rules?: readonly BankClassifierRule[]
): ParsedRbsCsvRow[] {
	const rawLines = csvText
		.replace(/^\uFEFF/, '')
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter((l) => l.length > 0);
	if (rawLines.length < 2) return [];

	const headers = splitCsvLine(rawLines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
	const idxDate = headers.findIndex((h) => h === 'date' || h === 'txndate' || h.includes('date'));
	const idxDesc = headers.findIndex(
		(h) => h === 'description' || h === 'details' || h.includes('desc')
	);
	const idxValue = headers.findIndex((h) => h === 'value' || h === 'amount');
	const idxPaidIn = headers.findIndex((h) => h === 'paidin' || h === 'credit' || h === 'in');
	const idxWithdrawn = headers.findIndex(
		(h) => h === 'withdrawn' || h === 'debit' || h === 'out' || h === 'paidout'
	);
	const idxBalance = headers.findIndex((h) => h === 'balance');
	const idxId = headers.findIndex((h) => h === 'id' || h === 'externaltxnid');

	if (idxDate === -1 || idxDesc === -1) return [];

	const rows: ParsedRbsCsvRow[] = [];
	for (let i = 1; i < rawLines.length; i++) {
		const cols = splitCsvLine(rawLines[i]);
		const txnDate = normalizeRbsDate(cols[idxDate] ?? '');
		if (!txnDate) continue;
		const description = (cols[idxDesc] ?? '').trim();
		if (!description) continue;

		let paidIn = 0;
		let withdrawn = 0;
		if (idxPaidIn !== -1 || idxWithdrawn !== -1) {
			paidIn = Math.max(0, Number((cols[idxPaidIn] ?? '0').replace(/[^0-9.-]/g, '')) || 0);
			withdrawn = Math.abs(Number((cols[idxWithdrawn] ?? '0').replace(/[^0-9.-]/g, '')) || 0);
		} else if (idxValue !== -1) {
			const val = Number((cols[idxValue] ?? '0').replace(/[^0-9.-]/g, '')) || 0;
			if (val >= 0) paidIn = val;
			else withdrawn = Math.abs(val);
		}

		const balance =
			idxBalance !== -1 ? Number((cols[idxBalance] ?? '0').replace(/[^0-9.-]/g, '')) || 0 : 0;

		const parsedId = idxId !== -1 ? Number((cols[idxId] ?? '').replace(/[^0-9]/g, '')) : Number.NaN;
		const externalTxnId =
			Number.isInteger(parsedId) && parsedId > 0
				? parsedId
				: stableHashInt(
						`${txnDate}|${description}|${paidIn.toFixed(2)}|${withdrawn.toFixed(2)}|${balance.toFixed(2)}|${i}`
					);

		const cls = autoClassifyBankRow(description, paidIn, withdrawn, rules);
		rows.push({
			externalTxnId,
			txnDate,
			month: txnDate.slice(0, 7),
			stmtLabel: stmtLabelOverride.trim() || `CSV Import ${txnDate.slice(0, 7)}`,
			description,
			paidIn: round2(paidIn),
			withdrawn: round2(withdrawn),
			balance: round2(balance),
			flowType: cls.flowType,
			category: cls.category,
			subcat: cls.subcat,
			supplier: cls.supplier,
			costBehavior: cls.costBehavior
		});
	}

	return rows;
}

export const parseBankStatementCsv = parseRbsStatementCsv;
