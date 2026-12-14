import { describe, expect, it } from 'vitest';
import {
	computeMenuMargins,
	computeWdbTotals,
	emptyDayNumbers,
	emptyWdbDailyFigures,
	evaluateTempStatus,
	fromPence,
	getReadingDateForDay,
	getShiftTone,
	getWeekStartFromEndingISO,
	parseShiftHours,
	round2,
	simulateDebtPayoff,
	snapToMondayISO,
	snapToSundayISO,
	toPence,
	validateBalancedJournalLines,
	type DebtSimItem
} from '$lib/domain/calculations';

describe('date snapping helpers', () => {
	it('snaps any day of the week to its ISO Monday', () => {
		// 2026-04-06 is Monday, 2026-04-12 is Sunday
		expect(snapToMondayISO('2026-04-06')).toBe('2026-04-06');
		expect(snapToMondayISO('2026-04-08')).toBe('2026-04-06'); // Wed
		expect(snapToMondayISO('2026-04-11')).toBe('2026-04-06'); // Sat
		expect(snapToMondayISO('2026-04-12')).toBe('2026-04-06'); // Sun -> previous Monday
		expect(snapToMondayISO('2026-04-13')).toBe('2026-04-13'); // Next Mon
	});

	it('snaps any day of the week to its ISO Sunday and derives week start', () => {
		expect(snapToSundayISO('2026-04-06')).toBe('2026-04-12');
		expect(snapToSundayISO('2026-04-09')).toBe('2026-04-12');
		expect(snapToSundayISO('2026-04-12')).toBe('2026-04-12');
		expect(getWeekStartFromEndingISO('2026-04-12')).toBe('2026-04-06');
	});

	it('computes reading dates for each day key from week commencing Monday', () => {
		expect(getReadingDateForDay('2026-04-08', 'Mon')).toBe('2026-04-06');
		expect(getReadingDateForDay('2026-04-06', 'Wed')).toBe('2026-04-08');
		expect(getReadingDateForDay('2026-04-06', 'Sun')).toBe('2026-04-12');
	});
});

describe('evaluateTempStatus (FSS CookSafe CCP-04)', () => {
	const foodFridge = { type: 'fridge' as const, targetMax: 5, criticalLimit: 8 };
	const drinksFridge = { type: 'drinks' as const, targetMax: 8, criticalLimit: 10 };
	const freezer = { type: 'freezer' as const, targetMax: -18, criticalLimit: -15 };

	it('evaluates food fridges (0-5°C pass, >5-8°C or <-2°C caution, >8°C critical)', () => {
		expect(evaluateTempStatus(foodFridge, -2.1)).toBe('caution');
		expect(evaluateTempStatus(foodFridge, -2.0)).toBe('pass');
		expect(evaluateTempStatus(foodFridge, 0.0)).toBe('pass');
		expect(evaluateTempStatus(foodFridge, 3.4)).toBe('pass');
		expect(evaluateTempStatus(foodFridge, 5.0)).toBe('pass');
		expect(evaluateTempStatus(foodFridge, 5.1)).toBe('caution');
		expect(evaluateTempStatus(foodFridge, 8.0)).toBe('caution');
		expect(evaluateTempStatus(foodFridge, 8.1)).toBe('critical');
		expect(evaluateTempStatus(foodFridge, 10.0)).toBe('critical');
	});

	it('evaluates drinks fridges (0-8°C pass, >8-10°C caution, >10°C critical)', () => {
		expect(evaluateTempStatus(drinksFridge, 4.0)).toBe('pass');
		expect(evaluateTempStatus(drinksFridge, 8.0)).toBe('pass');
		expect(evaluateTempStatus(drinksFridge, 8.5)).toBe('caution');
		expect(evaluateTempStatus(drinksFridge, 10.0)).toBe('caution');
		expect(evaluateTempStatus(drinksFridge, 10.5)).toBe('critical');
	});

	it('evaluates freezers (≤-18°C pass, >-18 to -15°C caution, >-15°C critical)', () => {
		expect(evaluateTempStatus(freezer, -22.0)).toBe('pass');
		expect(evaluateTempStatus(freezer, -18.0)).toBe('pass');
		expect(evaluateTempStatus(freezer, -17.9)).toBe('caution');
		expect(evaluateTempStatus(freezer, -15.0)).toBe('caution');
		expect(evaluateTempStatus(freezer, -14.9)).toBe('critical');
		expect(evaluateTempStatus(freezer, -5.0)).toBe('critical');
	});
});

