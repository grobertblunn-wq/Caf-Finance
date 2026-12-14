import {
	emptyDayNumbers,
	emptyWdbDailyFigures,
	parseNumeric,
	round2,
	snapToSundayISO
} from '#lib/domain/calculations';
import {
	DAY_KEYS,
	type DayKey,
	type DayNumberMap,
	type SupplierGroup,
	type WdbCategorySales,
	type WdbDailyFigures,
	type WdbHourlySales
} from '#lib/domain/types';

export type WdbTabId =
	| 'close'
	| 'summary'
	| 'wbd'
	| 'hourly'
	| 'expenses'
	| 'wastage'
	| 'refunds'
	| 'goods';

export const WDB_TABS: readonly { id: WdbTabId; label: string; shortLabel: string }[] = [
	{ id: 'summary', label: 'Week Review', shortLabel: 'Review' },
	{ id: 'close', label: 'Close Day', shortLabel: 'Close Day' },
	{ id: 'wbd', label: 'Sales & Cash Sheet', shortLabel: 'Sales & Cash' },
	{ id: 'expenses', label: 'Petty Cash', shortLabel: 'Petty Cash' },
	{ id: 'goods', label: 'Deliveries & Stock', shortLabel: 'Deliveries' },
	{ id: 'wastage', label: 'Wastage', shortLabel: 'Wastage' },
	{ id: 'refunds', label: 'Refunds', shortLabel: 'Refunds' },
	{ id: 'hourly', label: 'Hourly Sales', shortLabel: 'Hourly' }
];

export const WDB_SHEET_TAB_IDS: readonly WdbTabId[] = [
	'wbd',
	'expenses',
	'goods',
	'wastage',
	'refunds',
	'hourly'
];

export const WDB_SHEET_TABS = WDB_TABS.filter((t) => WDB_SHEET_TAB_IDS.includes(t.id));

export const WDB_DAYS: readonly { key: DayKey; full: string }[] = [
	{ key: 'Mon', full: 'Monday' },
	{ key: 'Tue', full: 'Tuesday' },
	{ key: 'Wed', full: 'Wednesday' },
	{ key: 'Thu', full: 'Thursday' },
	{ key: 'Fri', full: 'Friday' },
	{ key: 'Sat', full: 'Saturday' },
	{ key: 'Sun', full: 'Sunday' }
];

export interface WdbCategoryDef {
	id: string;
	label: string;
	group: 'Drink' | 'Food' | 'Other';
}

export const WDB_CATEGORIES: readonly WdbCategoryDef[] = [
	{ id: 'hot_drinks', label: 'Hot Drinks', group: 'Drink' },
	{ id: 'soft_drinks', label: 'Soft / Cold Drinks', group: 'Drink' },
	{ id: 'blended_drinks', label: 'Blended / Iced Drinks', group: 'Drink' },
	{ id: 'kids_drinks', label: 'Kids Drinks', group: 'Drink' },
	{ id: 'open_drink_vat', label: 'Other Drinks (20% VAT)', group: 'Drink' },
	{ id: 'open_drink_nonvat', label: 'Other Drinks (Non-VAT)', group: 'Drink' },
	{ id: 'breakfast', label: 'Breakfast', group: 'Food' },
	{ id: 'hot_food', label: 'Hot Food', group: 'Food' },
	{ id: 'sandwiches_sitin', label: 'Sandwiches & Toasties (Sit-In)', group: 'Food' },
	{ id: 'sandwiches_takeaway', label: 'Sandwiches & Toasties (Takeaway)', group: 'Food' },
	{ id: 'cakes_sitin', label: 'Cakes & Pastries (Sit-In)', group: 'Food' },
	{ id: 'cakes_takeaway', label: 'Cakes & Pastries (Takeaway)', group: 'Food' },
	{ id: 'desserts', label: 'Desserts', group: 'Food' },
	{ id: 'confectionery', label: 'Confectionery & Snacks', group: 'Food' },
	{ id: 'kids_food', label: 'Kids Food', group: 'Food' },
	{ id: 'fruit', label: 'Fruit', group: 'Food' },
	{ id: 'deals', label: 'Deals / Meal Bundles', group: 'Food' },
	{ id: 'open_food_vat', label: 'Other Food (20% VAT)', group: 'Food' },
	{ id: 'open_food_nonvat', label: 'Other Food (Non-VAT)', group: 'Food' },
	{ id: 'vouchers_sold', label: 'Vouchers Sold', group: 'Other' },
	{ id: 'retail_other', label: 'Retail / Newspapers / Other', group: 'Other' }
];

