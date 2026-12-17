import { z } from 'zod';
import { emptyWdbDailyFigures, round2, snapToSundayISO } from './calculations';
import type { DayKey, WdbDailyFigures } from './types';

const nonNegMoney = z.coerce.number().finite().min(0).max(500_000);
const nonNegInt = z.coerce.number().int().min(0).max(100_000);

export const tillZReportPayloadSchema = z.object({
	date: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be in YYYY-MM-DD format'),
	salesVat: nonNegMoney,
	salesNonVat: nonNegMoney.default(0),
	voucherSales: nonNegMoney.default(0),
	cardTakings: nonNegMoney.default(0),
	discountsTill: nonNegMoney.default(0),
	vouchersRedeemed: nonNegMoney.default(0),
	complimentaryDrinks: nonNegInt.optional(),
	noSalesCount: nonNegInt.optional(),
	disc10Count: nonNegInt.optional(),
	disc10Value: nonNegMoney.optional(),
	disc20Count: nonNegInt.optional(),
	disc20Value: nonNegMoney.optional(),
	disc25Count: nonNegInt.optional(),
	disc25Value: nonNegMoney.optional(),
	staffDrinksCount: nonNegInt.optional(),
	hostname: z.string().trim().max(120).optional(),
	macAddress: z.string().trim().max(64).optional(),
	branchHint: z.string().trim().max(120).optional(),
	zNumber: z.string().trim().max(64).optional(),
	sourceFile: z.string().trim().max(260).optional()
});

export type TillZReportPayload = z.infer<typeof tillZReportPayloadSchema>;

const UTC_DAY_TO_KEY: readonly DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Maps an ISO date (YYYY-MM-DD) to its WDB week-ending Sunday and DayKey (Mon..Sun)
 * purely in UTC so local server timezones never shift the trading day.
 */
export function resolveDateToWdbSlot(isoDate: string): { weekEnding: string; dayKey: DayKey } {
	const clean = isoDate.slice(0, 10);
	const [y, m, d] = clean.split('-').map(Number);
	const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	const dayKey = UTC_DAY_TO_KEY[dt.getUTCDay()];
	const weekEnding = snapToSundayISO(clean);
	return { weekEnding, dayKey };
}

/**
 * Merges a single day's till Z-report figures into an existing WdbDailyFigures object.
 * Preserves all other days of the week as well as non-till fields like actualCashBanked
 * and forecastSales.
 */
export function mergeTillZReportIntoDailyFigures(
	existing: WdbDailyFigures | null | undefined,
	dayKey: DayKey,
	payload: TillZReportPayload
): WdbDailyFigures {
	const base = emptyWdbDailyFigures();
	const src = existing ?? base;

	const merged: WdbDailyFigures = {
		salesVat: { ...base.salesVat, ...src.salesVat, [dayKey]: round2(payload.salesVat) },
		salesNonVat: { ...base.salesNonVat, ...src.salesNonVat, [dayKey]: round2(payload.salesNonVat) },
		voucherSales: {
			...base.voucherSales,
			...src.voucherSales,
			[dayKey]: round2(payload.voucherSales)
		},
		cardTakings: { ...base.cardTakings, ...src.cardTakings, [dayKey]: round2(payload.cardTakings) },
		discountsTill: {
			...base.discountsTill,
			...src.discountsTill,
			[dayKey]: round2(payload.discountsTill)
		},
		vouchersRedeemed: {
			...base.vouchersRedeemed,
			...src.vouchersRedeemed,
			[dayKey]: round2(payload.vouchersRedeemed)
		},
		actualCashBanked: { ...base.actualCashBanked, ...src.actualCashBanked },
		forecastSales: { ...base.forecastSales, ...src.forecastSales },
		complimentaryDrinks: { ...base.complimentaryDrinks, ...src.complimentaryDrinks },
		noSalesCount: { ...base.noSalesCount, ...src.noSalesCount },
		disc10Count: { ...base.disc10Count, ...src.disc10Count },
		disc10Value: { ...base.disc10Value, ...src.disc10Value },
		disc20Count: { ...base.disc20Count, ...src.disc20Count },
		disc20Value: { ...base.disc20Value, ...src.disc20Value },
		disc25Count: { ...base.disc25Count, ...src.disc25Count },
		disc25Value: { ...base.disc25Value, ...src.disc25Value },
		staffDrinksCount: { ...base.staffDrinksCount, ...src.staffDrinksCount }
	};

	if (payload.complimentaryDrinks !== undefined) {
		merged.complimentaryDrinks[dayKey] = payload.complimentaryDrinks;
	}
	if (payload.noSalesCount !== undefined) {
		merged.noSalesCount[dayKey] = payload.noSalesCount;
	}
	if (payload.disc10Count !== undefined) {
		merged.disc10Count[dayKey] = payload.disc10Count;
	}
	if (payload.disc10Value !== undefined) {
		merged.disc10Value[dayKey] = round2(payload.disc10Value);
	}
	if (payload.disc20Count !== undefined) {
		merged.disc20Count[dayKey] = payload.disc20Count;
	}
	if (payload.disc20Value !== undefined) {
		merged.disc20Value[dayKey] = round2(payload.disc20Value);
	}
	if (payload.disc25Count !== undefined) {
		merged.disc25Count[dayKey] = payload.disc25Count;
	}
	if (payload.disc25Value !== undefined) {
		merged.disc25Value[dayKey] = round2(payload.disc25Value);
	}
	if (payload.staffDrinksCount !== undefined) {
		merged.staffDrinksCount[dayKey] = payload.staffDrinksCount;
	}

	return merged;
}

/**
 * Checks whether an optional receipt/header branchHint contradicts the token's bound branch.
 * Returns null if compatible or absent; returns a human-readable mismatch message otherwise.
 */
export function checkBranchHintMismatch(
	boundBranchId: string,
	boundBranchName: string,
	branchHint?: string | null
): string | null {
	const hint = (branchHint ?? '').trim().toLowerCase();
	if (!hint) return null;

	const idNorm = boundBranchId.trim().toLowerCase();
	const nameNorm = boundBranchName.trim().toLowerCase();

	if (hint.includes(idNorm) || idNorm.includes(hint) || nameNorm.includes(hint) || hint.includes(nameNorm)) {
		return null;
	}

	return `Branch hint "${branchHint}" does not match token's assigned branch "${boundBranchName}" (${boundBranchId}).`;
}
