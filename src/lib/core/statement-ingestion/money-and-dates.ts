// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
const MONTH_LOOKUP: Record<string, number> = {
	jan: 1,
	january: 1,
	feb: 2,
	february: 2,
	mar: 3,
	march: 3,
	apr: 4,
	april: 4,
	may: 5,
	jun: 6,
	june: 6,
	jul: 7,
	july: 7,
	aug: 8,
	august: 8,
	sep: 9,
	sept: 9,
	september: 9,
	oct: 10,
	october: 10,
	nov: 11,
	november: 11,
	dec: 12,
	december: 12
};

const SHORT_MONTH_NAMES = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
] as const;

const SIGNED_NUMERIC_CURRENCY_RE =
	/^[+-]\s*(?:(?:£|\$|€|GBP|USD|EUR)\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/i;

/**
 * Neutralises spreadsheet formula injection prefixes (CWE-1236) without mangling signed numbers.
 */
export function sanitizeStatementText(raw: string): string {
	if (!raw) return '';
	const trimmed = raw.trim();
	if (!trimmed) return '';
	const first = trimmed[0];
	const dangerous =
		first === '=' ||
		first === '@' ||
		((first === '+' || first === '-') && !SIGNED_NUMERIC_CURRENCY_RE.test(trimmed));
	return dangerous ? `'${trimmed}` : trimmed;
}

/**
 * Parses UK/international currency strings into exact signed integer minor units (pence).
 * Supports parenthesised negatives "(120.50)", trailing minus "120.50-", "OD" / "DR" overdraft
 * suffixes, and £/$/€ symbols without floating-point rounding drift.
 */
export function parseMoneyToPence(raw: string | null | undefined): number | null {
	if (raw === null || raw === undefined) return null;
	let s = raw.trim();
	if (!s || s === '-' || s === '—' || s === '–') return null;

	let negative = false;

	if (/^\(.*\)$/.test(s)) {
		negative = true;
		s = s.slice(1, -1).trim();
	}

	if (/\b(?:OD|DR)\s*$/i.test(s)) {
		negative = true;
		s = s.replace(/\b(?:OD|DR)\s*$/i, '').trim();
	} else if (/\bCR\s*$/i.test(s)) {
		s = s.replace(/\bCR\s*$/i, '').trim();
	}

	if (s.endsWith('-')) {
		negative = true;
		s = s.slice(0, -1).trim();
	} else if (s.startsWith('-')) {
		negative = true;
		s = s.slice(1).trim();
	} else if (s.startsWith('+')) {
		s = s.slice(1).trim();
	}

	s = s.replace(/^(?:GBP|USD|EUR)\s*/i, '').replace(/[£$€,\s]/g, '');
	if (!/^\d+(?:\.\d+)?$/.test(s)) return null;

	const [wholeStr, fracRaw = ''] = s.split('.');
	const whole = Number.parseInt(wholeStr, 10);
	if (!Number.isSafeInteger(whole)) return null;

	const paddedFrac = (fracRaw + '00').slice(0, 2);
	const thirdDigit = fracRaw.length >= 3 ? Number.parseInt(fracRaw[2], 10) : 0;
	let pence = whole * 100 + Number.parseInt(paddedFrac, 10);
	if (thirdDigit >= 5) {
		pence += 1;
	}

	if (pence === 0) return 0;
	return negative ? -pence : pence;
}

export function formatPenceToPounds(pence: number): string {
	const sign = pence < 0 ? '-' : '';
	const abs = Math.abs(Math.trunc(pence));
	const pounds = Math.floor(abs / 100);
	const rem = String(abs % 100).padStart(2, '0');
	return `${sign}£${pounds}.${rem}`;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
	if (year < 1970 || year > 2100) return false;
	if (month < 1 || month > 12) return false;
	if (day < 1 || day > 31) return false;
	const probe = new Date(Date.UTC(year, month - 1, day));
	return (
		probe.getUTCFullYear() === year &&
		probe.getUTCMonth() === month - 1 &&
		probe.getUTCDate() === day
	);
}

export function formatIsoDate(year: number, month: number, day: number): string | null {
	if (!isValidCalendarDate(year, month, day)) return null;
	return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normaliseTwoDigitYear(yy: number): number {
	return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * Pure UK-first statement date parser returning YYYY-MM-DD or null.
 * Never falls back to wall-clock Date.now() / new Date().
 */
export function parseUkStatementDate(raw: string | null | undefined): string | null {
	if (!raw) return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;

	// 1. ISO 8601 or ISO timestamp: 2026-03-14 or 2026-03-14T10:22:00Z or 2026/03/14
	const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
	if (isoMatch) {
		return formatIsoDate(
			Number.parseInt(isoMatch[1], 10),
			Number.parseInt(isoMatch[2], 10),
			Number.parseInt(isoMatch[3], 10)
		);
	}

	// 2. OFX compact date: YYYYMMDD or YYYYMMDDHHMMSS[...]
	const ofxMatch = trimmed.match(/^(\d{4})(\d{2})(\d{2})(?:\d{4,6})?(?:\.\d+)?(?:\[[^\]]*\])?$/);
	if (ofxMatch) {
		return formatIsoDate(
			Number.parseInt(ofxMatch[1], 10),
			Number.parseInt(ofxMatch[2], 10),
			Number.parseInt(ofxMatch[3], 10)
		);
	}

	// 3. UK numeric DMY: dd/MM/yyyy, d/M/yyyy, dd-MM-yyyy, dd.MM.yyyy, dd/MM'yy (QIF)
	const dmyMatch = trimmed.match(/^(\d{1,2})[/\-.'\s](\d{1,2})[/\-.'\s](\d{2}|\d{4})(?:[T\s].*)?$/);
	if (dmyMatch) {
		const day = Number.parseInt(dmyMatch[1], 10);
		const month = Number.parseInt(dmyMatch[2], 10);
		const rawYear = Number.parseInt(dmyMatch[3], 10);
		const year = dmyMatch[3].length === 2 ? normaliseTwoDigitYear(rawYear) : rawYear;
		return formatIsoDate(year, month, day);
	}

	// 4. Textual UK date: "06 Jul 2026", "6 July 2026", "06-Jul-26", "06/Jul/2026"
	const textMatch = trimmed.match(/^(\d{1,2})[\s\-/]+([A-Za-z]{3,9})[\s\-,/]+(\d{2}|\d{4})$/);
	if (textMatch) {
		const day = Number.parseInt(textMatch[1], 10);
		const month = MONTH_LOOKUP[textMatch[2].toLowerCase()];
		if (!month) return null;
		const rawYear = Number.parseInt(textMatch[3], 10);
		const year = textMatch[3].length === 2 ? normaliseTwoDigitYear(rawYear) : rawYear;
		return formatIsoDate(year, month, day);
	}

	return null;
}

/**
 * Resolves a day + month token (e.g. "06 Jan" or "28 Dec") against an extracted statement
 * period [periodStart, periodEnd] so cross-year statements (15 Dec 2025 – 14 Jan 2026)
 * assign 2025 to December rows and 2026 to January rows.
 */
export function resolveDayMonthWithPeriod(
	dayMonthRaw: string,
	periodStart: string | null,
	periodEnd: string | null,
	fallbackYear: number | null = null
): string | null {
	const m = dayMonthRaw.trim().match(/^(\d{1,2})\s+([A-Za-z]{3,9})$/);
	if (!m) return parseUkStatementDate(dayMonthRaw);

	const day = Number.parseInt(m[1], 10);
	const month = MONTH_LOOKUP[m[2].toLowerCase()];
	if (!month) return null;

	if (periodStart && periodEnd) {
		const startYear = Number.parseInt(periodStart.slice(0, 4), 10);
		const endYear = Number.parseInt(periodEnd.slice(0, 4), 10);
		for (let y = startYear; y <= endYear; y++) {
			const candidate = formatIsoDate(y, month, day);
			if (candidate && candidate >= periodStart && candidate <= periodEnd) {
				return candidate;
			}
		}
		// Slight posting lag outside statement period bounds on cross-year statement
		if (endYear > startYear) {
			const startMonth = Number.parseInt(periodStart.slice(5, 7), 10);
			const chosenYear = month >= startMonth ? startYear : endYear;
			return formatIsoDate(chosenYear, month, day);
		}
		return formatIsoDate(endYear, month, day);
	}

	const singleAnchor = periodEnd ?? periodStart;
	if (singleAnchor) {
		const anchorYear = Number.parseInt(singleAnchor.slice(0, 4), 10);
		const anchorMonth = Number.parseInt(singleAnchor.slice(5, 7), 10);
		// If statement date is Jan and tx month is Dec, tx belongs to prior year
		const inferredYear = anchorMonth <= 2 && month >= 11 ? anchorYear - 1 : anchorYear;
		return formatIsoDate(inferredYear, month, day);
	}

	if (fallbackYear !== null) {
		return formatIsoDate(fallbackYear, month, day);
	}

	return null;
}

export function formatMonthYearLabel(isoMonthOrDate: string): string {
	const m = isoMonthOrDate.match(/^(\d{4})-(\d{2})/);
	if (!m) return isoMonthOrDate;
	const year = Number.parseInt(m[1], 10);
	const monthIdx = Number.parseInt(m[2], 10) - 1;
	if (monthIdx < 0 || monthIdx > 11) return isoMonthOrDate;
	return `${SHORT_MONTH_NAMES[monthIdx]} ${year}`;
}

export function formatShortUkDate(isoDate: string): string {
	const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (!m) return isoDate;
	const year = Number.parseInt(m[1], 10);
	const monthIdx = Number.parseInt(m[2], 10) - 1;
	const day = m[3];
	if (monthIdx < 0 || monthIdx > 11) return isoDate;
	return `${day} ${SHORT_MONTH_NAMES[monthIdx]} ${year}`;
}

export function endOfMonthIso(year: number, month: number): string {
	const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
	return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Computes the UK Self Assessment / MTD ITSA tax year label (e.g. "2019/20")
 * for a calendar ISO-8601 date YYYY-MM-DD (6 April YYYY through 5 April YYYY+1).
 */
export function deriveUkTaxYearFromIsoDate(isoDate: string | null | undefined): string | null {
	if (!isoDate) return null;
	const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!m) return null;
	const year = Number.parseInt(m[1], 10);
	const month = Number.parseInt(m[2], 10);
	const day = Number.parseInt(m[3], 10);
	if (!isValidCalendarDate(year, month, day)) return null;

	const startYear = month < 4 || (month === 4 && day < 6) ? year - 1 : year;
	return `${startYear}/${String(startYear + 1).slice(-2)}`;
}

/**
 * Summarises the UK tax year(s) covered by a statement's dated rows.
 * Selects the tax year containing the majority of dated rows (tie-breaking to the latest)
 * as `primaryTaxYear`, while returning all spanned tax years in chronological order.
 */
export function deriveStatementTaxYearSummary(
	isoDates: ReadonlyArray<string | null | undefined>,
	fallbackTaxYear = '2026/27'
): {
	primaryTaxYear: string;
	taxYears: string[];
	spansMultipleTaxYears: boolean;
} {
	const counts = new Map<string, number>();
	for (const d of isoDates) {
		const ty = deriveUkTaxYearFromIsoDate(d);
		if (!ty) continue;
		counts.set(ty, (counts.get(ty) ?? 0) + 1);
	}

	if (counts.size === 0) {
		return {
			primaryTaxYear: fallbackTaxYear,
			taxYears: [fallbackTaxYear],
			spansMultipleTaxYears: false
		};
	}

	const taxYears = Array.from(counts.keys()).sort();
	let primaryTaxYear = taxYears[taxYears.length - 1];
	let bestCount = -1;
	for (const ty of taxYears) {
		const c = counts.get(ty) ?? 0;
		if (c >= bestCount) {
			bestCount = c;
			primaryTaxYear = ty;
		}
	}

	return {
		primaryTaxYear,
		taxYears,
		spansMultipleTaxYears: taxYears.length > 1
	};
}
