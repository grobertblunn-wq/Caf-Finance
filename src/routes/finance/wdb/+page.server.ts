import { DEFAULT_WDB_HOUR_SLOTS, parseNumeric, round2 } from '#lib/domain/calculations';
import { DAY_KEYS, type BranchId, type DayKey } from '#lib/domain/types';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, financeStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export interface WdbWeekAnalyticsRow {
	id: string;
	branchId: BranchId;
	weekStart: string;
	weekEnding: string;
	month: string;
	source: string;
	hasSales: boolean;
	grossSales: number;
	netSales: number;
	cardTakings: number;
	cashTakings: number;
	pettyCash: number;
	cashToBank: number;
	actualCashBanked: number;
	cashVariance: number;
	foodPurchases: number;
	nonFoodPurchases: number;
	foodGpPct: number;
	wastageSalesVal: number;
	refundCount: number;
	refundValue: number;
	rotaForecastHrs: number;
	rotaActualHrs: number;
	rotaOperationalHrs: number;
	salesPerManHr: number;
	hourlySales: Record<string, Record<DayKey, number>> | null;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'wdbAnalytics', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [branches, analytics] = await Promise.all([
		branchesStore.listBranches(actor),
		financeStore.getHistoricalWdbAnalytics(actor)
	]);
	const allowedBranches = branches.map((b) => b.id);

	const weeks: WdbWeekAnalyticsRow[] = analytics.weeks.map((w) => {
		const gross = parseNumeric(w.grossSales);
		const card = parseNumeric(w.cardTakings);
		const opHrs = parseNumeric(w.rotaOperationalHrs);
		return {
			id: w.id,
			branchId: w.branchId,
			weekStart: w.weekStart,
			weekEnding: w.weekEnding,
			month: w.month,
			source: w.source,
			hasSales: w.hasSales,
			grossSales: gross,
			netSales: parseNumeric(w.netSales),
			cardTakings: card,
			cashTakings: round2(Math.max(0, gross - card)),
			pettyCash: parseNumeric(w.pettyCash),
			cashToBank: parseNumeric(w.cashToBank),
			actualCashBanked: parseNumeric(w.actualCashBanked),
			cashVariance: parseNumeric(w.cashVariance),
			foodPurchases: parseNumeric(w.foodPurchases),
			nonFoodPurchases: parseNumeric(w.nonFoodPurchases),
			foodGpPct: parseNumeric(w.foodGpPct),
			wastageSalesVal: parseNumeric(w.wastageSalesVal),
			refundCount: w.refundCount,
			refundValue: parseNumeric(w.refundValue),
			rotaForecastHrs: parseNumeric(w.rotaForecastHrs),
			rotaActualHrs: parseNumeric(w.rotaActualHrs),
			rotaOperationalHrs: opHrs,
			salesPerManHr: opHrs > 0 ? round2(gross / opHrs) : 0,
			hourlySales: w.hourlySales
		};
	});

	const goodsRollup = analytics.goodsReceived.map((g) => ({
		branchId: g.branchId,
		weekEnding: g.weekEnding,
		month: g.weekEnding.slice(0, 7),
		supplier: g.supplier,
		supplierGroup: g.supplierGroup,
		totalAmount: parseNumeric(g.totalAmount)
	}));

	const pettyCashRollup = analytics.pettyCash.map((p) => ({
		branchId: p.branchId,
		weekEnding: p.weekEnding,
		month: p.weekEnding.slice(0, 7),
		category: p.category || 'Uncategorised',
		description: p.description,
		cost: parseNumeric(p.cost)
	}));

	const months = [...new Set(weeks.map((w) => w.month))].sort((a, b) => b.localeCompare(a));

	return {
		branches: branches.map((b) => ({ id: b.id, name: b.name })),
		allowedBranches,
		months,
		hourSlots: [...DEFAULT_WDB_HOUR_SLOTS],
		dayKeys: [...DAY_KEYS],
		weeks,
		goodsRollup,
		pettyCashRollup
	};
};
