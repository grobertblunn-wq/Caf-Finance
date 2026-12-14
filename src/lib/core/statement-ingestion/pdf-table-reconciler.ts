// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
import {
	parseMoneyToPence,
	parseUkStatementDate,
	resolveDayMonthWithPeriod,
	sanitizeStatementText
} from './money-and-dates';
import { redactStatementDiagnostic } from './diagnostics-redactor';
import type {
	PdfPageInput,
	StatementDirection,
	StatementParseOutput,
	StatementTransactionRow
} from './types';

const STARLING_TRANSACTION_TYPES = [
	'ONLINE PAYMENT',
	'CONTACTLESS',
	'DIRECT DEBIT',
	'TRANSFER',
	'CARD SUBSCRIPTION',
	'FASTER PAYMENT',
	'CHIP & PIN'
] as const;

const MAX_SUBSET_SUM_TX_PER_DAY = 14;

export function isRbsPdfStatement(pdfText: string): boolean {
	const upper = pdfText.toUpperCase();
	return (
		(upper.includes('ROYAL BANK OF SCOTLAND') ||
			upper.includes('NATWEST') ||
			upper.includes('RBS.CO.UK') ||
			upper.includes('RBOSGB') ||
			upper.includes('SELECT ACCOUNT')) &&
		(upper.includes('WITHDRAWN') || upper.includes('PAID IN') || upper.includes('BROUGHT FORWARD'))
	);
}

export function isStarlingPdfStatement(pdfText: string): boolean {
	const upper = pdfText.toUpperCase();
	return (
		(upper.includes('STARLING BANK') ||
			upper.includes('STARLINGBANK.COM') ||
			upper.includes('GB53SRLG')) &&
		(upper.includes('PAYMENTS IN') ||
			upper.includes('PAYMENTS OUT') ||
			upper.includes('MONEY IN') ||
			upper.includes('END OF DAY') ||
			upper.includes('OPENING BALANCE'))
	);
}

export function getRbsDiagnostics(pdfText: string): string {
	if (!pdfText || pdfText.trim().length === 0) {
		return 'Extracted PDF text is empty (0 characters). The PDF may be a scanned image without OCR, or password-protected.';
	}
	const upper = pdfText.toUpperCase();
	const hasBankHeader =
		upper.includes('ROYAL BANK OF SCOTLAND') ||
		upper.includes('NATWEST') ||
		upper.includes('RBS.CO.UK') ||
		upper.includes('RBOSGB') ||
		upper.includes('SELECT ACCOUNT');
	const hasTxHeaders =
		upper.includes('WITHDRAWN') || upper.includes('PAID IN') || upper.includes('BROUGHT FORWARD');

	const preview = redactStatementDiagnostic(pdfText, 150);
	if (!hasBankHeader && !hasTxHeaders) {
		return `PDF text (${pdfText.length} chars) missing both bank branding and transaction headers. Redacted preview: "${preview}"`;
	}
	if (!hasBankHeader) {
		return `PDF contains statement headers but missing RBS/NatWest branding. Redacted preview: "${preview}"`;
	}
	if (!hasTxHeaders) {
		return 'RBS/NatWest branding detected, but transaction column headers (Withdrawn/Paid In/Brought Forward) were missing.';
	}
	return `RBS/NatWest PDF format recognised, but 0 transaction rows could be matched. Text length: ${pdfText.length} chars.`;
}