export const WDB_HOURLY_SLOTS: readonly string[] = [
	'Before 08:00',
	'08:00 - 09:00',
	'09:00 - 10:00',
	'10:00 - 11:00',
	'11:00 - 12:00',
	'12:00 - 13:00',
	'13:00 - 14:00',
	'14:00 - 15:00',
	'15:00 - 16:00',
	'16:00 - 17:00',
	'17:00 - 18:00',
	'18:00 - 19:00',
	'19:00 - 20:00',
	'20:00 - 21:00',
	'21:00 - 22:00',
	'22:00 - 23:00',
	'After 23:00'
];

export const DEFAULT_FOOD_SUPPLIERS: readonly string[] = [
	'JB Foods',
	'Grahams',
	'Crolla',
	'Italian Aroma',
	'Adamsons',
	'Lomond Foods',
	'Fife Creamery',
	'Next Day',
	'Other Food Supplier 1',
	'Other Food Supplier 2',
	'Other Food Supplier 3'
];

export const DEFAULT_NONFOOD_SUPPLIERS: readonly string[] = [
	'Marshall Wilson',
	'Packaging & Cups',
	'Cleaning Supplies',
	'Other Non-Food Supplier'
];

export const PETTY_CASH_CATEGORIES: readonly string[] = [
	'Milk & Dairy',
	'Bakery & Fresh Food',
	'Groceries & Ingredients',
	'Coffee & Beverages',
	'Cleaning & Hygiene',
	'Packaging & Disposables',
	'Maintenance & Repairs',
	'Stationery & Admin',
	'Other'
];

export const WASTAGE_CATEGORIES: readonly string[] = [
	'Bakery & Cakes',
	'Sandwiches & Toasties',
	'Breakfast & Hot Food',
	'Milk & Dairy',
	'Coffee & Drinks',
	'Fresh Produce',
	'Other'
];

export const WASTAGE_REASONS: readonly string[] = [
	'End of Day / Unsold',
	'Out of Date / Spoiled',
	'Preparation Error',
	'Dropped / Damaged',
	'Customer Return',
	'Equipment Fault',
	'Other'
];

export const REFUND_REASONS: readonly string[] = [
	'Wrong Item Made',
	'Order Cancelled',
	'Quality / Temperature Issue',
	'Till / Pricing Error',
	'Duplicate Charge',
	'Customer Goodwill',
	'Other'
];

export interface EditableGoodsRow {
	id: string;
	supplier: string;
	supplierGroup: SupplierGroup;
	openingStock: number;
	deliveries: DayNumberMap;
	stockTransfer: number;
	closingStock: number;
	persisted: boolean;
}

export interface SerializedPettyCashItem {
	id: string;
	dayKey: DayKey;
	entryDate: string | null;
	receiptNo: string;
	description: string;
	category: string;
	foodStock: '' | 'Yes' | 'No';
	cost: number;
}

export interface SerializedWastageItem {
	id: string;
	dayKey: DayKey;
	product: string;
	category: string;
	reason: string;
	qty: number;
	salesValue: number;
	opsCost: number;
}

export interface SerializedRefundItem {
	id: string;
	dayKey: DayKey;
	receiptRef: string;
	product: string;
	reason: string;
	authorisedBy: string;
	value: number;
}

export interface SerializedRotaSummaryRow {
	id: string;
	staffName: string;
	roleLabel: string;
	forecastHrs: DayNumberMap;
	actualHrs: DayNumberMap;
}

export function normalizeDayNumberMap(input?: Partial<DayNumberMap> | null): DayNumberMap {
	const base = emptyDayNumbers();
	if (!input) return base;
	for (const d of DAY_KEYS) {
		base[d] = round2(parseNumeric(input[d]));
	}
	return base;
}

