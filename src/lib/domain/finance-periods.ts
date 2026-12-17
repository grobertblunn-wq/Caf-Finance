import { round2 } from './calculations';

export type FinancePeriodMode = 'month' | 'quarter' | 'taxYear' | 'ttm' | 'all' | 'range';

export interface FinancePeriodSelection {
	mode: FinancePeriodMode;
	month?: string;
	quarter?: string;
	taxYear?: string;
	fromMonth?: string;
	toMonth?: string;
}

export interface ResolvedFinancePeriod {
	selection: FinancePeriodSelection;
	months: string[];
	label: string;
	shortLabel: string;
	prevMonth: string | null;
	nextMonth: string | null;
	comparisonMonth: string | null;
	yoyMonth: string | null;
	includesPartial: boolean;
}

export interface FinanceTxnItem {
	id: string;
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

export type FlowSectionKey =
	| 'operating_in'
	| 'operating_out'
	| 'non_operating_in'
	| 'non_operating_out';

export interface PnlSupplierNode {
	supplier: string;
	total: number;
	comparisonTotal: number | null;
	delta: number | null;
	deltaPct: number | null;
	txnCount: number;
	byMonth: Record<string, number>;
	transactions: FinanceTxnItem[];
}

export interface PnlSubcatNode {
	subcat: string;
	total: number;
	comparisonTotal: number | null;
	delta: number | null;
	deltaPct: number | null;
	txnCount: number;
	byMonth: Record<string, number>;
	suppliers: PnlSupplierNode[];
}

export interface PnlCategoryNode {
	key: string;
	flowType: string;
	section: FlowSectionKey;
	category: string;
	costBehavior: string;
	total: number;
	avgPerMonth: number;
	pctOfTradingIn: number;
	comparisonTotal: number | null;
	delta: number | null;
	deltaPct: number | null;
	txnCount: number;
	byMonth: Record<string, number>;
	subcats: PnlSubcatNode[];
}

export interface PnlPeriodTotals {
	operatingIn: number;
	nonOperatingIn: number;
	operatingOut: number;
	nonOperatingOut: number;
	operatingProfit: number;
	operatingMargin: number;
	netCashFlow: number;
	closingBalance: number;
	txnCount: number;
}

export interface PnlHierarchyResult {
	sections: Record<FlowSectionKey, PnlCategoryNode[]>;
	allCategories: PnlCategoryNode[];
	totals: PnlPeriodTotals;
	comparisonTotals: PnlPeriodTotals | null;
}

const SHORT_MONTHS = [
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
] as const;

const LONG_MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
] as const;

export function isValidYearMonth(ym: string | null | undefined): ym is string {
	return Boolean(ym && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym.trim()));
}

export function formatMonthShort(ym: string): string {
	if (!isValidYearMonth(ym)) return ym;
	const [y, m] = ym.split('-').map(Number);
	return `${SHORT_MONTHS[m - 1] ?? m} ${String(y).slice(2)}`;
}

export function formatMonthLong(ym: string): string {
	if (!isValidYearMonth(ym)) return ym;
	const [y, m] = ym.split('-').map(Number);
	return `${LONG_MONTHS[m - 1] ?? m} ${y}`;
}

export function getQuarterForMonth(ym: string): string {
	if (!isValidYearMonth(ym)) return '';
	const [y, m] = ym.split('-').map(Number);
	const q = Math.floor((m - 1) / 3) + 1;
	return `${y}-Q${q}`;
}

export function formatQuarterLabel(quarter: string): string {
	const match = quarter.match(/^(\d{4})-Q([1-4])$/);
	if (!match) return quarter;
	const [, y, q] = match;
	const spans: Record<string, string> = {
		'1': 'Jan–Mar',
		'2': 'Apr–Jun',
		'3': 'Jul–Sep',
		'4': 'Oct–Dec'
	};
	return `Q${q} ${y} (${spans[q]})`;
}

/**
 * UK Tax Year runs April to March (e.g. 2025-04 through 2026-03 => "2025-2026").
 */
export function getTaxYearForMonth(ym: string): string {
	if (!isValidYearMonth(ym)) return '';
	const [y, m] = ym.split('-').map(Number);
	if (m >= 4) return `${y}-${y + 1}`;
	return `${y - 1}-${y}`;
}

export function formatTaxYearLabel(taxYear: string): string {
	const match = taxYear.match(/^(\d{4})-(\d{4})$/);
	if (!match) return taxYear;
	return `Tax Year ${match[1]}/${match[2].slice(2)} (Apr–Mar)`;
}

