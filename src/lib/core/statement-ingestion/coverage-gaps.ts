// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
import { endOfMonthIso, formatMonthYearLabel, formatShortUkDate } from './money-and-dates';
import type {
	StatementAccountCoverage,
	StatementCoverageAccount,
	StatementCoverageGap,
	StatementPeriodRange,
	StatementTransactionDateRecord
} from './types';

function parseYearMonth(isoDate: string): { year: number; month: number } | null {
	const m = isoDate.match(/^(\d{4})-(\d{2})/);
	if (!m) return null;
	const year = Number.parseInt(m[1], 10);
	const month = Number.parseInt(m[2], 10);
	if (month < 1 || month > 12) return null;
	return { year, month };
}

function addMonthsYm(
	ym: { year: number; month: number },
	delta: number
): { year: number; month: number } {
	const total = ym.year * 12 + (ym.month - 1) + delta;
	const year = Math.floor(total / 12);
	const month = (total % 12) + 1;
	return { year, month };
}

function compareYm(a: { year: number; month: number }, b: { year: number; month: number }): number {
	if (a.year !== b.year) return a.year - b.year;
	return a.month - b.month;
}

function formatYmKey(ym: { year: number; month: number }): string {
	return `${String(ym.year).padStart(4, '0')}-${String(ym.month).padStart(2, '0')}`;
}

/**
 * Pure monthly statement coverage calculator.
 * Honours both individual transaction dates AND explicit uploaded statement ranges
 * [startDate, endDate], preventing false gap alerts on quiet zero-activity months.
 */
