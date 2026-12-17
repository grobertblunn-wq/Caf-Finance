import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { parseNumeric, round2 } from '#lib/domain/calculations';
import {
	computeBaseUnitPrice,
	computeDemandSuggestion,
	computePriceDeltaPct,
	normalizeSkuKey,
	normalizeSupplierName,
	type DemandSuggestionOutput
} from '#lib/domain/procurement';
import type { DayKey, DayNumberMap } from '#lib/domain/types';
import {
	scanSupplierInvoiceDetailed,
	type ScannedSupplierInvoiceDetailed
} from '#lib/server/document-scanner';
import {
	extractFilesFromZip,
	matchDextFileToRow,
	parseDextCsv
} from '#lib/server/dext-importer';
import { loadInvoiceFileBytes, storeInvoiceFile } from '#lib/server/invoice-storage';
import { db } from '../db';
import {
	bankTransactions,
	inventoryItems,
	orgSuppliers,
	priceObservations,
	purchaseOrderLines,
	purchaseOrders,
	stockMovements,
	supplierAliases,
	supplierInvoiceLines,
	supplierInvoices,
	supplierProducts,
	supplierSkuAliases,
	wdbGoodsReceived,
	wdbWeeks,
	type OrgSupplierRow,
	type SupplierAliasRow
} from '../db/schema';
import { assertStoreAccess } from '#lib/server/auth/guards';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';

function toDayKey(dateIso: string): DayKey {
	const d = new Date(`${dateIso}T12:00:00Z`);
	const map: DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	return map[d.getUTCDay()] ?? 'Mon';
}

function getWeekEndingSunday(dateIso: string): string {
	const d = new Date(`${dateIso}T12:00:00Z`);
	const day = d.getUTCDay(); // 0=Sun..6=Sat
	const diff = day === 0 ? 0 : 7 - day;
	d.setUTCDate(d.getUTCDate() + diff);
	return d.toISOString().slice(0, 10);
}

export function resolveSupplierMatch(
	rawName: string | null | undefined,
	suppliers: readonly OrgSupplierRow[],
	aliases: readonly SupplierAliasRow[]
): OrgSupplierRow | null {
	if (!rawName?.trim()) return null;
	const norm = normalizeSupplierName(rawName);
	if (!norm) return null;

	const exactSupplier = suppliers.find((s) => normalizeSupplierName(s.name) === norm);
	if (exactSupplier) return exactSupplier;

	const exactAlias = aliases.find((a) => a.normalizedAlias === norm);
	if (exactAlias) {
		return suppliers.find((s) => s.id === exactAlias.supplierId) ?? null;
	}

	// Fuzzy contains match for e.g. "Lomond Fine Foods Limited" -> "Lomond Foods"
	const byContains = suppliers.find((s) => {
		const sn = normalizeSupplierName(s.name);
		return sn.length >= 4 && (norm.includes(sn) || sn.includes(norm));
	});
	if (byContains) return byContains;

	const byAliasContains = aliases.find(
		(a) => a.normalizedAlias.length >= 4 && (norm.includes(a.normalizedAlias) || a.normalizedAlias.includes(norm))
	);
	if (byAliasContains) {
		return suppliers.find((s) => s.id === byAliasContains.supplierId) ?? null;
	}

	return null;
}

