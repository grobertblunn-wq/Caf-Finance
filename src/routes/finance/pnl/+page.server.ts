import { parseNumeric, round2 } from '$lib/domain/calculations';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export interface PnlMonthlyRow {
	month: string;
	isPartial: boolean;
	operatingIn: number;
	nonOperatingIn: number;
	operatingOut: number;
	nonOperatingOut: number;
	operatingProfit: number;
	netCashFlow: number;
	closingBalance: number;
	txnCount: number;
}

export interface PnlCategoryRow {
	category: string;
	flowType: string;
	ttmTotal: number;
	allTotal: number;
	txnCount: number;
	byMonth: Record<string, number>;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'pnl', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const data = await financeStore.getPnlOverview(actor);
	const partialSet = new Set(data.partialMonths);

	const monthMap = new Map<string, PnlMonthlyRow>();
	const catMap = new Map<string, PnlCategoryRow>();

	for (const tx of data.transactions) {
		const paidIn = parseNumeric(tx.paidIn);
		const withdrawn = parseNumeric(tx.withdrawn);
		const bal = parseNumeric(tx.balance);
		const isPartial = partialSet.has(tx.month);

		let mRow = monthMap.get(tx.month);
		if (!mRow) {
			mRow = {
				month: tx.month,
				isPartial,
				operatingIn: 0,
				nonOperatingIn: 0,
				operatingOut: 0,
				nonOperatingOut: 0,
				operatingProfit: 0,
				netCashFlow: 0,
				closingBalance: bal,
				txnCount: 0
			};
			monthMap.set(tx.month, mRow);
		}

		if (tx.flowType === 'Operating Income') {
			mRow.operatingIn = round2(mRow.operatingIn + paidIn);
		} else if (tx.flowType === 'Non-Operating Inflow') {
			mRow.nonOperatingIn = round2(mRow.nonOperatingIn + paidIn);
		} else if (tx.flowType === 'Operating Expense') {
			mRow.operatingOut = round2(mRow.operatingOut + withdrawn);
		} else {
			mRow.nonOperatingOut = round2(mRow.nonOperatingOut + withdrawn);
		}

		mRow.closingBalance = bal;
		mRow.txnCount += 1;

		const key = `${tx.flowType}|${tx.category}`;
		const amount = paidIn > 0 ? paidIn : withdrawn;
		let cRow = catMap.get(key);
		if (!cRow) {
			cRow = {
				category: tx.category,
				flowType: tx.flowType,
				ttmTotal: 0,
				allTotal: 0,
				txnCount: 0,
				byMonth: {}
			};
			catMap.set(key, cRow);
		}
		cRow.allTotal = round2(cRow.allTotal + amount);
		if (!isPartial) {
			cRow.ttmTotal = round2(cRow.ttmTotal + amount);
		}
		cRow.txnCount += 1;
		cRow.byMonth[tx.month] = round2((cRow.byMonth[tx.month] ?? 0) + amount);
	}

	const monthly = [...monthMap.values()]
		.sort((a, b) => a.month.localeCompare(b.month))
		.map((m) => ({
			...m,
			operatingProfit: round2(m.operatingIn - m.operatingOut),
			netCashFlow: round2(m.operatingIn + m.nonOperatingIn - m.operatingOut - m.nonOperatingOut)
		}));

	const categories = [...catMap.values()].sort((a, b) => b.allTotal - a.allTotal);

	return {
		monthly,
		categories,
		closingBalance: data.closingBalance,
		statementCount: data.statements.length,
		latestPeriodEnd:
			data.statements.length > 0 ? data.statements[data.statements.length - 1].periodEnd : null,
		partialMonths: data.partialMonths
	};
};
