import { hasPermission } from '#lib/permissions';
import { requireAuth } from '#lib/server/auth/guards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requireAuth(locals, url.pathname + url.search);
	const rawTab = url.searchParams.get('tab');
	const initialTab: 'bank' | 'daily' | 'payroll' | 'menu' | null =
		rawTab === 'bank' || rawTab === 'daily' || rawTab === 'payroll' || rawTab === 'menu'
			? rawTab
			: null;

	return {
		initialTab,
		canWdbEdit: hasPermission(ctx.user, 'wdb', 'edit'),
		canImportBank: hasPermission(ctx.user, 'finance', 'importBankCsv'),
		canPayroll: hasPermission(ctx.user, 'finance', 'payroll'),
		canMenu: hasPermission(ctx.user, 'finance', 'menu')
	};
};
