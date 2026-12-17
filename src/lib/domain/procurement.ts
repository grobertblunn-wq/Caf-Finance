import { round2 } from './calculations';

export type OrderingChannel = 'whatsapp' | 'portal' | 'phone' | 'email' | 'in_person';
export type EstimationBasis = 'spot_count' | 'stock_take' | 'velocity' | 'manual';

export function normalizeSupplierName(raw: string): string {
	return raw
		.toLowerCase()
		.replace(/['’]/g, '')
		.replace(/[^a-z0-9]+/g, '')
		.trim();
}

export function normalizeSkuKey(sku: string, rawDescription: string): string {
	const cleanSku = sku.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
	const cleanDesc = rawDescription
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.replace(/\s+/g, ' ')
		.slice(0, 80);
	return cleanSku ? `${cleanSku}::${cleanDesc}` : cleanDesc;
}

export function computeBaseUnitPrice(unitPriceGbp: number, packUnits: number): number {
	const safePack = packUnits > 0 ? packUnits : 1;
	return Math.round((unitPriceGbp / safePack) * 10000) / 10000;
}

export function computePriceDeltaPct(
	currentPrice: number,
	priorAvgPrice: number | null | undefined
): number | null {
	if (!priorAvgPrice || priorAvgPrice <= 0 || currentPrice <= 0) return null;
	return round2(((currentPrice - priorAvgPrice) / priorAvgPrice) * 100);
}

export interface InvoiceValidationResult {
	linesSumNet: number;
	lineVarianceGbp: number;
	grossCheckVarianceGbp: number;
	dextVarianceGbp: number | null;
	warnings: string[];
	isBalanced: boolean;
}

export function validateInvoiceTotals(input: {
	lines: ReadonlyArray<{ lineTotalGbp: number; quantity: number; shortDeliveredQty?: number; damagedQty?: number }>;
	netTotalGbp: number;
	vatTotalGbp: number;
	grossTotalGbp: number;
	dextNetGbp?: number | null;
}): InvoiceValidationResult {
	const linesSumNet = round2(input.lines.reduce((acc, l) => acc + (Number(l.lineTotalGbp) || 0), 0));
	const lineVarianceGbp = round2(linesSumNet - input.netTotalGbp);
	const grossCheckVarianceGbp = round2(input.netTotalGbp + input.vatTotalGbp - input.grossTotalGbp);
	const dextVarianceGbp =
		input.dextNetGbp != null ? round2(input.netTotalGbp - input.dextNetGbp) : null;

	const warnings: string[] = [];
	if (input.lines.length > 0 && Math.abs(lineVarianceGbp) > 0.05) {
		warnings.push(
			`Line sum (£${linesSumNet.toFixed(2)}) differs from invoice net (£${input.netTotalGbp.toFixed(2)}) by £${Math.abs(lineVarianceGbp).toFixed(2)}.`
		);
	}
	if (Math.abs(grossCheckVarianceGbp) > 0.05) {
		warnings.push(
			`Net + VAT (£${round2(input.netTotalGbp + input.vatTotalGbp).toFixed(2)}) differs from gross (£${input.grossTotalGbp.toFixed(2)}).`
		);
	}
	if (dextVarianceGbp !== null && Math.abs(dextVarianceGbp) > 0.05) {
		warnings.push(
			`Net differs from Dext CSV figure (£${input.dextNetGbp!.toFixed(2)}) by £${Math.abs(dextVarianceGbp).toFixed(2)}.`
		);
	}

	const hasShortages = input.lines.some(
		(l) => (Number(l.shortDeliveredQty) || 0) > 0 || (Number(l.damagedQty) || 0) > 0
	);
	if (hasShortages) {
		warnings.push('Short-delivered or damaged items flagged — credit note follow-up required.');
	}

	return {
		linesSumNet,
		lineVarianceGbp,
		grossCheckVarianceGbp,
		dextVarianceGbp,
		warnings,
		isBalanced: warnings.length === 0
	};
}

export interface DemandSuggestionInput {
	inventoryItemId: string;
	supplierProductId: string | null;
	supplierId: string | null;
	supplierSku: string;
	itemName: string;
	packDescription: string;
	baseUnit: string;
	packUnits: number;
	unitPriceGbp: number;
	vatRatePct: number;
	parLevel: number;
	reorderPoint: number;
	currentQty: number;
	lastCountedAt: Date | string | null;
	deliveriesSinceCount: number;
	wastageSinceCount: number;
	avgDailyUsage: number;
	rollingWeeklyOrderQty: number;
	salesScaleFactor?: number;
	leadTimeDays?: number;
	reviewCycleDays?: number;
	spotCountQty?: number | null;
	now?: Date;
}

export interface DemandSuggestionOutput {
	inventoryItemId: string;
	supplierProductId: string | null;
	supplierId: string | null;
	supplierSku: string;
	itemName: string;
	packDescription: string;
	baseUnit: string;
	unitPriceGbp: number;
	vatRatePct: number;
	parLevel: number;
	estOnHand: number;
	suggestedQty: number;
	estimatedLineCostGbp: number;
	basis: EstimationBasis;
	confidence: 'high' | 'medium' | 'estimated';
	daysSinceCount: number | null;
	daysOfCover: number | null;
	reason: string;
}

/**
 * Hybrid stock-take + velocity demand engine:
 * - If a spot count is entered inline on the Order Pad, anchors immediately to it.
 * - If a stock take was logged within 14 days, projects on-hand from count + deliveries - sales-indexed usage - wastage.
 * - Otherwise falls back cleanly to rolling purchase/sales velocity so ordering still works even without a recent count.
 */
export function computeDemandSuggestion(input: DemandSuggestionInput): DemandSuggestionOutput {
	const now = input.now ?? new Date();
	const salesScale =
		input.salesScaleFactor && input.salesScaleFactor > 0.5 && input.salesScaleFactor < 2.0
			? input.salesScaleFactor
			: 1;
	const leadTimeDays = Math.max(1, input.leadTimeDays ?? 1);
	const reviewCycleDays = Math.max(1, input.reviewCycleDays ?? 7);
	const scaledDailyUsage = Math.max(0, input.avgDailyUsage * salesScale);
	const effectivePar =
		input.parLevel > 0
			? input.parLevel
			: Math.ceil(scaledDailyUsage * (reviewCycleDays + leadTimeDays) * 1.15);

	let daysSinceCount: number | null = null;
	if (input.lastCountedAt) {
		const countedDate =
			input.lastCountedAt instanceof Date ? input.lastCountedAt : new Date(input.lastCountedAt);
		if (!Number.isNaN(countedDate.getTime())) {
			daysSinceCount = Math.max(
				0,
				Math.round((now.getTime() - countedDate.getTime()) / (1000 * 60 * 60 * 24))
			);
		}
	}

	let basis: EstimationBasis = 'velocity';
	let confidence: 'high' | 'medium' | 'estimated' = 'estimated';
	let estOnHand = 0;
	let suggestedQty = 0;
	let reason = '';

	if (input.spotCountQty !== null && input.spotCountQty !== undefined && Number.isFinite(input.spotCountQty)) {
		basis = 'spot_count';
		confidence = 'high';
		estOnHand = Math.max(0, round2(input.spotCountQty));
		const projectedDuringLead = scaledDailyUsage * leadTimeDays;
		suggestedQty = Math.max(0, Math.ceil(effectivePar - (estOnHand - projectedDuringLead)));
		reason = `Spot count ${estOnHand} vs par ${effectivePar}`;
	} else if (daysSinceCount !== null && daysSinceCount <= 14) {
		basis = 'stock_take';
		confidence = daysSinceCount <= 3 ? 'high' : 'medium';
		const estUsageSince = scaledDailyUsage * daysSinceCount;
		estOnHand = Math.max(
			0,
			round2(input.currentQty + input.deliveriesSinceCount - estUsageSince - input.wastageSinceCount)
		);
		const projectedDuringLead = scaledDailyUsage * leadTimeDays;
		suggestedQty = Math.max(0, Math.ceil(effectivePar - (estOnHand - projectedDuringLead)));
		reason = `Counted ${daysSinceCount === 0 ? 'today' : `${daysSinceCount}d ago`} · Est. ${estOnHand} on hand`;
	} else {
		basis = 'velocity';
		confidence = 'estimated';
		estOnHand = Math.max(0, round2(input.currentQty));
		if (input.rollingWeeklyOrderQty > 0) {
			suggestedQty = Math.max(0, Math.ceil(input.rollingWeeklyOrderQty * salesScale));
			reason = `Velocity est. (avg ${round2(input.rollingWeeklyOrderQty)}/wk)`;
		} else if (scaledDailyUsage > 0) {
			suggestedQty = Math.max(0, Math.ceil(scaledDailyUsage * reviewCycleDays));
			reason = `Usage trend (${round2(scaledDailyUsage)}/day)`;
		} else if (effectivePar > 0) {
			suggestedQty = Math.max(0, Math.ceil(effectivePar));
			reason = `Par baseline (${effectivePar})`;
		} else {
			suggestedQty = 0;
			reason = 'No history yet — set par or count';
		}
	}

	const daysOfCover =
		scaledDailyUsage > 0 ? round2(estOnHand / scaledDailyUsage) : null;

	return {
		inventoryItemId: input.inventoryItemId,
		supplierProductId: input.supplierProductId,
		supplierId: input.supplierId,
		supplierSku: input.supplierSku,
		itemName: input.itemName,
		packDescription: input.packDescription,
		baseUnit: input.baseUnit,
		unitPriceGbp: input.unitPriceGbp,
		vatRatePct: input.vatRatePct,
		parLevel: effectivePar,
		estOnHand,
		suggestedQty,
		estimatedLineCostGbp: round2(suggestedQty * input.unitPriceGbp),
		basis,
		confidence,
		daysSinceCount,
		daysOfCover,
		reason
	};
}

export function normalizeUkWhatsAppPhone(phone: string): string {
	const digits = phone.replace(/[^0-9]/g, '');
	if (!digits) return '';
	if (digits.startsWith('00')) return digits.slice(2);
	if (digits.startsWith('0')) return `44${digits.slice(1)}`;
	return digits;
}

export function formatOrderForWhatsApp(input: {
	poNumber: string;
	orgName: string;
	branchName: string;
	branchAddress?: string;
	supplierName: string;
	accountRef?: string;
	expectedDeliveryDate?: string | null;
	notes?: string;
	lines: ReadonlyArray<{
		supplierSku?: string;
		itemName: string;
		packDescription?: string;
		orderedQty: number;
	}>;
	phone?: string;
}): { text: string; waUrl: string | null } {
	const headerLines = [
		`Hi ${input.supplierName},`,
		`Order for *${input.orgName} — ${input.branchName}*`,
		`PO Ref: ${input.poNumber}${input.accountRef ? ` | Acc: ${input.accountRef}` : ''}`,
		input.expectedDeliveryDate ? `Requested delivery: ${input.expectedDeliveryDate}` : null,
		input.branchAddress ? `Deliver to: ${input.branchAddress}` : null,
		''
	].filter((l): l is string => l !== null);

	const itemLines = input.lines
		.filter((l) => l.orderedQty > 0)
		.map((l) => {
			const skuPart = l.supplierSku ? `[${l.supplierSku}] ` : '';
			const packPart = l.packDescription ? ` (${l.packDescription})` : '';
			return `• ${l.orderedQty} × ${skuPart}${l.itemName}${packPart}`;
		});

	const footerLines = [
		'',
		input.notes?.trim() ? `Notes: ${input.notes.trim()}` : null,
		'Please confirm receipt. Thanks!'
	].filter((l): l is string => l !== null);

	const text = [...headerLines, ...itemLines, ...footerLines].join('\n');
	const digits = input.phone ? normalizeUkWhatsAppPhone(input.phone) : '';
	const waUrl = digits
		? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
		: `https://wa.me/?text=${encodeURIComponent(text)}`;

	return { text, waUrl };
}

function escapeCsvCell(value: string | number): string {
	const str = String(value ?? '');
	if (/[",\n\r]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

export function formatOrderAsPortalCsv(input: {
	poNumber: string;
	lines: ReadonlyArray<{
		supplierSku?: string;
		itemName: string;
		packDescription?: string;
		orderedQty: number;
		unitPriceGbp: number;
		lineTotalGbp: number;
	}>;
}): string {
	const headers = ['PO Number', 'Supplier SKU', 'Product', 'Pack', 'Qty', 'Est Unit Price (GBP)', 'Est Line Total (GBP)'];
	const rows = input.lines
		.filter((l) => l.orderedQty > 0)
		.map((l) =>
			[
				input.poNumber,
				l.supplierSku ?? '',
				l.itemName,
				l.packDescription ?? '',
				l.orderedQty,
				l.unitPriceGbp.toFixed(2),
				l.lineTotalGbp.toFixed(2)
			]
				.map(escapeCsvCell)
				.join(',')
		);
	return [headers.join(','), ...rows].join('\n');
}