export async function getProcurementDashboard(actor: StoreActor, branchId: string) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'read', branchId });

	const ninetyDaysAgo = new Date();
	ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
	const ninetyDaysIso = ninetyDaysAgo.toISOString().slice(0, 10);

	const [
		suppliers,
		aliases,
		products,
		skuAliases,
		invoices,
		orders,
		branchInventory,
		recentMovements,
		recentInvoiceLines,
		recentWeeks
	] = await Promise.all([
		db.select().from(orgSuppliers).orderBy(orgSuppliers.supplierGroup, orgSuppliers.sortOrder, orgSuppliers.name),
		db.select().from(supplierAliases),
		db.select().from(supplierProducts).where(eq(supplierProducts.active, true)),
		db.select().from(supplierSkuAliases),
		db
			.select()
			.from(supplierInvoices)
			.where(eq(supplierInvoices.branchId, branchId))
			.orderBy(desc(supplierInvoices.invoiceDate), desc(supplierInvoices.createdAt))
			.limit(120),
		db
			.select()
			.from(purchaseOrders)
			.where(eq(purchaseOrders.branchId, branchId))
			.orderBy(desc(purchaseOrders.createdAt))
			.limit(60),
		db
			.select()
			.from(inventoryItems)
			.where(and(eq(inventoryItems.branchId, branchId), eq(inventoryItems.active, true)))
			.orderBy(inventoryItems.category, inventoryItems.name),
		db
			.select()
			.from(stockMovements)
			.where(and(eq(stockMovements.branchId, branchId), gte(stockMovements.occurredAt, ninetyDaysAgo)))
			.orderBy(desc(stockMovements.occurredAt)),
		db
			.select({
				line: supplierInvoiceLines,
				invoiceDate: supplierInvoices.invoiceDate,
				invoiceStatus: supplierInvoices.status,
				supplierId: supplierInvoices.supplierId,
				supplierNameRaw: supplierInvoices.supplierNameRaw
			})
			.from(supplierInvoiceLines)
			.innerJoin(supplierInvoices, eq(supplierInvoiceLines.invoiceId, supplierInvoices.id))
			.where(
				and(
					eq(supplierInvoices.branchId, branchId),
					gte(supplierInvoices.invoiceDate, ninetyDaysIso)
				)
			)
			.orderBy(desc(supplierInvoices.invoiceDate))
			.limit(800),
		db
			.select()
			.from(wdbWeeks)
			.where(eq(wdbWeeks.branchId, branchId))
			.orderBy(desc(wdbWeeks.weekEnding))
			.limit(8)
	]);

	// Fetch lines for the loaded invoices & orders
	const invoiceIds = invoices.map((i) => i.id);
	const orderIds = orders.map((o) => o.id);

	const [allInvoiceLines, allOrderLines] = await Promise.all([
		invoiceIds.length > 0
			? db
					.select()
					.from(supplierInvoiceLines)
					.where(inArray(supplierInvoiceLines.invoiceId, invoiceIds))
					.orderBy(supplierInvoiceLines.lineNumber)
			: Promise.resolve([]),
		orderIds.length > 0
			? db
					.select()
					.from(purchaseOrderLines)
					.where(inArray(purchaseOrderLines.purchaseOrderId, orderIds))
			: Promise.resolve([])
	]);

	const linesByInvoice = new Map<string, typeof allInvoiceLines>();
	for (const line of allInvoiceLines) {
		const arr = linesByInvoice.get(line.invoiceId) ?? [];
		arr.push(line);
		linesByInvoice.set(line.invoiceId, arr);
	}

	const linesByOrder = new Map<string, typeof allOrderLines>();
	for (const line of allOrderLines) {
		const arr = linesByOrder.get(line.purchaseOrderId) ?? [];
		arr.push(line);
		linesByOrder.set(line.purchaseOrderId, arr);
	}

	// Compute recent WDB sales scale factor (last 2 weeks vs 8-week average)
	let salesScaleFactor = 1;
	if (recentWeeks.length >= 4) {
		const weeklyTotals: number[] = recentWeeks.map((w) => {
			const figs = w.dailyFigures;
			if (!figs) return 0;
			const vatSales = Object.values(figs.vat20Sales ?? {}).reduce(
				(sum, v) => sum + (Number(v) || 0),
				0
			);
			const nonVatSales = Object.values(figs.nonVatSales ?? {}).reduce(
				(sum, v) => sum + (Number(v) || 0),
				0
			);
			return vatSales / 1.2 + nonVatSales;
		});
		const avg8 = weeklyTotals.reduce((a, b) => a + b, 0) / weeklyTotals.length;
		const avg2 = (weeklyTotals[0] + weeklyTotals[1]) / 2;
		if (avg8 > 100 && avg2 > 100) {
			salesScaleFactor = Math.max(0.75, Math.min(1.35, avg2 / avg8));
		}
	}

	// Build hybrid demand suggestions for all active branch inventory items
	const supplierById = new Map(suppliers.map((s) => [s.id, s]));
	const productByInvId = new Map(
		products.filter((p) => p.inventoryItemId).map((p) => [p.inventoryItemId!, p])
	);

	// Calculate 56-day delivery velocity per inventoryItemId
	const fiftySixDaysAgo = new Date();
	fiftySixDaysAgo.setDate(fiftySixDaysAgo.getDate() - 56);
	const fiftySixIso = fiftySixDaysAgo.toISOString().slice(0, 10);

	const qtyDelivered56d = new Map<string, number>();
	for (const row of recentInvoiceLines) {
		if (!row.line.inventoryItemId) continue;
		if (row.invoiceStatus !== 'verified' && row.invoiceStatus !== 'posted') continue;
		if (row.invoiceDate && row.invoiceDate >= fiftySixIso) {
			const prev = qtyDelivered56d.get(row.line.inventoryItemId) ?? 0;
			qtyDelivered56d.set(row.line.inventoryItemId, prev + parseNumeric(row.line.quantity));
		}
	}

	const suggestions: DemandSuggestionOutput[] = branchInventory.map((item) => {
		const prod = productByInvId.get(item.id) ?? null;
		const supplier = item.supplierId ? supplierById.get(item.supplierId) ?? null : null;
		const lastCountMs = item.lastCountedAt ? new Date(item.lastCountedAt).getTime() : null;

		let deliveriesSinceCount = 0;
		let wastageSinceCount = 0;
		if (lastCountMs) {
			for (const mv of recentMovements) {
				if (mv.inventoryItemId !== item.id) continue;
				if (new Date(mv.occurredAt).getTime() <= lastCountMs) continue;
				if (mv.movementType === 'delivery_in') {
					deliveriesSinceCount += Math.max(0, parseNumeric(mv.quantityDelta));
				} else if (mv.movementType === 'wastage_out') {
					wastageSinceCount += Math.abs(parseNumeric(mv.quantityDelta));
				}
			}
		}

		const total56 = qtyDelivered56d.get(item.id) ?? 0;
		const avgDailyUsage = total56 / 56;
		const rollingWeeklyOrderQty = total56 / 8;

		return computeDemandSuggestion({
			inventoryItemId: item.id,
			supplierProductId: prod?.id ?? null,
			supplierId: item.supplierId,
			supplierSku: prod?.supplierSku || item.sku,
			itemName: item.name,
			packDescription: prod?.packDescription || '',
			baseUnit: prod?.baseUnit || item.unitOfMeasure,
			packUnits: prod ? parseNumeric(prod.packUnits) || 1 : 1,
			unitPriceGbp: parseNumeric(prod?.lastUnitPriceGbp ?? item.unitCostGbp ?? 0),
			vatRatePct: parseNumeric(prod?.vatRatePct ?? 0),
			parLevel: parseNumeric(item.parLevel),
			reorderPoint: parseNumeric(item.reorderPoint),
			currentQty: parseNumeric(item.currentQty),
			lastCountedAt: item.lastCountedAt,
			deliveriesSinceCount,
			wastageSinceCount,
			avgDailyUsage,
			rollingWeeklyOrderQty,
			salesScaleFactor,
			leadTimeDays: supplier?.leadTimeDays ?? 1,
			reviewCycleDays: 7
		});
	});

	// Price creep alerts (> 5% increase on recent lines)
	const priceAlerts = recentInvoiceLines
		.filter((r) => {
			const delta = parseNumeric(r.line.priceDeltaPct ?? 0);
			return delta >= 5;
		})
		.slice(0, 15)
		.map((r) => ({
			lineId: r.line.id,
			invoiceId: r.line.invoiceId,
			invoiceDate: r.invoiceDate,
			supplierName:
				(r.supplierId ? supplierById.get(r.supplierId)?.name : null) ?? r.supplierNameRaw,
			itemDescription: r.line.rawDescription,
			unitPriceGbp: parseNumeric(r.line.unitPriceGbp),
			priceDeltaPct: parseNumeric(r.line.priceDeltaPct ?? 0)
		}));

	const needsReviewCount = invoices.filter(
		(i) => i.status === 'needs_review' || i.status === 'pending'
	).length;
	const pendingQueueCount = invoices.filter((i) => i.status === 'pending').length;
	const creditNotesOwedGbp = round2(
		invoices.reduce((acc, i) => acc + parseNumeric(i.creditNoteNeededGbp), 0)
	);
	const unpaidTotalGbp = round2(
		invoices
			.filter((i) => i.paymentStatus === 'unpaid' && (i.status === 'verified' || i.status === 'posted'))
			.reduce((acc, i) => acc + parseNumeric(i.grossTotalGbp), 0)
	);

	return {
		suppliers,
		aliases,
		products,
		skuAliasesCount: skuAliases.length,
		invoices: invoices.map((inv) => ({
			...inv,
			fileDataBase64: undefined, // never serialize bulk base64 in list view
			hasFile: inv.storageProvider !== 'none',
			lines: linesByInvoice.get(inv.id) ?? []
		})),
		orders: orders.map((po) => ({
			...po,
			supplierName: supplierById.get(po.supplierId)?.name ?? 'Supplier',
			lines: linesByOrder.get(po.id) ?? []
		})),
		inventoryItems: branchInventory,
		suggestions,
		salesScaleFactor: round2(salesScaleFactor),
		priceAlerts,
		kpis: {
			needsReviewCount,
			pendingQueueCount,
			openOrdersCount: orders.filter((o) => o.status === 'draft' || o.status === 'sent' || o.status === 'approved').length,
			creditNotesOwedGbp,
			unpaidTotalGbp,
			priceAlertsCount: priceAlerts.length,
			catalogueCount: branchInventory.length
		}
	};
}

