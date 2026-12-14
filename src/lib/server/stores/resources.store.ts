import { and, asc, desc, eq } from 'drizzle-orm';
import {
	sanitizeInventoryForRole,
	type InventoryRecord,
	type ManagerInventoryView
} from '#lib/domain/autonomy';
import { parseNumeric } from '#lib/domain/calculations';
import { assertStoreAccess, type StoreActor } from '#lib/server/auth/guards';
import { db } from '#lib/server/db';
import {
	businessCommitments,
	inventoryItems,
	priceObservations,
	type BusinessCommitmentRow,
	type PriceObservationRow
} from '#lib/server/db/schema';

export type SafeInventoryRow = InventoryRecord | ManagerInventoryView;

export async function listInventory(
	actor: StoreActor,
	branchId: string
): Promise<SafeInventoryRow[]> {
	assertStoreAccess(actor, { resource: 'inventory', action: 'readQty', branch: branchId });

	const rows = await db
		.select()
		.from(inventoryItems)
		.where(and(eq(inventoryItems.branchId, branchId), eq(inventoryItems.active, true)))
		.orderBy(asc(inventoryItems.category), asc(inventoryItems.name));

	return rows.map((r) =>
		sanitizeInventoryForRole(
			{
				id: r.id,
				branchId: r.branchId,
				name: r.name,
				sku: r.sku,
				category: r.category,
				unitOfMeasure: r.unitOfMeasure,
				currentQty: parseNumeric(r.currentQty),
				parLevel: parseNumeric(r.parLevel),
				reorderPoint: parseNumeric(r.reorderPoint),
				supplierId: r.supplierId,
				unitCostGbp: r.unitCostGbp !== null ? parseNumeric(r.unitCostGbp) : null
			},
			actor.role
		)
	);
}

export async function updateStockCount(
	actor: StoreActor,
	branchId: string,
	itemId: string,
	currentQty: number
): Promise<void> {
	assertStoreAccess(actor, { resource: 'inventory', action: 'count', branch: branchId });

	const safeQty = Math.max(0, Number.isFinite(currentQty) ? currentQty : 0);
	await db
		.update(inventoryItems)
		.set({
			currentQty: safeQty.toFixed(2),
			lastCountedAt: new Date(),
			updatedAt: new Date()
		})
		.where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.branchId, branchId)));
}

export async function createInventoryItem(
	actor: StoreActor,
	input: {
		branchId: string;
		name: string;
		sku?: string;
		category?: string;
		unitOfMeasure?: string;
		currentQty?: number;
		parLevel?: number;
		reorderPoint?: number;
		unitCostGbp?: number | null;
	}
): Promise<void> {
	assertStoreAccess(actor, { resource: 'inventory', action: 'managePar', branch: input.branchId });
	const hasCost = input.unitCostGbp !== undefined && input.unitCostGbp !== null;
	if (hasCost) {
		assertStoreAccess(actor, { resource: 'inventory', action: 'readCost', branch: input.branchId });
	}

	await db.insert(inventoryItems).values({
		branchId: input.branchId,
		name: input.name.trim(),
		sku: (input.sku ?? '').trim(),
		category: (input.category ?? 'General').trim() || 'General',
		unitOfMeasure: (input.unitOfMeasure ?? 'unit').trim() || 'unit',
		currentQty: (input.currentQty ?? 0).toFixed(2),
		parLevel: (input.parLevel ?? 0).toFixed(2),
		reorderPoint: (input.reorderPoint ?? 0).toFixed(2),
		unitCostGbp: hasCost ? Number(input.unitCostGbp).toFixed(2) : null,
		lastCountedAt: new Date()
	});
}

export async function listCommitments(actor: StoreActor): Promise<BusinessCommitmentRow[]> {
	assertStoreAccess(actor, { resource: 'commitments', action: 'read' });
	return db
		.select()
		.from(businessCommitments)
		.where(eq(businessCommitments.active, true))
		.orderBy(asc(businessCommitments.renewalDate), asc(businessCommitments.title));
}

export async function createCommitment(
	actor: StoreActor,
	input: {
		branchId?: string | null;
		category: 'lease' | 'utility' | 'insurance' | 'equipment_finance' | 'software' | 'other';
		title: string;
		counterparty: string;
		monthlyCostGbp: number;
		renewalDate?: string | null;
		breakClauseDate?: string | null;
		noticeDays?: number;
		autoRenews?: boolean;
		notes?: string;
	}
): Promise<void> {
	assertStoreAccess(actor, { resource: 'commitments', action: 'manage' });
	await db.insert(businessCommitments).values({
		branchId: input.branchId || null,
		category: input.category,
		title: input.title.trim(),
		counterparty: input.counterparty.trim(),
		monthlyCostGbp: (Number.isFinite(input.monthlyCostGbp) ? input.monthlyCostGbp : 0).toFixed(2),
		renewalDate: input.renewalDate || null,
		breakClauseDate: input.breakClauseDate || null,
		noticeDays: input.noticeDays ?? 30,
		autoRenews: Boolean(input.autoRenews),
		notes: (input.notes ?? '').trim()
	});
}

export async function listPriceObservations(
	actor: StoreActor,
	limit = 50
): Promise<PriceObservationRow[]> {
	assertStoreAccess(actor, { resource: 'marketIntel', action: 'read' });
	return db
		.select()
		.from(priceObservations)
		.orderBy(desc(priceObservations.observedAt))
		.limit(limit);
}

export async function recordPriceObservation(
	actor: StoreActor,
	input: {
		source: 'supplier_invoice' | 'competitor_scrape' | 'market_benchmark' | 'manual';
		entityName: string;
		itemLabel: string;
		observedPriceGbp: number;
		unitLabel?: string;
		sourceUrl?: string;
	}
): Promise<void> {
	assertStoreAccess(actor, { resource: 'marketIntel', action: 'manage' });
	await db.insert(priceObservations).values({
		source: input.source,
		entityName: input.entityName.trim(),
		itemLabel: input.itemLabel.trim(),
		observedPriceGbp: (Number.isFinite(input.observedPriceGbp) ? input.observedPriceGbp : 0).toFixed(2),
		unitLabel: (input.unitLabel ?? 'unit').trim() || 'unit',
		sourceUrl: (input.sourceUrl ?? '').trim()
	});
}
