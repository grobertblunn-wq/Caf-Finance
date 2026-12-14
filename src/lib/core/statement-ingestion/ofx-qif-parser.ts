// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
import { parseMoneyToPence, parseUkStatementDate, sanitizeStatementText } from './money-and-dates';
import type { StatementDirection, StatementParseOutput, StatementTransactionRow } from './types';

function extractOfxTag(block: string, tag: string): string | null {
	const xmlRe = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
	const xmlMatch = block.match(xmlRe);
	if (xmlMatch) return xmlMatch[1].trim();

	const sgmlRe = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
	const sgmlMatch = block.match(sgmlRe);
	return sgmlMatch ? sgmlMatch[1].trim() : null;
}

export function isOfxOrQfxContent(content: string): boolean {
	const sample = content.slice(0, 2048).toUpperCase();
	return (
		sample.includes('OFXHEADER:') ||
		sample.includes('<OFX>') ||
		sample.includes('<BANKTRANLIST>') ||
		sample.includes('<STMTTRN>')
	);
}

export function isQifContent(content: string): boolean {
	const trimmed = content.trimStart();
	return /^!Type:\s*(?:Bank|CCard|Cash|Oth\s+[AL]|Invst)/i.test(trimmed);
}

/**
 * Tier 0 deterministic parser for Open Financial Exchange (.ofx / .qfx) XML and SGML files.
 */
export function parseOfxStatement(content: string, bankHint?: string): StatementParseOutput {
	const warnings: string[] = [];
	const org = extractOfxTag(content, 'ORG') || extractOfxTag(content, 'BANKID');
	const bankName = bankHint?.trim() || (org ? sanitizeStatementText(org) : 'OFX Statement');

	const dtStartRaw = extractOfxTag(content, 'DTSTART');
	const dtEndRaw = extractOfxTag(content, 'DTEND');
	let periodStart = parseUkStatementDate(dtStartRaw);
	let periodEnd = parseUkStatementDate(dtEndRaw);

	const ledgerBalBlockMatch = content.match(
		/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|$)/i
	);
	const closingBalancePence = ledgerBalBlockMatch
		? parseMoneyToPence(extractOfxTag(ledgerBalBlockMatch[1], 'BALAMT'))
		: null;

	const trnBlocks: string[] = [];
	const xmlTrnRe = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;
	let match: RegExpExecArray | null;
	while ((match = xmlTrnRe.exec(content)) !== null) {
		trnBlocks.push(match[1]);
	}

	if (trnBlocks.length === 0) {
		const parts = content.split(/<STMTTRN>/i);
		for (let i = 1; i < parts.length; i++) {
			const endIdx = parts[i].search(/<\/BANKTRANLIST>|<LEDGERBAL>/i);
			trnBlocks.push(endIdx >= 0 ? parts[i].slice(0, endIdx) : parts[i]);
		}
	}

	const rows: StatementTransactionRow[] = [];
	for (const block of trnBlocks) {
		const dtPostedRaw = extractOfxTag(block, 'DTPOSTED');
		const trnAmtRaw = extractOfxTag(block, 'TRNAMT');
		const trnType = (extractOfxTag(block, 'TRNTYPE') || '').toUpperCase();
		const fitId = extractOfxTag(block, 'FITID');
		const name = extractOfxTag(block, 'NAME');
		const memo = extractOfxTag(block, 'MEMO');
		const checkNum = extractOfxTag(block, 'CHECKNUM');

		const signedPence = parseMoneyToPence(trnAmtRaw);
		if (signedPence === null || signedPence === 0) continue;

		const date = parseUkStatementDate(dtPostedRaw);
		let direction: StatementDirection = signedPence < 0 ? 'debit' : 'credit';
		if (signedPence > 0 && (trnType === 'DEBIT' || trnType === 'PAYMENT' || trnType === 'POS')) {
			// Respect explicit sign when present; only override if raw string was unsigned
			if (trnAmtRaw && !trnAmtRaw.trim().startsWith('+')) {
				direction = 'debit';
			}
		}

		const cleanName = name ? sanitizeStatementText(name) : null;
		const cleanMemo = memo ? sanitizeStatementText(memo) : null;
		const descriptionParts = [cleanName, cleanMemo].filter(
			(part, idx, arr): part is string => Boolean(part) && arr.indexOf(part) === idx
		);
		const description = descriptionParts.join(' - ') || 'Bank Transaction';

		rows.push({
			date,
			description,
			counterparty: cleanName,
			reference: checkNum ? sanitizeStatementText(checkNum) : cleanMemo,
			amountPence: Math.abs(signedPence),
			direction,
			runningBalancePence: null,
			externalId: fitId ? sanitizeStatementText(fitId) : null,
			needsReview: date === null,
			warning: date === null ? `Unparseable OFX date "${dtPostedRaw ?? ''}"` : null
		});
	}

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();
	if (!periodStart && validDates.length > 0) periodStart = validDates[0];
	if (!periodEnd && validDates.length > 0) periodEnd = validDates[validDates.length - 1];

	return {
		bankName,
		format: 'ofx',
		periodStart,
		periodEnd,
		openingBalancePence: null,
		closingBalancePence,
		reconciledExact: null,
		discrepancyPence: 0,
		rows,
		warnings,
		detectedHeaders: ['DTPOSTED', 'TRNAMT', 'FITID', 'NAME', 'MEMO']
	};
}

