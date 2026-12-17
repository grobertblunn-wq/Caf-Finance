import { error } from '@sveltejs/kit';
import { and, asc, desc, eq, lt } from 'drizzle-orm';
import {
	computeWdbTotals,
	emptyWdbDailyFigures,
	getWeekStartFromEndingISO,
	parseNumeric,
	snapToSundayISO,
	sumDayNumbers,
	toNumericString,
	type WdbComputedTotals
} from '#lib/domain/calculations';
import type {
	BranchId,
	WdbCategorySales,
	WdbDailyFigures,
	WdbHourlySales
} from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type RotaEntryRow,
	type WdbGoodsReceivedRow,
	type WdbPettyCashRow,
	type WdbRefundRow,
	type WdbWastageRow,
	type WdbWeekRow
} from '#lib/server/db';
import { writeAuditLog } from './audit';
import type {
	RotaEntrySaveInput,
	StoreActor,
	WdbGoodsRowInput,
	WdbPettyCashCreateInput,
	WdbRefundCreateInput,
	WdbWastageCreateInput
} from './types';

export interface WdbWeekDetail {
	week: WdbWeekRow;
	pettyCash: WdbPettyCashRow[];
	wastage: WdbWastageRow[];
	refunds: WdbRefundRow[];
	goodsReceived: WdbGoodsReceivedRow[];
	rotaEntries: RotaEntryRow[];
	computed: WdbComputedTotals;
}

export interface RotaWeekData {
	week: WdbWeekRow;
	entries: RotaEntryRow[];
	savedWeeks: Array<{ weekEnding: string; weekStart: string; rotaActualHrs: string }>;
}

async function ensureWeekRecord(
	branchId: BranchId,
	weekEndingInput: string,
	actor: { id: string | null; name: string }
): Promise<WdbWeekRow> {
	const weekEnding = snapToSundayISO(weekEndingInput);
	const weekStart = getWeekStartFromEndingISO(weekEnding);
	const month = weekEnding.slice(0, 7);

	const [existing] = await db
		.select()
		.from(schema.wdbWeeks)
		.where(and(eq(schema.wdbWeeks.branchId, branchId), eq(schema.wdbWeeks.weekEnding, weekEnding)))
		.limit(1);

	if (existing) return existing;

	const [created] = await db
		.insert(schema.wdbWeeks)
		.values({
			branchId,
			weekStart,
			weekEnding,
			month,
			source: 'app',
			completedBy: actor.name,
			dailyFigures: emptyWdbDailyFigures(),
			updatedByUserId: actor.id,
			updatedAt: new Date()
		})
		.onConflictDoNothing()
		.returning();

	if (created) return created;

	const [refetched] = await db
		.select()
		.from(schema.wdbWeeks)
		.where(and(eq(schema.wdbWeeks.branchId, branchId), eq(schema.wdbWeeks.weekEnding, weekEnding)))
		.limit(1);
	return refetched;
}