export function getStarlingDiagnostics(pdfText: string): string {
	if (!pdfText || pdfText.trim().length === 0) {
		return 'Extracted PDF text is empty (0 characters). The PDF may be a scanned image without OCR, or password-protected.';
	}
	const upper = pdfText.toUpperCase();
	const hasBankHeader =
		upper.includes('STARLING BANK') ||
		upper.includes('STARLINGBANK.COM') ||
		upper.includes('GB53SRLG');
	const hasTxHeaders =
		upper.includes('PAYMENTS IN') ||
		upper.includes('PAYMENTS OUT') ||
		upper.includes('END OF DAY') ||
		upper.includes('OPENING BALANCE');

	const preview = redactStatementDiagnostic(pdfText, 150);
	if (!hasBankHeader && !hasTxHeaders) {
		return `PDF text (${pdfText.length} chars) missing both Starling branding and statement headers. Redacted preview: "${preview}"`;
	}
	if (!hasBankHeader) {
		return `PDF contains statement headers but missing Starling branding. Redacted preview: "${preview}"`;
	}
	if (!hasTxHeaders) {
		return 'Starling branding detected, but statement summary headers were missing.';
	}
	return `Starling PDF format recognised, but 0 transaction rows could be matched. Text length: ${pdfText.length} chars.`;
}

function inferDirectionByKeyword(desc: string): StatementDirection {
	const upper = desc.toUpperCase();
	if (
		upper.includes('AUTOMATED CREDIT') ||
		upper.includes('REFUND') ||
		upper.includes('CREDIT') ||
		upper.includes('PAYMENT RECEIVED') ||
		upper.includes('SALARY') ||
		upper.includes('INTEREST') ||
		upper.includes('FASTER PAYMENT IN')
	) {
		return 'credit';
	}
	return 'debit';
}

/**
 * Verifies the mathematical statement checksum in integer minor units (pence):
 * Opening + Credits - Debits === Closing.
 */
export function reconcileStatementChecksum(input: {
	rows: StatementTransactionRow[];
	openingBalancePence: number | null;
	closingBalancePence: number | null;
}): {
	reconciledExact: boolean | null;
	discrepancyPence: number;
} {
	const { rows, openingBalancePence, closingBalancePence } = input;
	if (openingBalancePence === null || closingBalancePence === null) {
		return { reconciledExact: null, discrepancyPence: 0 };
	}

	let netMovementPence = 0;
	for (const row of rows) {
		netMovementPence += row.direction === 'credit' ? row.amountPence : -row.amountPence;
	}

	const expectedClosingPence = openingBalancePence + netMovementPence;
	const discrepancyPence = closingBalancePence - expectedClosingPence;
	return {
		reconciledExact: discrepancyPence === 0,
		discrepancyPence
	};
}

function extractStatementPeriodFromText(pdfText: string): {
	periodStart: string | null;
	periodEnd: string | null;
	fallbackYear: number | null;
} {
	// Match explicit ranges like "15 Dec 2025 to 14 Jan 2026" or "01/03/2026 - 31/03/2026"
	const rangeMatch = pdfText.match(
		/(\d{1,2}[\s/-][A-Za-z0-9]{2,9}[\s/-]\d{2,4})\s*(?:to|–|-|until)\s*(\d{1,2}[\s/-][A-Za-z0-9]{2,9}[\s/-]\d{2,4})/i
	);
	if (rangeMatch) {
		const start = parseUkStatementDate(rangeMatch[1]);
		const end = parseUkStatementDate(rangeMatch[2]);
		if (start && end) {
			return {
				periodStart: start,
				periodEnd: end,
				fallbackYear: Number.parseInt(end.slice(0, 4), 10)
			};
		}
	}

	// Match cross-year shorthand "15 Dec to 14 Jan 2026"
	const shortCrossRange = pdfText.match(
		/(\d{1,2}\s+[A-Za-z]{3,9})\s*(?:to|–|-)\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/i
	);
	if (shortCrossRange) {
		const end = parseUkStatementDate(shortCrossRange[2]);
		if (end) {
			const start = resolveDayMonthWithPeriod(shortCrossRange[1], null, end);
			return {
				periodStart: start,
				periodEnd: end,
				fallbackYear: Number.parseInt(end.slice(0, 4), 10)
			};
		}
	}

	const yearMatch = pdfText.match(/(?:Period Covered|Statement Date|Summary)[^\n\r]*?(\d{4})/i);
	const fallbackYear = yearMatch ? Number.parseInt(yearMatch[1], 10) : null;
	return { periodStart: null, periodEnd: null, fallbackYear };
}