export function listAvailableQuarters(availableMonths: readonly string[]): string[] {
	const set = new Set<string>();
	for (const m of availableMonths) {
		const q = getQuarterForMonth(m);
		if (q) set.add(q);
	}
	return [...set].sort((a, b) => b.localeCompare(a));
}

export function listAvailableTaxYears(availableMonths: readonly string[]): string[] {
	const set = new Set<string>();
	for (const m of availableMonths) {
		const ty = getTaxYearForMonth(m);
		if (ty) set.add(ty);
	}
	return [...set].sort((a, b) => b.localeCompare(a));
}

export function getLatestFullMonth(
	availableMonths: readonly string[],
	partialMonths: readonly string[] = []
): string | undefined {
	const sorted = [...new Set(availableMonths)].sort((a, b) => a.localeCompare(b));
	if (sorted.length === 0) return undefined;
	const partialSet = new Set(partialMonths);
	for (let i = sorted.length - 1; i >= 0; i--) {
		if (!partialSet.has(sorted[i])) return sorted[i];
	}
	return sorted[sorted.length - 1];
}

const VALID_MODES = new Set<FinancePeriodMode>([
	'month',
	'quarter',
	'taxYear',
	'ttm',
	'all',
	'range'
]);

export function parsePeriodFromSearchParams(
	params: URLSearchParams,
	availableMonths: readonly string[],
	partialMonths: readonly string[] = [],
	defaultMode: FinancePeriodMode = 'ttm'
): FinancePeriodSelection {
	const sorted = [...new Set(availableMonths)].sort((a, b) => a.localeCompare(b));
	const rawMode = params.get('period')?.trim() || params.get('mode')?.trim() || '';
	const rawMonth = params.get('month')?.trim() || '';
	const rawQuarter = params.get('quarter')?.trim() || '';
	const rawTaxYear = params.get('taxYear')?.trim() || '';
	const rawFrom = params.get('from')?.trim() || '';
	const rawTo = params.get('to')?.trim() || '';

	let mode: FinancePeriodMode = VALID_MODES.has(rawMode as FinancePeriodMode)
		? (rawMode as FinancePeriodMode)
		: defaultMode;

	// Infer mode if a specific param is passed without an explicit period param
	if (!rawMode) {
		if (isValidYearMonth(rawMonth)) mode = 'month';
		else if (/^\d{4}-Q[1-4]$/.test(rawQuarter)) mode = 'quarter';
		else if (/^\d{4}-\d{4}$/.test(rawTaxYear)) mode = 'taxYear';
		else if (isValidYearMonth(rawFrom) || isValidYearMonth(rawTo)) mode = 'range';
	}

	const fallbackMonth = getLatestFullMonth(sorted, partialMonths) ?? sorted[sorted.length - 1];
	const quarters = listAvailableQuarters(sorted);
	const taxYears = listAvailableTaxYears(sorted);

	if (mode === 'month') {
		const month = sorted.includes(rawMonth) ? rawMonth : fallbackMonth;
		return { mode: 'month', month };
	}

	if (mode === 'quarter') {
		const quarter = quarters.includes(rawQuarter) ? rawQuarter : quarters[0];
		return { mode: 'quarter', quarter };
	}

	if (mode === 'taxYear') {
		const taxYear = taxYears.includes(rawTaxYear) ? rawTaxYear : taxYears[0];
		return { mode: 'taxYear', taxYear };
	}

	if (mode === 'range') {
		const fromMonth = sorted.includes(rawFrom) ? rawFrom : sorted[0];
		const toMonth = sorted.includes(rawTo) ? rawTo : sorted[sorted.length - 1];
		if (fromMonth && toMonth && fromMonth > toMonth) {
			return { mode: 'range', fromMonth: toMonth, toMonth: fromMonth };
		}
		return { mode: 'range', fromMonth, toMonth };
	}

	return { mode };
}

export function periodToSearchParams(selection: FinancePeriodSelection): Record<string, string> {
	const out: Record<string, string> = { period: selection.mode };
	if (selection.mode === 'month' && selection.month) {
		out.month = selection.month;
	} else if (selection.mode === 'quarter' && selection.quarter) {
		out.quarter = selection.quarter;
	} else if (selection.mode === 'taxYear' && selection.taxYear) {
		out.taxYear = selection.taxYear;
	} else if (selection.mode === 'range') {
		if (selection.fromMonth) out.from = selection.fromMonth;
		if (selection.toMonth) out.to = selection.toMonth;
	}
	return out;
}