async function recomputeAndPersistWeekRollups(
	wdbWeekId: string,
	actorId: string | null
): Promise<WdbComputedTotals> {
	const [weekRows, pettyCash, wastage, refunds, goodsReceived, rotaRows] = await Promise.all([
		db.select().from(schema.wdbWeeks).where(eq(schema.wdbWeeks.id, wdbWeekId)).limit(1),
		db.select().from(schema.wdbPettyCash).where(eq(schema.wdbPettyCash.wdbWeekId, wdbWeekId)),
		db.select().from(schema.wdbWastage).where(eq(schema.wdbWastage.wdbWeekId, wdbWeekId)),
		db.select().from(schema.wdbRefunds).where(eq(schema.wdbRefunds.wdbWeekId, wdbWeekId)),
		db
			.select()
			.from(schema.wdbGoodsReceived)
			.where(eq(schema.wdbGoodsReceived.wdbWeekId, wdbWeekId)),
		db.select().from(schema.rotaEntries).where(eq(schema.rotaEntries.wdbWeekId, wdbWeekId))
	]);

	const week = weekRows[0];
	if (!week) error(404, 'WDB week not found');

	const computed = computeWdbTotals({
		dailyFigures: week.dailyFigures ?? emptyWdbDailyFigures(),
		categorySales: week.categorySales,
		hourlySales: week.hourlySales,
		pettyCashItems: pettyCash.map((p) => ({
			dayKey: p.dayKey,
			foodStock: p.foodStock,
			cost: parseNumeric(p.cost)
		})),
		goodsItems: goodsReceived.map((g) => ({
			supplierGroup: g.supplierGroup,
			openingStock: parseNumeric(g.openingStock),
			totalAmount: parseNumeric(g.totalAmount),
			stockTransfer: parseNumeric(g.stockTransfer),
			closingStock: parseNumeric(g.closingStock)
		})),
		wastageItems: wastage.map((w) => ({
			salesValue: parseNumeric(w.salesValue),
			opsCost: parseNumeric(w.opsCost)
		})),
		refundItems: refunds.map((r) => ({
			value: parseNumeric(r.value)
		})),
		rotaItems: rotaRows.map((r) => ({
			roleLabel: r.roleLabel,
			forecastHrs: r.forecastHrs,
			actualHrs: r.actualHrs
		}))
	});

	const hasHourlyData =
		week.hourlySales && Object.values(week.hourlySales).some((dayMap) => sumDayNumbers(dayMap) > 0);

	await db
		.update(schema.wdbWeeks)
		.set({
			hasSales: computed.grossSales > 0,
			hourlyStatus: hasHourlyData ? 'VALID' : week.hourlyStatus,
			forecastSales: toNumericString(computed.forecastSales),
			grossSales: toNumericString(computed.grossSales),
			netSales: toNumericString(computed.netSales),
			vatAmount: toNumericString(computed.vatAmount),
			cardTakings: toNumericString(computed.cardTakings),
			pettyCash: toNumericString(computed.pettyCash),
			cashToBank: toNumericString(computed.cashToBank),
			actualCashBanked: toNumericString(computed.actualCashBanked),
			cashVariance: toNumericString(computed.cashVariance),
			foodPurchases: toNumericString(computed.foodPurchases),
			foodUsage: toNumericString(computed.foodUsage),
			nonFoodPurchases: toNumericString(computed.nonFoodPurchases),
			foodGpPct: toNumericString(computed.foodGpPct),
			wastageSalesVal: toNumericString(computed.wastageSalesVal),
			wastageOpsCost: toNumericString(computed.wastageOpsCost),
			refundCount: computed.refundCount,
			refundValue: toNumericString(computed.refundValue),
			rotaForecastHrs: toNumericString(computed.rotaForecastHrs),
			rotaActualHrs: toNumericString(computed.rotaActualHrs),
			rotaOperationalHrs: toNumericString(computed.rotaOperationalHrs),
			updatedByUserId: actorId,
			updatedAt: new Date()
		})
		.where(eq(schema.wdbWeeks.id, wdbWeekId));

	return computed;
}

export async function listWdbWeeks(
	actor: StoreActor,
	branchId: BranchId,
	limit = 80
): Promise<WdbWeekRow[]> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'read', branchId });
	return db
		.select()
		.from(schema.wdbWeeks)
		.where(eq(schema.wdbWeeks.branchId, branchId))
		.orderBy(desc(schema.wdbWeeks.weekEnding))
		.limit(limit);
}

export async function getLatestWdbSummaryForHome(
	actor: StoreActor,
	branchId: BranchId
): Promise<WdbWeekRow | null> {
	// Managers/Admins with WDB read access get latest branch WDB KPI on Home Overview
	assertStoreAccess(actor, { resource: 'wdb', action: 'read', branchId });
	const [row] = await db
		.select()
		.from(schema.wdbWeeks)
		.where(and(eq(schema.wdbWeeks.branchId, branchId), eq(schema.wdbWeeks.hasSales, true)))
		.orderBy(desc(schema.wdbWeeks.weekEnding))
		.limit(1);
	return row ?? null;
}