/**
 * Parses RBS / NatWest PDF statement text using exact integer pence and cross-year rollover resolution.
 */
export function parseRbsPdfStatementText(pdfText: string): StatementParseOutput {
	const warnings: string[] = [];
	const { periodStart, periodEnd, fallbackYear } = extractStatementPeriodFromText(pdfText);

	const bfMatch = pdfText.match(/BROUGHT FORWARD\s+([\d,]+\.\d{2})\s*(OD)?/i);
	const openingBalancePence = bfMatch
		? parseMoneyToPence(`${bfMatch[1]}${bfMatch[2] ? ' OD' : ''}`)
		: null;

	let runningBalancePence = openingBalancePence;
	let lastObservedBalancePence: number | null = null;

	const pages = pdfText.split('\f').flatMap((chunk) => chunk.split(/--\s*\d+\s+of\s+\d+\s*--/));
	const tableLines: string[] = [];

	for (const page of pages) {
		const lines = page.split(/\r?\n/);
		let insideSection = false;

		for (const rawLine of lines) {
			const line = rawLine.trim();
			if (
				line.includes('Date') &&
				line.includes('Description') &&
				(line.includes('Paid In') || line.includes('Withdrawn'))
			) {
				insideSection = true;
				continue;
			}

			if (
				line.includes('Debit interest details') ||
				line.includes('Statement Abbreviations') ||
				line.includes('1. Unarranged Overdraft Interest') ||
				line.includes('Ways to bank with Royal Bank') ||
				line.includes('How to contact us') ||
				line.includes('Important information')
			) {
				insideSection = false;
				continue;
			}

			if (!insideSection || !line) continue;
			if (
				line.includes('The Royal Bank of Scotland') ||
				line.includes('RETSTMT') ||
				line.includes('Account Name') ||
				line.includes('SELECT ACCOUNT') ||
				line.includes('BROUGHT FORWARD') ||
				line.startsWith('Page No') ||
				line.includes('Registered Office:') ||
				line.includes('Authority and regulated') ||
				line.includes('Financial Services Firm')
			) {
				continue;
			}
			tableLines.push(rawLine);
		}
	}

	const dateRegex = /^\s*(\d{1,2}\s+[A-Za-z]{3})\s+(.*)$/;
	const numberFormatRegex = /^[\d,]+\.\d{2}$/;

	const rawGroups: Array<{ dateStr: string; lines: string[] }> = [];
	let currentDateStr = '';
	let currentLines: string[] = [];

	for (const rawLine of tableLines) {
		const dateMatch = rawLine.match(dateRegex);
		if (dateMatch) {
			currentDateStr = dateMatch[1];
			currentLines.push(dateMatch[2]);
		} else {
			currentLines.push(rawLine);
		}

		const tokens = rawLine.trimEnd().split(/\s+/);
		let endsWithBalance = false;
		if (tokens.length >= 2) {
			const last = tokens[tokens.length - 1];
			const prev = tokens[tokens.length - 2];
			if (last === 'OD' && numberFormatRegex.test(prev)) endsWithBalance = true;
			else if (numberFormatRegex.test(last)) endsWithBalance = true;
		}

		if (endsWithBalance && currentDateStr) {
			rawGroups.push({ dateStr: currentDateStr, lines: [...currentLines] });
			currentLines = [];
		}
	}

	const rows: StatementTransactionRow[] = [];

	for (const group of rawGroups) {
		const isoDate = resolveDayMonthWithPeriod(group.dateStr, periodStart, periodEnd, fallbackYear);

		const descParts: string[] = [];
		let extractedAmountPence = 0;
		let extractedBalancePence: number | null = null;

		for (const l of group.lines) {
			const tokens = l.trim().split(/\s+/);
			const numericTokens: Array<{ pence: number; index: number; orig: string }> = [];

			tokens.forEach((token, idx) => {
				if (numberFormatRegex.test(token)) {
					const p = parseMoneyToPence(token);
					if (p !== null) numericTokens.push({ pence: p, index: idx, orig: token });
				}
			});

			if (numericTokens.length === 0) {
				descParts.push(l.trim());
			} else if (numericTokens.length === 1) {
				const textPortion = tokens.slice(0, numericTokens[0].index).join(' ');
				if (textPortion) descParts.push(textPortion);
				const isOd = tokens[tokens.length - 1] === 'OD';
				extractedBalancePence = isOd ? -numericTokens[0].pence : numericTokens[0].pence;
			} else {
				const txToken = numericTokens[numericTokens.length - 2];
				const balToken = numericTokens[numericTokens.length - 1];
				const textPortion = tokens.slice(0, txToken.index).join(' ');
				if (textPortion) descParts.push(textPortion);
				extractedAmountPence = txToken.pence;
				const isOd = tokens[tokens.length - 1] === 'OD';
				extractedBalancePence = isOd ? -balToken.pence : balToken.pence;
			}
		}

		const cleanedDescription = sanitizeStatementText(
			descParts
				.filter(
					(p) =>
						p.length > 0 &&
						!p.includes('Authority and regulated by') &&
						!p.includes('Registered Office:') &&
						!p.includes('Royal Bank of Scotland')
				)
				.join(' ')
		);

		let direction: StatementDirection;
		let balanceVerified = false;

		if (
			runningBalancePence !== null &&
			extractedBalancePence !== null &&
			extractedAmountPence > 0
		) {
			const diffPence = extractedBalancePence - runningBalancePence;
			if (diffPence === extractedAmountPence) {
				direction = 'credit';
				balanceVerified = true;
			} else if (diffPence === -extractedAmountPence) {
				direction = 'debit';
				balanceVerified = true;
			} else {
				direction = inferDirectionByKeyword(cleanedDescription);
			}
		} else {
			direction = inferDirectionByKeyword(cleanedDescription);
		}

		if (extractedBalancePence !== null) {
			runningBalancePence = extractedBalancePence;
			lastObservedBalancePence = extractedBalancePence;
		}

		if (cleanedDescription && extractedAmountPence > 0) {
			rows.push({
				date: isoDate,
				description: cleanedDescription,
				counterparty: cleanedDescription,
				reference: null,
				amountPence: extractedAmountPence,
				direction,
				runningBalancePence: extractedBalancePence,
				externalId: null,
				needsReview: isoDate === null || (openingBalancePence !== null && !balanceVerified),
				warning:
					isoDate === null
						? `Could not resolve year for "${group.dateStr}"`
						: openingBalancePence !== null && !balanceVerified
							? 'Running balance jump detected; verify direction'
							: null
			});
		}
	}

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();
	const checksum = reconcileStatementChecksum({
		rows,
		openingBalancePence,
		closingBalancePence: lastObservedBalancePence
	});

	if (checksum.reconciledExact === false) {
		warnings.push(
			`Statement penny checksum mismatch of ${checksum.discrepancyPence}p between opening and closing balance.`
		);
	}

	return {
		bankName: 'RBS',
		format: 'pdf',
		periodStart: periodStart ?? validDates[0] ?? null,
		periodEnd: periodEnd ?? validDates[validDates.length - 1] ?? null,
		openingBalancePence,
		closingBalancePence: lastObservedBalancePence,
		reconciledExact: checksum.reconciledExact,
		discrepancyPence: checksum.discrepancyPence,
		rows,
		warnings,
		detectedHeaders: ['Date', 'Description', 'Paid In', 'Withdrawn', 'Balance']
	};
}

