import { error, redirect } from '@sveltejs/kit';
import { getAllowedFinanceTabs } from '#lib/permissions';
import { requireAuth } from '#lib/server/auth/guards';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requireAuth(locals, url.pathname);
	const allowed = getAllowedFinanceTabs(ctx.user);

	if (allowed.length === 0) {
		error(403, 'You do not have permission to access any Business & Finance tabs.');
	}

	const firstTab = allowed.includes('pnl') ? 'pnl' : allowed[0];
	redirect(303, `/finance/${firstTab}`);
};