describe('computeWdbTotals', () => {
	it('computes UK 20% VAT, Net Sales excl. vouchers, Cash Variance, True Food GP%, Category & Hourly checks, and Rota SPMH', () => {
		const dailyFigures = emptyWdbDailyFigures();
		// Monday: £1,200 VAT sales (VAT = £200, Net = £1,000) + £100 non-VAT + £50 voucher sales -> Gross = £1,350, Net = £1,100
		dailyFigures.salesVat.Mon = 1200;
		dailyFigures.salesNonVat.Mon = 100;
		dailyFigures.voucherSales.Mon = 50;
		dailyFigures.discountsTill.Mon = 25;
		dailyFigures.cardTakings.Mon = 950;
		dailyFigures.vouchersRedeemed.Mon = 20;
		dailyFigures.actualCashBanked.Mon = 335; // Cash to bank = 1350 - 950 - 40 (petty) - 20 = 340 -> variance = -5
		dailyFigures.forecastSales.Mon = 1400;

		const categorySales = {
			Coffee: { ...emptyDayNumbers(), Mon: 900 },
			Breakfast: { ...emptyDayNumbers(), Mon: 450 } // sum = 1350 -> check = 0
		};
		const hourlySales = {
			'09:00-10:00': { ...emptyDayNumbers(), Mon: 600 },
			'12:00-13:00': { ...emptyDayNumbers(), Mon: 740 } // sum = 1340 -> check = -10
		};

		const totals = computeWdbTotals({
			dailyFigures,
			categorySales,
			hourlySales,
			pettyCashItems: [
				{ dayKey: 'Mon', foodStock: 'Yes', cost: 25 },
				{ dayKey: 'Mon', foodStock: 'No', cost: 10 },
				{ dayKey: 'Mon', foodStock: '', cost: 5 } // missing classification
			],
			goodsItems: [
				{
					supplierGroup: 'food',
					openingStock: 500,
					totalAmount: 300,
					stockTransfer: -25,
					closingStock: 470
				},
				{
					supplierGroup: 'nonfood',
					openingStock: 100,
					totalAmount: 45,
					stockTransfer: 0,
					closingStock: 95
				}
			],
			wastageItems: [{ salesValue: 18.5, opsCost: 4.75 }],
			refundItems: [{ value: 6.4 }, { value: 3.6 }],
			rotaItems: [
				{
					roleLabel: 'Barista',
					forecastHrs: { ...emptyDayNumbers(), Mon: 20 },
					actualHrs: { ...emptyDayNumbers(), Mon: 22 }
				},
				{
					roleLabel: 'Cleaning',
					forecastHrs: { ...emptyDayNumbers(), Mon: 2 },
					actualHrs: { ...emptyDayNumbers(), Mon: 2 }
				},
				{
					roleLabel: 'Training',
					forecastHrs: { ...emptyDayNumbers(), Mon: 3 },
					actualHrs: { ...emptyDayNumbers(), Mon: 3 }
				}
			]
		});

		expect(totals.vatAmount).toBe(200);
		expect(totals.grossSales).toBe(1350);
		expect(totals.salesLessDiscounts).toBe(1325);
		expect(totals.netSales).toBe(1100); // voucherSales (£50) excluded from Net Sales
		expect(totals.pettyCash).toBe(40);
		expect(totals.pettyCashFood).toBe(25);
		expect(totals.pettyCashNonFood).toBe(10);
		expect(totals.expensesMissingClassification).toBe(1);

		expect(totals.cashToBank).toBe(340);
		expect(totals.actualCashBanked).toBe(335);
		expect(totals.cashVariance).toBe(-5);
		expect(totals.daily.categoryCheck.Mon).toBe(0);
		expect(totals.daily.hourlyCheck.Mon).toBe(-10);

		// Food purchases = 300 + 25 = 325; Food usage = 500 + 325 - 25 - 470 = 330
		expect(totals.foodPurchases).toBe(325);
		expect(totals.foodUsage).toBe(330);
		// True Food GP = (1100 - 330) / 1100 = 770 / 1100 = 70%
		expect(totals.foodGpAmount).toBe(770);
		expect(totals.foodGpPct).toBe(70);

		// Non-food purchases = 45 + 10 = 55; Non-food usage = 100 + 55 - 95 = 60
		expect(totals.nonFoodPurchases).toBe(55);
		expect(totals.nonFoodUsage).toBe(60);
		expect(totals.nonFoodUsagePct).toBe(round2((60 / 1100) * 100));

		expect(totals.wastageSalesVal).toBe(18.5);
		expect(totals.wastageOpsCost).toBe(4.75);
		expect(totals.refundCount).toBe(2);
		expect(totals.refundValue).toBe(10);

		// Operational hours = 27 - 2 (clean) - 3 (train) = 22
		expect(totals.rotaForecastHrs).toBe(25);
		expect(totals.rotaActualHrs).toBe(27);
		expect(totals.rotaCleaningHrs).toBe(2);
		expect(totals.rotaTrainingHrs).toBe(3);
		expect(totals.rotaOperationalHrs).toBe(22);
		expect(totals.salesPerManHr).toBe(round2(1350 / 22));
	});
});