interface ColumnAnchors {
	creditX: number;
	debitX: number;
	balanceX: number;
}

function detectHeaderColumnAnchors(
	lines: Array<{ y: number; items: Array<{ x: number; text: string }> }>
): ColumnAnchors | null {
	for (const line of lines) {
		const joined = line.items.map((it) => it.text.toUpperCase()).join(' ');
		if (!joined.includes('BALANCE')) continue;

		let creditX: number | null = null;
		let debitX: number | null = null;
		let balanceX: number | null = null;

		for (const item of line.items) {
			const upper = item.text.toUpperCase();
			if (
				upper === 'IN' ||
				upper.includes('MONEY IN') ||
				upper.includes('PAID IN') ||
				upper.includes('PAYMENTS IN') ||
				upper === 'CREDIT'
			) {
				creditX = item.x;
			} else if (
				upper === 'OUT' ||
				upper.includes('MONEY OUT') ||
				upper.includes('PAID OUT') ||
				upper.includes('WITHDRAWN') ||
				upper.includes('PAYMENTS OUT') ||
				upper === 'DEBIT'
			) {
				debitX = item.x;
			} else if (upper.includes('BALANCE')) {
				balanceX = item.x;
			}
		}

		if (creditX !== null && debitX !== null && balanceX !== null) {
			return { creditX, debitX, balanceX };
		}
	}
	return null;
}