export async function createInvoiceFromScan(
	actor: StoreActor,
	input: {
		branchId: string;
		files: Array<{ fileName: string; mimeType: string; buffer: Buffer }>;
		purchaseOrderId?: string | null;
		cooksafeTempC?: number | null;
		cooksafeStatus?: 'na' | 'pass' | 'caution' | 'rejected';
		cooksafeNotes?: string;
		source?: 'camera' | 'upload' | 'dext_import';
		dextOverride?: {
			supplierName?: string;
			invoiceNumber?: string;
			invoiceDate?: string | null;
			dueDate?: string | null;
			netGbp?: number;
			vatGbp?: number;
			grossGbp?: number;
			dextDocumentId?: string;
			isCreditNote?: boolean;
		};
		skipOcr?: boolean;
	}
) {
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'receiveDelivery',
		branchId: input.branchId
	});

	const [suppliers, aliases] = await Promise.all([
		db.select().from(orgSuppliers),
		db.select().from(supplierAliases)
	]);

	const primaryFile = input.files[0];
	const stored = primaryFile
		? await storeInvoiceFile({
				branchId: input.branchId,
				fileName: primaryFile.fileName,
				mimeType: primaryFile.mimeType,
				buffer: primaryFile.buffer
			})
		: null;

	// Duplicate file check
	if (stored?.sha256) {
		const [dup] = await db
			.select({ id: supplierInvoices.id, invoiceNumber: supplierInvoices.invoiceNumber })
			.from(supplierInvoices)
			.where(and(eq(supplierInvoices.branchId, input.branchId), eq(supplierInvoices.sha256, stored.sha256)))
			.limit(1);
		if (dup) {
			return { duplicate: true, invoiceId: dup.id, invoiceNumber: dup.invoiceNumber };
		}
	}

	let scanned: ScannedSupplierInvoiceDetailed | null = null;
	if (!input.skipOcr && input.files.length > 0) {
		scanned = await scanSupplierInvoiceDetailed(
			input.files.map((f) => ({
				fileBase64: f.buffer.toString('base64'),
				mimeType: f.mimeType
			})),
			suppliers.map((s) => s.name)
		);
	}

	const rawSupplier =
		scanned?.supplier || input.dextOverride?.supplierName || 'Unknown Supplier';
	const matchedSupplier = resolveSupplierMatch(rawSupplier, suppliers, aliases);
	const invoiceNumber = scanned?.invoiceNumber || input.dextOverride?.invoiceNumber || '';
	const invoiceDate =
		scanned?.date || input.dextOverride?.invoiceDate || new Date().toISOString().slice(0, 10);
	const dueDate = scanned?.dueDate || input.dextOverride?.dueDate || null;
	const isCreditNote = scanned?.isCreditNote ?? input.dextOverride?.isCreditNote ?? false;

	const netTotal =
		scanned?.netTotal ??
		input.dextOverride?.netGbp ??
		round2((scanned?.lines ?? []).reduce((a, l) => a + l.lineTotalGbp, 0));
	const vatTotal = scanned?.vatTotal ?? input.dextOverride?.vatGbp ?? 0;
	const grossTotal =
		scanned?.grossTotal ?? input.dextOverride?.grossGbp ?? round2(netTotal + vatTotal);

	// Load known SKU aliases & prior prices for this supplier
	const [skuAliases, supProducts, priorObs] = matchedSupplier
		? await Promise.all([
				db
					.select()
					.from(supplierSkuAliases)
					.where(eq(supplierSkuAliases.supplierId, matchedSupplier.id)),
				db
					.select()
					.from(supplierProducts)
					.where(eq(supplierProducts.supplierId, matchedSupplier.id)),
				db
					.select()
					.from(priceObservations)
					.where(
						and(
							eq(priceObservations.supplierId, matchedSupplier.id),
							eq(priceObservations.source, 'supplier_invoice')
						)
					)
					.orderBy(desc(priceObservations.observedAt))
					.limit(300)
			])
		: [[], [], []];

	const productById = new Map(supProducts.map((p) => [p.id, p]));
	const skuAliasByKey = new Map(skuAliases.map((a) => [a.normalizedKey, a]));

	const status = input.skipOcr ? 'pending' : 'needs_review';

	const [created] = await db
		.insert(supplierInvoices)
		.values({
			branchId: input.branchId,
			supplierId: matchedSupplier?.id ?? null,
			supplierNameRaw: rawSupplier,
			purchaseOrderId: input.purchaseOrderId || null,
			invoiceNumber,
			invoiceDate,
			dueDate,
			deliveryDate: invoiceDate,
			isCreditNote,
			source: input.source ?? 'camera',
			status,
			netTotalGbp: netTotal.toFixed(2),
			vatTotalGbp: vatTotal.toFixed(2),
			grossTotalGbp: grossTotal.toFixed(2),
			dextNetGbp: input.dextOverride?.netGbp != null ? input.dextOverride.netGbp.toFixed(2) : null,
			dextGrossGbp:
				input.dextOverride?.grossGbp != null ? input.dextOverride.grossGbp.toFixed(2) : null,
			dextDocumentId: input.dextOverride?.dextDocumentId || null,
			storageProvider: stored?.storageProvider ?? 'none',
			storagePath: stored?.storagePath ?? null,
			fileName: stored?.fileName ?? null,
			mimeType: stored?.mimeType ?? null,
			fileSizeBytes: stored?.fileSizeBytes ?? null,
			fileDataBase64: stored?.fileDataBase64 ?? null,
			sha256: stored?.sha256 ?? null,
			cooksafeTempC:
				input.cooksafeTempC !== null && input.cooksafeTempC !== undefined
					? input.cooksafeTempC.toFixed(1)
					: null,
			cooksafeStatus: input.cooksafeStatus ?? 'na',
			cooksafeNotes: input.cooksafeNotes ?? '',
			extractionNotes: scanned?.notes ?? [],
			uploadedByUserId: actor.id,
			uploadedByName: actor.displayName || actor.name
		})
		.returning();

	if (scanned && scanned.lines.length > 0) {
		const lineValues = scanned.lines.map((line, idx) => {
			const normKey = normalizeSkuKey(line.supplierSku, line.rawDescription);
			const alias = skuAliasByKey.get(normKey);
			const prod = alias ? productById.get(alias.supplierProductId) ?? null : null;
			const baseUnitPrice = computeBaseUnitPrice(line.unitPriceGbp, line.packUnits);

			// Look up prior average price for this inventory item or raw label
			const matchingPrior = priorObs.filter(
				(o) =>
					(prod?.inventoryItemId && o.inventoryItemId === prod.inventoryItemId) ||
					normalizeSkuKey('', o.itemLabel) === normalizeSkuKey('', line.rawDescription)
			);
			const priorAvg =
				matchingPrior.length > 0
					? matchingPrior.reduce((s, o) => s + parseNumeric(o.observedPriceGbp), 0) /
						matchingPrior.length
					: null;
			const delta = computePriceDeltaPct(line.unitPriceGbp, priorAvg);

			return {
				invoiceId: created.id,
				lineNumber: idx + 1,
				supplierSku: line.supplierSku,
				rawDescription: line.rawDescription,
				inventoryItemId: prod?.inventoryItemId ?? null,
				supplierProductId: prod?.id ?? null,
				quantity: line.quantity.toFixed(3),
				packDescription: line.packDescription,
				packUnits: line.packUnits.toFixed(3),
				baseUnit: line.baseUnit,
				unitPriceGbp: line.unitPriceGbp.toFixed(4),
				baseUnitPriceGbp: baseUnitPrice.toFixed(4),
				vatRatePct: line.vatRatePct.toFixed(2),
				lineTotalGbp: line.lineTotalGbp.toFixed(2),
				priceDeltaPct: delta !== null ? delta.toFixed(2) : null
			};
		});

		await db.insert(supplierInvoiceLines).values(lineValues);
	}

	await writeAuditLog({
		eventType: 'procurement.invoice_captured',
		severity: 'info',
		actor,
		branch: input.branchId,
		targetName: `${rawSupplier} ${invoiceNumber}`.trim(),
		detail: `Captured invoice (${input.source ?? 'camera'}) £${grossTotal.toFixed(2)} with ${scanned?.lines.length ?? 0} lines.`
	});

	return { duplicate: false, invoiceId: created.id, invoice: created, scanned };
}

