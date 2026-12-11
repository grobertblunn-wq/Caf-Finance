import { resolveActiveBranch } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { branchesStore, hsStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'manual', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);

	const [sections, branch] = await Promise.all([
		hsStore.listManualSections(actor),
		branchesStore.getBranchById(actor, branchId)
	]);

	const tabParam = url.searchParams.get('tab');
	const initialTab: 'handbook' | 'allergens' = tabParam === 'allergens' ? 'allergens' : 'handbook';

	return {
		branchId,
		branch,
		sections,
		initialTab
	};
};