export function resolvePeriodMonths(
	selection: FinancePeriodSelection,
	availableMonths: readonly string[],
	partialMonths: readonly string[] = []
): ResolvedFinancePeriod {
	const sorted = [...new Set(availableMonths)].sort((a, b) => a.localeCompare(b));
	const partialSet = new Set(partialMonths);

	let months: string[];
	let label: string;
	let shortLabel: string;
	let prevMonth: string | null = null;
	let nextMonth: string | null = null;
	let comparisonMonth: string | null = null;
	let yoyMonth: string | null = null;

	if (sorted.length === 0) {
		return {
			selection,
			months: [],
			label: 'No Data',
			shortLabel: 'No Data',
			prevMonth: null,
			nextMonth: null,
			comparisonMonth: null,
			yoyMonth: null,
			includesPartial: false
		};
	}

	if (selection.mode === 'month') {
		const target =
			selection.month && sorted.includes(selection.month)
				? selection.month
				: (getLatestFullMonth(sorted, partialMonths) ?? sorted[sorted.length - 1]);
		months = [target];
		label = formatMonthLong(target);
		shortLabel = formatMonthShort(target);

		const idx = sorted.indexOf(target);
		prevMonth = idx > 0 ? sorted[idx - 1] : null;
		nextMonth = idx >= 0 && idx < sorted.length - 1 ? sorted[idx + 1] : null;
		comparisonMonth = prevMonth;

		const [y, m] = target.split('-').map(Number);
		const candidateYoy = `${y - 1}-${String(m).padStart(2, '0')}`;
		if (sorted.includes(candidateYoy)) {
			yoyMonth = candidateYoy;
		}
	} else if (selection.mode === 'quarter') {
		const quarters = listAvailableQuarters(sorted);
		const targetQ =
			selection.quarter && quarters.includes(selection.quarter) ? selection.quarter : quarters[0];
		months = sorted.filter((m) => getQuarterForMonth(m) === targetQ);
		label = targetQ ? formatQuarterLabel(targetQ) : 'Quarter';
		shortLabel = targetQ ?? 'Quarter';
	} else if (selection.mode === 'taxYear') {
		const taxYears = listAvailableTaxYears(sorted);
		const targetTy =
			selection.taxYear && taxYears.includes(selection.taxYear) ? selection.taxYear : taxYears[0];
		months = sorted.filter((m) => getTaxYearForMonth(m) === targetTy);
		label = targetTy ? formatTaxYearLabel(targetTy) : 'Tax Year';
		shortLabel = targetTy ? `TY ${targetTy.slice(2, 4)}/${targetTy.slice(7, 9)}` : 'Tax Year';
	} else if (selection.mode === 'range') {
		const rawFrom = selection.fromMonth && sorted.includes(selection.fromMonth) ? selection.fromMonth : sorted[0];
		const rawTo =
			selection.toMonth && sorted.includes(selection.toMonth)
				? selection.toMonth
				: sorted[sorted.length - 1];
		const from = rawFrom <= rawTo ? rawFrom : rawTo;
		const to = rawFrom <= rawTo ? rawTo : rawFrom;
		months = sorted.filter((m) => m >= from && m <= to);
		label =
			from === to
				? formatMonthLong(from)
				: `${formatMonthShort(from)} – ${formatMonthShort(to)}`;
		shortLabel = label;
	} else if (selection.mode === 'all') {
		months = [...sorted];
		label = `All ${months.length} Months (${formatMonthShort(months[0])} – ${formatMonthShort(months[months.length - 1])})`;
		shortLabel = `All (${months.length}m)`;
	} else {
		// Default: ttm — latest 12 complete months
		const complete = sorted.filter((m) => !partialSet.has(m));
		const source = complete.length > 0 ? complete : sorted;
		months = source.slice(-12);
		label =
			months.length > 0
				? `Last ${months.length} Full Months (${formatMonthShort(months[0])} – ${formatMonthShort(months[months.length - 1])})`
				: 'Last 12 Full Months';
		shortLabel = `TTM (${months.length}m)`;
	}

	const includesPartial = months.some((m) => partialSet.has(m));

	return {
		selection,
		months,
		label,
		shortLabel,
		prevMonth,
		nextMonth,
		comparisonMonth,
		yoyMonth,
		includesPartial
	};
}

