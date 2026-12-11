import { parseNumeric } from '$lib/domain/calculations';
import { getAllowedFinanceTabs, hasPermission } from '$lib/permissions';
import { requireAuth, toStoreActor } from '$lib/server/auth/guards';
import { branchesStore, financeStore, fridgeStore, hsStore, wdbStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requireAuth(locals, url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = ctx.activeBranch;

	const canWdb = hasPermission(ctx.user, 'wdb', 'read');
	const canFinancePnl = hasPermission(ctx.user, 'finance', 'pnl');
	const allowedFinanceTabs = getAllowedFinanceTabs(ctx.user);

	const [branch, fridgeSummary, fridgeWeek, signoffs, manualSections, latestWdb, pnlOverview] =
		await Promise.all([
			branchesStore.getBranchById(actor, branchId),
			hasPermission(ctx.user, 'fridge', 'read')
				? fridgeStore.getTodayFridgeSummary(actor, branchId)
				: Promise.resolve(null),
			hasPermission(ctx.user, 'fridge', 'read')
				? fridgeStore.getFridgeWeekData(actor, branchId)
				: Promise.resolve(null),
			hasPermission(ctx.user, 'signoff', 'read')
				? hsStore.listSignoffs(actor, branchId)
				: Promise.resolve([]),
			hasPermission(ctx.user, 'manual', 'read')
				? hsStore.listManualSections(actor)
				: Promise.resolve([]),
			canWdb ? wdbStore.getLatestWdbSummaryForHome(actor, branchId) : Promise.resolve(null),
			canFinancePnl ? financeStore.getPnlOverview(actor) : Promise.resolve(null)
		]);

	const verifiedSignoffs = signoffs.filter((s) => Boolean(s.verifiedAt)).length;
	const pendingSignoffs = signoffs.length - verifiedSignoffs;
	const passedManualSections = manualSections.filter((s) => s.passed).length;
	const latestStatement =
		pnlOverview && pnlOverview.statements.length > 0
			? pnlOverview.statements[pnlOverview.statements.length - 1]
			: null;

	return {
		branch,
		fridgeSummary,
		weeklyCorrectiveActionsCount: fridgeWeek?.correctiveActions.length ?? 0,
		fridgeWeekVerified: Boolean(fridgeWeek?.verification),
		latestWdb: latestWdb
			? {
					branchId: latestWdb.branchId,
					weekEnding: latestWdb.weekEnding,
					grossSales: parseNumeric(latestWdb.grossSales),
					netSales: parseNumeric(latestWdb.netSales),
					foodGpPct: parseNumeric(latestWdb.foodGpPct),
					cashVariance: parseNumeric(latestWdb.cashVariance),
					rotaActualHrs: parseNumeric(latestWdb.rotaActualHrs)
				}
			: null,
		financeSnapshot: pnlOverview
			? {
					closingBalance: pnlOverview.closingBalance,
					latestStatementPeriod: latestStatement?.periodEnd ?? null,
					statementCount: pnlOverview.statements.length
				}
			: null,
		signoffStats: {
			total: signoffs.length,
			verified: verifiedSignoffs,
			pending: pendingSignoffs
		},
		handbookStats: {
			passed: passedManualSections,
			total: manualSections.length || 10
		},
		allowedFinanceTabCount: allowedFinanceTabs.length
	};
};