export async function getWdbWeekDetail(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput?: string
): Promise<WdbWeekDetail> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'read', branchId });
	const weekEnding = snapToSundayISO(weekEndingInput);
	const week = await ensureWeekRecord(branchId, weekEnding, actor);

	const [pettyCash, wastage, refunds, goodsReceived, rotaEntries] = await Promise.all([
		db.select().from(schema.wdbPettyCash).where(eq(schema.wdbPettyCash.wdbWeekId, week.id)),
		db.select().from(schema.wdbWastage).where(eq(schema.wdbWastage.wdbWeekId, week.id)),
		db.select().from(schema.wdbRefunds).where(eq(schema.wdbRefunds.wdbWeekId, week.id)),
		db
			.select()
			.from(schema.wdbGoodsReceived)
			.where(eq(schema.wdbGoodsReceived.wdbWeekId, week.id))
			.orderBy(asc(schema.wdbGoodsReceived.supplierGroup), asc(schema.wdbGoodsReceived.supplier)),
		db
			.select()
			.from(schema.rotaEntries)
			.where(eq(schema.rotaEntries.wdbWeekId, week.id))
			.orderBy(asc(schema.rotaEntries.sortOrder), asc(schema.rotaEntries.staffName))
	]);

	const computed = computeWdbTotals({
		dailyFigures: week.dailyFigures ?? emptyWdbDailyFigures(),
		categorySales: week.categorySales,
		hourlySales: week.hourlySales,
		pettyCashItems: pettyCash.map((p) => ({
			dayKey: p.dayKey,
			foodStock: p.foodStock,
			cost: parseNumeric(p.cost)
		})),
		goodsItems: goodsReceived.map((g) => ({
			supplierGroup: g.supplierGroup,
			openingStock: parseNumeric(g.openingStock),
			totalAmount: parseNumeric(g.totalAmount),
			stockTransfer: parseNumeric(g.stockTransfer),
			closingStock: parseNumeric(g.closingStock)
		})),
		wastageItems: wastage.map((w) => ({
			salesValue: parseNumeric(w.salesValue),
			opsCost: parseNumeric(w.opsCost)
		})),
		refundItems: refunds.map((r) => ({ value: parseNumeric(r.value) })),
		rotaItems: rotaEntries.map((r) => ({
			roleLabel: r.roleLabel,
			forecastHrs: r.forecastHrs,
			actualHrs: r.actualHrs
		}))
	});

	return {
		week,
		pettyCash,
		wastage,
		refunds,
		goodsReceived,
		rotaEntries,
		computed
	};
}