export async function verifyAndPostInvoice(
	actor: StoreActor,
	input: {
		invoiceId: string;
		supplierId: string | null;
		supplierNameRaw: string;
		invoiceNumber: string;
		invoiceDate: string;
		dueDate: string | null;
		isCreditNote: boolean;
		netTotalGbp: number;
		vatTotalGbp: number;
		grossTotalGbp: number;
		cooksafeTempC: number | null;
		cooksafeStatus: string;
		cooksafeNotes: string;
		creditNoteNeededGbp: number;
		creditNoteNotes: string;
		postToWdb: boolean;
		autoCreateCatalogueItems: boolean;
		lines: Array<{
			id?: string;
			supplierSku: string;
			rawDescription: string;
			inventoryItemId: string | null;
			quantity: number;
			packDescription: string;
			packUnits: number;
			baseUnit: string;
			unitPriceGbp: number;
			vatRatePct: number;
			lineTotalGbp: number;
			shortDeliveredQty: number;
			damagedQty: number;
			notes: string;
		}>;
	}
) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'verifyInvoice' });

	const [existing] = await db
		.select()
		.from(supplierInvoices)
		.where(eq(supplierInvoices.id, input.invoiceId))
		.limit(1);

	if (!existing) {
		throw new Error('Invoice not found.');
	}
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'verifyInvoice',
		branchId: existing.branchId
	});

	let supplierId = input.supplierId;
	let supplierRecord: OrgSupplierRow | null = null;
	if (supplierId) {
		const [sup] = await db
			.select()
			.from(orgSuppliers)
			.where(eq(orgSuppliers.id, supplierId))
			.limit(1);
		supplierRecord = sup ?? null;
	}

	// Learn supplier alias if raw OCR name differs from canonical supplier name
	if (supplierRecord && input.supplierNameRaw.trim()) {
		const normAlias = normalizeSupplierName(input.supplierNameRaw);
		const normCanonical = normalizeSupplierName(supplierRecord.name);
		if (normAlias && normAlias !== normCanonical) {
			await db
				.insert(supplierAliases)
				.values({
					supplierId: supplierRecord.id,
					aliasName: input.supplierNameRaw.trim(),
					normalizedAlias: normAlias,
					source: existing.source
				})
				.onConflictDoNothing();
		}
	}

	// Replace lines cleanly & auto-bootstrap catalogue + SKU aliases + stock + price observations
	await db.delete(supplierInvoiceLines).where(eq(supplierInvoiceLines.invoiceId, existing.id));

	const branchItems = await db
		.select()
		.from(inventoryItems)
		.where(eq(inventoryItems.branchId, existing.branchId));
	const itemByNameNorm = new Map(branchItems.map((i) => [normalizeSupplierName(i.name), i]));

	const hasDiscrepancy =
		input.creditNoteNeededGbp > 0 ||
		input.lines.some((l) => l.shortDeliveredQty > 0 || l.damagedQty > 0) ||
		input.cooksafeStatus === 'rejected';

	for (let idx = 0; idx < input.lines.length; idx++) {
		const line = input.lines[idx];
		let invItemId = line.inventoryItemId;

		// Auto-create canonical inventory item if requested and unmapped
		if (!invItemId && input.autoCreateCatalogueItems && line.rawDescription.trim()) {
			const normName = normalizeSupplierName(line.rawDescription);
			const existingByName = itemByNameNorm.get(normName);
			if (existingByName) {
				invItemId = existingByName.id;
			} else {
				const [createdItem] = await db
					.insert(inventoryItems)
					.values({
						branchId: existing.branchId,
						supplierId: supplierRecord?.id ?? null,
						sku: line.supplierSku,
						name: line.rawDescription.trim().slice(0, 120),
						category: supplierRecord?.supplierGroup === 'nonfood' ? 'Non-Food & Packaging' : 'Food & Drink',
						unitOfMeasure: line.baseUnit || 'unit',
						currentQty: '0',
						parLevel: Math.max(1, Math.ceil(line.quantity)).toFixed(2),
						reorderPoint: Math.max(0, Math.floor(line.quantity * 0.5)).toFixed(2),
						unitCostGbp: line.unitPriceGbp.toFixed(2)
					})
					.onConflictDoNothing()
					.returning();
				if (createdItem) {
					invItemId = createdItem.id;
					itemByNameNorm.set(normName, createdItem);
				}
			}
		}

		const baseUnitPrice = computeBaseUnitPrice(line.unitPriceGbp, line.packUnits);
		let supProductId: string | null = null;

		if (supplierRecord) {
			// Upsert supplier product & SKU alias
			const normKey = normalizeSkuKey(line.supplierSku, line.rawDescription);
			const [existingAlias] = await db
				.select()
				.from(supplierSkuAliases)
				.where(
					and(
						eq(supplierSkuAliases.supplierId, supplierRecord.id),
						eq(supplierSkuAliases.normalizedKey, normKey)
					)
				)
				.limit(1);

			if (existingAlias) {
				supProductId = existingAlias.supplierProductId;
				await db
					.update(supplierProducts)
					.set({
						inventoryItemId: invItemId ?? undefined,
						lastUnitPriceGbp: line.unitPriceGbp.toFixed(4),
						lastBaseUnitPriceGbp: baseUnitPrice.toFixed(4),
						vatRatePct: line.vatRatePct.toFixed(2),
						packDescription: line.packDescription,
						packUnits: line.packUnits.toFixed(3),
						baseUnit: line.baseUnit,
						updatedAt: new Date()
					})
					.where(eq(supplierProducts.id, supProductId));

				await db
					.update(supplierSkuAliases)
					.set({ confirmedCount: sql`${supplierSkuAliases.confirmedCount} + 1` })
					.where(eq(supplierSkuAliases.id, existingAlias.id));
			} else {
				const [newProd] = await db
					.insert(supplierProducts)
					.values({
						supplierId: supplierRecord.id,
						inventoryItemId: invItemId,
						supplierSku: line.supplierSku,
						productName: line.rawDescription.trim().slice(0, 140),
						packDescription: line.packDescription,
						packUnits: line.packUnits.toFixed(3),
						baseUnit: line.baseUnit || 'unit',
						lastUnitPriceGbp: line.unitPriceGbp.toFixed(4),
						lastBaseUnitPriceGbp: baseUnitPrice.toFixed(4),
						vatRatePct: line.vatRatePct.toFixed(2)
					})
					.returning();
				supProductId = newProd.id;

				await db
					.insert(supplierSkuAliases)
					.values({
						supplierId: supplierRecord.id,
						supplierProductId: newProd.id,
						rawDescription: line.rawDescription.trim(),
						normalizedKey: normKey
					})
					.onConflictDoNothing();
			}
		}

		// Insert verified invoice line
		await db.insert(supplierInvoiceLines).values({
			invoiceId: existing.id,
			lineNumber: idx + 1,
			supplierSku: line.supplierSku,
			rawDescription: line.rawDescription,
			inventoryItemId: invItemId,
			supplierProductId: supProductId,
			quantity: line.quantity.toFixed(3),
			packDescription: line.packDescription,
			packUnits: line.packUnits.toFixed(3),
			baseUnit: line.baseUnit || 'unit',
			unitPriceGbp: line.unitPriceGbp.toFixed(4),
			baseUnitPriceGbp: baseUnitPrice.toFixed(4),
			vatRatePct: line.vatRatePct.toFixed(2),
			lineTotalGbp: line.lineTotalGbp.toFixed(2),
			shortDeliveredQty: line.shortDeliveredQty.toFixed(3),
			damagedQty: line.damagedQty.toFixed(3),
			verified: true,
			notes: line.notes
		});

		// Record price observation & stock movement (only on first verification)
		if (!existing.verifiedAt && line.unitPriceGbp > 0) {
			await db.insert(priceObservations).values({
				source: 'supplier_invoice',
				inventoryItemId: invItemId,
				supplierId: supplierRecord?.id ?? null,
				entityName: supplierRecord?.name ?? input.supplierNameRaw,
				itemLabel: line.rawDescription.trim().slice(0, 140),
				observedPriceGbp: line.unitPriceGbp.toFixed(2),
				unitLabel: line.packDescription || line.baseUnit || 'unit',
				observedAt: new Date(`${input.invoiceDate}T12:00:00Z`)
			});
		}

		const netReceivedQty = Math.max(0, line.quantity - line.shortDeliveredQty - line.damagedQty);
		if (!existing.verifiedAt && invItemId && netReceivedQty > 0 && !input.isCreditNote) {
			const [curItem] = await db
				.select()
				.from(inventoryItems)
				.where(eq(inventoryItems.id, invItemId))
				.limit(1);
			if (curItem) {
				const newQty = round2(parseNumeric(curItem.currentQty) + netReceivedQty);
				await db
					.update(inventoryItems)
					.set({
						currentQty: newQty.toFixed(2),
						unitCostGbp: line.unitPriceGbp > 0 ? line.unitPriceGbp.toFixed(2) : curItem.unitCostGbp,
						supplierId: curItem.supplierId ?? supplierRecord?.id ?? null,
						updatedAt: new Date()
					})
					.where(eq(inventoryItems.id, invItemId));

				await db.insert(stockMovements).values({
					branchId: existing.branchId,
					inventoryItemId: invItemId,
					movementType: 'delivery_in',
					quantityDelta: netReceivedQty.toFixed(3),
					resultingQty: newQty.toFixed(3),
					unitCostGbp: line.unitPriceGbp.toFixed(4),
					referenceType: 'supplier_invoice',
					referenceId: existing.id,
					notes: `Invoice ${input.invoiceNumber || existing.id.slice(0, 8)}`,
					loggedByUserId: actor.id,
					loggedByName: actor.displayName || actor.name
				});
			}
		}
	}

	// Auto-post to WDB Goods Received if requested and not already posted
	let postedToWdbAt = existing.postedToWdbAt;
	if (input.postToWdb && !postedToWdbAt && input.invoiceDate && input.netTotalGbp > 0) {
		const weekEnding = getWeekEndingSunday(input.invoiceDate);
		const dayKey = toDayKey(input.invoiceDate);
		const supplierDisplayName = supplierRecord?.name ?? input.supplierNameRaw.trim();
		const supplierGroup = supplierRecord?.supplierGroup ?? 'food';
		const signedAmount = input.isCreditNote ? -Math.abs(input.netTotalGbp) : Math.abs(input.netTotalGbp);

		const [existingGoods] = await db
			.select()
			.from(wdbGoodsReceived)
			.where(
				and(
					eq(wdbGoodsReceived.branchId, existing.branchId),
					eq(wdbGoodsReceived.weekEnding, weekEnding),
					eq(wdbGoodsReceived.supplier, supplierDisplayName)
				)
			)
			.limit(1);

		if (existingGoods) {
			const deliveries: DayNumberMap = { ...(existingGoods.deliveries ?? {}) };
			deliveries[dayKey] = round2((deliveries[dayKey] ?? 0) + signedAmount);
			const newTotal = round2(
				Object.values(deliveries).reduce((sum, v) => sum + (Number(v) || 0), 0)
			);
			await db
				.update(wdbGoodsReceived)
				.set({
					deliveries,
					totalAmount: newTotal.toFixed(2)
				})
				.where(eq(wdbGoodsReceived.id, existingGoods.id));
		} else {
			const deliveries: DayNumberMap = { [dayKey]: round2(signedAmount) };
			await db.insert(wdbGoodsReceived).values({
				branchId: existing.branchId,
				weekEnding,
				supplierGroup,
				supplier: supplierDisplayName,
				deliveries,
				totalAmount: round2(signedAmount).toFixed(2)
			});
		}
		postedToWdbAt = new Date();
	}

	// Attempt automatic bank transaction match (within ±7 days & ±£0.05 of gross)
	let matchedBankTxnId = existing.matchedBankTxnId;
	let paymentStatus = existing.paymentStatus;
	if (!matchedBankTxnId && input.grossTotalGbp > 0 && input.invoiceDate) {
		const startD = new Date(`${input.invoiceDate}T12:00:00Z`);
		startD.setDate(startD.getDate() - 5);
		const endD = new Date(`${input.invoiceDate}T12:00:00Z`);
		endD.setDate(endD.getDate() + 45);
		const candidates = await db
			.select()
			.from(bankTransactions)
			.where(
				and(
					gte(bankTransactions.txnDate, startD.toISOString().slice(0, 10)),
					sql`${bankTransactions.txnDate} <= ${endD.toISOString().slice(0, 10)}`
				)
			)
			.limit(200);

		const exactBank = candidates.find(
			(tx) => Math.abs(parseNumeric(tx.withdrawn) - input.grossTotalGbp) <= 0.05
		);
		if (exactBank) {
			matchedBankTxnId = exactBank.id;
			paymentStatus = 'paid';
		}
	}

	if (input.creditNoteNeededGbp > 0 && paymentStatus === 'unpaid') {
		paymentStatus = 'credit_pending';
	}

	const [updated] = await db
		.update(supplierInvoices)
		.set({
			supplierId: supplierRecord?.id ?? null,
			supplierNameRaw: input.supplierNameRaw.trim(),
			invoiceNumber: input.invoiceNumber.trim(),
			invoiceDate: input.invoiceDate,
			dueDate: input.dueDate || null,
			isCreditNote: input.isCreditNote,
			status: postedToWdbAt ? 'posted' : 'verified',
			netTotalGbp: input.netTotalGbp.toFixed(2),
			vatTotalGbp: input.vatTotalGbp.toFixed(2),
			grossTotalGbp: input.grossTotalGbp.toFixed(2),
			cooksafeTempC: input.cooksafeTempC !== null ? input.cooksafeTempC.toFixed(1) : null,
			cooksafeStatus: input.cooksafeStatus,
			cooksafeNotes: input.cooksafeNotes,
			hasDiscrepancy,
			creditNoteNeededGbp: input.creditNoteNeededGbp.toFixed(2),
			creditNoteNotes: input.creditNoteNotes,
			postedToWdbAt,
			matchedBankTxnId,
			paymentStatus,
			verifiedByUserId: actor.id,
			verifiedByName: actor.displayName || actor.name,
			verifiedAt: existing.verifiedAt ?? new Date(),
			updatedAt: new Date()
		})
		.where(eq(supplierInvoices.id, existing.id))
		.returning();

	// If linked to a Purchase Order, mark PO received
	if (existing.purchaseOrderId) {
		await db
			.update(purchaseOrders)
			.set({
				status: hasDiscrepancy ? 'partially_received' : 'received',
				updatedAt: new Date()
			})
			.where(eq(purchaseOrders.id, existing.purchaseOrderId));
	}

	await writeAuditLog({
		eventType: 'procurement.invoice_verified',
		severity: hasDiscrepancy ? 'warning' : 'info',
		actor,
		branch: existing.branchId,
		targetName: `${supplierRecord?.name ?? input.supplierNameRaw} ${input.invoiceNumber}`.trim(),
		detail: `Verified £${input.grossTotalGbp.toFixed(2)} (${input.lines.length} lines)${postedToWdbAt ? ' · Posted to WDB' : ''}${matchedBankTxnId ? ' · Bank matched' : ''}.`
	});

	return updated;
}

