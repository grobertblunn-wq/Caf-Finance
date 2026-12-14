import { env } from '$env/dynamic/private';
import {
	isOfxOrQfxContent,
	isQifContent,
	parseBankStatementCsv as parseSmartBankCsv,
	parseOfxStatement,
	parseQifStatement,
	type StatementParseOutput
} from '#lib/core/statement-ingestion';
import { round2 } from '#lib/domain/calculations';
import {
	autoClassifyBankRow,
	type BankClassifierRule,
	type ParsedRbsCsvRow
} from '../../routes/finance/finance-meta';

export interface UnifiedBankImportPreview {
	bankName: string;
	format: 'csv' | 'ofx' | 'qif' | 'pdf';
	periodStart: string | null;
	periodEnd: string | null;
	openingBalance: number | null;
	closingBalance: number | null;
	reconciledExact: boolean | null;
	discrepancyPence: number;
	warnings: string[];
	rows: ParsedRbsCsvRow[];
}

function stableHashInt(input: string): number {
	let hash = 2166136261;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return 100_000 + (Math.abs(hash) % 1_900_000_000);
}

function mapStatementOutputToRows(
	parsed: StatementParseOutput,
	stmtLabelOverride: string,
	rules?: readonly BankClassifierRule[]
): UnifiedBankImportPreview {
	const defaultLabel =
		stmtLabelOverride.trim() ||
		(parsed.periodStart && parsed.periodEnd
			? `${parsed.bankName} ${parsed.periodStart} to ${parsed.periodEnd}`
			: `${parsed.bankName} ${parsed.format.toUpperCase()} Import`);

	const rows: ParsedRbsCsvRow[] = [];
	parsed.rows.forEach((row, idx) => {
		if (!row.date) return;
		const description = [row.description, row.counterparty, row.reference]
			.filter((part, i, arr) => Boolean(part) && arr.indexOf(part) === i)
			.join(' — ')
			.trim();
		if (!description) return;

		const amountPounds = round2(row.amountPence / 100);
		const paidIn = row.direction === 'credit' ? amountPounds : 0;
		const withdrawn = row.direction === 'debit' ? amountPounds : 0;
		const balance =
			row.runningBalancePence !== null ? round2(row.runningBalancePence / 100) : 0;

		const numericExternal =
			row.externalId && /^\d+$/.test(row.externalId) ? Number(row.externalId) : Number.NaN;
		const externalTxnId =
			Number.isInteger(numericExternal) && numericExternal > 0 && numericExternal < 2_000_000_000
				? numericExternal
				: stableHashInt(
						row.externalId
							? `${parsed.bankName}|${row.externalId}`
							: `${row.date}|${description}|${paidIn.toFixed(2)}|${withdrawn.toFixed(2)}|${balance.toFixed(2)}|${idx}`
					);

		const cls = autoClassifyBankRow(description, paidIn, withdrawn, rules);
		rows.push({
			externalTxnId,
			txnDate: row.date,
			month: row.date.slice(0, 7),
			stmtLabel: defaultLabel,
			description,
			paidIn,
			withdrawn,
			balance,
			flowType: cls.flowType,
			category: cls.category,
			subcat: cls.subcat,
			supplier: cls.supplier,
			costBehavior: cls.costBehavior
		});
	});

	return {
		bankName: parsed.bankName,
		format: parsed.format,
		periodStart: parsed.periodStart,
		periodEnd: parsed.periodEnd,
		openingBalance:
			parsed.openingBalancePence !== null ? round2(parsed.openingBalancePence / 100) : null,
		closingBalance:
			parsed.closingBalancePence !== null ? round2(parsed.closingBalancePence / 100) : null,
		reconciledExact: parsed.reconciledExact,
		discrepancyPence: parsed.discrepancyPence,
		warnings: parsed.warnings,
		rows
	};
}

const PDF_STATEMENT_PROMPT = `
You are extracting transactions from a UK business bank statement PDF (e.g. RBS, NatWest, Starling, TSB, Monzo, Barclays, Lloyds, HSBC).
Return ONLY a valid JSON object matching the schema below. No markdown fences or prose.

Rules:
- Convert all UK dates (DD/MM/YYYY, DD Mon YY, etc.) to ISO "YYYY-MM-DD".
- Amounts must be positive decimal numbers in GBP (e.g. 142.50), with direction "credit" (money in / paid in) or "debit" (money out / withdrawn).
- Include runningBalance as a number if printed on the row, else null.
- Extract EVERY transaction row in chronological order.

JSON Schema:
{
  "bankName": string,
  "periodStart": "YYYY-MM-DD" | null,
  "periodEnd": "YYYY-MM-DD" | null,
  "openingBalance": number | null,
  "closingBalance": number | null,
  "transactions": [
    {
      "date": "YYYY-MM-DD",
      "description": string,
      "amount": number,
      "direction": "credit" | "debit",
      "runningBalance": number | null
    }
  ]
}
`.trim();

