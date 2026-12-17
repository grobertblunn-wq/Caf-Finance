import { describe, expect, it } from 'vitest';
import { emptyWdbDailyFigures } from '#lib/domain/calculations';
import {
	checkBranchHintMismatch,
	mergeTillZReportIntoDailyFigures,
	resolveDateToWdbSlot,
	tillZReportPayloadSchema
} from '#lib/domain/till-sync';

describe('till-sync domain logic', () => {
	it('resolves ISO trading dates to WDB week-ending Sunday and DayKey in UTC', () => {
		// 2026-12-17 is a Thursday -> week ending Sunday 2026-12-20
		expect(resolveDateToWdbSlot('2026-12-17')).toEqual({
			weekEnding: '2026-12-20',
			dayKey: 'Thu'
		});
		// Monday maps to same week's Sunday
		expect(resolveDateToWdbSlot('2026-12-14')).toEqual({
			weekEnding: '2026-12-20',
			dayKey: 'Mon'
		});
		// Sunday maps to itself
		expect(resolveDateToWdbSlot('2026-12-20')).toEqual({
			weekEnding: '2026-12-20',
			dayKey: 'Sun'
		});
	});

	it('merges a single day Z-report without overwriting other days or manual cash banked', () => {
		const existing = emptyWdbDailyFigures();
		existing.salesVat.Mon = 410.5;
		existing.actualCashBanked.Thu = 185.0;
		existing.forecastSales.Thu = 650.0;

		const payload = tillZReportPayloadSchema.parse({
			date: '2026-12-17',
			salesVat: 520.45,
			salesNonVat: 84.1,
			voucherSales: 20,
			cardTakings: 430.25,
			discountsTill: 12.5,
			vouchersRedeemed: 10,
			noSalesCount: 3
		});

		const merged = mergeTillZReportIntoDailyFigures(existing, 'Thu', payload);

		// Thursday till fields updated
		expect(merged.salesVat.Thu).toBe(520.45);
		expect(merged.salesNonVat.Thu).toBe(84.1);
		expect(merged.voucherSales.Thu).toBe(20);
		expect(merged.cardTakings.Thu).toBe(430.25);
		expect(merged.discountsTill.Thu).toBe(12.5);
		expect(merged.vouchersRedeemed.Thu).toBe(10);
		expect(merged.noSalesCount.Thu).toBe(3);

		// Existing other days & manual non-till fields preserved
		expect(merged.salesVat.Mon).toBe(410.5);
		expect(merged.actualCashBanked.Thu).toBe(185.0);
		expect(merged.forecastSales.Thu).toBe(650.0);
	});

	it('detects branchHint mismatches between Battlefield and Shawlands', () => {
		expect(checkBranchHintMismatch('battlefield', 'Spill The Beans — Battlefield', 'Battlefield')).toBeNull();
		expect(checkBranchHintMismatch('shawlands', 'Spill The Beans — Shawlands', null)).toBeNull();
		expect(
			checkBranchHintMismatch('battlefield', 'Spill The Beans — Battlefield', 'Shawlands')
		).toContain('does not match');
	});

	it('rejects invalid dates and negative figures', () => {
		expect(
			tillZReportPayloadSchema.safeParse({
				date: '17/12/2026',
				salesVat: 100
			}).success
		).toBe(false);

		expect(
			tillZReportPayloadSchema.safeParse({
				date: '2026-12-17',
				salesVat: -5
			}).success
		).toBe(false);
	});
});