export async function saveWdbDailyFigures(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string,
	dailyFigures: WdbDailyFigures,
	completedBy?: string
): Promise<WdbComputedTotals> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db
		.update(schema.wdbWeeks)
		.set({
			dailyFigures,
			...(completedBy !== undefined ? { completedBy: completedBy.trim() } : {}),
			updatedByUserId: actor.id,
			updatedAt: new Date()
		})
		.where(eq(schema.wdbWeeks.id, week.id));

	const computed = await recomputeAndPersistWeekRollups(week.id, actor.id);

	await writeAuditLog({
		actor,
		eventType: 'wdb_updated',
		severity: 'info',
		branch: branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Saved WDB daily figures for WE ${week.weekEnding} (Gross £${computed.grossSales.toFixed(2)}, Cash Var £${computed.cashVariance.toFixed(2)})`
	});

	return computed;
}

export async function saveWdbCategorySales(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string,
	categorySales: WdbCategorySales
): Promise<WdbComputedTotals> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db
		.update(schema.wdbWeeks)
		.set({ categorySales, updatedByUserId: actor.id, updatedAt: new Date() })
		.where(eq(schema.wdbWeeks.id, week.id));

	return recomputeAndPersistWeekRollups(week.id, actor.id);
}

export async function saveWdbHourlySales(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string,
	hourlySales: WdbHourlySales
): Promise<WdbComputedTotals> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db
		.update(schema.wdbWeeks)
		.set({ hourlySales, updatedByUserId: actor.id, updatedAt: new Date() })
		.where(eq(schema.wdbWeeks.id, week.id));

	return recomputeAndPersistWeekRollups(week.id, actor.id);
}

export async function addPettyCashItem(
	actor: StoreActor,
	input: WdbPettyCashCreateInput
): Promise<WdbPettyCashRow> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId: input.branchId });
	const week = await ensureWeekRecord(input.branchId, input.weekEnding, actor);

	const [row] = await db
		.insert(schema.wdbPettyCash)
		.values({
			wdbWeekId: week.id,
			branchId: input.branchId,
			weekEnding: week.weekEnding,
			entryDate: input.entryDate ?? null,
			dayKey: input.dayKey,
			receiptNo: (input.receiptNo ?? '').trim(),
			description: input.description.trim(),
			category: (input.category ?? '').trim(),
			foodStock: input.foodStock ?? '',
			cost: toNumericString(input.cost)
		})
		.returning();

	await recomputeAndPersistWeekRollups(week.id, actor.id);
	await writeAuditLog({
		actor,
		eventType: 'wdb_updated',
		severity: 'info',
		branch: input.branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Added petty cash expense: ${row.description} (£${row.cost})`
	});

	return row;
}

export async function deletePettyCashItem(
	actor: StoreActor,
	branchId: BranchId,
	itemId: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const [item] = await db
		.select()
		.from(schema.wdbPettyCash)
		.where(and(eq(schema.wdbPettyCash.id, itemId), eq(schema.wdbPettyCash.branchId, branchId)))
		.limit(1);
	if (!item) error(404, 'Petty cash item not found');

	await db.delete(schema.wdbPettyCash).where(eq(schema.wdbPettyCash.id, itemId));
	await recomputeAndPersistWeekRollups(item.wdbWeekId, actor.id);
}

export async function addWastageItem(
	actor: StoreActor,
	input: WdbWastageCreateInput
): Promise<WdbWastageRow> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId: input.branchId });
	const week = await ensureWeekRecord(input.branchId, input.weekEnding, actor);

	const [row] = await db
		.insert(schema.wdbWastage)
		.values({
			wdbWeekId: week.id,
			dayKey: input.dayKey,
			product: input.product.trim(),
			category: input.category.trim(),
			reason: input.reason.trim(),
			qty: Math.max(1, Math.round(input.qty)),
			salesValue: toNumericString(input.salesValue),
			opsCost: toNumericString(input.opsCost)
		})
		.returning();

	await recomputeAndPersistWeekRollups(week.id, actor.id);
	return row;
}

export async function deleteWastageItem(
	actor: StoreActor,
	branchId: BranchId,
	itemId: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const [item] = await db
		.select({ id: schema.wdbWastage.id, wdbWeekId: schema.wdbWastage.wdbWeekId })
		.from(schema.wdbWastage)
		.innerJoin(schema.wdbWeeks, eq(schema.wdbWastage.wdbWeekId, schema.wdbWeeks.id))
		.where(and(eq(schema.wdbWastage.id, itemId), eq(schema.wdbWeeks.branchId, branchId)))
		.limit(1);
	if (!item) error(404, 'Wastage item not found');

	await db.delete(schema.wdbWastage).where(eq(schema.wdbWastage.id, itemId));
	await recomputeAndPersistWeekRollups(item.wdbWeekId, actor.id);
}

