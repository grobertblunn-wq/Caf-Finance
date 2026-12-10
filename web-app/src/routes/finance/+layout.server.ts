import { error } from '@sveltejs/kit';
import { getAllowedFinanceTabs, hasPermission } from '$lib/permissions';
import { requireAuth } from '$lib/server/auth/guards';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const ctx = requireAuth(locals, url.pathname + url.search);
	const allowedFinanceTabs = getAllowedFinanceTabs(ctx.user);

	if (allowedFinanceTabs.length === 0) {
		error(403, 'You do not have permission to access the Business & Finance Suite.');
	}

	return {
		allowedFinanceTabs,
		financePermissions: {
			canExport: hasPermission(ctx.user, 'finance', 'export'),
			canPostManualJe: hasPermission(ctx.user, 'finance', 'bookkeepingPost'),
			canImportBankCsv: hasPermission(ctx.user, 'finance', 'importBankCsv')
		}
	};
};
