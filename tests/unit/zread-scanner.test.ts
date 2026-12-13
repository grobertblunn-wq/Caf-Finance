import { describe, expect, it } from 'vitest';
import {
	checkDateMismatch,
	getExpectedDateIsoForDay,
	parseCurrencyNumber,
	parseZReadGeminiJson
} from '#lib/domain/zread-scanner';

describe('parseCurrencyNumber', () => {
	it('parses numbers, GBP strings, commas, and negative values into non-negative 2dp amounts', () => {
		expect(parseCurrencyNumber(123.456)).toBe(123.46);
		expect(parseCurrencyNumber('£412.50')).toBe(412.5);
		expect(parseCurrencyNumber('£1,250.00')).toBe(1250);
		expect(parseCurrencyNumber('-£14.50')).toBe(14.5);
		expect(parseCurrencyNumber('0.00')).toBe(0);
	});

	it('returns null for empty, null, or invalid strings', () => {
		expect(parseCurrencyNumber(null)).toBeNull();
		expect(parseCurrencyNumber(undefined)).toBeNull();
		expect(parseCurrencyNumber('')).toBeNull();
		expect(parseCurrencyNumber('N/A')).toBeNull();
		expect(parseCurrencyNumber(Number.NaN)).toBeNull();
	});
});

describe('parseZReadGeminiJson', () => {
	it('parses structured Z-read JSON and passes arithmetic checks when totals match', () => {
		const raw = JSON.stringify({
			date: '2026-12-10',
			branchHint: 'Battlefield',
			salesVat: { value: '600.00', rawLabel: 'Std VAT 20% Sales' },
			salesNonVat: { value: '240.00', rawLabel: 'Zero Rated Takeaway' },
			voucherSales: { value: '25.00', rawLabel: 'Vouchers Sold' },
			discountsTill: { value: '-12.50', rawLabel: 'Staff & Loyalty Discounts' },
			cardTakings: { value: '710.00', rawLabel: 'PDQ Card Total' },
			vouchersRedeemed: { value: null, rawLabel: null },
			printedGrossTotal: '840.00',
			printedVatTotal: '100.00',
			notes: ['Clear thermal print']
		});

		const result = parseZReadGeminiJson(raw, 'gemini-2.5-flash');

		expect(result.date).toBe('2026-12-10');
		expect(result.branchHint).toBe('Battlefield');
		expect(result.modelUsed).toBe('gemini-2.5-flash');
		expect(result.fields.salesVat).toEqual({
			amount: 600,
			found: true,
			rawLabel: 'Std VAT 20% Sales'
		});
		expect(result.fields.salesNonVat.amount).toBe(240);
		expect(result.fields.discountsTill.amount).toBe(12.5);
		expect(result.fields.vouchersRedeemed).toEqual({
			amount: 0,
			found: false,
			rawLabel: null
		});
		expect(result.checks.grossMatches).toBe(true);
		expect(result.checks.vatMatches).toBe(true);
		expect(result.checks.warnings).toEqual([]);
		expect(result.notes).toEqual(['Clear thermal print']);
	});

	it('extracts markdown-fenced JSON and flags gross and VAT mismatches', () => {
		const fenced = [
			'```json',
			JSON.stringify({
				date: '2026-12-11',
				salesVat: '600.00',
				salesNonVat: '100.00',
				printedGrossTotal: '750.00',
				printedVatTotal: '80.00'
			}),
			'```'
		].join('\n');

		const result = parseZReadGeminiJson(fenced, 'gemini-2.5-flash-lite');

		expect(result.checks.grossMatches).toBe(false);
		expect(result.checks.vatMatches).toBe(false);
		expect(result.checks.warnings).toHaveLength(2);
		expect(result.fields.voucherSales.found).toBe(false);
		expect(result.fields.voucherSales.amount).toBe(0);
	});

	it('ignores invalid calendar dates and throws on non-JSON responses', () => {
		const badDate = parseZReadGeminiJson(
			JSON.stringify({ date: '2026-02-31', salesVat: '100.00' }),
			'gemini-2.5-flash'
		);
		expect(badDate.date).toBeNull();

		expect(() => parseZReadGeminiJson('Not JSON at all', 'gemini-2.5-flash')).toThrow();
	});
});

describe('getExpectedDateIsoForDay and checkDateMismatch', () => {
	it('computes the exact day date within a Sunday-ending WDB week', () => {
		// Week ending Sunday 2026-12-13 => Mon 2026-12-07 .. Sun 2026-12-13
		expect(getExpectedDateIsoForDay('2026-12-13', 'Mon')).toBe('2026-12-07');
		expect(getExpectedDateIsoForDay('2026-12-13', 'Thu')).toBe('2026-12-10');
		expect(getExpectedDateIsoForDay('2026-12-13', 'Sun')).toBe('2026-12-13');
	});

	it('returns null when dates match or scanned date is null, and warns on mismatch', () => {
		expect(checkDateMismatch(null, '2026-12-13', 'Thu')).toBeNull();
		expect(checkDateMismatch('2026-12-10', '2026-12-13', 'Thu')).toBeNull();

		const warning = checkDateMismatch('2026-12-09', '2026-12-13', 'Thu');
		expect(warning).toContain('2026-12-09');
		expect(warning).toContain('2026-12-10');
	});
});
