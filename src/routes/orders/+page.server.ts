import { fail } from '@sveltejs/kit';
import type { DayKey } from '#lib/domain/types';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, procurementStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'procurement', 'read', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);
	const branchId = locals.activeBranch || 'battlefield';

	const [dashboard, branches] = await Promise.all([
		procurementStore.getProcurementDashboard(actor, branchId),
		branchesStore.listBranches(actor)
	]);

	const activeBranchObj = branches.find((b) => b.id === branchId) ?? branches[0] ?? null;

	return {
		branchId,
		branch: activeBranchObj,
		dashboard,
		perms: {
			canReceive: hasPermission(ctx.user, 'procurement', 'receiveDelivery'),
			canVerify: hasPermission(ctx.user, 'procurement', 'verifyInvoice'),
			canCreateOrder: hasPermission(ctx.user, 'procurement', 'createOrder'),
			canApproveOrder: hasPermission(ctx.user, 'procurement', 'approveOrder'),
			canImportHistory: hasPermission(ctx.user, 'procurement', 'importHistory'),
			canManageCatalogue: hasPermission(ctx.user, 'procurement', 'manageCatalogue')
		}
	};
};

export const actions: Actions = {
	verifyInvoice: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'verifyInvoice');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const payloadRaw = String(fd.get('payload') || '');
			if (!payloadRaw) return fail(400, { error: 'Missing invoice verification payload.' });
			const payload = JSON.parse(payloadRaw);
			const updated = await procurementStore.verifyAndPostInvoice(actor, payload);
			return { ok: true, action: 'verifyInvoice', invoiceId: updated.id };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to verify invoice.'
			});
		}
	},

	createOrder: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'createOrder');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const payloadRaw = String(fd.get('payload') || '');
			if (!payloadRaw) return fail(400, { error: 'Missing purchase order payload.' });
			const payload = JSON.parse(payloadRaw);
			const po = await procurementStore.createPurchaseOrder(actor, payload);
			return { ok: true, action: 'createOrder', poId: po.id, poNumber: po.poNumber };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to create purchase order.'
			});
		}
	},

	updateOrderStatus: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'approveOrder');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const poId = String(fd.get('poId') || '').trim();
			const status = String(fd.get('status') || '').trim() as
				| 'draft'
				| 'approved'
				| 'sent'
				| 'partially_received'
				| 'received'
				| 'cancelled';
			await procurementStore.updatePurchaseOrderStatus(actor, poId, status);
			return { ok: true, action: 'updateOrderStatus' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to update order status.'
			});
		}
	},

	spotCount: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'createOrder');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const branchId = String(fd.get('branchId') || locals.activeBranch || 'battlefield');
			const inventoryItemId = String(fd.get('inventoryItemId') || '').trim();
			const countedQty = Number(fd.get('countedQty'));
			if (!inventoryItemId || !Number.isFinite(countedQty) || countedQty < 0) {
				return fail(400, { error: 'Enter a valid non-negative count.' });
			}
			await procurementStore.recordQuickSpotCount(actor, branchId, inventoryItemId, countedQty);
			return { ok: true, action: 'spotCount' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to save spot count.'
			});
		}
	},

	updateSupplier: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'manageCatalogue');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const supplierId = String(fd.get('supplierId') || '').trim();
			const orderingChannel = String(fd.get('orderingChannel') || 'whatsapp').trim();
			const orderContactName = String(fd.get('orderContactName') || '').trim();
			const orderPhone = String(fd.get('orderPhone') || '').trim();
			const portalUrl = String(fd.get('portalUrl') || '').trim();
			const cutoffTime = String(fd.get('cutoffTime') || '').trim();
			const leadTimeDays = Number(fd.get('leadTimeDays') || 1);
			const minOrderValueGbp = Number(fd.get('minOrderValueGbp') || 0);
			const paymentTermsDays = Number(fd.get('paymentTermsDays') || 30);
			const deliveryDaysRaw = String(fd.get('deliveryDays') || '[]');
			const deliveryDays = JSON.parse(deliveryDaysRaw) as DayKey[];
			const accountRefsRaw = String(fd.get('accountRefs') || '{}');
			const accountRefs = JSON.parse(accountRefsRaw) as Record<string, string>;
			const notes = String(fd.get('notes') || '').trim();

			await procurementStore.updateSupplierProfile(actor, supplierId, {
				orderingChannel,
				orderContactName,
				orderPhone,
				portalUrl,
				cutoffTime,
				leadTimeDays: Number.isFinite(leadTimeDays) ? leadTimeDays : 1,
				minOrderValueGbp: Number.isFinite(minOrderValueGbp) ? minOrderValueGbp : 0,
				paymentTermsDays: Number.isFinite(paymentTermsDays) ? paymentTermsDays : 30,
				deliveryDays,
				accountRefs,
				notes
			});
			return { ok: true, action: 'updateSupplier' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to update supplier.'
			});
		}
	},

	addSupplierAlias: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'procurement', 'manageCatalogue');
		const actor = toStoreActor(ctx.user);

		try {
			const fd = await request.formData();
			const supplierId = String(fd.get('supplierId') || '').trim();
			const aliasName = String(fd.get('aliasName') || '').trim();
			await procurementStore.addSupplierAlias(actor, supplierId, aliasName);
			return { ok: true, action: 'addSupplierAlias' };
		} catch (err) {
			return fail(400, {
				error: err instanceof Error ? err.message : 'Failed to add supplier alias.'
			});
		}
	}
};
