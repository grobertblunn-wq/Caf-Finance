import { getReadingDateForDay, getWeekStartFromEndingISO, round2 } from '#lib/domain/calculations';
import type { DayKey } from '#lib/domain/types';

export type ZReadFieldKey =
	| 'salesVat'
	| 'salesNonVat'
	| 'voucherSales'
	| 'discountsTill'
	| 'cardTakings'
	| 'vouchersRedeemed';

export interface ZReadFieldDefinition {
	key: ZReadFieldKey;
	label: string;
	hint: string;
}

export const ZREAD_FIELDS: readonly ZReadFieldDefinition[] = [
	{
		key: 'salesVat',
		label: 'Sales — Standard 20% VAT (£)',
		hint: 'Standard-rated taxable sales (inclusive of 20% VAT)'
	},
	{
		key: 'salesNonVat',
		label: 'Sales — Zero-Rated / Non-VAT (£)',
		hint: 'Zero-rated takeaway food or non-VAT sales'
	},
	{
		key: 'voucherSales',
		label: 'Gift Vouchers Sold (£)',
		hint: 'New gift vouchers / cards issued on the till'
	},
	{
		key: 'discountsTill',
		label: 'Discounts Given (£)',
		hint: 'Total discounts / promos applied on till'
	},
	{
		key: 'cardTakings',
		label: 'Card Takings / PDQ (£)',
		hint: 'Total card / contactless / Apple Pay takings'
	},
	{
		key: 'vouchersRedeemed',
		label: 'Vouchers Redeemed (£)',
		hint: 'Gift vouchers redeemed against orders'
	}
];

export interface ZReadFieldExtraction {
	amount: number;
	found: boolean;
	rawLabel: string | null;
}

export interface ZReadSanityChecks {
	grossMatches: boolean | null;
	vatMatches: boolean | null;
	warnings: string[];
}

export interface ZReadScanResult {
	date: string | null;
	branchHint: string | null;
	fields: Record<ZReadFieldKey, ZReadFieldExtraction>;
	printedGrossTotal: number | null;
	printedVatTotal: number | null;
	notes: string[];
	checks: ZReadSanityChecks;
	modelUsed: string;
}

/**
 * Normalizes a currency value returned by a VLM into a non-negative 2-decimal GBP amount.
 * Returns `null` when the input is null, empty, or non-numeric.
 */
export function parseCurrencyNumber(raw: unknown): number | null {
	if (raw === null || raw === undefined) return null;

	if (typeof raw === 'number') {
		if (!Number.isFinite(raw)) return null;
		return round2(Math.abs(raw));
	}

	if (typeof raw === 'string') {
		const trimmed = raw.trim();
		if (!trimmed) return null;
		// Strip GBP symbols, commas, spaces, and leading + sign; keep digits, dot, and minus
		const cleaned = trimmed.replace(/[£,\s+]/g, '');
		if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
		const parsed = Number.parseFloat(cleaned);
		if (!Number.isFinite(parsed)) return null;
		return round2(Math.abs(parsed));
	}

	return null;
}

function extractField(rawField: unknown): ZReadFieldExtraction {
	if (rawField && typeof rawField === 'object' && !Array.isArray(rawField)) {
		const obj = rawField as Record<string, unknown>;
		const amount = parseCurrencyNumber(obj.value ?? obj.amount);
		const rawLabel =
			typeof obj.rawLabel === 'string' && obj.rawLabel.trim() ? obj.rawLabel.trim() : null;
		return {
			amount: amount ?? 0,
			found: amount !== null,
			rawLabel
		};
	}

	const amount = parseCurrencyNumber(rawField);
	return {
		amount: amount ?? 0,
		found: amount !== null,
		rawLabel: null
	};
}

function normalizeIsoDate(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
	const [y, m, d] = trimmed.split('-').map(Number);
	const dt = new Date(Date.UTC(y, m - 1, d));
	if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
		return null;
	}
	return trimmed;
}

/**
 * Parses and validates the JSON payload returned by Gemini Vision for a till Z-read slip.
 */