export function classifyFlowSection(flowType: string): FlowSectionKey {
	if (flowType === 'Operating Income') return 'operating_in';
	if (flowType === 'Non-Operating Inflow') return 'non_operating_in';
	if (flowType === 'Operating Expense') return 'operating_out';
	return 'non_operating_out';
}

function computeDelta(
	current: number,
	comparison: number | null
): { delta: number | null; deltaPct: number | null } {
	if (comparison === null) return { delta: null, deltaPct: null };
	const delta = round2(current - comparison);
	const deltaPct = Math.abs(comparison) > 0.005 ? round2((delta / comparison) * 100) : null;
	return { delta, deltaPct };
}

function summarizeTransactions(transactions: readonly FinanceTxnItem[]): PnlPeriodTotals {
	let operatingIn = 0;
	let nonOperatingIn = 0;
	let operatingOut = 0;
	let nonOperatingOut = 0;
	let closingBalance = 0;

	for (const tx of transactions) {
		const section = classifyFlowSection(tx.flowType);
		if (section === 'operating_in') {
			operatingIn = round2(operatingIn + tx.paidIn);
		} else if (section === 'non_operating_in') {
			nonOperatingIn = round2(nonOperatingIn + tx.paidIn);
		} else if (section === 'operating_out') {
			operatingOut = round2(operatingOut + tx.withdrawn);
		} else {
			nonOperatingOut = round2(nonOperatingOut + tx.withdrawn);
		}
		closingBalance = tx.balance;
	}

	const operatingProfit = round2(operatingIn - operatingOut);
	const operatingMargin = operatingIn > 0 ? round2((operatingProfit / operatingIn) * 100) : 0;
	const netCashFlow = round2(operatingIn + nonOperatingIn - operatingOut - nonOperatingOut);

	return {
		operatingIn,
		nonOperatingIn,
		operatingOut,
		nonOperatingOut,
		operatingProfit,
		operatingMargin,
		netCashFlow,
		closingBalance: round2(closingBalance),
		txnCount: transactions.length
	};
}

/**
 * Builds a 4-level hierarchical P&L breakdown (Flow Section → Category → Subcategory → Supplier → Transactions)
 * for the selected months, with optional single-month comparison deltas.
 */
