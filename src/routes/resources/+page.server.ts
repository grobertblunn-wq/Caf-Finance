import { fail } from '@sveltejs/kit';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requireAuth, toStoreActor } from '#lib/server/auth/guards';
import { resourcesStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requireAuth(locals, url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);

	const canInventory = hasPermission(ctx.user, 'inventory', 'readQty');
	const canCost = hasPermission(ctx.user, 'inventory', 'readCost');
	const canCommitments = hasPermission(ctx.user, 'commitments', 'read');
	const canMarketIntel = hasPermission(ctx.user, 'marketIntel', 'read');

	const [inventory, commitments, observations] = await Promise.all([
		canInventory ? resourcesStore.listInventory(actor, branchId).catch(() => []) : Promise.resolve([]),
		canCommitments ? resourcesStore.listCommitments(actor).catch(() => []) : Promise.resolve([]),
		canMarketIntel ? resourcesStore.listPriceObservations(actor).catch(() => []) : Promise.resolve([])
	]);

	return {
		branchId,
		canInventory,
		canCost,
		canCommitments,
		canMarketIntel,
		inventory,
		commitments,
		observations
	};
};

export const actions: Actions = {
	updateCount: async ({ locals, request, url }) => {
		const ctx = requireAuth(locals, url.pathname);
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const form = await request.formData();
		const itemId = String(form.get('itemId') ?? '');
		const currentQty = Number(form.get('currentQty') ?? 0);
		if (!itemId) return fail(400, { error: 'Missing item ID' });
		await resourcesStore.updateStockCount(actor, branchId, itemId, currentQty);
		return { ok: true };
	},

	addInventoryItem: async ({ locals, request, url }) => {
		const ctx = requireAuth(locals, url.pathname);
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { error: 'Item name is required' });
		const rawCost = String(form.get('unitCostGbp') ?? '').trim();
		await resourcesStore.createInventoryItem(actor, {
			branchId,
			name,
			category: String(form.get('category') ?? 'General'),
			unitOfMeasure: String(form.get('unitOfMeasure') ?? 'unit'),
			currentQty: Number(form.get('currentQty') ?? 0),
			parLevel: Number(form.get('parLevel') ?? 0),
			reorderPoint: Number(form.get('reorderPoint') ?? 0),
			unitCostGbp: rawCost !== '' ? Number(rawCost) : null
		});
		return { ok: true };
	},

	addCommitment: async ({ locals, request, url }) => {
		const ctx = requireAuth(locals, url.pathname);
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const form = await request.formData();
		const title = String(form.get('title') ?? '').trim();
		const counterparty = String(form.get('counterparty') ?? '').trim();
		if (!title || !counterparty) return fail(400, { error: 'Title and counterparty are required' });
		await resourcesStore.createCommitment(actor, {
			branchId,
			category: (String(form.get('category') ?? 'lease') as
				| 'lease'
				| 'utility'
				| 'insurance'
				| 'equipment_finance'
				| 'software'
				| 'other'),
			title,
			counterparty,
			monthlyCostGbp: Number(form.get('monthlyCostGbp') ?? 0),
			renewalDate: String(form.get('renewalDate') ?? '').trim() || null,
			breakClauseDate: String(form.get('breakClauseDate') ?? '').trim() || null,
			noticeDays: Number(form.get('noticeDays') ?? 30),
			autoRenews: form.get('autoRenews') === 'on'
		});
		return { ok: true };
	},

	addObservation: async ({ locals, request, url }) => {
		const ctx = requireAuth(locals, url.pathname);
		const actor = toStoreActor(ctx.user);
		const form = await request.formData();
		const entityName = String(form.get('entityName') ?? '').trim();
		const itemLabel = String(form.get('itemLabel') ?? '').trim();
		if (!entityName || !itemLabel) return fail(400, { error: 'Entity and item label are required' });
		await resourcesStore.recordPriceObservation(actor, {
			source: (String(form.get('source') ?? 'competitor_scrape') as
				| 'supplier_invoice'
				| 'competitor_scrape'
				| 'market_benchmark'
				| 'manual'),
			entityName,
			itemLabel,
			observedPriceGbp: Number(form.get('observedPriceGbp') ?? 0),
			unitLabel: String(form.get('unitLabel') ?? 'unit')
		});
		return { ok: true };
	}
};
