import { describe, expect, it } from 'vitest';
import {
	computeBaseUnitPrice,
	computeDemandSuggestion,
	computePriceDeltaPct,
	formatOrderAsPortalCsv,
	formatOrderForWhatsApp,
	normalizeSkuKey,
	normalizeSupplierName,
	normalizeUkWhatsAppPhone,
	validateInvoiceTotals
} from '../../src/lib/domain/procurement';
import { parseDextCsv } from '../../src/lib/server/dext-importer';

describe('procurement domain helpers', () => {
	it('normalizes supplier names and SKU keys consistently', () => {
		expect(normalizeSupplierName("Graham's The Family Dairy")).toBe('grahamsthefamilydairy');
		expect(normalizeSupplierName('Lomond Fine Foods Ltd.')).toBe('lomondfinefoodsltd');
		expect(normalizeSkuKey('OAT-06', 'Oatly Barista 6x1L')).toBe('oat06::oatly barista 6x1l');
	});

	it('computes base unit price and price creep delta', () => {
		expect(computeBaseUnitPrice(11.4, 6)).toBe(1.9);
		expect(computePriceDeltaPct(12.6, 11.4)).toBe(10.53);
		expect(computePriceDeltaPct(12.6, null)).toBeNull();
	});

	it('validates invoice totals against lines and Dext ground truth', () => {
		const ok = validateInvoiceTotals({
			lines: [
				{ lineTotalGbp: 40, quantity: 4 },
				{ lineTotalGbp: 60, quantity: 6 }
			],
			netTotalGbp: 100,
			vatTotalGbp: 20,
			grossTotalGbp: 120,
			dextNetGbp: 100
		});
		expect(ok.isBalanced).toBe(true);
		expect(ok.warnings).toHaveLength(0);

		const bad = validateInvoiceTotals({
			lines: [{ lineTotalGbp: 95, quantity: 5, shortDeliveredQty: 1 }],
			netTotalGbp: 100,
			vatTotalGbp: 20,
			grossTotalGbp: 125,
			dextNetGbp: 98
		});
		expect(bad.isBalanced).toBe(false);
		expect(bad.warnings.length).toBeGreaterThanOrEqual(3);
	});
});

describe('hybrid stock-take + velocity demand engine', () => {
	const baseInput = {
		inventoryItemId: 'inv-1',
		supplierProductId: 'prod-1',
		supplierId: 'sup-1',
		supplierSku: 'OAT6',
		itemName: 'Oatly Barista 6x1L',
		packDescription: '6 x 1L',
		baseUnit: 'case',
		packUnits: 6,
		unitPriceGbp: 11.4,
		vatRatePct: 0,
		parLevel: 10,
		reorderPoint: 3,
		currentQty: 6,
		deliveriesSinceCount: 0,
		wastageSinceCount: 0,
		avgDailyUsage: 1,
		rollingWeeklyOrderQty: 7,
		salesScaleFactor: 1,
		leadTimeDays: 1,
		reviewCycleDays: 7,
		now: new Date('2026-12-17T12:00:00Z')
	};

	it('anchors to inline spot count when entered', () => {
		const res = computeDemandSuggestion({
			...baseInput,
			lastCountedAt: null,
			spotCountQty: 2
		});
		expect(res.basis).toBe('spot_count');
		expect(res.confidence).toBe('high');
		expect(res.estOnHand).toBe(2);
		// Par 10 - (2 - 1 lead day usage) = 9
		expect(res.suggestedQty).toBe(9);
	});

	it('uses recent stock take + deliveries - usage when counted within 14 days', () => {
		const res = computeDemandSuggestion({
			...baseInput,
			lastCountedAt: new Date('2026-12-15T12:00:00Z'), // 2 days ago
			currentQty: 6,
			deliveriesSinceCount: 2,
			wastageSinceCount: 1
		});
		expect(res.basis).toBe('stock_take');
		expect(res.confidence).toBe('high');
		// 6 + 2 - 2 days*1 - 1 wastage = 5 on hand
		expect(res.estOnHand).toBe(5);
		// Par 10 - (5 - 1 lead day) = 6
		expect(res.suggestedQty).toBe(6);
	});

	it('falls back cleanly to rolling velocity when no recent stock take exists', () => {
		const res = computeDemandSuggestion({
			...baseInput,
			lastCountedAt: null,
			rollingWeeklyOrderQty: 7,
			salesScaleFactor: 1.15
		});
		expect(res.basis).toBe('velocity');
		expect(res.confidence).toBe('estimated');
		expect(res.suggestedQty).toBe(9); // ceil(7 * 1.15)
	});
});

describe('channel-native order dispatch formatters', () => {
	it('formats UK WhatsApp numbers and structured order text', () => {
		expect(normalizeUkWhatsAppPhone('07700 900123')).toBe('447700900123');
		const wa = formatOrderForWhatsApp({
			poNumber: 'PO-2026-1001',
			orgName: 'Spill The Beans',
			branchName: 'Battlefield',
			supplierName: 'Fife Creamery',
			accountRef: 'STB-BF01',
			expectedDeliveryDate: '2026-12-19',
			phone: '07700 900123',
			lines: [{ supplierSku: 'MLK2', itemName: 'Whole Milk', packDescription: '6x2L', orderedQty: 4 }]
		});
		expect(wa.text).toContain('PO-2026-1001');
		expect(wa.text).toContain('4 × [MLK2] Whole Milk (6x2L)');
		expect(wa.waUrl).toContain('https://wa.me/447700900123?text=');
	});

	it('formats portal quick-order CSV', () => {
		const csv = formatOrderAsPortalCsv({
			poNumber: 'PO-2026-1001',
			lines: [
				{
					supplierSku: 'LM-101',
					itemName: 'Brioche Buns',
					packDescription: '48 pack',
					orderedQty: 2,
					unitPriceGbp: 14.5,
					lineTotalGbp: 29
				}
			]
		});
		expect(csv).toContain('Supplier SKU');
		expect(csv).toContain('PO-2026-1001,LM-101,Brioche Buns,48 pack,2,14.50,29.00');
	});
});

describe('Dext CSV parser', () => {
	it('parses UK-dated Dext Prepare CSV exports cleanly', () => {
		const sample = [
			'ID,Date,Due Date,Supplier,Invoice Number,Net Amount,Tax Amount,Total Amount,Category',
			'DX-901,15/11/2026,15/12/2026,Lomond Fine Foods,INV-4421,£412.50,£12.50,£425.00,Food COGS',
			'DX-902,16/11/2026,,Fife Creamery Ltd,FC-8812,£180.00,£0.00,£180.00,Dairy'
		].join('\n');

		const rows = parseDextCsv(sample);
		expect(rows).toHaveLength(2);
		expect(rows[0].dextDocumentId).toBe('DX-901');
		expect(rows[0].invoiceDate).toBe('2026-11-15');
		expect(rows[0].netGbp).toBe(412.5);
		expect(rows[0].grossGbp).toBe(425);
		expect(rows[1].supplierName).toBe('Fife Creamery Ltd');
	});
});