export async function importDextBatch(
	actor: StoreActor,
	input: {
		branchId: string;
		csvText?: string | null;
		zipBuffer?: Buffer | null;
		runImmediateOcrCount?: number;
	}
) {
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'importHistory',
		branchId: input.branchId
	});

	const csvRows = input.csvText ? parseDextCsv(input.csvText) : [];
	const zipFiles = input.zipBuffer ? extractFilesFromZip(input.zipBuffer) : [];

	const matchedFileNames = new Set<string>();
	let importedCount = 0;
	let duplicateCount = 0;
	let ocrProcessedCount = 0;
	let queuedCount = 0;
	const maxImmediateOcr = Math.min(5, Math.max(0, input.runImmediateOcrCount ?? 3));

	// 1. Process every Dext CSV row (pairing with ZIP PDF/image if present)
	for (const row of csvRows) {
		const pairedFile = matchDextFileToRow(row, zipFiles);
		if (pairedFile) matchedFileNames.add(pairedFile.fileName);

		const shouldOcrNow = Boolean(pairedFile && ocrProcessedCount < maxImmediateOcr);
		const res = await createInvoiceFromScan(actor, {
			branchId: input.branchId,
			files: pairedFile
				? [{ fileName: pairedFile.baseName, mimeType: pairedFile.mimeType, buffer: pairedFile.buffer }]
				: [],
			source: 'dext_import',
			dextOverride: {
				supplierName: row.supplierName,
				invoiceNumber: row.invoiceNumber,
				invoiceDate: row.invoiceDate,
				dueDate: row.dueDate,
				netGbp: row.netGbp,
				vatGbp: row.vatGbp,
				grossGbp: row.grossGbp,
				dextDocumentId: row.dextDocumentId,
				isCreditNote: row.isCreditNote
			},
			skipOcr: !shouldOcrNow
		});

		if (res.duplicate) {
			duplicateCount++;
		} else {
			importedCount++;
			if (shouldOcrNow) ocrProcessedCount++;
			else if (pairedFile) queuedCount++;
		}
	}

	// 2. Process any unpaired files from the ZIP (e.g. ZIP-only upload without CSV)
	for (const file of zipFiles) {
		if (matchedFileNames.has(file.fileName)) continue;
		const shouldOcrNow = ocrProcessedCount < maxImmediateOcr;
		const res = await createInvoiceFromScan(actor, {
			branchId: input.branchId,
			files: [{ fileName: file.baseName, mimeType: file.mimeType, buffer: file.buffer }],
			source: 'dext_import',
			skipOcr: !shouldOcrNow
		});
		if (res.duplicate) {
			duplicateCount++;
		} else {
			importedCount++;
			if (shouldOcrNow) ocrProcessedCount++;
			else queuedCount++;
		}
	}

	return {
		csvRowsParsed: csvRows.length,
		zipFilesFound: zipFiles.length,
		importedCount,
		duplicateCount,
		ocrProcessedCount,
		queuedCount
	};
}

