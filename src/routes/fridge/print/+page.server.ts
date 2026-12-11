import { snapToMondayISO } from '$lib/domain/calculations';
import { resolveActiveBranch } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { branchesStore, fridgeStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'fridge', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);
	const weekCommencing = snapToMondayISO(url.searchParams.get('week') || undefined);

	const [weekData, branch] = await Promise.all([
		fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing),
		branchesStore.getBranchById(actor, branchId)
	]);

	return {
		branchId,
		branch,
		weekCommencing: weekData.weekCommencing,
		units: weekData.units,
		readings: weekData.readings,
		correctiveActions: weekData.correctiveActions,
		verification: weekData.verification,
		printedAt: new Date().toISOString(),
		printedBy: ctx.user.name
	};
};
