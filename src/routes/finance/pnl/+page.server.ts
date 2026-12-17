import { parseNumeric, round2 } from '#lib/domain/calculations';
import {
	parsePeriodFromSearchParams,
	type FinanceTxnItem
} from '#lib/domain/finance-periods';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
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

export interface PnlWdbWeekSummary {
	id: string;
	branchId: string;
	weekStart: string;
	weekEnding: string;
	month: string;
	grossSales: number;
	netSales: number;
	cardTakings: number;
	foodPurchases: number;
	foodGpPct: number;
	wastageSalesVal: number;
	rotaActualHrs: number;
}

export interface PnlPayrollRunSummary {
	id: string;
	taxYear: string;
	period: string;
	status: string;
	payDate: string;
	month: string;
	staffCount: number;
	workedHours: number;
	grossPay: number;
	totalEmployerCost: number;
	netPay: number;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'pnl', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [data, wdbData, payrollData] = await Promise.all([
		financeStore.getPnlOverview(actor),
		hasPermission(ctx.user, 'finance', 'wdbAnalytics')
			? financeStore.getHistoricalWdbAnalytics(actor)
			: Promise.resolve(null),
		hasPermission(ctx.user, 'finance', 'payroll')
			? financeStore.getPayrollData(actor)
			: Promise.resolve(null)
	]);

	const partialSet = new Set(data.partialMonths);
	const monthMap = new Map<string, PnlMonthlyRow>();

	const transactions: FinanceTxnItem[] = data.transactions.map((tx) => {
		const paidIn = parseNumeric(tx.paidIn);
		const withdrawn = parseNumeric(tx.withdrawn);
		const balance = parseNumeric(tx.balance);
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
				closingBalance: balance,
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

		mRow.closingBalance = balance;
		mRow.txnCount += 1;

		return {
			id: tx.id,
			externalTxnId: tx.externalTxnId,
			txnDate: tx.txnDate,
			month: tx.month,
			stmtLabel: tx.stmtLabel,
			description: tx.description,
			paidIn,
			withdrawn,
			balance,
			flowType: tx.flowType,
			category: tx.category,
			subcat: tx.subcat,
			supplier: tx.supplier,
			costBehavior: tx.costBehavior
		};
	});

	const monthly = [...monthMap.values()]
		.sort((a, b) => a.month.localeCompare(b.month))
		.map((m) => ({
			...m,
			operatingProfit: round2(m.operatingIn - m.operatingOut),
			netCashFlow: round2(m.operatingIn + m.nonOperatingIn - m.operatingOut - m.nonOperatingOut)
		}));

	const availableMonths = monthly.map((m) => m.month);
	const initialSelection = parsePeriodFromSearchParams(
		url.searchParams,
		availableMonths,
		data.partialMonths,
		'ttm'
	);

	const initialViewParam = url.searchParams.get('view')?.trim() || '';
	const initialView: 'tree' | 'matrix' | 'monthly' =
		initialViewParam === 'matrix' || initialViewParam === 'monthly' ? initialViewParam : 'tree';

	const wdbWeeks: PnlWdbWeekSummary[] = wdbData
		? wdbData.weeks
				.filter((w) => w.hasSales)
				.map((w) => ({
					id: w.id,
					branchId: w.branchId,
					weekStart: w.weekStart,
					weekEnding: w.weekEnding,
					month: w.month || w.weekEnding.slice(0, 7),
					grossSales: parseNumeric(w.grossSales),
					netSales: parseNumeric(w.netSales),
					cardTakings: parseNumeric(w.cardTakings),
					foodPurchases: parseNumeric(w.foodPurchases),
					foodGpPct: parseNumeric(w.foodGpPct),
					wastageSalesVal: parseNumeric(w.wastageSalesVal),
					rotaActualHrs: parseNumeric(w.rotaActualHrs)
				}))
		: [];

	const payrollRuns: PnlPayrollRunSummary[] = payrollData
		? payrollData.runs
				.filter((r) => r.status === 'VERIFIED')
				.map((r) => ({
					id: r.id,
					taxYear: r.taxYear,
					period: r.period,
					status: r.status,
					payDate: r.payDate,
					month: r.payDate.slice(0, 7),
					staffCount: r.staffCount,
					workedHours: parseNumeric(r.workedHours),
					grossPay: parseNumeric(r.grossPay),
					totalEmployerCost: parseNumeric(r.totalEmployerCost),
					netPay: parseNumeric(r.netPay)
				}))
		: [];

	return {
		monthly,
		availableMonths,
		transactions,
		wdbWeeks,
		payrollRuns,
		initialSelection,
		initialView,
		closingBalance: data.closingBalance,
		statementCount: data.statements.length,
		latestPeriodEnd:
			data.statements.length > 0 ? data.statements[data.statements.length - 1].periodEnd : null,
		partialMonths: data.partialMonths
	};
};