describe('shift parsing & tone classification', () => {
	it('parses standard, en-dash, and cafe shorthand shift hours', () => {
		expect(parseShiftHours('07:30-15:30')).toBe(8);
		expect(parseShiftHours('8:00 – 14:30')).toBe(6.5);
		expect(parseShiftHours('9-3')).toBe(6); // shorthand 09:00-15:00
		expect(parseShiftHours('10 to 4:30')).toBe(6.5);
		expect(parseShiftHours('OFF')).toBeNull();
		expect(parseShiftHours('H')).toBeNull();
		expect(parseShiftHours('SICK')).toBeNull();
		expect(parseShiftHours('')).toBeNull();
		expect(parseShiftHours('25:00-26:00')).toBeNull();
	});

	it('classifies shift tones accurately', () => {
		expect(getShiftTone('')).toBe('empty');
		expect(getShiftTone('X')).toBe('off');
		expect(getShiftTone('OFF')).toBe('off');
		expect(getShiftTone('HOL')).toBe('holiday');
		expect(getShiftTone('H')).toBe('holiday');
		expect(getShiftTone('SICK')).toBe('sick');
		expect(getShiftTone('07:30-15:00')).toBe('open');
		expect(getShiftTone('09:30-16:00')).toBe('mid');
		expect(getShiftTone('11:00-18:00')).toBe('close');
	});
});

describe('computeMenuMargins', () => {
	it('computes net price ex-VAT, GP £, GP %, and suggested price for 75% GP target', () => {
		// £3.60 inc VAT -> £3.00 net; cost £0.60 -> GP £2.40 (80%)
		const coffee = computeMenuMargins(3.6, 0.6, true, 75);
		expect(coffee.netPrice).toBe(3);
		expect(coffee.gpAmount).toBe(2.4);
		expect(coffee.gpPct).toBe(80);
		// Cost £0.60 / 0.25 * 1.2 = £2.88
		expect(coffee.suggestedPriceIncVat).toBe(2.88);
	});

	it('supports zero-rated / VAT-excluded mode', () => {
		const retail = computeMenuMargins(10, 4, false, 70);
		expect(retail.netPrice).toBe(10);
		expect(retail.gpAmount).toBe(6);
		expect(retail.gpPct).toBe(60);
		expect(retail.suggestedPriceIncVat).toBe(round2(4 / 0.3));
	});
});