export async function addRefundItem(
	actor: StoreActor,
	input: WdbRefundCreateInput
): Promise<WdbRefundRow> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId: input.branchId });
	const week = await ensureWeekRecord(input.branchId, input.weekEnding, actor);

	const [row] = await db
		.insert(schema.wdbRefunds)
		.values({
			wdbWeekId: week.id,
			dayKey: input.dayKey,
			receiptRef: input.receiptRef.trim(),
			product: input.product.trim(),
			reason: input.reason.trim(),
			authorisedBy: input.authorisedBy.trim() || actor.name,
			value: toNumericString(input.value)
		})
		.returning();

	await recomputeAndPersistWeekRollups(week.id, actor.id);
	return row;
}

export async function deleteRefundItem(
	actor: StoreActor,
	branchId: BranchId,
	itemId: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const [item] = await db
		.select({ id: schema.wdbRefunds.id, wdbWeekId: schema.wdbRefunds.wdbWeekId })
		.from(schema.wdbRefunds)
		.innerJoin(schema.wdbWeeks, eq(schema.wdbRefunds.wdbWeekId, schema.wdbWeeks.id))
		.where(and(eq(schema.wdbRefunds.id, itemId), eq(schema.wdbWeeks.branchId, branchId)))
		.limit(1);
	if (!item) error(404, 'Refund item not found');

	await db.delete(schema.wdbRefunds).where(eq(schema.wdbRefunds.id, itemId));
	await recomputeAndPersistWeekRollups(item.wdbWeekId, actor.id);
}

export async function saveGoodsReceived(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string,
	rows: readonly WdbGoodsRowInput[]
): Promise<WdbComputedTotals> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'edit', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db.transaction(async (tx) => {
		for (const r of rows) {
			const supplier = r.supplier.trim();
			if (!supplier) continue;
			const totalAmount = sumDayNumbers(r.deliveries);
			await tx
				.insert(schema.wdbGoodsReceived)
				.values({
					wdbWeekId: week.id,
					branchId,
					weekEnding: week.weekEnding,
					supplier,
					supplierGroup: r.supplierGroup,
					openingStock: toNumericString(r.openingStock),
					deliveries: r.deliveries,
					totalAmount: toNumericString(totalAmount),
					stockTransfer: toNumericString(r.stockTransfer),
					closingStock: toNumericString(r.closingStock)
				})
				.onConflictDoUpdate({
					target: [
						schema.wdbGoodsReceived.wdbWeekId,
						schema.wdbGoodsReceived.supplier,
						schema.wdbGoodsReceived.supplierGroup
					],
					set: {
						openingStock: toNumericString(r.openingStock),
						deliveries: r.deliveries,
						totalAmount: toNumericString(totalAmount),
						stockTransfer: toNumericString(r.stockTransfer),
						closingStock: toNumericString(r.closingStock)
					}
				});
		}
	});

	const computed = await recomputeAndPersistWeekRollups(week.id, actor.id);
	await writeAuditLog({
		actor,
		eventType: 'wdb_updated',
		severity: 'info',
		branch: branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Saved Goods Received for WE ${week.weekEnding} (True Food GP ${computed.foodGpPct.toFixed(1)}%)`
	});

	return computed;
}

export async function resetWdbWeek(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string
): Promise<WdbComputedTotals> {
	assertStoreAccess(actor, { resource: 'wdb', action: 'reset', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db.transaction(async (tx) => {
		await tx
			.update(schema.wdbWeeks)
			.set({
				dailyFigures: emptyWdbDailyFigures(),
				categorySales: null,
				hourlySales: null,
				updatedByUserId: actor.id,
				updatedAt: new Date()
			})
			.where(eq(schema.wdbWeeks.id, week.id));

		await tx.delete(schema.wdbPettyCash).where(eq(schema.wdbPettyCash.wdbWeekId, week.id));
		await tx.delete(schema.wdbWastage).where(eq(schema.wdbWastage.wdbWeekId, week.id));
		await tx.delete(schema.wdbRefunds).where(eq(schema.wdbRefunds.wdbWeekId, week.id));
		await tx.delete(schema.wdbGoodsReceived).where(eq(schema.wdbGoodsReceived.wdbWeekId, week.id));
	});

	const computed = await recomputeAndPersistWeekRollups(week.id, actor.id);
	await writeAuditLog({
		actor,
		eventType: 'wdb_reset',
		severity: 'warning',
		branch: branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Reset interactive WDB entries for WE ${week.weekEnding}`
	});

	return computed;
}