/**
 * Tier 2 coordinate-anchored PDF table parser.
 * Dynamically locates header column X-coordinates per page (falling back to Starling defaults
 * when headers span multiple lines) and reconciles opening/closing balances in integer pence.
 */
export function parsePositionedPdfPages(
	pages: PdfPageInput[],
	options?: { bankHint?: string; fullText?: string }
): StatementParseOutput {
	const warnings: string[] = [];
	const rows: StatementTransactionRow[] = [];

	const joinedFullText =
		options?.fullText ?? pages.map((p) => p.tokens.map((t) => t.text).join(' ')).join('\n');

	const openMatch = joinedFullText.match(/OPENING BALANCE\s+£?([\d,]+\.\d{2})/i);
	const closeMatch = joinedFullText.match(
		/(?:CLOSING BALANCE|CLOSING|END BALANCE)\s+£?([\d,]+\.\d{2})/i
	);
	const openingBalancePence = openMatch ? parseMoneyToPence(openMatch[1]) : null;
	let closingBalancePence = closeMatch ? parseMoneyToPence(closeMatch[1]) : null;
	let lastRowBalancePence: number | null = null;

	// Default Starling A4 column centres if a continuation page omits header labels
	let activeAnchors: ColumnAnchors = {
		creditX: 415,
		debitX: 480,
		balanceX: 545
	};

	for (const page of pages) {
		const rowsByY = new Map<number, Array<{ x: number; text: string }>>();
		for (const tok of page.tokens) {
			const trimmed = tok.text.trim();
			if (!trimmed) continue;
			const y = Math.round(tok.y * 2) / 2;
			let targetY: number | null = null;
			for (const existingY of rowsByY.keys()) {
				if (Math.abs(existingY - y) < 2.5) {
					targetY = existingY;
					break;
				}
			}
			const key = targetY ?? y;
			const list = rowsByY.get(key);
			if (list) list.push({ x: tok.x, text: trimmed });
			else rowsByY.set(key, [{ x: tok.x, text: trimmed }]);
		}

		const sortedLines = Array.from(rowsByY.entries())
			.sort((a, b) => b[0] - a[0])
			.map(([y, items]) => ({
				y,
				items: items.sort((a, b) => a.x - b.x)
			}));

		const detected = detectHeaderColumnAnchors(sortedLines);
		if (detected) {
			activeAnchors = detected;
		}

		const midInOut = (activeAnchors.creditX + activeAnchors.debitX) / 2;
		const midOutBal = (activeAnchors.debitX + activeAnchors.balanceX) / 2;

		for (const line of sortedLines) {
			const lineText = line.items.map((it) => it.text).join(' ');
			const dateMatch = lineText.match(/^(\d{2}\/\d{2}\/\d{4})\s+/);
			if (!dateMatch) continue;

			const isoDate = parseUkStatementDate(dateMatch[1]);
			const amountItems = line.items.filter((it) => /^-?£?[\d,]+\.\d{2}$/.test(it.text));
			if (amountItems.length === 0) continue;

			const txItem = amountItems[0];
			const txPence = parseMoneyToPence(txItem.text);
			if (txPence === null || txPence === 0) continue;

			const balItem =
				amountItems.length >= 2
					? amountItems[amountItems.length - 1]
					: txItem.x >= midOutBal
						? txItem
						: null;
			if (balItem && balItem === txItem) {
				// Summary balance-only row such as OPENING BALANCE / END OF DAY with no tx amount
				continue;
			}

			const rowBalancePence = balItem ? parseMoneyToPence(balItem.text) : null;
			if (rowBalancePence !== null) {
				lastRowBalancePence = rowBalancePence;
			}

			const isCredit =
				activeAnchors.creditX < activeAnchors.debitX ? txItem.x < midInOut : txItem.x > midInOut;

			const descItems = line.items.filter((it) => it.x > line.items[0].x && it.x < txItem.x);
			let rawDesc = descItems
				.map((it) => it.text)
				.join(' ')
				.trim();
			for (const prefix of STARLING_TRANSACTION_TYPES) {
				if (rawDesc.toUpperCase().startsWith(prefix)) {
					rawDesc = rawDesc.slice(prefix.length).trim();
					break;
				}
			}

			const cleanedDesc = sanitizeStatementText(rawDesc);
			if (!cleanedDesc) continue;

			rows.push({
				date: isoDate,
				description: cleanedDesc,
				counterparty: cleanedDesc,
				reference: null,
				amountPence: Math.abs(txPence),
				direction: isCredit ? 'credit' : 'debit',
				runningBalancePence: rowBalancePence,
				externalId: null,
				needsReview: isoDate === null,
				warning: isoDate === null ? `Invalid date "${dateMatch[1]}"` : null
			});
		}
	}

	if (closingBalancePence === null && lastRowBalancePence !== null) {
		closingBalancePence = lastRowBalancePence;
	}

	const checksum = reconcileStatementChecksum({
		rows,
		openingBalancePence,
		closingBalancePence
	});
	if (checksum.reconciledExact === false) {
		warnings.push(
			`Statement penny checksum mismatch of ${checksum.discrepancyPence}p between opening and closing balance.`
		);
		for (const r of rows) {
			r.needsReview = true;
		}
	}

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();

	return {
		bankName: options?.bankHint ?? 'Starling',
		format: 'pdf',
		periodStart: validDates[0] ?? null,
		periodEnd: validDates[validDates.length - 1] ?? null,
		openingBalancePence,
		closingBalancePence,
		reconciledExact: checksum.reconciledExact,
		discrepancyPence: checksum.discrepancyPence,
		rows,
		warnings,
		detectedHeaders: ['Date', 'Type', 'Description', 'In', 'Out', 'Balance']
	};
}

