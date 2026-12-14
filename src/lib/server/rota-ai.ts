import { GEMINI_SCANNER_API_KEY } from '$app/env/private';
import {
	parseRotaDraftGeminiJson,
	type RotaDraftRequest,
	type RotaDraftResponse
} from '#lib/domain/rota-ai';

export class RotaAiError extends Error {
	readonly status: number;

	constructor(message: string, status = 500) {
		super(message);
		this.name = 'RotaAiError';
		this.status = status;
	}
}

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const ROTA_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'] as const;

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

function buildRotaPrompt(req: RotaDraftRequest): string {
	const contextPayload = {
		branch: req.branchName,
		weekEndingSunday: req.weekEnding,
		targetWeeklyHours: req.targetWeeklyHours ?? null,
		preserveLockedCodes: req.preserveLockedCodes,
		dailySalesForecastGBP: req.dailySalesForecast ?? null,
		businessContext: req.businessContext ?? null,
		staffPool: req.staffPool.map((s) => ({
			staffUserId: s.userId,
			staffName: s.displayName || s.name,
			fullName: s.name,
			jobTitle: s.jobTitle,
			contractType: s.contract.contractType,
			minWeeklyHrs: s.contract.minWeeklyHrs,
			maxWeeklyHrs: s.contract.maxWeeklyHrs,
			defaultRoleLabel: s.contract.defaultRoleLabel,
			canOpen: s.contract.canOpen,
			canClose: s.contract.canClose,
			unavailableDays: s.contract.unavailableDays,
			schedulingNotes: s.contract.schedulingNotes
		})),
		existingEntries: req.lockedEntries
	};

	const extraNotes = req.problemStatement.trim();

	return `
You are an expert UK café operations manager automatically drafting a weekly staff rota for Spill The Beans (${req.branchName}) for W/E ${req.weekEnding}.
Return ONLY a valid JSON object matching the schema below. Do not include markdown fences or extra prose.

${extraNotes ? `Optional Manager Notes for this week:\n${extraNotes}\n` : 'No extra manager notes — derive the optimal rota automatically from the branch business context and staff contracts.'}

Scheduling Rules:
1. Derive business staffing needs automatically from businessContext:
   - Align shift start/end times with businessContext.shiftPatterns when provided.
   - Weight daily headcount and hours to match businessContext.historicalDailySalesAvg (busier days like weekends get more coverage; quieter days stay lean).
   - Keep total weekly hours close to businessContext.historicalWeeklyHoursAvg (or targetWeeklyHours if explicitly set) while meeting contractual minimums.
   - Use businessContext.recentRotaSample as a reference for normal shift patterns and role mix.
2. Honour contractual obligations strictly:
   - Give every staff member with minWeeklyHrs > 0 at least their minimum weekly hours (unless on holiday/sick).
   - Never exceed a staff member's maxWeeklyHrs if set.
   - Never schedule anyone on their unavailableDays.
   - Respect schedulingNotes (e.g. no clopens, AM/PM preference).
3. Keyholder coverage:
   - Every trading day should have at least one staff member with canOpen: true on an opening shift (< 09:00) and at least one with canClose: true on a closing shift (if available in the staff pool).
4. Shift string format:
   - Use 24-hour ranges like "07:30-15:30", "09:00-17:00", "10:00-18:00".
   - Use "OFF" for days off, "H" for holiday, "S" for sick.
   - If preserveLockedCodes is true, keep any existing "H", "HOL", "S", "SICK", or "X"/"OFF" codes from existingEntries.
5. Keep staffUserId and staffName consistent with staffPool / existingEntries.
6. If a constraint cannot be fully satisfied, still produce the best possible draft and add a clear item to "warnings".
7. Provide 3 to 5 concise bullet points in "rationale" explaining how you balanced sales demand, shift patterns, and contractual obligations.

Context JSON:
${JSON.stringify(contextPayload, null, 2)}

Required JSON Output Schema:
{
  "entries": [
    {
      "staffUserId": string | null,
      "staffName": string,
      "roleLabel": string,
      "contractHrs": number,
      "shifts": {
        "Mon": string,
        "Tue": string,
        "Wed": string,
        "Thu": string,
        "Fri": string,
        "Sat": string,
        "Sun": string
      },
      "forecastHrs": {
        "Mon": number,
        "Tue": number,
        "Wed": number,
        "Thu": number,
        "Fri": number,
        "Sat": number,
        "Sun": number
      }
    }
  ],
  "rationale": string[],
  "warnings": [
    {
      "severity": "info" | "warning" | "critical",
      "staffName"?: string,
      "day"?: "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun",
      "message": string
    }
  ]
}
`.trim();
}

async function callGeminiRotaModel(
	apiKey: string,
	model: string,
	prompt: string
): Promise<{ status: number; ok: boolean; text?: string; errorMessage?: string }> {
	const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

	const response = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'x-goog-api-key': apiKey
		},
		signal: AbortSignal.timeout(35_000),
		body: JSON.stringify({
			contents: [{ parts: [{ text: prompt }] }],
			generationConfig: {
				responseMimeType: 'application/json',
				temperature: 0.2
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
			`Gemini (${model}) returned HTTP ${response.status} without a response.`;
		return { status: response.status, ok: false, errorMessage };
	}

	return { status: response.status, ok: true, text };
}

export async function draftRotaWithGemini(req: RotaDraftRequest): Promise<RotaDraftResponse> {
	const apiKey = (GEMINI_SCANNER_API_KEY ?? process.env.GEMINI_SCANNER_API_KEY)?.trim();
	if (!apiKey) {
		throw new RotaAiError(
			'Gemini API key is not configured yet. Ask an administrator to set GEMINI_SCANNER_API_KEY.',
			503
		);
	}

	const prompt = buildRotaPrompt(req);
	let lastErrorMessage = 'Gemini could not generate a draft rota.';
	let lastStatus = 502;

	for (let i = 0; i < ROTA_MODELS.length; i++) {
		const model = ROTA_MODELS[i];
		const hasNextModel = i < ROTA_MODELS.length - 1;

		try {
			const res = await callGeminiRotaModel(apiKey, model, prompt);
			if (res.ok && res.text) {
				try {
					return parseRotaDraftGeminiJson(res.text, model, req.staffPool);
				} catch (parseErr) {
					throw new RotaAiError(
						parseErr instanceof Error
							? parseErr.message
							: 'Could not parse structured rota from Gemini.',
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
			if (err instanceof RotaAiError) throw err;
			const isTimeout = err instanceof Error && err.name === 'TimeoutError';
			lastStatus = isTimeout ? 504 : 502;
			lastErrorMessage = isTimeout
				? 'The AI rota draft timed out. Please try again with a shorter instruction.'
				: 'Unable to reach Gemini service. Please try again.';
			if (hasNextModel) continue;
			break;
		}
	}

	if (lastStatus === 401 || lastStatus === 403) {
		throw new RotaAiError(
			'Gemini API key was rejected or lacks permission. Check GEMINI_SCANNER_API_KEY in your environment settings.',
			503
		);
	}
	if (lastStatus === 429) {
		throw new RotaAiError(
			'Gemini rate limit reached. Please wait a minute and try again.',
			429
		);
	}

	throw new RotaAiError(lastErrorMessage, lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502);
}