// ============================================================================
// Staff Rota Store Methods (Synced with parent wdb_weeks rollups)
// ============================================================================

export async function getRotaWeek(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput?: string
): Promise<RotaWeekData> {
	assertStoreAccess(actor, { resource: 'rota', action: 'view', branchId });
	const weekEnding = snapToSundayISO(weekEndingInput);
	const week = await ensureWeekRecord(branchId, weekEnding, actor);

	const [entries, savedWeeks] = await Promise.all([
		db
			.select()
			.from(schema.rotaEntries)
			.where(eq(schema.rotaEntries.wdbWeekId, week.id))
			.orderBy(asc(schema.rotaEntries.sortOrder), asc(schema.rotaEntries.staffName)),
		db
			.select({
				weekEnding: schema.wdbWeeks.weekEnding,
				weekStart: schema.wdbWeeks.weekStart,
				rotaActualHrs: schema.wdbWeeks.rotaActualHrs
			})
			.from(schema.wdbWeeks)
			.where(eq(schema.wdbWeeks.branchId, branchId))
			.orderBy(desc(schema.wdbWeeks.weekEnding))
			.limit(65)
	]);

	return { week, entries, savedWeeks };
}

export async function saveRotaEntries(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string,
	entries: readonly RotaEntrySaveInput[]
): Promise<RotaEntryRow[]> {
	assertStoreAccess(actor, { resource: 'rota', action: 'manage', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db.transaction(async (tx) => {
		for (let i = 0; i < entries.length; i++) {
			const e = entries[i];
			const staffName = e.staffName.trim();
			if (!staffName) continue;
			await tx
				.insert(schema.rotaEntries)
				.values({
					wdbWeekId: week.id,
					branchId,
					weekEnding: week.weekEnding,
					staffUserId: e.staffUserId ?? null,
					staffName,
					roleLabel: e.roleLabel.trim() || 'Server',
					contractHrs: toNumericString(e.contractHrs),
					shifts: e.shifts,
					forecastHrs: e.forecastHrs,
					actualHrs: e.actualHrs,
					sortOrder: e.sortOrder ?? i + 1
				})
				.onConflictDoUpdate({
					target: [schema.rotaEntries.wdbWeekId, schema.rotaEntries.staffName],
					set: {
						staffUserId: e.staffUserId ?? null,
						roleLabel: e.roleLabel.trim() || 'Server',
						contractHrs: toNumericString(e.contractHrs),
						shifts: e.shifts,
						forecastHrs: e.forecastHrs,
						actualHrs: e.actualHrs,
						sortOrder: e.sortOrder ?? i + 1
					}
				});
		}
	});

	await recomputeAndPersistWeekRollups(week.id, actor.id);
	await writeAuditLog({
		actor,
		eventType: 'rota_updated',
		severity: 'info',
		branch: branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Saved ${entries.length} rota entries for WE ${week.weekEnding}`
	});

	return db
		.select()
		.from(schema.rotaEntries)
		.where(eq(schema.rotaEntries.wdbWeekId, week.id))
		.orderBy(asc(schema.rotaEntries.sortOrder), asc(schema.rotaEntries.staffName));
}

export async function removeRotaStaffRow(
	actor: StoreActor,
	branchId: BranchId,
	rotaEntryId: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'rota', action: 'manage', branchId });
	const [entry] = await db
		.select()
		.from(schema.rotaEntries)
		.where(and(eq(schema.rotaEntries.id, rotaEntryId), eq(schema.rotaEntries.branchId, branchId)))
		.limit(1);
	if (!entry) error(404, 'Rota row not found');

	await db.delete(schema.rotaEntries).where(eq(schema.rotaEntries.id, rotaEntryId));
	await recomputeAndPersistWeekRollups(entry.wdbWeekId, actor.id);
}

export async function copyPreviousRotaWeek(
	actor: StoreActor,
	branchId: BranchId,
	targetWeekEndingInput: string
): Promise<RotaEntryRow[]> {
	assertStoreAccess(actor, { resource: 'rota', action: 'manage', branchId });
	const targetWeek = await ensureWeekRecord(branchId, targetWeekEndingInput, actor);

	const [prevWeek] = await db
		.select()
		.from(schema.wdbWeeks)
		.where(
			and(
				eq(schema.wdbWeeks.branchId, branchId),
				lt(schema.wdbWeeks.weekEnding, targetWeek.weekEnding)
			)
		)
		.orderBy(desc(schema.wdbWeeks.weekEnding))
		.limit(1);

	if (!prevWeek) {
		error(404, 'No previous week rota found to copy');
	}

	const prevRows = await db
		.select()
		.from(schema.rotaEntries)
		.where(eq(schema.rotaEntries.wdbWeekId, prevWeek.id))
		.orderBy(asc(schema.rotaEntries.sortOrder));

	if (prevRows.length === 0) {
		error(404, 'Previous week has no rota rows to copy');
	}

	return saveRotaEntries(
		actor,
		branchId,
		targetWeek.weekEnding,
		prevRows.map((r) => ({
			staffUserId: r.staffUserId,
			staffName: r.staffName,
			roleLabel: r.roleLabel,
			contractHrs: parseNumeric(r.contractHrs),
			shifts: r.shifts,
			forecastHrs: r.forecastHrs,
			actualHrs: r.actualHrs,
			sortOrder: r.sortOrder
		}))
	);
}

export async function resetRotaWeek(
	actor: StoreActor,
	branchId: BranchId,
	weekEndingInput: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'rota', action: 'manage', branchId });
	const week = await ensureWeekRecord(branchId, weekEndingInput, actor);

	await db.delete(schema.rotaEntries).where(eq(schema.rotaEntries.wdbWeekId, week.id));
	await recomputeAndPersistWeekRollups(week.id, actor.id);
	await writeAuditLog({
		actor,
		eventType: 'rota_reset',
		severity: 'warning',
		branch: branchId,
		targetName: `WE ${week.weekEnding}`,
		detail: `Cleared rota schedule for WE ${week.weekEnding}`
	});
}

/**
 * Automated machine-to-machine WDB update called by the authenticated Till Z-Report ingest endpoint.
 * Merges a single day's till figures into the target branch's WDB week without touching other days
 * or manual cash-banked figures, then recomputes weekly rollups.
 */
export async function applyTillZReportDay(params: {
	branchId: BranchId;
	weekEnding: string;
	dayKey: import('#lib/domain/types').DayKey;
	tillName: string;
	mergeFn: (existing: WdbDailyFigures | null | undefined) => WdbDailyFigures;
}): Promise<{ weekEnding: string; computed: WdbComputedTotals }> {
	const week = await ensureWeekRecord(params.branchId, params.weekEnding, {
		id: null,
		name: `Till Sync (${params.tillName})`
	});

	const updatedFigures = params.mergeFn(week.dailyFigures);

	await db
		.update(schema.wdbWeeks)
		.set({
			dailyFigures: updatedFigures,
			updatedByUserId: null,
			updatedAt: new Date()
		})
		.where(eq(schema.wdbWeeks.id, week.id));

	const computed = await recomputeAndPersistWeekRollups(week.id, null);
	return { weekEnding: week.weekEnding, computed };
}
