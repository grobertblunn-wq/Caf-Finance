import {
	DAY_KEYS,
	type ColdUnitType,
	type DayKey,
	type DayNumberMap,
	type DayStringMap,
	type TempStatus,
	type WdbCategorySales,
	type WdbDailyFigures,
	type WdbHourlySales
} from './types';

// ============================================================================
// Formatting & Precision Helpers
// ============================================================================

export function round2(value: number): number {
	return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toPence(pounds: number): number {
	return Math.round(pounds * 100);
}

export function fromPence(pence: number): number {
	return pence / 100;
}

export function toNumericString(value: number, decimals = 2): string {
	if (!Number.isFinite(value)) return (0).toFixed(decimals);
	return value.toFixed(decimals);
}

export function parseNumeric(value: string | number | null | undefined): number {
	if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
	if (!value) return 0;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

// ============================================================================
// Date Snapping Helpers (Monday for Fridge Weeks, Sunday for WDB Weeks)
// ============================================================================

function parseIsoDateUTC(iso: string): Date {
	const clean = iso.slice(0, 10);
	const [y, m, d] = clean.split('-').map(Number);
	return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatDateUTC(d: Date): string {
	const yyyy = d.getUTCFullYear();
	const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
	const dd = String(d.getUTCDate()).padStart(2, '0');
	return `${yyyy}-${mm}-${dd}`;
}

export function snapToMondayISO(input?: string | Date): string {
	const d =
		typeof input === 'string'
			? parseIsoDateUTC(input)
			: input instanceof Date
				? new Date(Date.UTC(input.getFullYear(), input.getMonth(), input.getDate()))
				: (() => {
						const now = new Date();
						return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
					})();
	const day = d.getUTCDay(); // 0=Sun..6=Sat
	const diff = day === 0 ? -6 : 1 - day;
	d.setUTCDate(d.getUTCDate() + diff);
	return formatDateUTC(d);
}

export function snapToSundayISO(input?: string | Date): string {
	const monday = parseIsoDateUTC(snapToMondayISO(input));
	monday.setUTCDate(monday.getUTCDate() + 6);
	return formatDateUTC(monday);
}

export function getWeekStartFromEndingISO(weekEndingSunday: string): string {
	const sun = parseIsoDateUTC(snapToSundayISO(weekEndingSunday));
	sun.setUTCDate(sun.getUTCDate() - 6);
	return formatDateUTC(sun);
}

export function getReadingDateForDay(weekCommencingMonday: string, dayKey: DayKey): string {
	const mon = parseIsoDateUTC(snapToMondayISO(weekCommencingMonday));
	const idx = DAY_KEYS.indexOf(dayKey);
	mon.setUTCDate(mon.getUTCDate() + (idx >= 0 ? idx : 0));
	return formatDateUTC(mon);
}

export function getTodayDayKey(date = new Date()): DayKey {
	const map: readonly DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	return map[date.getDay()];
}

// ============================================================================
// FSS CookSafe HACCP Temperature Evaluation (CCP-04)
// ============================================================================

export interface ColdUnitThreshold {
	type: ColdUnitType;
	targetMax: number;
	criticalLimit: number;
}

export interface DefaultColdUnitSpec {
	unitSlug: string;
	code: string;
	name: string;
	type: ColdUnitType;
	targetMin: number;
	targetMax: number;
	criticalLimit: number;
	sortOrder: number;
}

export const DEFAULT_COLD_UNITS: readonly DefaultColdUnitSpec[] = [
	{
		unitSlug: 'fridge-1',
		code: 'FRIDGE 1',
		name: 'Main Kitchen Prep',
		type: 'fridge',
		targetMin: 0,
		targetMax: 5,
		criticalLimit: 8,
		sortOrder: 1
	},
	{
		unitSlug: 'fridge-2',
		code: 'FRIDGE 2',
		name: 'Milk & Barista Under-Counter',
		type: 'fridge',
		targetMin: 0,
		targetMax: 5,
		criticalLimit: 8,
		sortOrder: 2
	},
	{
		unitSlug: 'fridge-3',
		code: 'FRIDGE 3',
		name: 'Front Cake & Deli Display',
		type: 'fridge',
		targetMin: 0,
		targetMax: 5,
		criticalLimit: 8,
		sortOrder: 3
	},
	{
		unitSlug: 'fridge-4',
		code: 'FRIDGE 4',
		name: 'Back Store Upright',
		type: 'fridge',
		targetMin: 0,
		targetMax: 5,
		criticalLimit: 8,
		sortOrder: 4
	},
	{
		unitSlug: 'fridge-5',
		code: 'FRIDGE 5',
		name: 'Salad / Sandwich Prep',
		type: 'fridge',
		targetMin: 0,
		targetMax: 5,
		criticalLimit: 8,
		sortOrder: 5
	},
	{
		unitSlug: 'drinks-1',
		code: 'DRINKS 1',
		name: 'Front Cold Drinks Cabinet',
		type: 'drinks',
		targetMin: 0,
		targetMax: 8,
		criticalLimit: 10,
		sortOrder: 6
	},
	{
		unitSlug: 'drinks-2',
		code: 'DRINKS 2',
		name: 'Back Soft Drinks Chiller',
		type: 'drinks',
		targetMin: 0,
		targetMax: 8,
		criticalLimit: 10,
		sortOrder: 7
	},
	{
		unitSlug: 'freezer-1',
		code: 'FREEZER 1',
		name: 'Main Upright Freezer',
		type: 'freezer',
		targetMin: -25,
		targetMax: -18,
		criticalLimit: -15,
		sortOrder: 8
	},
	{
		unitSlug: 'freezer-2',
		code: 'FREEZER 2',
		name: 'Bakery & Pastry Freezer',
		type: 'freezer',
		targetMin: -25,
		targetMax: -18,
		criticalLimit: -15,
		sortOrder: 9
	},
	{
		unitSlug: 'freezer-3',
		code: 'FREEZER 3',
		name: 'Ice Cream / Under-Counter',
		type: 'freezer',
		targetMin: -25,
		targetMax: -18,
		criticalLimit: -15,
		sortOrder: 10
	}
];

export const FOURTEEN_ALLERGENS: readonly string[] = [
	'Celery',
	'Cereals containing Gluten',
	'Crustaceans',
	'Eggs',
	'Fish',
	'Lupin',
	'Milk',
	'Molluscs',
	'Mustard',
	'Tree Nuts',
	'Peanuts',
	'Sesame Seeds',
	'Soya',
	'Sulphur Dioxide (>10mg/kg)'
];

export const CRITICAL_TEMPS = [
	{
		label: 'Food Fridges (Target)',
		value: '0°C – 5°C',
		detail: '8°C Scotland legal max — take action above 5°C',
		tone: 'info'
	},
	{
		label: 'Drinks Fridges',
		value: '0°C – 8°C',
		detail: 'Sealed beverages only (milk follows ≤5°C food rule)',
		tone: 'info'
	},
	{
		label: 'Freezers',
		value: '≤ -18°C',
		detail: 'Investigate & log action if warmer than -15°C',
		tone: 'info'
	},
	{
		label: 'Cooking (Scotland)',
		value: '≥ 75°C',
		detail: 'Hold core temp ≥75°C for 30s (or 82°C reheating)',
		tone: 'pass'
	},
	{
		label: 'Hot Holding',
		value: '≥ 63°C',
		detail: 'Never hold hot food below 63°C (danger zone 8–63°C)',
		tone: 'warn'
	},
	{
		label: 'Danger Zone',
		value: '8°C – 63°C',
		detail: 'Bacteria multiply rapidly — minimise time in this band',
		tone: 'danger'
	}
] as const;

export function evaluateTempStatus(unit: ColdUnitThreshold, tempC: number): TempStatus {
	if (unit.type === 'freezer') {
		if (tempC <= unit.targetMax) return 'pass';
		if (tempC <= unit.criticalLimit) return 'caution';
		return 'critical';
	}
	if (tempC < -2) return 'caution';
	if (tempC <= unit.targetMax) return 'pass';
	if (tempC <= unit.criticalLimit) return 'caution';
	return 'critical';
}

// ============================================================================
// WDB & Staff Rota Pure Calculations
// ============================================================================

export function emptyDayNumbers(): DayNumberMap {
	return { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
}

export function emptyDayStrings(): DayStringMap {
	return { Mon: '', Tue: '', Wed: '', Thu: '', Fri: '', Sat: '', Sun: '' };
}

export function emptyWdbDailyFigures(): WdbDailyFigures {
	return {
		salesVat: emptyDayNumbers(),
		salesNonVat: emptyDayNumbers(),
		voucherSales: emptyDayNumbers(),
		cardTakings: emptyDayNumbers(),
		discountsTill: emptyDayNumbers(),
		vouchersRedeemed: emptyDayNumbers(),
		actualCashBanked: emptyDayNumbers(),
		forecastSales: emptyDayNumbers(),
		complimentaryDrinks: emptyDayNumbers(),
		noSalesCount: emptyDayNumbers(),
		disc10Count: emptyDayNumbers(),
		disc10Value: emptyDayNumbers(),
		disc20Count: emptyDayNumbers(),
		disc20Value: emptyDayNumbers(),
		disc25Count: emptyDayNumbers(),
		disc25Value: emptyDayNumbers(),
		staffDrinksCount: emptyDayNumbers()
	};
}

export const DEFAULT_WDB_HOUR_SLOTS: readonly string[] = [
	'Before 08:00',
	'08:00-09:00',
	'09:00-10:00',
	'10:00-11:00',
	'11:00-12:00',
	'12:00-13:00',
	'13:00-14:00',
	'14:00-15:00',
	'15:00-16:00',
	'16:00-17:00',
	'17:00-18:00',
	'18:00-19:00',
	'19:00-20:00'
];

export const DEFAULT_WDB_CATEGORIES: readonly string[] = [
	'Coffee',
	'Tea & Hot Choc',
	'Iced & Cold Drinks',
	'Soft Drinks',
	'Breakfast',
	'Sandwiches & Toasties',
	'Soup & Specials',
	'Cakes & Bakes',
	'Pastries',
	'Scones',
	'Retail & Beans',
	'Extras & Syrups',
	'Milk Alternatives',
	'Takeaway Packaging',
	'Vouchers Sold',
	'Other Food',
	'Other Drinks'
];

export function sumDayNumbers(map: Partial<DayNumberMap> | null | undefined): number {
	if (!map) return 0;
	let total = 0;
	for (const d of DAY_KEYS) {
		total += parseNumeric(map[d]);
	}
	return round2(total);
}

export type ShiftTone = 'open' | 'mid' | 'close' | 'holiday' | 'sick' | 'off' | 'empty';

export function getShiftTone(shiftStr: string): ShiftTone {
	const clean = shiftStr.trim().toUpperCase();
	if (!clean) return 'empty';
	if (clean === 'X' || clean === 'OFF') return 'off';
	if (clean === 'H' || clean === 'HOL' || clean.startsWith('HOL')) return 'holiday';
	if (clean === 'S' || clean === 'SICK') return 'sick';

	const match = clean.match(/^(\d{1,2})(?::(\d{2}))?/);
	if (!match) return 'mid';
	const hour = Number(match[1]);
	if (hour < 9) return 'open';
	if (hour < 11) return 'mid';
	return 'close';
}

export function parseShiftHours(shiftStr: string): number | null {
	const raw = shiftStr.trim();
	if (!raw) return null;
	const upper = raw.toUpperCase();
	if (['X', 'OFF', 'H', 'HOL', 'HOLIDAY', 'S', 'SICK'].includes(upper)) {
		return null;
	}
	const match = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?/i);
	if (!match) return null;

	const startH = Number(match[1]);
	const startM = Number(match[2] ?? '0');
	let endH = Number(match[3]);
	const endM = Number(match[4] ?? '0');

	if (startH > 23 || endH > 24 || startM > 59 || endM > 59) return null;

	// Support cafe shorthand like "9-3" -> 09:00 to 15:00
	if (endH < startH && endH <= 11) {
		endH += 12;
	}
	const startTotal = startH + startM / 60;
	const endTotal = endH + endM / 60;
	if (endTotal <= startTotal) return null;
	return round2(endTotal - startTotal);
}

export interface WdbCalcPettyCashInput {
	dayKey: DayKey;
	foodStock: string;
	cost: number;
}

export interface WdbCalcGoodsInput {
	supplierGroup: 'food' | 'nonfood';
	openingStock: number;
	totalAmount: number;
	stockTransfer: number;
	closingStock: number;
}

export interface WdbCalcWastageInput {
	salesValue: number;
	opsCost: number;
}

export interface WdbCalcRefundInput {
	value: number;
}

export interface WdbCalcRotaInput {
	roleLabel: string;
	forecastHrs: DayNumberMap;
	actualHrs: DayNumberMap;
}

export interface WdbComputedTotals {
	daily: {
		grossSales: DayNumberMap;
		salesLessDiscounts: DayNumberMap;
		vatAmount: DayNumberMap;
		netSales: DayNumberMap;
		pettyCash: DayNumberMap;
		cashToBank: DayNumberMap;
		cashVariance: DayNumberMap;
		categoryCheck: DayNumberMap;
		hourlyCheck: DayNumberMap;
	};
	forecastSales: number;
	grossSales: number;
	salesLessDiscounts: number;
	vatAmount: number;
	netSales: number;
	cardTakings: number;
	pettyCash: number;
	pettyCashFood: number;
	pettyCashNonFood: number;
	expensesMissingClassification: number;
	cashToBank: number;
	actualCashBanked: number;
	cashVariance: number;
	foodPurchases: number;
	foodUsage: number;
	nonFoodPurchases: number;
	nonFoodUsage: number;
	foodGpAmount: number;
	foodGpPct: number;
	nonFoodUsagePct: number;
	totalPurchasesPct: number;
	wastageSalesVal: number;
	wastageOpsCost: number;
	refundCount: number;
	refundValue: number;
	rotaForecastHrs: number;
	rotaActualHrs: number;
	rotaCleaningHrs: number;
	rotaTrainingHrs: number;
	rotaOperationalHrs: number;
	salesPerManHr: number;
}

export function computeWdbTotals(input: {
	dailyFigures: WdbDailyFigures;
	categorySales?: WdbCategorySales | null;
	hourlySales?: WdbHourlySales | null;
	pettyCashItems: readonly WdbCalcPettyCashInput[];
	goodsItems: readonly WdbCalcGoodsInput[];
	wastageItems: readonly WdbCalcWastageInput[];
	refundItems: readonly WdbCalcRefundInput[];
	rotaItems: readonly WdbCalcRotaInput[];
}): WdbComputedTotals {
	const df = input.dailyFigures;
	const dailyGross = emptyDayNumbers();
	const dailySalesLessDisc = emptyDayNumbers();
	const dailyVat = emptyDayNumbers();
	const dailyNet = emptyDayNumbers();
	const dailyPetty = emptyDayNumbers();
	const dailyCashToBank = emptyDayNumbers();
	const dailyCashVar = emptyDayNumbers();
	const dailyCatCheck = emptyDayNumbers();
	const dailyHrCheck = emptyDayNumbers();

	let pettyCashFood = 0;
	let pettyCashNonFood = 0;
	let expensesMissingClassification = 0;

	for (const item of input.pettyCashItems) {
		const c = parseNumeric(item.cost);
		dailyPetty[item.dayKey] = round2(dailyPetty[item.dayKey] + c);
		const fs = item.foodStock.trim().toLowerCase();
		if (fs === 'yes') {
			pettyCashFood = round2(pettyCashFood + c);
		} else if (fs === 'no') {
			pettyCashNonFood = round2(pettyCashNonFood + c);
		} else if (c > 0) {
			expensesMissingClassification++;
		}
	}

	for (const d of DAY_KEYS) {
		const sVat = parseNumeric(df.salesVat[d]);
		const sNonVat = parseNumeric(df.salesNonVat[d]);
		const vSold = parseNumeric(df.voucherSales[d]);
		const card = parseNumeric(df.cardTakings[d]);
		const disc = parseNumeric(df.discountsTill[d]);
		const vRed = parseNumeric(df.vouchersRedeemed[d]);
		const actualCash = parseNumeric(df.actualCashBanked[d]);

		// UK 20% VAT fraction = 20 / 120 = 1 / 6
		const vat = round2(sVat / 6);
		const gross = round2(sVat + sNonVat + vSold);
		const salesLessDisc = round2(gross - disc);
		// Multi-purpose vouchers excluded from Net Sales until redeemed
		const net = round2(sVat - vat + sNonVat);
		const cashToBank = round2(gross - card - dailyPetty[d] - vRed);
		const cashVar = round2(actualCash - cashToBank);

		dailyVat[d] = vat;
		dailyGross[d] = gross;
		dailySalesLessDisc[d] = salesLessDisc;
		dailyNet[d] = net;
		dailyCashToBank[d] = cashToBank;
		dailyCashVar[d] = cashVar;

		if (input.categorySales) {
			let catSum = 0;
			for (const row of Object.values(input.categorySales)) {
				catSum += parseNumeric(row[d]);
			}
			dailyCatCheck[d] = round2(catSum - gross);
		}
		if (input.hourlySales) {
			let hrSum = 0;
			for (const row of Object.values(input.hourlySales)) {
				hrSum += parseNumeric(row[d]);
			}
			dailyHrCheck[d] = round2(hrSum - gross);
		}
	}

	const forecastSales = sumDayNumbers(df.forecastSales);
	const grossSales = sumDayNumbers(dailyGross);
	const salesLessDiscounts = sumDayNumbers(dailySalesLessDisc);
	const vatAmount = sumDayNumbers(dailyVat);
	const netSales = sumDayNumbers(dailyNet);
	const cardTakings = sumDayNumbers(df.cardTakings);
	const pettyCash = sumDayNumbers(dailyPetty);
	const cashToBank = sumDayNumbers(dailyCashToBank);
	const actualCashBanked = sumDayNumbers(df.actualCashBanked);
	const cashVariance = round2(actualCashBanked - cashToBank);

	let foodSupplierDel = 0;
	let foodOpening = 0;
	let foodTransfers = 0;
	let foodClosing = 0;

	let nonFoodSupplierDel = 0;
	let nonFoodOpening = 0;
	let nonFoodTransfers = 0;
	let nonFoodClosing = 0;

	for (const g of input.goodsItems) {
		if (g.supplierGroup === 'food') {
			foodSupplierDel += parseNumeric(g.totalAmount);
			foodOpening += parseNumeric(g.openingStock);
			foodTransfers += parseNumeric(g.stockTransfer);
			foodClosing += parseNumeric(g.closingStock);
		} else {
			nonFoodSupplierDel += parseNumeric(g.totalAmount);
			nonFoodOpening += parseNumeric(g.openingStock);
			nonFoodTransfers += parseNumeric(g.stockTransfer);
			nonFoodClosing += parseNumeric(g.closingStock);
		}
	}

	const foodPurchases = round2(foodSupplierDel + pettyCashFood);
	const foodUsage = round2(foodOpening + foodPurchases + foodTransfers - foodClosing);
	const nonFoodPurchases = round2(nonFoodSupplierDel + pettyCashNonFood);
	const nonFoodUsage = round2(
		nonFoodOpening + nonFoodPurchases + nonFoodTransfers - nonFoodClosing
	);

	const foodGpAmount = round2(netSales - foodUsage);
	const foodGpPct = netSales > 0 ? round2((foodGpAmount / netSales) * 100) : 0;
	const nonFoodUsagePct = netSales > 0 ? round2((nonFoodUsage / netSales) * 100) : 0;
	const totalPurchasesPct =
		netSales > 0 ? round2(((foodPurchases + nonFoodPurchases) / netSales) * 100) : 0;

	const wastageSalesVal = round2(
		input.wastageItems.reduce((s, w) => s + parseNumeric(w.salesValue), 0)
	);
	const wastageOpsCost = round2(
		input.wastageItems.reduce((s, w) => s + parseNumeric(w.opsCost), 0)
	);
	const refundCount = input.refundItems.length;
	const refundValue = round2(input.refundItems.reduce((s, r) => s + parseNumeric(r.value), 0));

	let rotaForecastHrs = 0;
	let rotaActualHrs = 0;
	let rotaCleaningHrs = 0;
	let rotaTrainingHrs = 0;

	for (const r of input.rotaItems) {
		const fc = sumDayNumbers(r.forecastHrs);
		const ac = sumDayNumbers(r.actualHrs);
		rotaForecastHrs += fc;
		rotaActualHrs += ac;
		const roleLower = r.roleLabel.toLowerCase();
		if (roleLower.includes('clean')) rotaCleaningHrs += ac;
		if (roleLower.includes('train')) rotaTrainingHrs += ac;
	}

	rotaForecastHrs = round2(rotaForecastHrs);
	rotaActualHrs = round2(rotaActualHrs);
	rotaCleaningHrs = round2(rotaCleaningHrs);
	rotaTrainingHrs = round2(rotaTrainingHrs);
	const rotaOperationalHrs = round2(Math.max(0, rotaActualHrs - rotaCleaningHrs - rotaTrainingHrs));
	const salesPerManHr = rotaOperationalHrs > 0 ? round2(grossSales / rotaOperationalHrs) : 0;

	return {
		daily: {
			grossSales: dailyGross,
			salesLessDiscounts: dailySalesLessDisc,
			vatAmount: dailyVat,
			netSales: dailyNet,
			pettyCash: dailyPetty,
			cashToBank: dailyCashToBank,
			cashVariance: dailyCashVar,
			categoryCheck: dailyCatCheck,
			hourlyCheck: dailyHrCheck
		},
		forecastSales,
		grossSales,
		salesLessDiscounts,
		vatAmount,
		netSales,
		cardTakings,
		pettyCash,
		pettyCashFood,
		pettyCashNonFood,
		expensesMissingClassification,
		cashToBank,
		actualCashBanked,
		cashVariance,
		foodPurchases,
		foodUsage,
		nonFoodPurchases,
		nonFoodUsage,
		foodGpAmount,
		foodGpPct,
		nonFoodUsagePct,
		totalPurchasesPct,
		wastageSalesVal,
		wastageOpsCost,
		refundCount,
		refundValue,
		rotaForecastHrs,
		rotaActualHrs,
		rotaCleaningHrs,
		rotaTrainingHrs,
		rotaOperationalHrs,
		salesPerManHr
	};
}

// ============================================================================
// Finance: Menu Margin, Debt Payoff & Double-Entry Integer-Pence Checks
// ============================================================================

export interface MenuMarginResult {
	netPrice: number;
	gpAmount: number;
	gpPct: number;
	suggestedPriceIncVat: number;
}

export function computeMenuMargins(
	priceIncVat: number,
	estIngredientCost: number,
	includeVat = true,
	targetGpPct = 75
): MenuMarginResult {
	const netPrice = includeVat ? round2(priceIncVat / 1.2) : round2(priceIncVat);
	const gpAmount = round2(netPrice - estIngredientCost);
	const gpPct = netPrice > 0 ? round2((gpAmount / netPrice) * 100) : 0;
	const divisor = 1 - targetGpPct / 100;
	const suggestedPriceIncVat =
		divisor > 0 ? round2((estIngredientCost / divisor) * (includeVat ? 1.2 : 1)) : 0;
	return { netPrice, gpAmount, gpPct, suggestedPriceIncVat };
}

export interface DebtSimItem {
	id: string;
	creditor: string;
	balance: number;
	monthlyPayment: number;
	apr: number;
	priority: string;
	includeInForecast: boolean;
}

export interface DebtPayoffMonthPoint {
	month: number;
	totalBalance: number;
	totalInterestPaid: number;
	totalPrincipalPaid: number;
}

export interface DebtPayoffResult {
	monthsToPayoff: number | null;
	totalInterest: number;
	negativeAmortizationCreditors: string[];
	trajectory: DebtPayoffMonthPoint[];
}

const PRIORITY_ORDER: Record<string, number> = {
	critical: 1,
	high: 2,
	medium: 3,
	low: 4
};

export function simulateDebtPayoff(
	debts: readonly DebtSimItem[],
	extraMonthlyBudget = 0,
	strategy: 'avalanche' | 'snowball' | 'priority' = 'avalanche',
	maxMonths = 60
): DebtPayoffResult {
	const active = debts
		.filter((d) => d.includeInForecast && d.balance > 0)
		.map((d) => ({
			...d,
			remaining: round2(d.balance)
		}));

	const negativeAmortizationCreditors: string[] = [];
	for (const d of active) {
		const monthlyRate = d.apr / 100 / 12;
		const monthlyInterest = d.remaining * monthlyRate;
		if (d.monthlyPayment > 0 && d.monthlyPayment <= monthlyInterest) {
			negativeAmortizationCreditors.push(d.creditor);
		}
	}

	const trajectory: DebtPayoffMonthPoint[] = [
		{
			month: 0,
			totalBalance: round2(active.reduce((s, d) => s + d.remaining, 0)),
			totalInterestPaid: 0,
			totalPrincipalPaid: 0
		}
	];

	let cumulativeInterest = 0;
	let cumulativePrincipal = 0;
	let monthsToPayoff: number | null = active.length === 0 ? 0 : null;

	for (let m = 1; m <= maxMonths; m++) {
		let totalRemaining = active.reduce((s, d) => s + d.remaining, 0);
		if (totalRemaining <= 0.005) {
			if (monthsToPayoff === null) monthsToPayoff = m - 1;
			break;
		}

		// 1. Accrue monthly interest & apply minimum payments (collecting rollover from paid-off debts)
		let rollover = Math.max(0, extraMonthlyBudget);
		for (const d of active) {
			if (d.remaining <= 0) {
				rollover += d.monthlyPayment;
				continue;
			}
			const interest = round2(d.remaining * (d.apr / 100 / 12));
			cumulativeInterest = round2(cumulativeInterest + interest);
			d.remaining = round2(d.remaining + interest);

			const minPay = Math.min(d.remaining, Math.max(0, d.monthlyPayment));
			d.remaining = round2(d.remaining - minPay);
			const principalPart = Math.max(0, minPay - interest);
			cumulativePrincipal = round2(cumulativePrincipal + principalPart);

			if (d.remaining <= 0.005) {
				rollover += Math.max(0, d.monthlyPayment - minPay);
				d.remaining = 0;
			}
		}

		// 2. Allocate rollover + extra budget according to strategy
		if (rollover > 0) {
			const targets = active
				.filter((d) => d.remaining > 0)
				.sort((a, b) => {
					if (strategy === 'avalanche') return b.apr - a.apr;
					if (strategy === 'snowball') return a.remaining - b.remaining;
					const pa = PRIORITY_ORDER[a.priority.toLowerCase()] ?? 99;
					const pb = PRIORITY_ORDER[b.priority.toLowerCase()] ?? 99;
					return pa - pb || b.apr - a.apr;
				});

			for (const t of targets) {
				if (rollover <= 0) break;
				const extra = Math.min(t.remaining, rollover);
				t.remaining = round2(t.remaining - extra);
				cumulativePrincipal = round2(cumulativePrincipal + extra);
				rollover = round2(rollover - extra);
			}
		}

		totalRemaining = round2(active.reduce((s, d) => s + d.remaining, 0));
		trajectory.push({
			month: m,
			totalBalance: totalRemaining,
			totalInterestPaid: cumulativeInterest,
			totalPrincipalPaid: cumulativePrincipal
		});

		if (totalRemaining <= 0.005 && monthsToPayoff === null) {
			monthsToPayoff = m;
			break;
		}
	}

	return {
		monthsToPayoff,
		totalInterest: cumulativeInterest,
		negativeAmortizationCreditors,
		trajectory
	};
}

export interface JournalLineBalanceInput {
	accountCode: string;
	debitPence: number;
	creditPence: number;
}

export interface JournalBalanceValidation {
	valid: boolean;
	totalDebitPence: number;
	totalCreditPence: number;
	error?: string;
}

export function validateBalancedJournalLines(
	lines: readonly JournalLineBalanceInput[]
): JournalBalanceValidation {
	if (lines.length < 2) {
		return {
			valid: false,
			totalDebitPence: 0,
			totalCreditPence: 0,
			error: 'A journal entry must contain at least 2 lines.'
		};
	}

	let totalDebitPence = 0;
	let totalCreditPence = 0;

	for (const line of lines) {
		if (!line.accountCode || !line.accountCode.trim()) {
			return {
				valid: false,
				totalDebitPence,
				totalCreditPence,
				error: 'Every journal line must specify a valid account code.'
			};
		}
		if (!Number.isInteger(line.debitPence) || !Number.isInteger(line.creditPence)) {
			return {
				valid: false,
				totalDebitPence,
				totalCreditPence,
				error: 'Journal line amounts must be exact integer pence.'
			};
		}
		if (line.debitPence < 0 || line.creditPence < 0) {
			return {
				valid: false,
				totalDebitPence,
				totalCreditPence,
				error: 'Journal line debit and credit amounts cannot be negative.'
			};
		}
		if (line.debitPence > 0 && line.creditPence > 0) {
			return {
				valid: false,
				totalDebitPence,
				totalCreditPence,
				error: 'A single journal line cannot carry both a debit and a credit.'
			};
		}
		totalDebitPence += line.debitPence;
		totalCreditPence += line.creditPence;
	}

	if (totalDebitPence === 0) {
		return {
			valid: false,
			totalDebitPence,
			totalCreditPence,
			error: 'Journal entry total must be greater than £0.00.'
		};
	}

	if (totalDebitPence !== totalCreditPence) {
		return {
			valid: false,
			totalDebitPence,
			totalCreditPence,
			error: `Unbalanced journal entry: DR £${fromPence(totalDebitPence).toFixed(2)} !== CR £${fromPence(totalCreditPence).toFixed(2)}.`
		};
	}

	return {
		valid: true,
		totalDebitPence,
		totalCreditPence
	};
}
