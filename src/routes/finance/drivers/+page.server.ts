import { parseNumeric, round2 } from '#lib/domain/calculations';
import {
	parsePeriodFromSearchParams,
	resolvePeriodMonths
} from '#lib/domain/finance-periods';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export interface CostDriverRow {
	category: string;
	costBehavior: string;
	total: number;
	pctOfRevenue: number;
	pctOfOutflows: number;
	txnCount: number;
}

export interface MonthlyDriverPoint {
	month: string;
	revenue: number;
	cogsPct: number;
	labourPct: number;
	rentUtilPct: number;
}

const PARTIAL_MONTHS = ['2025-10', '2026-11'];

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'drivers', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const { transactions, payrollRuns } = await financeStore.getCostDriversData(actor);

	const availableMonths = [...new Set(transactions.map((t) => t.month))].sort((a, b) =>
		a.localeCompare(b)
	);
	const selection = parsePeriodFromSearchParams(
		url.searchParams,
		availableMonths,
		PARTIAL_MONTHS,
		'ttm'
	);
	const resolvedPeriod = resolvePeriodMonths(selection, availableMonths, PARTIAL_MONTHS);
	const selectedMonthSet = new Set(resolvedPeriod.months);

	const scopedTxns = transactions.filter((t) => selectedMonthSet.has(t.month));
	let totalRevenue = 0;
	let totalOpOutflows = 0;

	const catMap = new Map<string, { costBehavior: string; total: number; count: number }>();
	const monthBuckets = new Map<
		string,
		{ revenue: number; cogs: number; labour: number; rentUtil: number }
	>();

	for (const tx of scopedTxns) {
		const paidIn = parseNumeric(tx.paidIn);
		const withdrawn = parseNumeric(tx.withdrawn);
		const bucket = monthBuckets.get(tx.month) ?? {
			revenue: 0,
			cogs: 0,
			labour: 0,
			rentUtil: 0
		};

		if (tx.flowType === 'Operating Income') {
			totalRevenue += paidIn;
			bucket.revenue += paidIn;
		} else if (tx.flowType === 'Operating Expense') {
			totalOpOutflows += withdrawn;
			const cur = catMap.get(tx.category) ?? {
				costBehavior: tx.costBehavior,
				total: 0,
				count: 0
			};
			cur.total += withdrawn;
			cur.count += 1;
			catMap.set(tx.category, cur);

			const catLower = tx.category.toLowerCase();
			if (catLower.includes('cogs') || catLower.includes('packaging')) {
				bucket.cogs += withdrawn;
			} else if (catLower.includes('payroll') || catLower.includes('wage')) {
				bucket.labour += withdrawn;
			} else if (catLower.includes('rent') || catLower.includes('utilit')) {
				bucket.rentUtil += withdrawn;
			}
		}

		monthBuckets.set(tx.month, bucket);
	}

	const drivers: CostDriverRow[] = [...catMap.entries()]
		.map(([category, v]) => ({
			category,
			costBehavior: v.costBehavior,
			total: round2(v.total),
			pctOfRevenue: totalRevenue > 0 ? round2((v.total / totalRevenue) * 100) : 0,
			pctOfOutflows: totalOpOutflows > 0 ? round2((v.total / totalOpOutflows) * 100) : 0,
			txnCount: v.count
		}))
		.sort((a, b) => b.total - a.total);

	const monthlyTrend: MonthlyDriverPoint[] = [...monthBuckets.entries()]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([month, b]) => ({
			month,
			revenue: round2(b.revenue),
			cogsPct: b.revenue > 0 ? round2((b.cogs / b.revenue) * 100) : 0,
			labourPct: b.revenue > 0 ? round2((b.labour / b.revenue) * 100) : 0,
			rentUtilPct: b.revenue > 0 ? round2((b.rentUtil / b.revenue) * 100) : 0
		}));

	// Staff payroll cost driver breakdown across verified runs inside the selected period
	const verifiedRuns = payrollRuns.filter(
		(r) => r.status === 'VERIFIED' && selectedMonthSet.has(r.payDate.slice(0, 7))
	);
	const payrollBreakdown = verifiedRuns.reduce(
		(acc, r) => {
			acc.grossPay += parseNumeric(r.grossPay);
			acc.employerNi += parseNumeric(r.employerNi);
			acc.employerPension += parseNumeric(r.employerPension);
			acc.holidayPay += parseNumeric(r.holidayPay);
			acc.workedHours += parseNumeric(r.workedHours);
			acc.supervisorHours += parseNumeric(r.supervisorHours);
			acc.serverHours += parseNumeric(r.serverHours);
			acc.cleanerHours += parseNumeric(r.cleanerHours);
			return acc;
		},
		{
			runsCount: verifiedRuns.length,
			grossPay: 0,
			employerNi: 0,
			employerPension: 0,
			holidayPay: 0,
			workedHours: 0,
			supervisorHours: 0,
			serverHours: 0,
			cleanerHours: 0
		}
	);

	return {
		availableMonths,
		partialMonths: PARTIAL_MONTHS,
		resolvedPeriod,
		totalRevenue: round2(totalRevenue),
		totalOpOutflows: round2(totalOpOutflows),
		drivers,
		monthlyTrend,
		payrollBreakdown
	};
};