export async function processPendingInvoiceQueue(
	actor: StoreActor,
	branchId: string,
	limit = 5
) {
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'importHistory',
		branchId
	});

	const pending = await db
		.select()
		.from(supplierInvoices)
		.where(and(eq(supplierInvoices.branchId, branchId), eq(supplierInvoices.status, 'pending')))
		.orderBy(supplierInvoices.createdAt)
		.limit(Math.min(10, Math.max(1, limit)));

	const [suppliers, aliases] = await Promise.all([
		db.select().from(orgSuppliers),
		db.select().from(supplierAliases)
	]);

	let processed = 0;
	let failed = 0;

	for (const inv of pending) {
		const bytes = await loadInvoiceFileBytes({
			storageProvider: inv.storageProvider,
			storagePath: inv.storagePath,
			fileDataBase64: inv.fileDataBase64
		});

		if (!bytes) {
			// Metadata-only Dext CSV row — mark directly as needs_review so user can verify/post
			await db
				.update(supplierInvoices)
				.set({ status: 'needs_review', updatedAt: new Date() })
				.where(eq(supplierInvoices.id, inv.id));
			processed++;
			continue;
		}

		try {
			const scanned = await scanSupplierInvoiceDetailed(
				[{ fileBase64: bytes.toString('base64'), mimeType: inv.mimeType || 'application/pdf' }],
				suppliers.map((s) => s.name)
			);

			const matchedSupplier =
				(inv.supplierId ? suppliers.find((s) => s.id === inv.supplierId) : null) ??
				resolveSupplierMatch(scanned.supplier || inv.supplierNameRaw, suppliers, aliases);

			const netTotal = scanned.netTotal ?? parseNumeric(inv.netTotalGbp);
			const vatTotal = scanned.vatTotal ?? parseNumeric(inv.vatTotalGbp);
			const grossTotal = scanned.grossTotal ?? parseNumeric(inv.grossTotalGbp);

			await db
				.update(supplierInvoices)
				.set({
					supplierId: matchedSupplier?.id ?? inv.supplierId,
					supplierNameRaw: scanned.supplier || inv.supplierNameRaw,
					invoiceNumber: scanned.invoiceNumber || inv.invoiceNumber,
					invoiceDate: scanned.date || inv.invoiceDate,
					dueDate: scanned.dueDate || inv.dueDate,
					isCreditNote: scanned.isCreditNote || inv.isCreditNote,
					netTotalGbp: netTotal.toFixed(2),
					vatTotalGbp: vatTotal.toFixed(2),
					grossTotalGbp: grossTotal.toFixed(2),
					extractionNotes: scanned.notes,
					status: 'needs_review',
					updatedAt: new Date()
				})
				.where(eq(supplierInvoices.id, inv.id));

			if (scanned.lines.length > 0) {
				await db.delete(supplierInvoiceLines).where(eq(supplierInvoiceLines.invoiceId, inv.id));
				await db.insert(supplierInvoiceLines).values(
					scanned.lines.map((line, idx) => ({
						invoiceId: inv.id,
						lineNumber: idx + 1,
						supplierSku: line.supplierSku,
						rawDescription: line.rawDescription,
						quantity: line.quantity.toFixed(3),
						packDescription: line.packDescription,
						packUnits: line.packUnits.toFixed(3),
						baseUnit: line.baseUnit,
						unitPriceGbp: line.unitPriceGbp.toFixed(4),
						baseUnitPriceGbp: computeBaseUnitPrice(line.unitPriceGbp, line.packUnits).toFixed(4),
						vatRatePct: line.vatRatePct.toFixed(2),
						lineTotalGbp: line.lineTotalGbp.toFixed(2)
					}))
				);
			}
			processed++;
		} catch (err) {
			failed++;
			await db
				.update(supplierInvoices)
				.set({
					status: 'needs_review',
					extractionNotes: [
						...(inv.extractionNotes ?? []),
						err instanceof Error ? err.message : 'OCR extraction failed'
					],
					updatedAt: new Date()
				})
				.where(eq(supplierInvoices.id, inv.id));
		}
	}

	return { attempted: pending.length, processed, failed };
}

