import { GEMINI_SCANNER_API_KEY } from '$app/env/private';
import { and, asc, eq, lte } from 'drizzle-orm';
import {
	computeNextRetryDelayMs,
	parseContractExtractionJson,
	type ExtractedContractTerms
} from '#lib/domain/staff-profile';
import { db, schema } from '#lib/server/db';

const CONTRACT_EXTRACTION_PROMPT = `
You are extracting structured UK employment contract terms for a café staff member (Spill The Beans).
Return ONLY a valid JSON object matching the schema below. Do not include markdown fences or extra prose.

Rules:
- Never guess or invent values not present in the document — return null for missing fields.
- Convert UK dates (DD/MM/YYYY) to ISO "YYYY-MM-DD" (or null).
- Map contractType to one of: "salaried", "guaranteed_min", "zero_hours", "casual", or null.
- Map defaultRoleLabel to the closest of: "Manager", "Supervisor", "Keyholder", "Barista", "Server", "Kitchen", "Cleaner", "Trainee", or null.
- Do NOT include sensitive PII (home address, NI number, bank details) in summaryNotes.

Required JSON Schema:
{
  "contractType": "salaried" | "guaranteed_min" | "zero_hours" | "casual" | null,
  "minWeeklyHrs": number | null,
  "maxWeeklyHrs": number | null,
  "jobTitle": string | null,
  "defaultRoleLabel": string | null,
  "startDate": "YYYY-MM-DD" | null,
  "probationEndDate": "YYYY-MM-DD" | null,
  "holidayEntitlementDays": number | null,
  "noticePeriod": string | null,
  "hourlyRateGBP": number | null,
  "wtrOptOutSigned": boolean | null,
  "summaryNotes": string[]
}
`.trim();

const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
const CONTRACT_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'] as const;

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

export class ContractExtractionError extends Error {
	readonly retryable: boolean;
	readonly status: number;

	constructor(message: string, retryable: boolean, status = 502) {
		super(message);
		this.name = 'ContractExtractionError';
		this.retryable = retryable;
		this.status = status;
	}
}

export async function extractContractWithGemini(
	fileDataBase64: string,
	mimeType: string
): Promise<{ terms: ExtractedContractTerms; model: string }> {
	const apiKey = (GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new ContractExtractionError(
			'GEMINI_SCANNER_API_KEY is not configured.',
			false,
			503
		);
	}

	let lastMessage = 'Gemini could not extract contract terms.';
	let lastStatus = 502;
	let lastRetryable = true;

	for (let i = 0; i < CONTRACT_MODELS.length; i++) {
		const model = CONTRACT_MODELS[i];
		const hasNext = i < CONTRACT_MODELS.length - 1;
		const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

		try {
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
								{ text: CONTRACT_EXTRACTION_PROMPT },
								{
									inline_data: {
										mime_type: mimeType,
										data: fileDataBase64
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

			let data: GeminiGenerateContentResponse | null = null;
			try {
				data = (await response.json()) as GeminiGenerateContentResponse;
			} catch {
				data = null;
			}

			const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
			if (response.ok && text) {
				const terms = parseContractExtractionJson(text);
				return { terms, model };
			}

			lastStatus = response.status;
			lastRetryable = RETRYABLE_STATUS_CODES.has(response.status);
			lastMessage =
				data?.error?.message || `Gemini (${model}) returned HTTP ${response.status}.`;

			if (hasNext && lastRetryable) continue;
			break;
		} catch (err) {
			if (err instanceof ContractExtractionError) throw err;
			const isTimeout = err instanceof Error && err.name === 'TimeoutError';
			lastStatus = isTimeout ? 504 : 502;
			lastRetryable = true;
			lastMessage = isTimeout
				? 'Gemini request timed out (will retry).'
				: err instanceof Error
					? err.message
					: 'Network error reaching Gemini.';
			if (hasNext) continue;
			break;
		}
	}

	throw new ContractExtractionError(lastMessage, lastRetryable, lastStatus);
}

export interface QueueProcessResult {
	processed: number;
	completed: number;
	requeued: number;
	failed: number;
}

/**
 * Processes due `pending` jobs in `staff_documents` with exponential backoff on
 * retryable Gemini errors (e.g. 503 / 429 / timeouts). Safe to call from
 * upload handlers, client polling, or a scheduled cron endpoint.
 */
export async function processStaffDocumentExtractionQueue(options?: {
	documentId?: string;
	limit?: number;
}): Promise<QueueProcessResult> {
	const limit = options?.limit ?? 3;
	const now = new Date();

	const dueJobs = options?.documentId
		? await db
				.select()
				.from(schema.staffDocuments)
				.where(
					and(
						eq(schema.staffDocuments.id, options.documentId),
						eq(schema.staffDocuments.extractionStatus, 'pending')
					)
				)
				.limit(1)
		: await db
				.select()
				.from(schema.staffDocuments)
				.where(
					and(
						eq(schema.staffDocuments.extractionStatus, 'pending'),
						lte(schema.staffDocuments.nextRetryAt, now)
					)
				)
				.orderBy(asc(schema.staffDocuments.nextRetryAt))
				.limit(limit);

	const result: QueueProcessResult = {
		processed: 0,
		completed: 0,
		requeued: 0,
		failed: 0
	};

	for (const job of dueJobs) {
		// Atomic claim so concurrent workers don't double-process the same job
		const [claimed] = await db
			.update(schema.staffDocuments)
			.set({
				extractionStatus: 'processing',
				lastAttemptedAt: new Date(),
				updatedAt: new Date()
			})
			.where(
				and(
					eq(schema.staffDocuments.id, job.id),
					eq(schema.staffDocuments.extractionStatus, 'pending')
				)
			)
			.returning();

		if (!claimed) continue;
		result.processed += 1;

		const nextAttempt = claimed.extractionAttempts + 1;

		try {
			const { terms, model } = await extractContractWithGemini(
				claimed.fileDataBase64,
				claimed.mimeType
			);

			await db
				.update(schema.staffDocuments)
				.set({
					extractionStatus: 'completed',
					extractionAttempts: nextAttempt,
					extractedAt: new Date(),
					extractedModel: model,
					extractedTerms: terms,
					extractionError: null,
					nextRetryAt: null,
					updatedAt: new Date()
				})
				.where(eq(schema.staffDocuments.id, claimed.id));

			result.completed += 1;
		} catch (err) {
			const retryable = err instanceof ContractExtractionError ? err.retryable : true;
			const message = err instanceof Error ? err.message : 'Extraction failed.';
			const exhausted = !retryable || nextAttempt >= claimed.maxAttempts;

			if (exhausted) {
				await db
					.update(schema.staffDocuments)
					.set({
						extractionStatus: 'failed',
						extractionAttempts: nextAttempt,
						extractionError: message,
						nextRetryAt: null,
						updatedAt: new Date()
					})
					.where(eq(schema.staffDocuments.id, claimed.id));
				result.failed += 1;
			} else {
				const delayMs = computeNextRetryDelayMs(nextAttempt);
				await db
					.update(schema.staffDocuments)
					.set({
						extractionStatus: 'pending',
						extractionAttempts: nextAttempt,
						extractionError: message,
						nextRetryAt: new Date(Date.now() + delayMs),
						updatedAt: new Date()
					})
					.where(eq(schema.staffDocuments.id, claimed.id));
				result.requeued += 1;
			}
		}
	}

	return result;
}