async function parseBankStatementPdfWithGemini(
	pdfBase64: string,
	stmtLabelOverride: string,
	rules?: readonly BankClassifierRule[]
): Promise<UnifiedBankImportPreview> {
	const apiKey = (env.GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new Error(
			'PDF bank statement scanning requires GEMINI_SCANNER_API_KEY to be configured. Upload a CSV, OFX, or QIF export instead.'
		);
	}

	const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent`;
	const response = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'x-goog-api-key': apiKey
		},
		signal: AbortSignal.timeout(45_000),
		body: JSON.stringify({
			contents: [
				{
					parts: [
						{ text: PDF_STATEMENT_PROMPT },
						{ inline_data: { mime_type: 'application/pdf', data: pdfBase64 } }
					]
				}
			],
			generationConfig: {
				temperature: 0.1,
				responseMimeType: 'application/json'
			}
		})
	});

	if (!response.ok) {
		throw new Error(`Gemini PDF statement parser failed with HTTP ${response.status}`);
	}

	const payload = (await response.json()) as {
		candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
	};
	const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
	const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
	const data = JSON.parse(cleaned) as {
		bankName?: string;
		periodStart?: string | null;
		periodEnd?: string | null;
		openingBalance?: number | null;
		closingBalance?: number | null;
		transactions?: Array<{
			date?: string;
			description?: string;
			amount?: number;
			direction?: 'credit' | 'debit';
			runningBalance?: number | null;
		}>;
	};

	const bankName = data.bankName?.trim() || 'PDF Bank Statement';
	const statementOutput: StatementParseOutput = {
		bankName,
		format: 'pdf',
		periodStart: data.periodStart ?? null,
		periodEnd: data.periodEnd ?? null,
		openingBalancePence:
			typeof data.openingBalance === 'number' ? Math.round(data.openingBalance * 100) : null,
		closingBalancePence:
			typeof data.closingBalance === 'number' ? Math.round(data.closingBalance * 100) : null,
		reconciledExact: null,
		discrepancyPence: 0,
		warnings: ['Extracted from PDF via AI — please verify totals before committing.'],
		detectedHeaders: [],
		rows: (data.transactions ?? [])
			.filter((t) => Boolean(t.date) && Boolean(t.description) && typeof t.amount === 'number')
			.map((t) => ({
				date: t.date ?? null,
				description: (t.description ?? '').trim(),
				counterparty: null,
				reference: null,
				amountPence: Math.round(Math.abs(t.amount ?? 0) * 100),
				direction: t.direction === 'credit' ? 'credit' : 'debit',
				runningBalancePence:
					typeof t.runningBalance === 'number' ? Math.round(t.runningBalance * 100) : null,
				externalId: null,
				needsReview: false,
				warning: null
			}))
	};

	return mapStatementOutputToRows(statementOutput, stmtLabelOverride, rules);
}

export async function parseUnifiedBankStatement(input: {
	text?: string;
	fileName?: string;
	mimeType?: string;
	pdfBase64?: string;
	stmtLabel?: string;
	rules?: readonly BankClassifierRule[];
}): Promise<UnifiedBankImportPreview> {
	const stmtLabel = input.stmtLabel ?? '';
	const fileName = (input.fileName ?? '').toLowerCase();

	if (input.pdfBase64 || input.mimeType === 'application/pdf' || fileName.endsWith('.pdf')) {
		if (!input.pdfBase64) {
			throw new Error('PDF file content is missing.');
		}
		return parseBankStatementPdfWithGemini(input.pdfBase64, stmtLabel, input.rules);
	}

	const rawText = (input.text ?? '').trim();
	if (!rawText) {
		throw new Error('Provide a bank statement file (CSV, OFX, QIF, or PDF) or paste CSV text.');
	}

	let parsed: StatementParseOutput;
	if (fileName.endsWith('.ofx') || fileName.endsWith('.qfx') || isOfxOrQfxContent(rawText)) {
		parsed = parseOfxStatement(rawText);
	} else if (fileName.endsWith('.qif') || isQifContent(rawText)) {
		parsed = parseQifStatement(rawText);
	} else {
		parsed = parseSmartBankCsv(rawText);
	}

	return mapStatementOutputToRows(parsed, stmtLabel, input.rules);
}