/**
 * Tier 0 deterministic parser for Quicken Interchange Format (.qif).
 */
export function parseQifStatement(content: string, bankHint?: string): StatementParseOutput {
	const warnings: string[] = [];
	const records = content.split(/\r?\n\^\s*(?:\r?\n|$)/);
	const rows: StatementTransactionRow[] = [];

	for (const rec of records) {
		const lines = rec
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter((l) => l.length > 0 && !l.startsWith('!'));
		if (lines.length === 0) continue;

		let rawDate: string | null = null;
		let rawAmount: string | null = null;
		let payee: string | null = null;
		let memo: string | null = null;
		let ref: string | null = null;

		for (const line of lines) {
			const code = line[0].toUpperCase();
			const val = line.slice(1).trim();
			if (code === 'D') rawDate = val;
			else if (code === 'T' || code === 'U') rawAmount = rawAmount ?? val;
			else if (code === 'P') payee = val;
			else if (code === 'M') memo = val;
			else if (code === 'N') ref = val;
		}

		const signedPence = parseMoneyToPence(rawAmount);
		if (signedPence === null || signedPence === 0) continue;

		const date = parseUkStatementDate(rawDate);
		const cleanPayee = payee ? sanitizeStatementText(payee) : null;
		const cleanMemo = memo ? sanitizeStatementText(memo) : null;
		const description =
			[cleanPayee, cleanMemo]
				.filter((p, idx, arr): p is string => Boolean(p) && arr.indexOf(p) === idx)
				.join(' - ') || 'QIF Transaction';

		rows.push({
			date,
			description,
			counterparty: cleanPayee,
			reference: ref ? sanitizeStatementText(ref) : cleanMemo,
			amountPence: Math.abs(signedPence),
			direction: signedPence < 0 ? 'debit' : 'credit',
			runningBalancePence: null,
			externalId: null,
			needsReview: date === null,
			warning: date === null ? `Unparseable QIF date "${rawDate ?? ''}"` : null
		});
	}

	const validDates = rows
		.map((r) => r.date)
		.filter((d): d is string => d !== null)
		.sort();

	return {
		bankName: bankHint?.trim() || 'QIF Statement',
		format: 'qif',
		periodStart: validDates[0] ?? null,
		periodEnd: validDates[validDates.length - 1] ?? null,
		openingBalancePence: null,
		closingBalancePence: null,
		reconciledExact: null,
		discrepancyPence: 0,
		rows,
		warnings,
		detectedHeaders: ['D', 'T', 'P', 'M', 'N']
	};
}
