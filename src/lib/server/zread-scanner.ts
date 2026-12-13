import { GEMINI_SCANNER_API_KEY } from '$app/env/private';
import { parseZReadGeminiJson, type ZReadScanResult } from '#lib/domain/zread-scanner';

export const ZREAD_EXTRACTION_PROMPT = `
You are extracting end-of-day till Z-read figures for a UK café (Spill The Beans).
Return ONLY a valid JSON object matching the schema below. Do not include markdown fences or extra prose.

UK Formatting Rules:
- Dates on UK till receipts use day-first format (DD/MM/YYYY or DD/MM/YY). Convert to "YYYY-MM-DD" (or null if unreadable).
- All monetary values must be decimal strings in GBP (e.g. "412.50", "0.00") or null if that line is NOT present on the slip.
- Never guess or invent a figure that is not printed on the slip — return null for missing fields.
- Do NOT include physical cash counted/banked or till float.

Field Mapping Guidance:
- "salesVat": Gross sales subject to Standard 20% UK VAT (often labelled "VAT 20%", "Standard Rated", "Std VAT Sales", "Sit-In Sales", or "Taxable Sales").
- "salesNonVat": Gross sales at 0% / Zero-Rated / Exempt VAT (often labelled "Zero Rated", "0% VAT", "Non-VAT", or "Takeaway Zero Rated").
- "voucherSales": Gift vouchers or gift cards SOLD during the day (often labelled "Vouchers Sold", "Gift Card Issue").
- "discountsTill": Total discounts / promotions / staff discounts given (return as a positive decimal string, e.g. "14.50").
- "cardTakings": Total Card / PDQ / Contactless / Apple Pay / Chip & PIN takings (often labelled "Card", "PDQ", "EFT", "Credit/Debit Card").
- "vouchersRedeemed": Gift vouchers REDEEMED as tender (often labelled "Vouchers Redeemed", "Gift Card Tender").
- "printedGrossTotal": The slip's printed overall Gross Sales / Total Sales figure (used only for arithmetic verification).
- "printedVatTotal": The slip's printed total VAT amount (used only for arithmetic verification).
- "branchHint": Café branch or site name if printed on the header (e.g. "Battlefield", "Shawlands"), else null.
- "notes": Short array of helpful observations if any figure was partially obscured, ambiguous, or split across lines.

For each of the 6 fields, return an object {"value": "123.45" | null, "rawLabel": "exact label text from slip" | null}.

Required JSON Schema:
{
  "date": "YYYY-MM-DD" | null,
  "branchHint": string | null,
  "salesVat": { "value": string | null, "rawLabel": string | null },
  "salesNonVat": { "value": string | null, "rawLabel": string | null },
  "voucherSales": { "value": string | null, "rawLabel": string | null },
  "discountsTill": { "value": string | null, "rawLabel": string | null },
  "cardTakings": { "value": string | null, "rawLabel": string | null },
  "vouchersRedeemed": { "value": string | null, "rawLabel": string | null },
  "printedGrossTotal": string | null,
  "printedVatTotal": string | null,
  "notes": string[]
}
`.trim();

export class ZReadScannerError extends Error {
	readonly status: number;

	constructor(message: string, status = 500) {
		super(message);
		this.name = 'ZReadScannerError';
		this.status = status;
	}
}

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

interface GeminiGenerateContentResponse {
	candidates?: Array<{
		content?: {
			parts?: Array<{
				text?: string;
			}>;
		};
	}>;
	error?: {
		code?: number;
		message?: string;
		status?: string;
	};
}

const ZREAD_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'] as const;

async function callGeminiModel(
	apiKey: string,
	model: string,
	imageBase64: string,
	mimeType: string
): Promise<{ status: number; ok: boolean; text?: string; errorMessage?: string }> {
	const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

	const response = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'x-goog-api-key': apiKey
		},
		signal: AbortSignal.timeout(25_000),
		body: JSON.stringify({
			contents: [
				{
					parts: [
						{ text: ZREAD_EXTRACTION_PROMPT },
						{
							inline_data: {
								mime_type: mimeType,
								data: imageBase64
							}
						}
					]
				}
			],
			generationConfig: {
				responseMimeType: 'application/json',
				temperature: 0.1
			}
		})
	});

	let data: GeminiGenerateContentResponse | null;
	try {
		data = (await response.json()) as GeminiGenerateContentResponse;
	} catch {
		data = null;
	}

	const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
	if (!response.ok || !text) {
		const errorMessage =
			data?.error?.message ||
			`Gemini Vision (${model}) returned HTTP ${response.status} without a response.`;
		return { status: response.status, ok: false, errorMessage };
	}

	return { status: response.status, ok: true, text };
}

/**
 * Sends a Z-read image or PDF to Gemini Vision using the configured model cascade
 * and returns normalized, sanity-checked till figures.
 */
export async function scanZReadWithGemini(
	imageBase64: string,
	mimeType: string
): Promise<ZReadScanResult> {
	const apiKey = (GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new ZReadScannerError(
			'Z-read scanner is not configured yet. Ask an administrator to add GEMINI_SCANNER_API_KEY.',
			503
		);
	}

	let lastErrorMessage = 'Gemini Vision could not process this slip.';
	let lastStatus = 502;

	for (let i = 0; i < ZREAD_MODELS.length; i++) {
		const model = ZREAD_MODELS[i];
		const hasNextModel = i < ZREAD_MODELS.length - 1;

		try {
			const res = await callGeminiModel(apiKey, model, imageBase64, mimeType);
			if (res.ok && res.text) {
				try {
					return parseZReadGeminiJson(res.text, model);
				} catch (parseErr) {
					throw new ZReadScannerError(
						parseErr instanceof Error
							? parseErr.message
							: 'Could not read structured figures from this Z-read.',
						422
					);
				}
			}

			lastStatus = res.status;
			lastErrorMessage = res.errorMessage ?? lastErrorMessage;

			if (hasNextModel && RETRYABLE_STATUS_CODES.has(res.status)) {
				continue;
			}
			break;
		} catch (err) {
			if (err instanceof ZReadScannerError) {
				throw err;
			}
			// Network or timeout error — try fallback model if available
			const isTimeout = err instanceof Error && err.name === 'TimeoutError';
			lastStatus = isTimeout ? 504 : 502;
			lastErrorMessage = isTimeout
				? 'The Z-read scan timed out. Please try a clearer or smaller photo.'
				: 'Unable to reach Gemini Vision service. Please try again.';
			if (hasNextModel) {
				continue;
			}
			break;
		}
	}

	if (lastStatus === 401 || lastStatus === 403) {
		throw new ZReadScannerError(
			'Gemini API key was rejected or lacks permission. Check GEMINI_SCANNER_API_KEY in your environment settings.',
			503
		);
	}
	if (lastStatus === 429) {
		throw new ZReadScannerError(
			'Gemini Vision rate limit reached. Please wait a minute and try again.',
			429
		);
	}
	if (lastStatus === 503 || lastStatus === 504) {
		throw new ZReadScannerError(
			'Gemini Vision is temporarily busy. Please try again in a few seconds or enter figures manually.',
			503
		);
	}

	throw new ZReadScannerError(lastErrorMessage, 502);
}