export function buildPnlHierarchy(
	allTransactions: readonly FinanceTxnItem[],
	selectedMonths: readonly string[],
	comparisonMonth: string | null = null
): PnlHierarchyResult {
	const selectedSet = new Set(selectedMonths);
	const periodTxns = allTransactions.filter((t) => selectedSet.has(t.month));
	const comparisonTxns = comparisonMonth
		? allTransactions.filter((t) => t.month === comparisonMonth)
		: [];

	const totals = summarizeTransactions(periodTxns);
	const comparisonTotals = comparisonMonth ? summarizeTransactions(comparisonTxns) : null;

	// Build comparison lookup maps when comparisonMonth is active
	const compCat = new Map<string, number>();
	const compSub = new Map<string, number>();
	const compSup = new Map<string, number>();

	if (comparisonMonth) {
		for (const tx of comparisonTxns) {
			const amt = tx.paidIn > 0 ? tx.paidIn : tx.withdrawn;
			const catKey = `${tx.flowType}|${tx.category}`;
			const subLabel = tx.subcat?.trim() || 'General';
			const supLabel = tx.supplier?.trim() || 'Unspecified';
			const subKey = `${catKey}|${subLabel}`;
			const supKey = `${subKey}|${supLabel}`;

			compCat.set(catKey, round2((compCat.get(catKey) ?? 0) + amt));
			compSub.set(subKey, round2((compSub.get(subKey) ?? 0) + amt));
			compSup.set(supKey, round2((compSup.get(supKey) ?? 0) + amt));
		}
	}

	interface SupAcc {
		supplier: string;
		total: number;
		txnCount: number;
		byMonth: Record<string, number>;
		transactions: FinanceTxnItem[];
	}
	interface SubAcc {
		subcat: string;
		total: number;
		txnCount: number;
		byMonth: Record<string, number>;
		suppliers: Map<string, SupAcc>;
	}
	interface CatAcc {
		key: string;
		flowType: string;
		section: FlowSectionKey;
		category: string;
		costBehavior: string;
		total: number;
		txnCount: number;
		byMonth: Record<string, number>;
		subcats: Map<string, SubAcc>;
	}

	const catMap = new Map<string, CatAcc>();

	for (const tx of periodTxns) {
		const amt = tx.paidIn > 0 ? tx.paidIn : tx.withdrawn;
		const catKey = `${tx.flowType}|${tx.category}`;
		const subLabel = tx.subcat?.trim() || 'General';
		const supLabel = tx.supplier?.trim() || 'Unspecified';

		let cat = catMap.get(catKey);
		if (!cat) {
			cat = {
				key: catKey,
				flowType: tx.flowType,
				section: classifyFlowSection(tx.flowType),
				category: tx.category,
				costBehavior: tx.costBehavior,
				total: 0,
				txnCount: 0,
				byMonth: {},
				subcats: new Map()
			};
			catMap.set(catKey, cat);
		}
		cat.total = round2(cat.total + amt);
		cat.txnCount += 1;
		cat.byMonth[tx.month] = round2((cat.byMonth[tx.month] ?? 0) + amt);

		let sub = cat.subcats.get(subLabel);
		if (!sub) {
			sub = {
				subcat: subLabel,
				total: 0,
				txnCount: 0,
				byMonth: {},
				suppliers: new Map()
			};
			cat.subcats.set(subLabel, sub);
		}
		sub.total = round2(sub.total + amt);
		sub.txnCount += 1;
		sub.byMonth[tx.month] = round2((sub.byMonth[tx.month] ?? 0) + amt);

		let sup = sub.suppliers.get(supLabel);
		if (!sup) {
			sup = {
				supplier: supLabel,
				total: 0,
				txnCount: 0,
				byMonth: {},
				transactions: []
			};
			sub.suppliers.set(supLabel, sup);
		}
		sup.total = round2(sup.total + amt);
		sup.txnCount += 1;
		sup.byMonth[tx.month] = round2((sup.byMonth[tx.month] ?? 0) + amt);
		sup.transactions.push(tx);
	}

	const monthCount = Math.max(selectedMonths.length, 1);

	const allCategories: PnlCategoryNode[] = [...catMap.values()]
		.map((cat) => {
			const cTotal = comparisonMonth ? (compCat.get(cat.key) ?? 0) : null;
			const catDelta = computeDelta(cat.total, cTotal);

			const subcats: PnlSubcatNode[] = [...cat.subcats.values()]
				.map((sub) => {
					const subKey = `${cat.key}|${sub.subcat}`;
					const sComp = comparisonMonth ? (compSub.get(subKey) ?? 0) : null;
					const subDelta = computeDelta(sub.total, sComp);

					const suppliers: PnlSupplierNode[] = [...sub.suppliers.values()]
						.map((sup) => {
							const supKey = `${subKey}|${sup.supplier}`;
							const supComp = comparisonMonth ? (compSup.get(supKey) ?? 0) : null;
							const supDelta = computeDelta(sup.total, supComp);
							return {
								supplier: sup.supplier,
								total: sup.total,
								comparisonTotal: supComp,
								delta: supDelta.delta,
								deltaPct: supDelta.deltaPct,
								txnCount: sup.txnCount,
								byMonth: sup.byMonth,
								transactions: [...sup.transactions].sort((a, b) =>
									b.txnDate.localeCompare(a.txnDate)
								)
							};
						})
						.sort((a, b) => b.total - a.total);

					return {
						subcat: sub.subcat,
						total: sub.total,
						comparisonTotal: sComp,
						delta: subDelta.delta,
						deltaPct: subDelta.deltaPct,
						txnCount: sub.txnCount,
						byMonth: sub.byMonth,
						suppliers
					};
				})
				.sort((a, b) => b.total - a.total);

			return {
				key: cat.key,
				flowType: cat.flowType,
				section: cat.section,
				category: cat.category,
				costBehavior: cat.costBehavior,
				total: cat.total,
				avgPerMonth: round2(cat.total / monthCount),
				pctOfTradingIn:
					totals.operatingIn > 0 ? round2((cat.total / totals.operatingIn) * 100) : 0,
				comparisonTotal: cTotal,
				delta: catDelta.delta,
				deltaPct: catDelta.deltaPct,
				txnCount: cat.txnCount,
				byMonth: cat.byMonth,
				subcats
			};
		})
		.sort((a, b) => b.total - a.total);

	const sections: Record<FlowSectionKey, PnlCategoryNode[]> = {
		operating_in: allCategories.filter((c) => c.section === 'operating_in'),
		operating_out: allCategories.filter((c) => c.section === 'operating_out'),
		non_operating_in: allCategories.filter((c) => c.section === 'non_operating_in'),
		non_operating_out: allCategories.filter((c) => c.section === 'non_operating_out')
	};

	return {
		sections,
		allCategories,
		totals,
		comparisonTotals
	};
}
