import { env } from '$env/dynamic/private';

const SCANNER_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'] as const;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export class DocumentScannerError extends Error {
	readonly status: number;

	constructor(message: string, status = 500) {
		super(message);
		this.name = 'DocumentScannerError';
		this.status = status;
	}
}

export async function extractStructuredDocument<T>(input: {
	prompt: string;
	fileBase64: string;
	mimeType: string;
}): Promise<T> {
	const apiKey = (env.GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new DocumentScannerError(
			'GEMINI_SCANNER_API_KEY is not configured. Add it to .env to enable AI document scanning.',
			503
		);
	}

	let lastError = 'Document scanner failed.';
	let lastStatus = 502;

	for (const model of SCANNER_MODELS) {
		const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-goog-api-key': apiKey
			},
			signal: AbortSignal.timeout(30_000),
			body: JSON.stringify({
				contents: [
					{
						parts: [
							{ text: input.prompt },
							{
								inline_data: {
									mime_type: input.mimeType,
									data: input.fileBase64
								}
							}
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
			lastStatus = response.status;
			lastError = `Gemini (${model}) returned HTTP ${response.status}`;
			if (RETRYABLE_STATUS.has(response.status)) continue;
			throw new DocumentScannerError(lastError, lastStatus);
		}

		const payload = (await response.json()) as {
			candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
		};
		const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
		const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
		try {
			return JSON.parse(cleaned) as T;
		} catch {
			throw new DocumentScannerError('Scanner returned unreadable JSON. Try a clearer photo or PDF.', 422);
		}
	}

	throw new DocumentScannerError(lastError, lastStatus);
}

export interface ScannedPettyCashReceipt {
	date: string | null;
	supplier: string | null;
	description: string | null;
	amountGross: number | null;
	vatAmount: number | null;
	category: string | null;
	notes: string[];
}

export async function scanPettyCashReceipt(fileBase64: string, mimeType: string) {
	return extractStructuredDocument<ScannedPettyCashReceipt>({
		fileBase64,
		mimeType,
		prompt: `
Extract petty cash receipt details for a UK café (Spill The Beans).
Return ONLY valid JSON matching this schema:
{
  "date": "YYYY-MM-DD" | null,
  "supplier": string | null,
  "description": string | null,
  "amountGross": number | null,
  "vatAmount": number | null,
  "category": "Milk & Dairy" | "Food & Ingredients" | "Cleaning & Supplies" | "Packaging" | "Maintenance" | "Staff Welfare" | "Other" | null,
  "notes": string[]
}
Rules: UK dates are DD/MM/YYYY. All numbers are GBP decimals. Return null for any unreadable field.
`.trim()
	});
}

export interface ScannedSupplierInvoice {
	date: string | null;
	supplier: string | null;
	invoiceNumber: string | null;
	netTotal: number | null;
	vatTotal: number | null;
	grossTotal: number | null;
	summary: string | null;
	notes: string[];
}

export async function scanSupplierInvoice(fileBase64: string, mimeType: string) {
	return extractStructuredDocument<ScannedSupplierInvoice>({
		fileBase64,
		mimeType,
		prompt: `
Extract supplier delivery note or invoice details for a UK café (Spill The Beans).
Return ONLY valid JSON matching this schema:
{
  "date": "YYYY-MM-DD" | null,
  "supplier": string | null,
  "invoiceNumber": string | null,
  "netTotal": number | null,
  "vatTotal": number | null,
  "grossTotal": number | null,
  "summary": string | null,
  "notes": string[]
}
Rules: UK dates are DD/MM/YYYY. All numbers are GBP decimals. summary should be a short 3-8 word description of goods delivered.
`.trim()
	});
}

export interface ScannedPayrollSummary {
	payPeriodLabel: string | null;
	payDate: string | null;
	totalGross: number | null;
	totalEmployerNi: number | null;
	totalEmployerPension: number | null;
	totalNetPay: number | null;
	staffLines: Array<{
		employeeName: string;
		grossPay: number;
		employerNi: number;
		employerPension: number;
		netPay: number;
		hoursWorked: number | null;
	}>;
	notes: string[];
}

export async function scanPayrollSummary(fileBase64: string, mimeType: string) {
	return extractStructuredDocument<ScannedPayrollSummary>({
		fileBase64,
		mimeType,
		prompt: `
Extract UK monthly/weekly payroll summary figures (e.g. BrightPay, Sage, Xero, FreeAgent) for Spill The Beans.
Return ONLY valid JSON matching this schema:
{
  "payPeriodLabel": string | null,
  "payDate": "YYYY-MM-DD" | null,
  "totalGross": number | null,
  "totalEmployerNi": number | null,
  "totalEmployerPension": number | null,
  "totalNetPay": number | null,
  "staffLines": [
    {
      "employeeName": string,
      "grossPay": number,
      "employerNi": number,
      "employerPension": number,
      "netPay": number,
      "hoursWorked": number | null
    }
  ],
  "notes": string[]
}
Rules: UK dates are DD/MM/YYYY. All amounts are GBP decimals. Default missing employerNi/employerPension to 0.
`.trim()
	});
}
