import { error } from '@sveltejs/kit';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, procurementStore, settingsStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const ctx = requirePermission(locals, 'procurement', 'read');
	const actor = toStoreActor(ctx.user);

	const details = await procurementStore.getPurchaseOrderWithDetails(actor, params.orderId);
	if (!details) {
		throw error(404, 'Purchase order not found.');
	}

	const [branches, org] = await Promise.all([
		branchesStore.listBranches(actor),
		settingsStore.getOrganisationSettings()
	]);
	const branch = branches.find((b) => b.id === details.po.branchId) ?? null;

	return {
		...details,
		branch,
		org
	};
};