export function calculateStatementCoverage(input: {
	accounts: StatementCoverageAccount[];
	transactions: StatementTransactionDateRecord[];
	statementRanges?: StatementPeriodRange[];
	referenceIsoDate: string;
}): StatementAccountCoverage[] {
	const { accounts, transactions, statementRanges = [], referenceIsoDate } = input;
	const refYm = parseYearMonth(referenceIsoDate);
	if (!refYm) {
		throw new Error(`Invalid referenceIsoDate "${referenceIsoDate}"; expected YYYY-MM-DD.`);
	}
	const prevRefYm = addMonthsYm(refYm, -1);

	const txByAccount = new Map<string, string[]>();
	for (const tx of transactions) {
		if (!tx.accountId || !/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) continue;
		const list = txByAccount.get(tx.accountId);
		if (list) list.push(tx.date);
		else txByAccount.set(tx.accountId, [tx.date]);
	}

	const rangesByAccount = new Map<string, StatementPeriodRange[]>();
	for (const range of statementRanges) {
		if (
			!range.accountId ||
			!/^\d{4}-\d{2}-\d{2}$/.test(range.startDate) ||
			!/^\d{4}-\d{2}-\d{2}$/.test(range.endDate)
		) {
			continue;
		}
		const list = rangesByAccount.get(range.accountId);
		if (list) list.push(range);
		else rangesByAccount.set(range.accountId, [range]);
	}

	return accounts.map((acc) => {
		const rawDates = txByAccount.get(acc.id) ?? [];
		const rawRanges = rangesByAccount.get(acc.id) ?? [];
		const accountType = acc.type || 'current';

		if (rawDates.length === 0 && rawRanges.length === 0) {
			return {
				accountId: acc.id,
				accountName: acc.name,
				accountType,
				transactionCount: 0,
				statementRangeCount: 0,
				earliestDate: null,
				latestDate: null,
				status: 'empty',
				gaps: [],
				suggestedAction: 'No statements uploaded yet'
			};
		}

		const coveredMonths = new Set<string>();
		const boundaryDates: string[] = [...rawDates];

		for (const d of rawDates) {
			coveredMonths.add(d.slice(0, 7));
		}

		for (const r of rawRanges) {
			const start = r.startDate <= r.endDate ? r.startDate : r.endDate;
			const end = r.startDate <= r.endDate ? r.endDate : r.startDate;
			boundaryDates.push(start, end);

			let cursor = parseYearMonth(start);
			const endYm = parseYearMonth(end);
			if (cursor && endYm) {
				while (compareYm(cursor, endYm) <= 0) {
					coveredMonths.add(formatYmKey(cursor));
					cursor = addMonthsYm(cursor, 1);
				}
			}
		}

		boundaryDates.sort();
		const earliestDate = boundaryDates[0];
		const latestDate = boundaryDates[boundaryDates.length - 1];
		const earliestYm = parseYearMonth(earliestDate)!;
		const latestYm = parseYearMonth(latestDate)!;

		const gaps: StatementCoverageGap[] = [];

		let cursor = earliestYm;
		let gapStartYm: { year: number; month: number } | null = null;
		let gapEndYm: { year: number; month: number } | null = null;

		while (compareYm(cursor, latestYm) < 0) {
			cursor = addMonthsYm(cursor, 1);
			if (compareYm(cursor, latestYm) === 0) break;

			const ymKey = formatYmKey(cursor);
			if (!coveredMonths.has(ymKey)) {
				if (!gapStartYm) gapStartYm = cursor;
				gapEndYm = cursor;
			} else if (gapStartYm && gapEndYm) {
				const startKey = formatYmKey(gapStartYm);
				const endKey = formatYmKey(gapEndYm);
				const label =
					startKey === endKey
						? `Missing ${formatMonthYearLabel(startKey)}`
						: `Missing ${formatMonthYearLabel(startKey)} – ${formatMonthYearLabel(endKey)}`;
				gaps.push({
					startDate: `${startKey}-01`,
					endDate: endOfMonthIso(gapEndYm.year, gapEndYm.month),
					label,
					type: 'internal_gap'
				});
				gapStartYm = null;
				gapEndYm = null;
			}
		}

		if (gapStartYm && gapEndYm) {
			const startKey = formatYmKey(gapStartYm);
			const endKey = formatYmKey(gapEndYm);
			const label =
				startKey === endKey
					? `Missing ${formatMonthYearLabel(startKey)}`
					: `Missing ${formatMonthYearLabel(startKey)} – ${formatMonthYearLabel(endKey)}`;
			gaps.push({
				startDate: `${startKey}-01`,
				endDate: endOfMonthIso(gapEndYm.year, gapEndYm.month),
				label,
				type: 'internal_gap'
			});
		}

		const isRecent = compareYm(latestYm, prevRefYm) >= 0;
		if (!isRecent) {
			const nextNeededYm = addMonthsYm(latestYm, 1);
			const nextKey = formatYmKey(nextNeededYm);
			gaps.push({
				startDate: `${nextKey}-01`,
				endDate: endOfMonthIso(refYm.year, refYm.month),
				label: `Needs update: ${formatMonthYearLabel(nextKey)} – Present`,
				type: 'tail_gap'
			});
		}

		const hasInternal = gaps.some((g) => g.type === 'internal_gap');
		const hasTail = gaps.some((g) => g.type === 'tail_gap');

		let status: StatementAccountCoverage['status'] = 'up_to_date';
		let suggestedAction = `Up to date (through ${formatShortUkDate(latestDate)})`;

		if (hasInternal) {
			status = 'has_gaps';
			const internalLabels = gaps
				.filter((g) => g.type === 'internal_gap')
				.map((g) => g.label)
				.join(', ');
			suggestedAction = hasTail ? `${internalLabels} (and needs recent statement)` : internalLabels;
		} else if (hasTail) {
			status = 'needs_update';
			const tailGap = gaps.find((g) => g.type === 'tail_gap');
			suggestedAction = tailGap ? tailGap.label : 'Upload latest statement';
		}

		return {
			accountId: acc.id,
			accountName: acc.name,
			accountType,
			transactionCount: rawDates.length,
			statementRangeCount: rawRanges.length,
			earliestDate,
			latestDate,
			status,
			gaps,
			suggestedAction
		};
	});
}