export function parseZReadGeminiJson(rawText: string, modelUsed: string): ZReadScanResult {
	const jsonMatch = rawText.match(/\{[\s\S]*\}/);
	if (!jsonMatch) {
		throw new Error('The scanner did not return a structured JSON Z-read payload.');
	}

	let parsed: Record<string, unknown>;
	try {
		const candidate: unknown = JSON.parse(jsonMatch[0]);
		if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
			throw new Error('Parsed Z-read payload is not a JSON object.');
		}
		parsed = candidate as Record<string, unknown>;
	} catch (err) {
		throw new Error(
			err instanceof Error ? `Invalid Z-read JSON: ${err.message}` : 'Invalid Z-read JSON.',
			{ cause: err }
		);
	}

	const fields: Record<ZReadFieldKey, ZReadFieldExtraction> = {
		salesVat: extractField(parsed.salesVat),
		salesNonVat: extractField(parsed.salesNonVat),
		voucherSales: extractField(parsed.voucherSales),
		discountsTill: extractField(parsed.discountsTill),
		cardTakings: extractField(parsed.cardTakings),
		vouchersRedeemed: extractField(parsed.vouchersRedeemed)
	};

	const printedGrossTotal = parseCurrencyNumber(parsed.printedGrossTotal);
	const printedVatTotal = parseCurrencyNumber(parsed.printedVatTotal);

	const warnings: string[] = [];
	let grossMatches: boolean | null = null;
	let vatMatches: boolean | null = null;

	const computedGross = round2(fields.salesVat.amount + fields.salesNonVat.amount);
	if (printedGrossTotal !== null) {
		const grossDiff = Math.abs(computedGross - printedGrossTotal);
		grossMatches = grossDiff <= 0.05;
		if (!grossMatches) {
			warnings.push(
				`Standard VAT (£${fields.salesVat.amount.toFixed(2)}) + Non-VAT (£${fields.salesNonVat.amount.toFixed(2)}) = £${computedGross.toFixed(2)}, which differs from the slip's printed gross total (£${printedGrossTotal.toFixed(2)}). Check whether discounts or vouchers are included in the slip total.`
			);
		}
	}

	if (printedVatTotal !== null && fields.salesVat.amount > 0) {
		// UK standard 20% VAT inclusive fraction is 1/6 of gross VATable sales
		const expectedVat = round2(fields.salesVat.amount / 6);
		const vatDiff = Math.abs(expectedVat - printedVatTotal);
		vatMatches = vatDiff <= 0.1;
		if (!vatMatches) {
			warnings.push(
				`20% VAT on £${fields.salesVat.amount.toFixed(2)} is £${expectedVat.toFixed(2)}, whereas the slip prints £${printedVatTotal.toFixed(2)} VAT. Double-check the VATable vs Non-VAT split.`
			);
		}
	}

	const notes = Array.isArray(parsed.notes)
		? parsed.notes
				.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
				.map((n) => n.trim())
		: [];

	const branchHint =
		typeof parsed.branchHint === 'string' && parsed.branchHint.trim()
			? parsed.branchHint.trim()
			: null;

	return {
		date: normalizeIsoDate(parsed.date),
		branchHint,
		fields,
		printedGrossTotal,
		printedVatTotal,
		notes,
		checks: {
			grossMatches,
			vatMatches,
			warnings
		},
		modelUsed
	};
}

/**
 * Returns the ISO date (YYYY-MM-DD) for a given day key within the Monday-Sunday WDB week.
 */
export function getExpectedDateIsoForDay(weekEndingIso: string, dayKey: DayKey): string {
	const weekStart = getWeekStartFromEndingISO(weekEndingIso);
	return getReadingDateForDay(weekStart, dayKey);
}

/**
 * Returns a human-readable warning if the scanned Z-read date differs from the selected WDB day.
 */
export function checkDateMismatch(
	scannedDateIso: string | null,
	weekEndingIso: string,
	dayKey: DayKey
): string | null {
	if (!scannedDateIso) return null;
	const expected = getExpectedDateIsoForDay(weekEndingIso, dayKey);
	if (scannedDateIso === expected) return null;
	return `The Z-read slip is dated ${scannedDateIso}, but you currently have ${dayKey} (${expected}) selected.`;
}
