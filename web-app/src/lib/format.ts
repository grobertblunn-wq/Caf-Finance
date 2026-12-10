/**
 * Pure formatting and export helpers shared across Spill The Beans modules.
 */

function toFiniteNumber(value: number | string | null | undefined): number {
	if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
	if (value === null || value === undefined || value === '') return 0;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : 0;
}

export interface FormatGbpOptions {
	decimals?: number;
	signed?: boolean;
	compact?: boolean;
}

export function formatGBP(
	value: number | string | null | undefined,
	options: FormatGbpOptions = {}
): string {
	const num = toFiniteNumber(value);
	const { decimals = 2, signed = false, compact = false } = options;

	if (compact) {
		const abs = Math.abs(num);
		const sign = num < 0 ? '-' : signed && num > 0 ? '+' : '';
		if (abs >= 1_000_000) {
			return `${sign}£${(abs / 1_000_000).toFixed(1)}m`;
		}
		if (abs >= 1_000) {
			return `${sign}£${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
		}
		return `${sign}£${abs.toFixed(0)}`;
	}

	const formatted = new Intl.NumberFormat('en-GB', {
		style: 'currency',
		currency: 'GBP',
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	}).format(Math.abs(num));

	if (num < 0) return `-${formatted}`;
	if (signed && num > 0) return `+${formatted}`;
	return formatted;
}

export function formatPct(
	value: number | string | null | undefined,
	decimals = 1,
	signed = false
): string {
	const num = toFiniteNumber(value);
	const sign = signed && num > 0 ? '+' : '';
	return `${sign}${num.toFixed(decimals)}%`;
}

export function formatNumber(value: number | string | null | undefined, decimals = 0): string {
	const num = toFiniteNumber(value);
	return new Intl.NumberFormat('en-GB', {
		minimumFractionDigits: decimals,
		maximumFractionDigits: decimals
	}).format(num);
}

export interface FormatUkDateOptions {
	includeTime?: boolean;
	shortMonth?: boolean;
}

export function formatUKDate(
	value: string | Date | null | undefined,
	options: FormatUkDateOptions = {}
): string {
	if (!value) return '—';
	const { includeTime = false, shortMonth = true } = options;

	let date: Date;
	if (value instanceof Date) {
		date = value;
	} else if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
		const [y, m, d] = value.trim().split('-').map(Number);
		date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	} else {
		date = new Date(value);
	}

	if (Number.isNaN(date.getTime())) return String(value);

	if (includeTime) {
		return new Intl.DateTimeFormat('en-GB', {
			day: '2-digit',
			month: shortMonth ? 'short' : '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(date);
	}

	return new Intl.DateTimeFormat('en-GB', {
		day: '2-digit',
		month: shortMonth ? 'short' : '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(date);
}

export function formatTemp(value: number | string | null | undefined): string {
	if (value === null || value === undefined || value === '') return '—';
	const num = toFiniteNumber(value);
	return `${num.toFixed(1)}°C`;
}

function escapeCsvCell(value: unknown): string {
	if (value === null || value === undefined) return '';
	const raw =
		value instanceof Date
			? value.toISOString()
			: typeof value === 'object'
				? JSON.stringify(value)
				: String(value);
	if (/[",\r\n]/.test(raw)) {
		return `"${raw.replaceAll('"', '""')}"`;
	}
	return raw;
}

export interface CsvColumn<T extends Record<string, unknown>> {
	key: keyof T & string;
	label: string;
}

export function toCsv<T extends Record<string, unknown>>(
	rows: readonly T[],
	columns?: readonly CsvColumn<T>[]
): string {
	if (rows.length === 0 && (!columns || columns.length === 0)) {
		return '';
	}

	const cols: readonly CsvColumn<T>[] =
		columns && columns.length > 0
			? columns
			: Object.keys(rows[0] ?? {}).map((key) => ({
					key: key as keyof T & string,
					label: key
				}));

	const headerLine = cols.map((c) => escapeCsvCell(c.label)).join(',');
	const bodyLines = rows.map((row) => cols.map((c) => escapeCsvCell(row[c.key])).join(','));
	return [headerLine, ...bodyLines].join('\r\n');
}

export function downloadFile(
	content: string,
	filename: string,
	mimeType = 'text/csv;charset=utf-8'
): void {
	if (typeof document === 'undefined' || typeof URL === 'undefined') return;
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}