export async function recordQuickSpotCount(
	actor: StoreActor,
	branchId: string,
	inventoryItemId: string,
	countedQty: number
) {
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'createOrder',
		branchId
	});

	const [item] = await db
		.select()
		.from(inventoryItems)
		.where(and(eq(inventoryItems.id, inventoryItemId), eq(inventoryItems.branchId, branchId)))
		.limit(1);
	if (!item) throw new Error('Inventory item not found.');

	const prevQty = parseNumeric(item.currentQty);
	const delta = round2(countedQty - prevQty);

	await db
		.update(inventoryItems)
		.set({
			currentQty: countedQty.toFixed(2),
			lastCountedAt: new Date(),
			updatedAt: new Date()
		})
		.where(eq(inventoryItems.id, inventoryItemId));

	await db.insert(stockMovements).values({
		branchId,
		inventoryItemId,
		movementType: 'stocktake_count',
		quantityDelta: delta.toFixed(3),
		resultingQty: countedQty.toFixed(3),
		referenceType: 'stocktake',
		notes: 'Quick spot count from Smart Order Pad',
		loggedByUserId: actor.id,
		loggedByName: actor.displayName || actor.name
	});

	return { inventoryItemId, countedQty, delta };
}

export async function createPurchaseOrder(
	actor: StoreActor,
	input: {
		branchId: string;
		supplierId: string;
		dispatchChannel: string;
		expectedDeliveryDate: string | null;
		notes: string;
		markAsSent?: boolean;
		lines: Array<{
			inventoryItemId: string | null;
			supplierProductId: string | null;
			supplierSku: string;
			itemName: string;
			packDescription: string;
			orderedQty: number;
			unitPriceGbp: number;
			vatRatePct: number;
			suggestedQty?: number | null;
			spotCountQty?: number | null;
			estimationBasis?: string;
		}>;
	}
) {
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'createOrder',
		branchId: input.branchId
	});

	const activeLines = input.lines.filter((l) => l.orderedQty > 0);
	if (activeLines.length === 0) {
		throw new Error('Add at least one item with quantity > 0.');
	}

	const estimatedNet = round2(
		activeLines.reduce((sum, l) => sum + l.orderedQty * l.unitPriceGbp, 0)
	);
	const estimatedVat = round2(
		activeLines.reduce((sum, l) => sum + l.orderedQty * l.unitPriceGbp * (l.vatRatePct / 100), 0)
	);
	const estimatedGross = round2(estimatedNet + estimatedVat);

	const year = new Date().getUTCFullYear();
	const rand = Math.floor(1000 + Math.random() * 9000);
	const poNumber = `PO-${year}-${rand}`;

	const status = input.markAsSent ? 'sent' : 'draft';

	const [po] = await db
		.insert(purchaseOrders)
		.values({
			poNumber,
			branchId: input.branchId,
			supplierId: input.supplierId,
			status,
			dispatchChannel: input.dispatchChannel || 'whatsapp',
			expectedDeliveryDate: input.expectedDeliveryDate || null,
			estimatedNetGbp: estimatedNet.toFixed(2),
			estimatedVatGbp: estimatedVat.toFixed(2),
			estimatedGrossGbp: estimatedGross.toFixed(2),
			notes: input.notes || '',
			sentAt: input.markAsSent ? new Date() : null,
			createdByUserId: actor.id,
			createdByName: actor.displayName || actor.name,
			approvedByUserId: input.markAsSent ? actor.id : null,
			approvedByName: input.markAsSent ? actor.displayName || actor.name : null
		})
		.returning();

	await db.insert(purchaseOrderLines).values(
		activeLines.map((l) => ({
			purchaseOrderId: po.id,
			inventoryItemId: l.inventoryItemId,
			supplierProductId: l.supplierProductId,
			supplierSku: l.supplierSku,
			itemName: l.itemName,
			packDescription: l.packDescription,
			orderedQty: l.orderedQty.toFixed(2),
			unitPriceGbp: l.unitPriceGbp.toFixed(4),
			vatRatePct: l.vatRatePct.toFixed(2),
			lineTotalGbp: round2(l.orderedQty * l.unitPriceGbp).toFixed(2),
			suggestedQty: l.suggestedQty != null ? l.suggestedQty.toFixed(2) : null,
			spotCountQty: l.spotCountQty != null ? l.spotCountQty.toFixed(2) : null,
			estimationBasis: l.estimationBasis || 'velocity'
		}))
	);

	await writeAuditLog({
		eventType: 'procurement.po_created',
		severity: 'info',
		actor,
		branch: input.branchId,
		targetName: poNumber,
		detail: `Created ${status.toUpperCase()} PO (${activeLines.length} lines, est. £${estimatedGross.toFixed(2)}).`
	});

	return po;
}

