import { describe, expect, it } from 'vitest';
import {
	buildPnlHierarchy,
	formatMonthLong,
	formatMonthShort,
	formatQuarterLabel,
	formatTaxYearLabel,
	getQuarterForMonth,
	getTaxYearForMonth,
	listAvailableQuarters,
	listAvailableTaxYears,
	parsePeriodFromSearchParams,
	periodToSearchParams,
	resolvePeriodMonths,
	type FinanceTxnItem
} from '#lib/domain/finance-periods';

const SAMPLE_MONTHS = [
	'2025-10', // partial
	'2025-11',
	'2025-12',
	'2026-01',
	'2026-02',
	'2026-03',
	'2026-04',
	'2026-05',
	'2026-06',
	'2026-07',
	'2026-08',
	'2026-09',
	'2026-10',
	'2026-11' // partial
];

const PARTIALS = ['2025-10', '2026-11'];

function makeTxn(overrides: Partial<FinanceTxnItem>): FinanceTxnItem {
	return {
		id: 'tx-1',
		externalTxnId: 1,
		txnDate: '2026-03-10',
		month: '2026-03',
		stmtLabel: 'Mar 2026',
		description: 'Test txn',
		paidIn: 0,
		withdrawn: 0,
		balance: 10000,
		flowType: 'Operating Expense',
		category: 'Cost of Goods Sold',
		subcat: 'Coffee & Beans',
		supplier: 'Roaster Co',
		costBehavior: 'Variable',
		...overrides
	};
}

describe('finance-periods formatting & calendar helpers', () => {
	it('formats short and long month labels', () => {
		expect(formatMonthShort('2026-03')).toBe('Mar 26');
		expect(formatMonthLong('2026-03')).toBe('March 2026');
	});

	it('maps months to calendar quarters and UK tax years (Apr–Mar)', () => {
		expect(getQuarterForMonth('2026-03')).toBe('2026-Q1');
		expect(getQuarterForMonth('2026-04')).toBe('2026-Q2');
		expect(formatQuarterLabel('2026-Q1')).toBe('Q1 2026 (Jan–Mar)');

		expect(getTaxYearForMonth('2026-03')).toBe('2025-2026');
		expect(getTaxYearForMonth('2026-04')).toBe('2026-2027');
		expect(formatTaxYearLabel('2025-2026')).toBe('Tax Year 2025/26 (Apr–Mar)');
	});

	it('lists available quarters and tax years in descending order', () => {
		expect(listAvailableQuarters(['2025-12', '2026-03', '2026-04'])).toEqual([
			'2026-Q2',
			'2026-Q1',
			'2025-Q4'
		]);
		expect(listAvailableTaxYears(['2025-12', '2026-03', '2026-04'])).toEqual([
			'2026-2027',
			'2025-2026'
		]);
	});
});

describe('period parsing and resolution', () => {
	it('resolves a single historic month (e.g. March 2026) with prev/next stepping', () => {
		const params = new URLSearchParams('period=month&month=2026-03');
		const sel = parsePeriodFromSearchParams(params, SAMPLE_MONTHS, PARTIALS, 'ttm');
		expect(sel).toEqual({ mode: 'month', month: '2026-03' });

		const resolved = resolvePeriodMonths(sel, SAMPLE_MONTHS, PARTIALS);
		expect(resolved.months).toEqual(['2026-03']);
		expect(resolved.label).toBe('March 2026');
		expect(resolved.prevMonth).toBe('2026-02');
		expect(resolved.nextMonth).toBe('2026-04');
		expect(resolved.comparisonMonth).toBe('2026-02');
		expect(resolved.includesPartial).toBe(false);
	});

	it('infers month mode when only ?month=YYYY-MM is provided', () => {
		const sel = parsePeriodFromSearchParams(
			new URLSearchParams('month=2026-03'),
			SAMPLE_MONTHS,
			PARTIALS,
			'ttm'
		);
		expect(sel).toEqual({ mode: 'month', month: '2026-03' });
	});

	it('resolves UK tax year 2025-2026 as Apr 2025 through Mar 2026', () => {
		const sel = parsePeriodFromSearchParams(
			new URLSearchParams('period=taxYear&taxYear=2025-2026'),
			SAMPLE_MONTHS,
			PARTIALS,
			'ttm'
		);
		const resolved = resolvePeriodMonths(sel, SAMPLE_MONTHS, PARTIALS);
		expect(resolved.months).toEqual([
			'2025-10',
			'2025-11',
			'2025-12',
			'2026-01',
			'2026-02',
			'2026-03'
		]);
		expect(resolved.includesPartial).toBe(true);
	});

	it('resolves TTM to latest 12 complete months excluding partial months', () => {
		const resolved = resolvePeriodMonths({ mode: 'ttm' }, SAMPLE_MONTHS, PARTIALS);
		expect(resolved.months).toHaveLength(12);
		expect(resolved.months[0]).toBe('2025-11');
		expect(resolved.months[11]).toBe('2026-10');
		expect(resolved.includesPartial).toBe(false);
	});

	it('normalizes reversed custom ranges and round-trips search params', () => {
		const sel = parsePeriodFromSearchParams(
			new URLSearchParams('period=range&from=2026-05&to=2026-03'),
			SAMPLE_MONTHS,
			PARTIALS
		);
		expect(sel).toEqual({ mode: 'range', fromMonth: '2026-03', toMonth: '2026-05' });
		expect(periodToSearchParams(sel)).toEqual({
			period: 'range',
			from: '2026-03',
			to: '2026-05'
		});
		const resolved = resolvePeriodMonths(sel, SAMPLE_MONTHS, PARTIALS);
		expect(resolved.months).toEqual(['2026-03', '2026-04', '2026-05']);
	});
});