/**
 * Bounded integer-pence text fallback for Starling PDFs when only flattened text is available.
 * Strictly caps combinatorial sign search at n <= 14 per day so high-volume days never hang
 * or overflow 32-bit bitmasks.
 */
export function parseStarlingPdfStatementText(pdfText: string): StatementParseOutput {
	const warnings: string[] = [];
	const openMatch = pdfText.match(/OPENING BALANCE\s+£([\d,]+\.\d{2})/i);
	const openingBalancePence = openMatch ? parseMoneyToPence(openMatch[1]) : null;
	let runningBalPence = openingBalancePence;
	let lastEndBalancePence: number | null = null;

	const lines = pdfText
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	const txRegex =
		/^(\d{2}\/\d{2}\/\d{4})\s+(?:ONLINE PAYMENT|CONTACTLESS|DIRECT DEBIT|TRANSFER|CARD SUBSCRIPTION|FASTER PAYMENT|CHIP & PIN)?\s*(.*?)\s+(£[\d,]+\.\d{2})(\s+£[\d,]+\.\d{2})?$/;

	type DayGroup = {
		dateStr: string;
		isoDate: string | null;
		transactions: Array<{
			desc: string;
			amountPence: number;
			direction?: StatementDirection;
			needsReview?: boolean;
			warning?: string | null;
		}>;
		endBalancePence: number | null;
	};

	const days: DayGroup[] = [];
	let currentDay: DayGroup | null = null;

	for (const line of lines) {
		const m = line.match(txRegex);
		if (!m) continue;
		const dateStr = m[1];
		let rawDesc = m[2].trim();
		for (const prefix of STARLING_TRANSACTION_TYPES) {
			if (rawDesc.toUpperCase().startsWith(prefix)) {
				rawDesc = rawDesc.slice(prefix.length).trim();
				break;
			}
		}

		const amtPence = parseMoneyToPence(m[3]);
		const balPence = m[4] ? parseMoneyToPence(m[4]) : null;
		if (amtPence === null || amtPence <= 0) continue;

		if (!currentDay || currentDay.dateStr !== dateStr) {
			currentDay = {
				dateStr,
				isoDate: parseUkStatementDate(dateStr),
				transactions: [],
				endBalancePence: null
			};
			days.push(currentDay);
		}

		currentDay.transactions.push({
			desc: sanitizeStatementText(rawDesc),
			amountPence: amtPence
		});
		if (balPence !== null) {
			currentDay.endBalancePence = balPence;
			lastEndBalancePence = balPence;
		}
	}

	const rows: StatementTransactionRow[] = [];

	for (const day of days) {
		const targetEnd = day.endBalancePence;
		const n = day.transactions.length;

		if (targetEnd !== null && runningBalPence !== null && n > 0) {
			if (n <= MAX_SUBSET_SUM_TX_PER_DAY) {
				const deltaPence = targetEnd - runningBalPence;
				const totalCombos = 1 << n;
				let matchedMask: number | null = null;

				for (let mask = 0; mask < totalCombos; mask++) {
					let sumPence = 0;
					for (let i = 0; i < n; i++) {
						sumPence +=
							(mask & (1 << i)) !== 0
								? day.transactions[i].amountPence
								: -day.transactions[i].amountPence;
					}
					if (sumPence === deltaPence) {
						matchedMask = mask;
						break;
					}
				}

				if (matchedMask !== null) {
					for (let i = 0; i < n; i++) {
						day.transactions[i].direction = (matchedMask & (1 << i)) !== 0 ? 'credit' : 'debit';
					}
					runningBalPence = targetEnd;
				}
			} else {
				warnings.push(
					`Date ${day.dateStr} has ${n} transactions (> ${MAX_SUBSET_SUM_TX_PER_DAY} text-mode safety limit); use coordinate mode or review directions.`
				);
				for (const tx of day.transactions) {
					tx.needsReview = true;
					tx.warning = 'High-volume same-day text fallback; verify debit/credit direction';
				}
				runningBalPence = targetEnd;
			}
		}

		for (let i = 0; i < day.transactions.length; i++) {
			const tx = day.transactions[i];
			const direction = tx.direction ?? inferDirectionByKeyword(tx.desc);
			const isLastOfDay = i === day.transactions.length - 1;
			rows.push({
				date: day.isoDate,
				description: tx.desc,
				counterparty: tx.desc,
				reference: null,
				amountPence: tx.amountPence,
				direction,
				runningBalancePence: isLastOfDay ? day.endBalancePence : null,
				externalId: null,
				needsReview: Boolean(tx.needsReview) || day.isoDate === null,
				warning: tx.warning ?? (day.isoDate === null ? `Invalid date "${day.dateStr}"` : null)
			});
		}
	}

	const checksum = reconcileStatementChecksum({
		rows,
		openingBalancePence,
		closingBalancePence: lastEndBalancePence
	});

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();

	return {
		bankName: 'Starling',
		format: 'pdf',
		periodStart: validDates[0] ?? null,
		periodEnd: validDates[validDates.length - 1] ?? null,
		openingBalancePence,
		closingBalancePence: lastEndBalancePence,
		reconciledExact: checksum.reconciledExact,
		discrepancyPence: checksum.discrepancyPence,
		rows,
		warnings,
		detectedHeaders: ['Date', 'Description', 'Amount', 'Balance']
	};
}