export async function updatePurchaseOrderStatus(
	actor: StoreActor,
	poId: string,
	status: 'draft' | 'approved' | 'sent' | 'partially_received' | 'received' | 'cancelled'
) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'approveOrder' });
	const [existing] = await db
		.select()
		.from(purchaseOrders)
		.where(eq(purchaseOrders.id, poId))
		.limit(1);
	if (!existing) throw new Error('Purchase order not found.');
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'approveOrder',
		branchId: existing.branchId
	});

	const [updated] = await db
		.update(purchaseOrders)
		.set({
			status,
			sentAt: status === 'sent' ? new Date() : existing.sentAt,
			approvedByUserId:
				status === 'approved' || status === 'sent' ? actor.id : existing.approvedByUserId,
			approvedByName:
				status === 'approved' || status === 'sent'
					? actor.displayName || actor.name
					: existing.approvedByName,
			updatedAt: new Date()
		})
		.where(eq(purchaseOrders.id, poId))
		.returning();

	return updated;
}

export async function getPurchaseOrderWithDetails(actor: StoreActor, poId: string) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'read' });
	const [po] = await db
		.select()
		.from(purchaseOrders)
		.where(eq(purchaseOrders.id, poId))
		.limit(1);
	if (!po) return null;
	assertStoreAccess(actor, {
		resource: 'procurement',
		action: 'read',
		branchId: po.branchId
	});

	const [[supplier], lines] = await Promise.all([
		db.select().from(orgSuppliers).where(eq(orgSuppliers.id, po.supplierId)).limit(1),
		db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.purchaseOrderId, po.id))
	]);

	return { po, supplier: supplier ?? null, lines };
}

export async function updateSupplierProfile(
	actor: StoreActor,
	supplierId: string,
	input: {
		orderingChannel: string;
		orderContactName: string;
		orderPhone: string;
		portalUrl: string;
		cutoffTime: string;
		leadTimeDays: number;
		minOrderValueGbp: number;
		paymentTermsDays: number;
		deliveryDays: DayKey[];
		accountRefs: Record<string, string>;
		notes: string;
	}
) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'manageCatalogue' });
	const [updated] = await db
		.update(orgSuppliers)
		.set({
			orderingChannel: input.orderingChannel,
			orderContactName: input.orderContactName,
			orderPhone: input.orderPhone,
			portalUrl: input.portalUrl,
			cutoffTime: input.cutoffTime,
			leadTimeDays: Math.max(0, input.leadTimeDays),
			minOrderValueGbp: Math.max(0, input.minOrderValueGbp).toFixed(2),
			paymentTermsDays: Math.max(0, input.paymentTermsDays),
			deliveryDays: input.deliveryDays,
			accountRefs: input.accountRefs,
			notes: input.notes
		})
		.where(eq(orgSuppliers.id, supplierId))
		.returning();
	return updated;
}

export async function addSupplierAlias(actor: StoreActor, supplierId: string, aliasName: string) {
	assertStoreAccess(actor, { resource: 'procurement', action: 'manageCatalogue' });
	const norm = normalizeSupplierName(aliasName);
	if (!norm) throw new Error('Alias cannot be empty.');
	const [created] = await db
		.insert(supplierAliases)
		.values({
			supplierId,
			aliasName: aliasName.trim(),
			normalizedAlias: norm,
			source: 'manual'
		})
		.onConflictDoNothing()
		.returning();
	return created ?? null;
}