describe('buildPnlHierarchy', () => {
	const txns: FinanceTxnItem[] = [
		// Feb 2026 (comparison month)
		makeTxn({
			id: 'feb-in',
			txnDate: '2026-02-15',
			month: '2026-02',
			paidIn: 10000,
			withdrawn: 0,
			balance: 15000,
			flowType: 'Operating Income',
			category: 'Card Takings',
			subcat: 'POS Card Sales',
			supplier: 'Dojo'
		}),
		makeTxn({
			id: 'feb-cogs',
			txnDate: '2026-02-20',
			month: '2026-02',
			paidIn: 0,
			withdrawn: 2000,
			balance: 13000,
			flowType: 'Operating Expense',
			category: 'Cost of Goods Sold',
			subcat: 'Coffee & Beans',
			supplier: 'Roaster Co'
		}),
		// Mar 2026 (selected month)
		makeTxn({
			id: 'mar-in',
			txnDate: '2026-03-14',
			month: '2026-03',
			paidIn: 12000,
			withdrawn: 0,
			balance: 25000,
			flowType: 'Operating Income',
			category: 'Card Takings',
			subcat: 'POS Card Sales',
			supplier: 'Dojo'
		}),
		makeTxn({
			id: 'mar-cogs-1',
			txnDate: '2026-03-16',
			month: '2026-03',
			paidIn: 0,
			withdrawn: 1800,
			balance: 23200,
			flowType: 'Operating Expense',
			category: 'Cost of Goods Sold',
			subcat: 'Coffee & Beans',
			supplier: 'Roaster Co'
		}),
		makeTxn({
			id: 'mar-cogs-2',
			txnDate: '2026-03-18',
			month: '2026-03',
			paidIn: 0,
			withdrawn: 700,
			balance: 22500,
			flowType: 'Operating Expense',
			category: 'Cost of Goods Sold',
			subcat: 'Milk & Dairy',
			supplier: 'Local Dairy'
		}),
		makeTxn({
			id: 'mar-draw',
			txnDate: '2026-03-28',
			month: '2026-03',
			paidIn: 0,
			withdrawn: 2000,
			balance: 20500,
			flowType: 'Non-Operating Outflow',
			category: 'Director Drawings',
			subcat: 'Monthly Draw',
			supplier: 'Director'
		})
	];

	it('rolls up Category → Subcategory → Supplier → Transactions with prior-month deltas', () => {
		const res = buildPnlHierarchy(txns, ['2026-03'], '2026-02');

		expect(res.totals.operatingIn).toBe(12000);
		expect(res.totals.operatingOut).toBe(2500);
		expect(res.totals.nonOperatingOut).toBe(2000);
		expect(res.totals.operatingProfit).toBe(9500);
		expect(res.totals.netCashFlow).toBe(7500);

		expect(res.comparisonTotals?.operatingIn).toBe(10000);
		expect(res.comparisonTotals?.operatingOut).toBe(2000);

		const cogs = res.sections.operating_out[0];
		expect(cogs.category).toBe('Cost of Goods Sold');
		expect(cogs.total).toBe(2500);
		expect(cogs.comparisonTotal).toBe(2000);
		expect(cogs.delta).toBe(500);
		expect(cogs.deltaPct).toBe(25);
		expect(cogs.byMonth['2026-03']).toBe(2500);

		expect(cogs.subcats).toHaveLength(2);
		expect(cogs.subcats[0].subcat).toBe('Coffee & Beans');
		expect(cogs.subcats[0].total).toBe(1800);
		expect(cogs.subcats[0].delta).toBe(-200);
		expect(cogs.subcats[0].suppliers[0].supplier).toBe('Roaster Co');
		expect(cogs.subcats[0].suppliers[0].transactions).toHaveLength(1);
	});
});
