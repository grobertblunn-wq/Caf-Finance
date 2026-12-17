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
	fileBase64?: string;
	mimeType?: string;
	files?: Array<{ fileBase64: string; mimeType: string }>;
}): Promise<T> {
	const apiKey = (env.GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new DocumentScannerError(
			'GEMINI_SCANNER_API_KEY is not configured. Add it to .env to enable AI document scanning.',
			503
		);
	}

	const attachments =
		input.files && input.files.length > 0
			? input.files
			: input.fileBase64 && input.mimeType
				? [{ fileBase64: input.fileBase64, mimeType: input.mimeType }]
				: [];

	if (attachments.length === 0) {
		throw new DocumentScannerError('No document file supplied for scanning.', 400);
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
			signal: AbortSignal.timeout(45_000),
			body: JSON.stringify({
				contents: [
					{
						parts: [
							{ text: input.prompt },
							...attachments.map((file) => ({
								inline_data: {
									mime_type: file.mimeType,
									data: file.fileBase64
								}
							}))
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

export interface ScannedInvoiceLine {
	supplierSku: string;
	rawDescription: string;
	quantity: number;
	packDescription: string;
	packUnits: number;
	baseUnit: string;
	unitPriceGbp: number;
	vatRatePct: number;
	lineTotalGbp: number;
}

export interface ScannedSupplierInvoiceDetailed {
	date: string | null;
	dueDate: string | null;
	supplier: string | null;
	invoiceNumber: string | null;
	isCreditNote: boolean;
	netTotal: number | null;
	vatTotal: number | null;
	grossTotal: number | null;
	summary: string | null;
	lines: ScannedInvoiceLine[];
	notes: string[];
}

export async function scanSupplierInvoiceDetailed(
	files: Array<{ fileBase64: string; mimeType: string }>,
	knownSupplierNames: string[] = []
): Promise<ScannedSupplierInvoiceDetailed> {
	const supplierHint =
		knownSupplierNames.length > 0
			? `Known suppliers for this café include: ${knownSupplierNames.join(', ')}. Match the supplier name cleanly if recognisable.`
			: '';

	const raw = await extractStructuredDocument<Partial<ScannedSupplierInvoiceDetailed>>({
		files,
		prompt: `
Extract EVERY line item and header figure from this UK café supplier delivery note or invoice (Spill The Beans, Glasgow).
${supplierHint}
Return ONLY valid JSON matching this schema:
{
  "date": "YYYY-MM-DD" | null,
  "dueDate": "YYYY-MM-DD" | null,
  "supplier": string | null,
  "invoiceNumber": string | null,
  "isCreditNote": boolean,
  "netTotal": number | null,
  "vatTotal": number | null,
  "grossTotal": number | null,
  "summary": string | null,
  "lines": [
    {
      "supplierSku": string,
      "rawDescription": string,
      "quantity": number,
      "packDescription": string,
      "packUnits": number,
      "baseUnit": "L" | "kg" | "g" | "ml" | "each" | "case" | "pack" | "unit",
      "unitPriceGbp": number,
      "vatRatePct": number,
      "lineTotalGbp": number
    }
  ],
  "notes": string[]
}
Rules:
- UK dates are DD/MM/YYYY — convert to YYYY-MM-DD.
- All prices are GBP decimals (net of VAT where line prices are shown ex-VAT).
- If a pack is e.g. "6 x 1L", set packDescription="6 x 1L", packUnits=6, baseUnit="L".
- If a pack is e.g. "12 x 500g", set packDescription="12 x 500g", packUnits=6, baseUnit="kg".
- If pack size is not specified, set packUnits=1, baseUnit="unit".
- vatRatePct should be 0 for UK zero-rated food/milk/coffee beans, 20 for standard-rated drinks/packaging/cleaning, or the explicit VAT% on the line.
- For Credit Notes, set isCreditNote=true and keep line/total amounts positive (the system applies the sign).
- Never invent lines not printed on the document. If a delivery note has no prices, set unitPriceGbp=0 and lineTotalGbp=0 and note "Delivery note without prices" in notes.
`.trim()
	});

	const lines: ScannedInvoiceLine[] = Array.isArray(raw.lines)
		? raw.lines
				.filter((l) => l && typeof l.rawDescription === 'string' && l.rawDescription.trim().length > 0)
				.map((l) => {
					const quantity = Number.isFinite(Number(l.quantity)) ? Number(l.quantity) : 1;
					const packUnits =
						Number.isFinite(Number(l.packUnits)) && Number(l.packUnits) > 0 ? Number(l.packUnits) : 1;
					const unitPriceGbp = Number.isFinite(Number(l.unitPriceGbp)) ? Number(l.unitPriceGbp) : 0;
					const lineTotalGbp = Number.isFinite(Number(l.lineTotalGbp))
						? Number(l.lineTotalGbp)
						: Number((quantity * unitPriceGbp).toFixed(2));
					const vatRatePct = Number.isFinite(Number(l.vatRatePct)) ? Number(l.vatRatePct) : 0;
					return {
						supplierSku: typeof l.supplierSku === 'string' ? l.supplierSku.trim() : '',
						rawDescription: l.rawDescription.trim(),
						quantity,
						packDescription: typeof l.packDescription === 'string' ? l.packDescription.trim() : '',
						packUnits,
						baseUnit: typeof l.baseUnit === 'string' && l.baseUnit.trim() ? l.baseUnit.trim() : 'unit',
						unitPriceGbp,
						vatRatePct,
						lineTotalGbp
					};
				})
		: [];

	return {
		date: typeof raw.date === 'string' ? raw.date : null,
		dueDate: typeof raw.dueDate === 'string' ? raw.dueDate : null,
		supplier: typeof raw.supplier === 'string' ? raw.supplier.trim() : null,
		invoiceNumber: typeof raw.invoiceNumber === 'string' ? raw.invoiceNumber.trim() : null,
		isCreditNote: Boolean(raw.isCreditNote),
		netTotal: Number.isFinite(Number(raw.netTotal)) ? Number(raw.netTotal) : null,
		vatTotal: Number.isFinite(Number(raw.vatTotal)) ? Number(raw.vatTotal) : null,
		grossTotal: Number.isFinite(Number(raw.grossTotal)) ? Number(raw.grossTotal) : null,
		summary: typeof raw.summary === 'string' ? raw.summary.trim() : null,
		lines,
		notes: Array.isArray(raw.notes) ? raw.notes.filter((n): n is string => typeof n === 'string') : []
	};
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
