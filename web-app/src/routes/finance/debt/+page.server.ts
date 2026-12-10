import { fail } from '@sveltejs/kit';
import { parseNumeric } from '$lib/domain/calculations';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

export interface CompanyDebtView {
	id: string;
	creditor: string;
	category: string;
	priority: string;
	status: string;
	notes: string;
	balance: number;
	monthlyPayment: number;
	apr: number;
	includeInForecast: boolean;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'debt', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const rows = await financeStore.listCompanyDebts(actor);
	const debts: CompanyDebtView[] = rows.map((d) => ({
		id: d.id,
		creditor: d.creditor,
		category: d.category,
		priority: d.priority,
		status: d.status,
		notes: d.notes,
		balance: parseNumeric(d.balance),
		monthlyPayment: parseNumeric(d.monthlyPayment),
		apr: parseNumeric(d.apr),
		includeInForecast: d.includeInForecast
	}));

	return { debts };
};

export const actions: Actions = {
	upsertDebt: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'debt');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const id = String(fd.get('id') ?? '').trim() || undefined;
		const creditor = String(fd.get('creditor') ?? '').trim();
		const category = String(fd.get('category') ?? 'Business Loan').trim();
		const priority = String(fd.get('priority') ?? 'Medium').trim();
		const status = String(fd.get('status') ?? 'Active').trim();
		const notes = String(fd.get('notes') ?? '').trim();
		const balance = Number(fd.get('balance'));
		const monthlyPayment = Number(fd.get('monthlyPayment'));
		const apr = Number(fd.get('apr'));
		const includeInForecast = fd.get('includeInForecast') === 'on';

		if (!creditor) return fail(400, { error: 'Creditor name is required.' });
		if (!Number.isFinite(balance) || balance < 0) {
			return fail(400, { error: 'Balance must be a non-negative number.' });
		}
		if (!Number.isFinite(monthlyPayment) || monthlyPayment < 0) {
			return fail(400, { error: 'Monthly payment must be non-negative.' });
		}
		if (!Number.isFinite(apr) || apr < 0) {
			return fail(400, { error: 'APR must be non-negative.' });
		}

		await financeStore.upsertCompanyDebt(actor, {
			id,
			creditor,
			category,
			priority,
			status,
			notes,
			balance,
			monthlyPayment,
			apr,
			includeInForecast
		});

		return { success: id ? `Updated creditor "${creditor}"` : `Added creditor "${creditor}"` };
	},

	deleteDebt: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'debt');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '').trim();
		if (!id) return fail(400, { error: 'Missing debt ID.' });

		await financeStore.deleteCompanyDebt(actor, id);
		return { success: 'Creditor record deleted.' };
	}
};