export function normalizeDailyFigures(input?: Partial<WdbDailyFigures> | null): WdbDailyFigures {
	const blank = emptyWdbDailyFigures();
	if (!input) return blank;
	return {
		salesVat: normalizeDayNumberMap(input.salesVat),
		salesNonVat: normalizeDayNumberMap(input.salesNonVat),
		voucherSales: normalizeDayNumberMap(input.voucherSales),
		cardTakings: normalizeDayNumberMap(input.cardTakings),
		discountsTill: normalizeDayNumberMap(input.discountsTill),
		vouchersRedeemed: normalizeDayNumberMap(input.vouchersRedeemed),
		actualCashBanked: normalizeDayNumberMap(input.actualCashBanked),
		forecastSales: normalizeDayNumberMap(input.forecastSales),
		complimentaryDrinks: normalizeDayNumberMap(input.complimentaryDrinks),
		noSalesCount: normalizeDayNumberMap(input.noSalesCount),
		disc10Count: normalizeDayNumberMap(input.disc10Count),
		disc10Value: normalizeDayNumberMap(input.disc10Value),
		disc20Count: normalizeDayNumberMap(input.disc20Count),
		disc20Value: normalizeDayNumberMap(input.disc20Value),
		disc25Count: normalizeDayNumberMap(input.disc25Count),
		disc25Value: normalizeDayNumberMap(input.disc25Value),
		staffDrinksCount: normalizeDayNumberMap(input.staffDrinksCount)
	};
}

export function normalizeCategorySales(input?: WdbCategorySales | null): WdbCategorySales {
	const result: WdbCategorySales = {};
	for (const cat of WDB_CATEGORIES) {
		result[cat.id] = normalizeDayNumberMap(input?.[cat.id]);
	}
	if (input) {
		for (const [key, value] of Object.entries(input)) {
			if (!(key in result)) {
				result[key] = normalizeDayNumberMap(value);
			}
		}
	}
	return result;
}

function canonicalizeSlotKey(slot: string): string {
	return slot.replace(/\s*-\s*/g, ' - ').trim();
}

export function normalizeHourlySales(input?: WdbHourlySales | null): {
	slots: string[];
	sales: WdbHourlySales;
} {
	const sales: WdbHourlySales = {};
	const slotOrder: string[] = [...WDB_HOURLY_SLOTS];

	for (const slot of WDB_HOURLY_SLOTS) {
		sales[slot] = emptyDayNumbers();
	}

	if (input) {
		for (const [rawKey, dayMap] of Object.entries(input)) {
			const canonical = canonicalizeSlotKey(rawKey);
			const matched = WDB_HOURLY_SLOTS.find((s) => s.toLowerCase() === canonical.toLowerCase());
			const targetKey = matched ?? rawKey;
			if (!slotOrder.includes(targetKey)) {
				slotOrder.push(targetKey);
				sales[targetKey] = emptyDayNumbers();
			}
			const norm = normalizeDayNumberMap(dayMap);
			for (const d of DAY_KEYS) {
				sales[targetKey][d] = round2(sales[targetKey][d] + norm[d]);
			}
		}
	}

	return { slots: slotOrder, sales };
}

export interface OrgSupplierDef {
	name: string;
	supplierGroup: SupplierGroup;
}