describe('simulateDebtPayoff', () => {
	const sampleDebts: DebtSimItem[] = [
		{
			id: 'd1',
			creditor: 'High APR Loan',
			balance: 2000,
			monthlyPayment: 150,
			apr: 24,
			priority: 'medium',
			includeInForecast: true
		},
		{
			id: 'd2',
			creditor: 'Small Zero-APR Arrears',
			balance: 600,
			monthlyPayment: 100,
			apr: 0,
			priority: 'critical',
			includeInForecast: true
		},
		{
			id: 'd3',
			creditor: 'Excluded Debt',
			balance: 5000,
			monthlyPayment: 200,
			apr: 15,
			priority: 'low',
			includeInForecast: false
		}
	];

	it('pays off active debts within 60 months and avalanche pays <= snowball total interest', () => {
		const avalanche = simulateDebtPayoff(sampleDebts, 200, 'avalanche', 60);
		const snowball = simulateDebtPayoff(sampleDebts, 200, 'snowball', 60);
		const priority = simulateDebtPayoff(sampleDebts, 200, 'priority', 60);

		expect(avalanche.monthsToPayoff).not.toBeNull();
		expect(snowball.monthsToPayoff).not.toBeNull();
		expect(priority.monthsToPayoff).not.toBeNull();
		expect(avalanche.trajectory[0].totalBalance).toBe(2600); // excluded debt omitted
		expect(avalanche.totalInterest).toBeLessThanOrEqual(snowball.totalInterest);
		expect(avalanche.negativeAmortizationCreditors).toEqual([]);
	});

	it('detects negative amortization when monthlyPayment <= monthly interest', () => {
		const toxicDebt: DebtSimItem[] = [
			{
				id: 'tox',
				creditor: 'Toxic MCA',
				balance: 10000,
				monthlyPayment: 100, // monthly interest at 24% APR is £200 > £100
				apr: 24,
				priority: 'critical',
				includeInForecast: true
			}
		];
		const res = simulateDebtPayoff(toxicDebt, 0, 'avalanche', 12);
		expect(res.negativeAmortizationCreditors).toEqual(['Toxic MCA']);
		expect(res.monthsToPayoff).toBeNull();
	});
});

describe('validateBalancedJournalLines (integer-pence accounting)', () => {
	it('accepts balanced multi-line entries using exact integer pence', () => {
		const check = validateBalancedJournalLines([
			{ accountCode: '1010', debitPence: toPence(125.5), creditPence: 0 },
			{ accountCode: '4010', debitPence: 0, creditPence: toPence(104.58) },
			{ accountCode: '2100', debitPence: 0, creditPence: toPence(20.92) }
		]);
		expect(check.valid).toBe(true);
		expect(check.totalDebitPence).toBe(12550);
		expect(check.totalCreditPence).toBe(12550);
		expect(fromPence(check.totalDebitPence)).toBe(125.5);
	});

	it('rejects unbalanced, single-line, floating-point, negative, zero, missing-code, or dual-sided lines', () => {
		expect(
			validateBalancedJournalLines([{ accountCode: '1010', debitPence: 100, creditPence: 0 }]).valid
		).toBe(false);

		const unbalanced = validateBalancedJournalLines([
			{ accountCode: '1010', debitPence: 1000, creditPence: 0 },
			{ accountCode: '4010', debitPence: 0, creditPence: 999 }
		]);
		expect(unbalanced.valid).toBe(false);
		expect(unbalanced.error).toContain('Unbalanced');

		expect(
			validateBalancedJournalLines([
				{ accountCode: '1010', debitPence: 100.5, creditPence: 0 },
				{ accountCode: '4010', debitPence: 0, creditPence: 100.5 }
			]).valid
		).toBe(false);

		expect(
			validateBalancedJournalLines([
				{ accountCode: '1010', debitPence: -100, creditPence: 0 },
				{ accountCode: '4010', debitPence: 0, creditPence: -100 }
			]).valid
		).toBe(false);

		expect(
			validateBalancedJournalLines([
				{ accountCode: '1010', debitPence: 100, creditPence: 100 },
				{ accountCode: '4010', debitPence: 0, creditPence: 0 }
			]).valid
		).toBe(false);

		expect(
			validateBalancedJournalLines([
				{ accountCode: ' ', debitPence: 100, creditPence: 0 },
				{ accountCode: '4010', debitPence: 0, creditPence: 100 }
			]).valid
		).toBe(false);

		expect(
			validateBalancedJournalLines([
				{ accountCode: '1010', debitPence: 0, creditPence: 0 },
				{ accountCode: '4010', debitPence: 0, creditPence: 0 }
			]).valid
		).toBe(false);
	});
});
