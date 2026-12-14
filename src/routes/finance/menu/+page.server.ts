import { fail } from '@sveltejs/kit';
import { parseNumeric } from '$lib/domain/calculations';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

export interface MenuItemView {
	id: string;
	category: string;
	item: string;
	variant: string;
	primarySupplier: string;
	dietaryNotes: string;
	priceAuditNote: string;
	menuPriceIncVat: number;
	estIngredientCost: number;
	active: boolean;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'menu', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const rows = await financeStore.listMenuItems(actor);
	const items: MenuItemView[] = rows.map((r) => ({
		id: r.id,
		category: r.category,
		item: r.item,
		variant: r.variant,
		primarySupplier: r.primarySupplier,
		dietaryNotes: r.dietaryNotes,
		priceAuditNote: r.priceAuditNote,
		menuPriceIncVat: parseNumeric(r.menuPriceIncVat),
		estIngredientCost: parseNumeric(r.estIngredientCost),
		active: r.active
	}));

	const categories = [...new Set(items.map((i) => i.category))].sort();

	return {
		items,
		categories
	};
};

export const actions: Actions = {
	upsertItem: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'menu');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const id = String(fd.get('id') ?? '').trim() || undefined;
		const category = String(fd.get('category') ?? '').trim();
		const item = String(fd.get('item') ?? '').trim();
		const variant = String(fd.get('variant') ?? '').trim();
		const primarySupplier = String(fd.get('primarySupplier') ?? '').trim();
		const dietaryNotes = String(fd.get('dietaryNotes') ?? '').trim();
		const priceAuditNote = String(fd.get('priceAuditNote') ?? '').trim();
		const menuPriceIncVat = Number(fd.get('menuPriceIncVat'));
		const estIngredientCost = Number(fd.get('estIngredientCost'));

		if (!category || !item) {
			return fail(400, { error: 'Category and item name are required.' });
		}
		if (!Number.isFinite(menuPriceIncVat) || menuPriceIncVat < 0) {
			return fail(400, { error: 'Menu price must be a non-negative number.' });
		}
		if (!Number.isFinite(estIngredientCost) || estIngredientCost < 0) {
			return fail(400, { error: 'Ingredient cost must be a non-negative number.' });
		}

		await financeStore.upsertMenuItem(actor, {
			id,
			category,
			item,
			variant,
			primarySupplier,
			dietaryNotes,
			priceAuditNote,
			menuPriceIncVat,
			estIngredientCost,
			active: true
		});

		return { success: id ? `Updated "${item}"` : `Added "${item}" to menu costing` };
	},

	deleteItem: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'menu');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const itemId = String(fd.get('id') ?? '').trim();
		if (!itemId) return fail(400, { error: 'Missing menu item ID.' });

		await financeStore.deleteMenuItem(actor, itemId);
		return { success: 'Menu item removed.' };
	}
};