export function buildEditableGoodsRows(
	dbRows: ReadonlyArray<{
		id: string;
		supplier: string;
		supplierGroup: SupplierGroup;
		openingStock: number;
		deliveries: DayNumberMap;
		stockTransfer: number;
		closingStock: number;
	}>,
	orgSuppliers?: readonly OrgSupplierDef[]
): EditableGoodsRow[] {
	const byKey = new Map<string, EditableGoodsRow>();

	for (const r of dbRows) {
		const key = `${r.supplierGroup}|${r.supplier.trim().toLowerCase()}`;
		byKey.set(key, {
			id: r.id,
			supplier: r.supplier.trim(),
			supplierGroup: r.supplierGroup,
			openingStock: round2(r.openingStock),
			deliveries: normalizeDayNumberMap(r.deliveries),
			stockTransfer: round2(r.stockTransfer),
			closingStock: round2(r.closingStock),
			persisted: true
		});
	}

	const foodDefaults =
		orgSuppliers && orgSuppliers.length > 0
			? orgSuppliers.filter((s) => s.supplierGroup === 'food').map((s) => s.name)
			: DEFAULT_FOOD_SUPPLIERS;
	const nonFoodDefaults =
		orgSuppliers && orgSuppliers.length > 0
			? orgSuppliers.filter((s) => s.supplierGroup === 'nonfood').map((s) => s.name)
			: DEFAULT_NONFOOD_SUPPLIERS;

	const foodRows: EditableGoodsRow[] = [];
	const usedKeys = new Set<string>();

	for (let i = 0; i < foodDefaults.length; i++) {
		const name = foodDefaults[i];
		const key = `food|${name.toLowerCase()}`;
		const existing = byKey.get(key);
		usedKeys.add(key);
		foodRows.push(
			existing ?? {
				id: `default-food-${i + 1}`,
				supplier: name,
				supplierGroup: 'food',
				openingStock: 0,
				deliveries: emptyDayNumbers(),
				stockTransfer: 0,
				closingStock: 0,
				persisted: false
			}
		);
	}

	const nonFoodRows: EditableGoodsRow[] = [];
	for (let i = 0; i < nonFoodDefaults.length; i++) {
		const name = nonFoodDefaults[i];
		const key = `nonfood|${name.toLowerCase()}`;
		const existing = byKey.get(key);
		usedKeys.add(key);
		nonFoodRows.push(
			existing ?? {
				id: `default-nonfood-${i + 1}`,
				supplier: name,
				supplierGroup: 'nonfood',
				openingStock: 0,
				deliveries: emptyDayNumbers(),
				stockTransfer: 0,
				closingStock: 0,
				persisted: false
			}
		);
	}

	// Preserve any historical or custom suppliers stored in DB
	for (const [key, row] of byKey.entries()) {
		if (usedKeys.has(key)) continue;
		if (row.supplierGroup === 'food') {
			foodRows.push(row);
		} else {
			nonFoodRows.push(row);
		}
	}

	return [...foodRows, ...nonFoodRows];
}

export function shiftSundayISO(weekEndingIso: string, deltaWeeks: number): string {
	const snapped = snapToSundayISO(weekEndingIso);
	const [y, m, d] = snapped.split('-').map(Number);
	const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	dt.setUTCDate(dt.getUTCDate() + deltaWeeks * 7);
	const yyyy = dt.getUTCFullYear();
	const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
	const dd = String(dt.getUTCDate()).padStart(2, '0');
	return `${yyyy}-${mm}-${dd}`;
}

export function getDayDatesForWeekEnding(weekEndingIso: string): Record<DayKey, string> {
	const snapped = snapToSundayISO(weekEndingIso);
	const [y, m, d] = snapped.split('-').map(Number);
	const sun = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	const out = {} as Record<DayKey, string>;
	DAY_KEYS.forEach((day, idx) => {
		const dt = new Date(sun.getTime());
		dt.setUTCDate(sun.getUTCDate() - (6 - idx));
		const dd = String(dt.getUTCDate()).padStart(2, '0');
		const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
		out[day] = `${dd}/${mm}`;
	});
	return out;
}

export function getDailyOperationalHours(
	rotaRows: readonly SerializedRotaSummaryRow[]
): DayNumberMap {
	const total = emptyDayNumbers();
	const nonOp = emptyDayNumbers();
	for (const r of rotaRows) {
		const roleLower = r.roleLabel.toLowerCase();
		const isNonOp = roleLower.includes('clean') || roleLower.includes('train');
		for (const d of DAY_KEYS) {
			const hrs = parseNumeric(r.actualHrs[d]);
			total[d] = round2(total[d] + hrs);
			if (isNonOp) {
				nonOp[d] = round2(nonOp[d] + hrs);
			}
		}
	}
	const op = emptyDayNumbers();
	for (const d of DAY_KEYS) {
		op[d] = round2(Math.max(0, total[d] - nonOp[d]));
	}
	return op;
}

export function isValidWdbTab(value: string | null): value is WdbTabId {
	if (!value) return false;
	return WDB_TABS.some((t) => t.id === value);
}
