// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
import { parseMoneyToPence, parseUkStatementDate, sanitizeStatementText } from './money-and-dates';
import { reconcileStatementChecksum } from './pdf-table-reconciler';
import type {
	StatementColumnMapping,
	StatementDirection,
	StatementParseOutput,
	StatementTransactionRow
} from './types';

export interface ParsedCsvTable {
	headers: string[];
	rows: Record<string, string>[];
}

/**
 * Pure RFC-4180 CSV/TSV parser supporting UTF-8 BOM, quoted fields with embedded commas/newlines,
 * and automatic comma/semicolon/tab delimiter detection.
 */
export function parseCsvRecords(csvText: string): ParsedCsvTable {
	const cleaned = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
	if (!cleaned.trim()) return { headers: [], rows: [] };

	const firstLineEnd = cleaned.indexOf('\n');
	const firstLine = firstLineEnd >= 0 ? cleaned.slice(0, firstLineEnd) : cleaned;
	const tabCount = (firstLine.match(/\t/g) || []).length;
	const semiCount = (firstLine.match(/;/g) || []).length;
	const commaCount = (firstLine.match(/,/g) || []).length;
	const delimiter =
		tabCount > commaCount && tabCount >= semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

	const matrix: string[][] = [];
	let currentRow: string[] = [];
	let currentField = '';
	let inQuotes = false;

	for (let i = 0; i < cleaned.length; i++) {
		const ch = cleaned[i];
		if (inQuotes) {
			if (ch === '"') {
				if (cleaned[i + 1] === '"') {
					currentField += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				currentField += ch;
			}
		} else if (ch === '"') {
			inQuotes = true;
		} else if (ch === delimiter) {
			currentRow.push(currentField);
			currentField = '';
		} else if (ch === '\r') {
			if (cleaned[i + 1] === '\n') i++;
			currentRow.push(currentField);
			currentField = '';
			if (currentRow.some((cell) => cell.trim().length > 0)) {
				matrix.push(currentRow);
			}
			currentRow = [];
		} else if (ch === '\n') {
			currentRow.push(currentField);
			currentField = '';
			if (currentRow.some((cell) => cell.trim().length > 0)) {
				matrix.push(currentRow);
			}
			currentRow = [];
		} else {
			currentField += ch;
		}
	}

	if (currentField.length > 0 || currentRow.length > 0) {
		currentRow.push(currentField);
		if (currentRow.some((cell) => cell.trim().length > 0)) {
			matrix.push(currentRow);
		}
	}

	if (matrix.length === 0) return { headers: [], rows: [] };

	// Skip leading bank metadata preamble rows before the actual header row (common in Santander/HSBC/Barclays)
	let headerRowIdx = 0;
	for (let i = 0; i < Math.min(matrix.length, 10); i++) {
		const nonEmpty = matrix[i].filter((c) => c.trim().length > 0);
		const joinedLower = nonEmpty.join(' | ').toLowerCase();
		if (
			nonEmpty.length >= 3 &&
			(joinedLower.includes('date') || joinedLower.includes('started')) &&
			(joinedLower.includes('amount') ||
				joinedLower.includes('debit') ||
				joinedLower.includes('money out') ||
				joinedLower.includes('paid out') ||
				joinedLower.includes('value'))
		) {
			headerRowIdx = i;
			break;
		}
	}

	const headers = matrix[headerRowIdx].map((h) => h.trim());
	const rows: Record<string, string>[] = [];

	for (let r = headerRowIdx + 1; r < matrix.length; r++) {
		const rawCells = matrix[r];
		if (rawCells.every((c) => c.trim().length === 0)) continue;
		const record: Record<string, string> = {};
		for (let c = 0; c < headers.length; c++) {
			const key = headers[c];
			if (!key) continue;
			record[key] = (rawCells[c] ?? '').trim();
		}
		rows.push(record);
	}

	return { headers, rows };
}

function getField(row: Record<string, string>, candidates: string[]): string | undefined {
	for (const candidate of candidates) {
		if (row[candidate] !== undefined && row[candidate] !== '') {
			return row[candidate];
		}
		const lower = candidate.toLowerCase();
		for (const key of Object.keys(row)) {
			if (key.trim().toLowerCase() === lower && row[key] !== '') {
				return row[key];
			}
		}
	}
	return undefined;
}

function parseSplitDebitCredit(
	debitRaw: string | undefined,
	creditRaw: string | undefined
): { amountPence: number; direction: StatementDirection } | null {
	const debitPence = parseMoneyToPence(debitRaw);
	const creditPence = parseMoneyToPence(creditRaw);

	if (debitPence !== null && Math.abs(debitPence) > 0) {
		return { amountPence: Math.abs(debitPence), direction: 'debit' };
	}
	if (creditPence !== null && Math.abs(creditPence) > 0) {
		return { amountPence: Math.abs(creditPence), direction: 'credit' };
	}
	return null;
}

export interface UkBankCsvProfile {
	name: string;
	aliases: string[];
	detect: (headers: string[]) => boolean;
	normaliseRow: (row: Record<string, string>) => StatementTransactionRow | null;
}

export const UK_BANK_CSV_PROFILES: UkBankCsvProfile[] = [
	{
		name: 'Monzo',
		aliases: ['monzo', 'monzo business', 'monzo personal'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			return (
				lower.includes('transaction id') &&
				lower.includes('date') &&
				(lower.includes('money out') || lower.includes('emoji') || lower.includes('local amount'))
			);
		},
		normaliseRow: (row) => {
			const date = parseUkStatementDate(getField(row, ['Date']));
			const name = getField(row, ['Name']) || '';
			const notes = getField(row, ['Notes and #tags', 'Notes', 'Description']) || '';
			const txId = getField(row, ['Transaction ID']) || null;
			const split = parseSplitDebitCredit(
				getField(row, ['Money Out']),
				getField(row, ['Money In'])
			);
			const signedAmount = parseMoneyToPence(getField(row, ['Amount']));
			const resolved =
				split ??
				(signedAmount !== null && signedAmount !== 0
					? {
							amountPence: Math.abs(signedAmount),
							direction: (signedAmount < 0 ? 'debit' : 'credit') as StatementDirection
						}
					: null);
			if (!resolved) return null;

			const cleanName = sanitizeStatementText(name);
			const cleanNotes = sanitizeStatementText(notes);
			const description =
				[cleanName, cleanNotes].filter(Boolean).join(' - ') || 'Monzo Transaction';

			return {
				date,
				description,
				counterparty: cleanName || null,
				reference: cleanNotes || null,
				amountPence: resolved.amountPence,
				direction: resolved.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: txId ? sanitizeStatementText(txId) : null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid Monzo transaction date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'Revolut',
		aliases: ['revolut', 'revolut business', 'revolut pro'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			return (
				(lower.includes('started date') || lower.includes('completed date')) &&
				lower.includes('description') &&
				lower.includes('amount') &&
				(lower.includes('state') || lower.includes('product') || lower.includes('fee'))
			);
		},
		normaliseRow: (row) => {
			const state = (getField(row, ['State']) || 'COMPLETED').toUpperCase();
			if (
				state === 'REVERTED' ||
				state === 'DECLINED' ||
				state === 'FAILED' ||
				state === 'CANCELLED'
			) {
				return null;
			}
			const rawDate = getField(row, ['Completed Date', 'Started Date', 'Date']);
			const date = parseUkStatementDate(rawDate);
			const signedPence = parseMoneyToPence(getField(row, ['Amount', 'Total amount']));
			const feePence = parseMoneyToPence(getField(row, ['Fee'])) ?? 0;
			if (signedPence === null) return null;

			// Revolut reports Amount before Fee; net account movement includes fee deduction
			const netSignedPence = signedPence - Math.abs(feePence);
			if (netSignedPence === 0) return null;

			const desc = sanitizeStatementText(getField(row, ['Description']) || 'Revolut Transaction');
			const ref = getField(row, ['Reference']);

			return {
				date,
				description: desc,
				counterparty: desc,
				reference: ref ? sanitizeStatementText(ref) : null,
				amountPence: Math.abs(netSignedPence),
				direction: netSignedPence < 0 ? 'debit' : 'credit',
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: getField(row, ['ID']) ?? null,
				needsReview: date === null || state === 'PENDING',
				warning:
					date === null
						? 'Missing Revolut completed date'
						: state === 'PENDING'
							? 'Pending Revolut transaction'
							: null,
				rawRow: row
			};
		}
	},
	{
		name: 'Starling',
		aliases: ['starling', 'starling bank'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			const hasEntity =
				lower.includes('counter party') ||
				lower.includes('spending category') ||
				lower.includes('transactionid') ||
				lower.includes('transaction id');
			const hasAmount = lower.some((h) => h.includes('amount (gbp)') || h === 'amount');
			return hasEntity && hasAmount && !lower.includes('money out');
		},
		normaliseRow: (row) => {
			const signedPence = parseMoneyToPence(getField(row, ['Amount (GBP)', 'Amount']));
			if (signedPence === null || signedPence === 0) return null;
			const date = parseUkStatementDate(getField(row, ['Date', 'Transaction Date']));
			const counterParty = sanitizeStatementText(
				getField(row, ['Counter Party', 'CounterParty']) || ''
			);
			const reference = sanitizeStatementText(getField(row, ['Reference']) || '');
			const description =
				[counterParty, reference].filter(Boolean).join(' - ') ||
				sanitizeStatementText(getField(row, ['Description']) || 'Starling Transaction');

			return {
				date,
				description,
				counterparty: counterParty || null,
				reference: reference || null,
				amountPence: Math.abs(signedPence),
				direction: signedPence < 0 ? 'debit' : 'credit',
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance (GBP)', 'Balance'])),
				externalId: getField(row, ['Transaction ID', 'TransactionID']) ?? null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid Starling date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'Tide',
		aliases: ['tide', 'wise', 'transferwise'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			return (
				(lower.includes('transaction id') || lower.includes('transferwise id')) &&
				(lower.includes('paid in') ||
					lower.includes('paid out') ||
					lower.includes('payer name') ||
					lower.includes('payee name'))
			);
		},
		normaliseRow: (row) => {
			const date = parseUkStatementDate(getField(row, ['Date', 'Transaction Date']));
			const split = parseSplitDebitCredit(
				getField(row, ['Paid out', 'Paid Out']),
				getField(row, ['Paid in', 'Paid In'])
			);
			const signed = parseMoneyToPence(getField(row, ['Amount']));
			const resolved =
				split ??
				(signed !== null && signed !== 0
					? {
							amountPence: Math.abs(signed),
							direction: (signed < 0 ? 'debit' : 'credit') as StatementDirection
						}
					: null);
			if (!resolved) return null;

			const party = sanitizeStatementText(
				getField(row, ['Payee Name', 'Payer Name', 'Merchant']) || ''
			);
			const desc = sanitizeStatementText(
				getField(row, ['Transaction description', 'Description', 'Payment Reference']) ||
					party ||
					'Tide Transaction'
			);

			return {
				date,
				description: desc,
				counterparty: party || null,
				reference: getField(row, ['Payment Reference', 'Reference']) ?? null,
				amountPence: resolved.amountPence,
				direction: resolved.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Running Balance', 'Balance'])),
				externalId: getField(row, ['Transaction ID', 'TransferWise ID']) ?? null,
				needsReview: date === null,
				warning: date === null ? 'Missing Tide/Wise transaction date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'Bank of Scotland',
		aliases: ['bank of scotland', 'lloyds', 'halifax'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			return (
				lower.includes('transaction date') &&
				lower.includes('debit amount') &&
				lower.includes('credit amount')
			);
		},
		normaliseRow: (row) => {
			const split = parseSplitDebitCredit(
				getField(row, ['Debit Amount', 'Debit amount']),
				getField(row, ['Credit Amount', 'Credit amount'])
			);
			if (!split) return null;
			const date = parseUkStatementDate(getField(row, ['Transaction Date', 'Date']));
			const desc = sanitizeStatementText(
				getField(row, ['Transaction Description', 'Description']) || 'Bank of Scotland Transaction'
			);
			return {
				date,
				description: desc,
				counterparty: desc,
				reference: null,
				amountPence: split.amountPence,
				direction: split.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid transaction date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'TSB',
		aliases: ['tsb', 'lloyds bank', 'halifax bank'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			const hasDate = lower.includes('transaction date') || lower.includes('date');
			const hasDebit = lower.some((h) => h.includes('debit'));
			const hasTypeOrSort = lower.some(
				(h) => h.includes('transaction type') || h.includes('sort code')
			);
			return hasDate && hasDebit && hasTypeOrSort;
		},
		normaliseRow: (row) => {
			const split = parseSplitDebitCredit(
				getField(row, ['Debit Amount', 'Debit amount', 'Debit']),
				getField(row, ['Credit Amount', 'Credit amount', 'Credit'])
			);
			if (!split) return null;
			const date = parseUkStatementDate(
				getField(row, ['Transaction Date', 'Transaction date', 'Date'])
			);
			const desc = sanitizeStatementText(
				getField(row, ['Transaction Description', 'Transaction description', 'Description']) ||
					'TSB Transaction'
			);
			return {
				date,
				description: desc,
				counterparty: desc,
				reference: null,
				amountPence: split.amountPence,
				direction: split.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid TSB date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'RBS',
		aliases: ['rbs', 'natwest', 'royal bank of scotland', 'ulster bank'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			const isBankline =
				lower.some((h) => h.includes('narrative #1')) &&
				lower.some((h) => h.includes('account alias') || h.includes('account number'));
			const isRetail =
				(lower.includes('date') || lower.includes('transaction date')) &&
				lower.some((h) => h.includes('account name') || h.includes('account number')) &&
				lower.some((h) => h.includes('value') || h.includes('narrative'));
			return isBankline || isRetail;
		},
		normaliseRow: (row) => {
			const date = parseUkStatementDate(getField(row, ['Date', 'Transaction Date']));
			const narratives = [
				getField(row, ['Narrative #1', 'Narrative 1']),
				getField(row, ['Narrative #2', 'Narrative 2']),
				getField(row, ['Narrative #3', 'Narrative 3']),
				getField(row, ['Narrative #4', 'Narrative 4'])
			]
				.filter((s): s is string => Boolean(s && s.trim()))
				.map(sanitizeStatementText);

			const description =
				narratives.join(' ') ||
				sanitizeStatementText(
					getField(row, ['Description', 'Transaction Description']) || 'RBS Transaction'
				);

			const split = parseSplitDebitCredit(
				getField(row, ['Debit', 'Debit Amount']),
				getField(row, ['Credit', 'Credit Amount'])
			);
			const valueSigned = parseMoneyToPence(getField(row, ['Value', 'Amount']));
			const resolved =
				split ??
				(valueSigned !== null && valueSigned !== 0
					? {
							amountPence: Math.abs(valueSigned),
							direction: (valueSigned < 0 ? 'debit' : 'credit') as StatementDirection
						}
					: null);
			if (!resolved) return null;

			return {
				date,
				description,
				counterparty: narratives[0] ?? description,
				reference: narratives[1] ?? null,
				amountPence: resolved.amountPence,
				direction: resolved.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid RBS/NatWest date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'Barclays',
		aliases: ['barclays', 'barclays business'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			return (
				lower.includes('subcategory') &&
				lower.includes('memo') &&
				lower.includes('amount') &&
				lower.includes('date')
			);
		},
		normaliseRow: (row) => {
			const signed = parseMoneyToPence(getField(row, ['Amount']));
			if (signed === null || signed === 0) return null;
			const date = parseUkStatementDate(getField(row, ['Date']));
			const memo = sanitizeStatementText(
				getField(row, ['Memo', 'Description']) || 'Barclays Transaction'
			);
			return {
				date,
				description: memo,
				counterparty: memo,
				reference: getField(row, ['Number']) ?? null,
				amountPence: Math.abs(signed),
				direction: signed < 0 ? 'debit' : 'credit',
				runningBalancePence: null,
				externalId: null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid Barclays date' : null,
				rawRow: row
			};
		}
	},
	{
		name: 'Santander',
		aliases: ['santander', 'hsbc', 'first direct', 'metro bank', 'nationwide'],
		detect: (headers) => {
			const lower = headers.map((h) => h.toLowerCase());
			const hasDate = lower.includes('date') || lower.includes('transaction date');
			const hasDesc = lower.includes('description') || lower.includes('merchant/description');
			const hasMoney =
				lower.includes('money in') || lower.includes('paid in') || lower.includes('amount');
			return hasDate && hasDesc && hasMoney;
		},
		normaliseRow: (row) => {
			const date = parseUkStatementDate(getField(row, ['Date', 'Transaction Date']));
			const split = parseSplitDebitCredit(
				getField(row, ['Money out', 'Money Out', 'Paid out', 'Paid Out', 'Debit']),
				getField(row, ['Money in', 'Money In', 'Paid in', 'Paid In', 'Credit'])
			);
			const signed = parseMoneyToPence(getField(row, ['Amount']));
			const resolved =
				split ??
				(signed !== null && signed !== 0
					? {
							amountPence: Math.abs(signed),
							direction: (signed < 0 ? 'debit' : 'credit') as StatementDirection
						}
					: null);
			if (!resolved) return null;
			const desc = sanitizeStatementText(
				getField(row, ['Description', 'Merchant/Description']) || 'Bank Transaction'
			);
			return {
				date,
				description: desc,
				counterparty: desc,
				reference: null,
				amountPence: resolved.amountPence,
				direction: resolved.direction,
				runningBalancePence: parseMoneyToPence(getField(row, ['Balance'])),
				externalId: null,
				needsReview: date === null,
				warning: date === null ? 'Missing or invalid date' : null,
				rawRow: row
			};
		}
	}
];

function normaliseWithCustomMapping(
	row: Record<string, string>,
	mapping: StatementColumnMapping
): StatementTransactionRow | null {
	const rawDate = mapping.dateCol ? row[mapping.dateCol] : undefined;
	const date = parseUkStatementDate(rawDate);
	const split = parseSplitDebitCredit(
		mapping.debitCol ? row[mapping.debitCol] : undefined,
		mapping.creditCol ? row[mapping.creditCol] : undefined
	);
	const signed = mapping.amountCol ? parseMoneyToPence(row[mapping.amountCol]) : null;

	let resolved: { amountPence: number; direction: StatementDirection } | null = split;
	if (!resolved && signed !== null && signed !== 0) {
		let direction: StatementDirection = signed < 0 ? 'debit' : 'credit';
		if (mapping.typeCol && row[mapping.typeCol]) {
			const t = row[mapping.typeCol].toLowerCase();
			if (t.includes('debit') || t.includes('out') || t === 'dr') direction = 'debit';
			else if (t.includes('credit') || t.includes('in') || t === 'cr') direction = 'credit';
		}
		resolved = { amountPence: Math.abs(signed), direction };
	}
	if (!resolved) return null;

	const counterparty = mapping.counterpartyCol
		? sanitizeStatementText(row[mapping.counterpartyCol] ?? '')
		: '';
	const reference = mapping.referenceCol
		? sanitizeStatementText(row[mapping.referenceCol] ?? '')
		: '';
	const description = mapping.descriptionCol
		? sanitizeStatementText(row[mapping.descriptionCol] ?? '')
		: [counterparty, reference].filter(Boolean).join(' - ') || 'Bank Transaction';

	return {
		date,
		description: description || 'Bank Transaction',
		counterparty: counterparty || null,
		reference: reference || null,
		amountPence: resolved.amountPence,
		direction: resolved.direction,
		runningBalancePence: mapping.balanceCol ? parseMoneyToPence(row[mapping.balanceCol]) : null,
		externalId: mapping.externalIdCol
			? sanitizeStatementText(row[mapping.externalIdCol] ?? '') || null
			: null,
		needsReview: date === null,
		warning: date === null ? `Unparseable date "${rawDate ?? ''}"` : null,
		rawRow: row
	};
}

export function inferCsvColumnMapping(headers: string[]): StatementColumnMapping | null {
	const findCol = (patterns: RegExp[]): string | null => {
		for (const p of patterns) {
			const match = headers.find((h) => p.test(h.trim()));
			if (match) return match;
		}
		return null;
	};

	const dateCol = findCol([/^(?:transaction\s+)?date$/i, /date/i]);
	const descriptionCol = findCol([
		/^(?:transaction\s+)?description$/i,
		/^narrative/i,
		/^memo$/i,
		/^details$/i,
		/^name$/i
	]);
	const counterpartyCol = findCol([/counter\s*party/i, /payee/i, /merchant/i]);
	const referenceCol = findCol([/reference/i, /notes/i]);
	const debitCol = findCol([/debit/i, /money\s*out/i, /paid\s*out/i, /withdrawn/i]);
	const creditCol = findCol([/credit/i, /money\s*in/i, /paid\s*in/i]);
	const amountCol = findCol([/^amount/i, /^value$/i]);
	const balanceCol = findCol([/balance/i]);
	const externalIdCol = findCol([/^transaction\s*id$/i, /^id$/i]);

	if (!dateCol || (!amountCol && !debitCol && !creditCol)) {
		return null;
	}

	return {
		dateCol,
		descriptionCol,
		counterpartyCol,
		referenceCol,
		debitCol,
		creditCol,
		amountCol,
		balanceCol,
		externalIdCol
	};
}

/**
 * Infers the canonical UK bank brand from a 6-digit UK sort code
 * (handling leading spreadsheet apostrophes such as `'80-45-12`).
 */
export function inferUkBankFromSortCode(rawSortCode: string | null | undefined): string | null {
	if (!rawSortCode) return null;
	const digits = rawSortCode.replace(/[^0-9]/g, '');
	if (digits.length < 6) return null;

	if (digits.startsWith('040004')) return 'Monzo';
	if (digits.startsWith('608371')) return 'Starling';
	if (digits.startsWith('0406') || digits.startsWith('236972')) return 'Tide';
	if (digits.startsWith('80')) return 'Bank of Scotland';
	if (digits.startsWith('11')) return 'Halifax';
	if (digits.startsWith('30') || digits.startsWith('77')) return 'Lloyds';
	if (digits.startsWith('87')) return 'TSB';
	if (digits.startsWith('83')) return 'RBS';
	if (digits.startsWith('60') || /^5[0-9]/.test(digits)) return 'NatWest';
	if (digits.startsWith('20')) return 'Barclays';
	if (digits.startsWith('40')) return 'HSBC';
	if (digits.startsWith('09')) return 'Santander';
	return null;
}

function inferUkBankFromFileName(fileName: string | undefined): string | null {
	if (!fileName) return null;
	if (/(?:^|[^a-z])bos(?:[^a-z]|$)|bank[\s_-]*of[\s_-]*scotland/i.test(fileName)) {
		return 'Bank of Scotland';
	}
	if (/\bhalifax\b/i.test(fileName)) return 'Halifax';
	if (/\blloyds\b/i.test(fileName)) return 'Lloyds';
	if (/\btsb\b/i.test(fileName)) return 'TSB';
	if (/\bmonzo\b/i.test(fileName)) return 'Monzo';
	if (/\bstarling\b/i.test(fileName)) return 'Starling';
	if (/\brevolut\b/i.test(fileName)) return 'Revolut';
	if (/\btide\b/i.test(fileName)) return 'Tide';
	if (/\bnatwest\b/i.test(fileName)) return 'NatWest';
	if (/\brbs\b|royal[\s_-]*bank[\s_-]*of[\s_-]*scotland/i.test(fileName)) return 'RBS';
	if (/\bbarclays\b/i.test(fileName)) return 'Barclays';
	if (/\bhsbc\b/i.test(fileName)) return 'HSBC';
	if (/\bsantander\b/i.test(fileName)) return 'Santander';
	return null;
}

/**
 * Tier 1 + Tier 3 CSV statement parser.
 */
export function parseBankStatementCsv(
	csvText: string,
	options?: {
		selectedBank?: string;
		fileName?: string;
		customMapping?: StatementColumnMapping;
	}
): StatementParseOutput {
	const { headers, rows: rawRows } = parseCsvRecords(csvText);
	const warnings: string[] = [];

	if (headers.length === 0) {
		throw new Error('CSV file contains no header row.');
	}

	let sortCodeBrand: string | null = null;
	for (const r of rawRows) {
		const rawSc = getField(r, ['Sort Code', 'Sort code', 'Account Sort Code']);
		if (rawSc) {
			sortCodeBrand = inferUkBankFromSortCode(rawSc);
			if (sortCodeBrand) break;
		}
	}
	const fileNameBrand = inferUkBankFromFileName(options?.fileName);
	const resolvedBrandHint = options?.selectedBank?.trim() || sortCodeBrand || fileNameBrand || null;

	let profile: UkBankCsvProfile | undefined;
	if (resolvedBrandHint && !options?.customMapping) {
		const wanted = resolvedBrandHint.toLowerCase();
		const candidate = UK_BANK_CSV_PROFILES.find(
			(p) => p.name.toLowerCase() === wanted || p.aliases.includes(wanted)
		);
		if (candidate && (options?.selectedBank || candidate.detect(headers))) {
			profile = candidate;
		}
	}
	if (!profile && !options?.customMapping) {
		profile = UK_BANK_CSV_PROFILES.find((p) => p.detect(headers));
	}

	let rows: StatementTransactionRow[];
	let bankName = resolvedBrandHint ?? profile?.name ?? 'Custom CSV';

	if (options?.customMapping) {
		rows = rawRows
			.map((r) => normaliseWithCustomMapping(r, options.customMapping!))
			.filter((r): r is StatementTransactionRow => r !== null);
	} else if (profile) {
		rows = rawRows
			.map((r) => profile!.normaliseRow(r))
			.filter((r): r is StatementTransactionRow => r !== null);
	} else {
		const inferred = inferCsvColumnMapping(headers);
		if (!inferred) {
			throw new Error(`Unrecognised bank format. Headers found: ${headers.join(', ')}`);
		}
		bankName = 'Mapped CSV';
		warnings.push(
			'Used inferred column mapping; verify debit and credit directions before posting.'
		);
		rows = rawRows
			.map((r) => normaliseWithCustomMapping(r, inferred))
			.filter((r): r is StatementTransactionRow => r !== null);
	}

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();
	const rowsMissingDates = rows.filter((r) => r.date === null).length;
	if (rowsMissingDates > 0) {
		warnings.push(`${rowsMissingDates} row(s) had unparseable dates and require manual review.`);
	}

	// Derive opening/closing balances and run penny checksum when CSV includes running balances
	const rowsWithBalance = rows.filter((r) => r.runningBalancePence !== null);
	let openingBalancePence: number | null = null;
	let closingBalancePence: number | null = null;
	let reconciledExact: boolean | null = null;
	let discrepancyPence = 0;

	if (rowsWithBalance.length > 0) {
		const signedMovement = (r: StatementTransactionRow): number =>
			r.direction === 'credit' ? r.amountPence : -r.amountPence;

		let isReversed = false;
		const datedRows = rows.filter((r) => r.date !== null);
		if (datedRows.length >= 2) {
			const firstDate = datedRows[0].date!;
			const lastDate = datedRows[datedRows.length - 1].date!;
			if (firstDate > lastDate) {
				isReversed = true;
			} else if (firstDate === lastDate && rowsWithBalance.length >= 2) {
				const r0 = rowsWithBalance[0];
				const r1 = rowsWithBalance[1];
				const forwardMatches =
					r1.runningBalancePence! - r0.runningBalancePence! === signedMovement(r1);
				const reverseMatches =
					r0.runningBalancePence! - r1.runningBalancePence! === signedMovement(r0);
				if (!forwardMatches && reverseMatches) {
					isReversed = true;
				}
			}
		} else if (rowsWithBalance.length >= 2) {
			const r0 = rowsWithBalance[0];
			const r1 = rowsWithBalance[1];
			const forwardMatches =
				r1.runningBalancePence! - r0.runningBalancePence! === signedMovement(r1);
			const reverseMatches =
				r0.runningBalancePence! - r1.runningBalancePence! === signedMovement(r0);
			if (!forwardMatches && reverseMatches) {
				isReversed = true;
			}
		}

		const orderedRows = isReversed ? [...rows].reverse() : rows;
		const firstRow = orderedRows[0];
		const lastBalancedRow = [...orderedRows]
			.reverse()
			.find((r) => r.runningBalancePence !== null);

		if (lastBalancedRow && lastBalancedRow.runningBalancePence !== null) {
			closingBalancePence = lastBalancedRow.runningBalancePence;
		}
		if (firstRow && firstRow.runningBalancePence !== null) {
			openingBalancePence = firstRow.runningBalancePence - signedMovement(firstRow);
		}

		const checksum = reconcileStatementChecksum({
			rows: orderedRows,
			openingBalancePence,
			closingBalancePence
		});
		reconciledExact = checksum.reconciledExact;
		discrepancyPence = checksum.discrepancyPence;

		if (reconciledExact === false) {
			warnings.push(
				`CSV running balance mismatch of ${discrepancyPence}p between opening and closing balance.`
			);
		}
	}

	return {
		bankName,
		format: 'csv',
		periodStart: validDates[0] ?? null,
		periodEnd: validDates[validDates.length - 1] ?? null,
		openingBalancePence,
		closingBalancePence,
		reconciledExact,
		discrepancyPence,
		rows,
		warnings,
		detectedHeaders: headers
	};
}
