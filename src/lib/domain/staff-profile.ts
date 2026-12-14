import { z } from 'zod';
import { getShiftTone, round2, sumDayNumbers } from './calculations';
import { CONTRACT_TYPES, type ContractType } from './rota-ai';
import { DAY_KEYS, type DayNumberMap, type DayStringMap } from './types';

export const STAFF_DOCUMENT_TYPES = [
	'contract',
	'contract_variation',
	'wtr_opt_out',
	'food_hygiene_cert',
	'right_to_work',
	'other'
] as const;

export type StaffDocumentType = (typeof STAFF_DOCUMENT_TYPES)[number];

export const STAFF_DOCUMENT_TYPE_LABELS: Record<StaffDocumentType, string> = {
	contract: 'Employment Contract',
	contract_variation: 'Contract Variation',
	wtr_opt_out: 'WTR 48h Opt-Out',
	food_hygiene_cert: 'Food Hygiene Certificate',
	right_to_work: 'Right to Work',
	other: 'Other HR Document'
};

export type ExtractionStatus =
	| 'pending'
	| 'processing'
	| 'completed'
	| 'failed'
	| 'not_applicable';

export interface ExtractedContractTerms {
	contractType: ContractType | null;
	minWeeklyHrs: number | null;
	maxWeeklyHrs: number | null;
	jobTitle: string | null;
	defaultRoleLabel: string | null;
	startDate: string | null;
	probationEndDate: string | null;
	holidayEntitlementDays: number | null;
	noticePeriod: string | null;
	hourlyRateGBP: number | null;
	wtrOptOutSigned: boolean | null;
	summaryNotes: string[];
}

const extractedContractSchema = z.object({
	contractType: z.enum(CONTRACT_TYPES).nullable().optional().default(null),
	minWeeklyHrs: z.coerce.number().finite().min(0).max(80).nullable().optional().default(null),
	maxWeeklyHrs: z.coerce.number().finite().min(0).max(80).nullable().optional().default(null),
	jobTitle: z.string().trim().max(120).nullable().optional().default(null),
	defaultRoleLabel: z.string().trim().max(80).nullable().optional().default(null),
	startDate: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullable()
		.optional()
		.catch(null)
		.default(null),
	probationEndDate: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/)
		.nullable()
		.optional()
		.catch(null)
		.default(null),
	holidayEntitlementDays: z.coerce
		.number()
		.finite()
		.min(0)
		.max(60)
		.nullable()
		.optional()
		.default(null),
	noticePeriod: z.string().trim().max(80).nullable().optional().default(null),
	hourlyRateGBP: z.coerce.number().finite().min(0).max(200).nullable().optional().default(null),
	wtrOptOutSigned: z.boolean().nullable().optional().default(null),
	summaryNotes: z.array(z.string().trim().min(1)).optional().default([])
});

function stripMarkdownFences(raw: string): string {
	const trimmed = raw.trim();
	const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	return match ? match[1].trim() : trimmed;
}

export function parseContractExtractionJson(rawText: string): ExtractedContractTerms {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stripMarkdownFences(rawText));
	} catch {
		throw new Error('Gemini returned malformed JSON while extracting contract terms.');
	}

	const res = extractedContractSchema.safeParse(parsed);
	if (!res.success) {
		throw new Error(
			res.error.issues[0]?.message ?? 'Extracted contract data did not match schema.'
		);
	}

	const d = res.data;
	return {
		contractType: d.contractType ?? null,
		minWeeklyHrs: d.minWeeklyHrs !== null ? round2(d.minWeeklyHrs) : null,
		maxWeeklyHrs: d.maxWeeklyHrs !== null ? round2(d.maxWeeklyHrs) : null,
		jobTitle: d.jobTitle || null,
		defaultRoleLabel: d.defaultRoleLabel || null,
		startDate: d.startDate || null,
		probationEndDate: d.probationEndDate || null,
		holidayEntitlementDays:
			d.holidayEntitlementDays !== null ? round2(d.holidayEntitlementDays) : null,
		noticePeriod: d.noticePeriod || null,
		hourlyRateGBP: d.hourlyRateGBP !== null ? round2(d.hourlyRateGBP) : null,
		wtrOptOutSigned: d.wtrOptOutSigned ?? null,
		summaryNotes: d.summaryNotes.slice(0, 6)
	};
}

/**
 * Exponential backoff schedule for Gemini 503/429 retries:
 * attempt 1 -> +30s, attempt 2 -> +2m, attempt 3 -> +5m,
 * attempt 4 -> +15m, attempt 5 -> +30m, attempt 6+ -> +60m
 */
export function computeNextRetryDelayMs(attemptNumber: number): number {
	const scheduleSeconds = [30, 120, 300, 900, 1800, 3600];
	const idx = Math.max(0, Math.min(attemptNumber - 1, scheduleSeconds.length - 1));
	return scheduleSeconds[idx] * 1000;
}

export interface StaffHoursMetrics {
	weeksSampled: number;
	rolling17WkAvgHrs: number;
	totalActualHrs: number;
	totalForecastHrs: number;
	contractMinHrs: number;
	avgWeeklyVarianceVsContract: number;
	wtrOver48Risk: boolean;
	shiftMix: {
		open: number;
		mid: number;
		close: number;
		holidayDays: number;
		sickDays: number;
	};
}

export function computeStaffHoursMetrics(
	entries: ReadonlyArray<{
		shifts: Partial<DayStringMap> | null;
		forecastHrs: Partial<DayNumberMap> | null;
		actualHrs: Partial<DayNumberMap> | null;
	}>,
	contractMinHrs: number,
	hasWtrOptOut: boolean
): StaffHoursMetrics {
	const recent = entries.slice(0, 17);
	let totalActualHrs = 0;
	let totalForecastHrs = 0;
	const shiftMix = { open: 0, mid: 0, close: 0, holidayDays: 0, sickDays: 0 };

	for (const e of recent) {
		const ac = sumDayNumbers(e.actualHrs ?? {});
		const fc = sumDayNumbers(e.forecastHrs ?? {});
		totalActualHrs = round2(totalActualHrs + (ac > 0 ? ac : fc));
		totalForecastHrs = round2(totalForecastHrs + fc);

		if (e.shifts) {
			for (const d of DAY_KEYS) {
				const tone = getShiftTone(e.shifts[d] ?? '');
				if (tone === 'open') shiftMix.open += 1;
				else if (tone === 'mid') shiftMix.mid += 1;
				else if (tone === 'close') shiftMix.close += 1;
				else if (tone === 'holiday') shiftMix.holidayDays += 1;
				else if (tone === 'sick') shiftMix.sickDays += 1;
			}
		}
	}

	const weeksSampled = recent.length;
	const rolling17WkAvgHrs = weeksSampled > 0 ? round2(totalActualHrs / weeksSampled) : 0;
	const avgWeeklyVarianceVsContract =
		weeksSampled > 0 ? round2(rolling17WkAvgHrs - contractMinHrs) : 0;

	return {
		weeksSampled,
		rolling17WkAvgHrs,
		totalActualHrs,
		totalForecastHrs,
		contractMinHrs,
		avgWeeklyVarianceVsContract,
		wtrOver48Risk: !hasWtrOptOut && rolling17WkAvgHrs > 48,
		shiftMix
	};
}

export type ComplianceTone = 'pass' | 'caution' | 'critical' | 'neutral';

export function evaluateExpiryTone(
	expiresAt: Date | string | null | undefined,
	now = new Date()
): { tone: ComplianceTone; label: string; daysRemaining: number | null } {
	if (!expiresAt) {
		return { tone: 'neutral', label: 'Not recorded', daysRemaining: null };
	}
	const exp = typeof expiresAt === 'string' ? new Date(expiresAt) : expiresAt;
	if (Number.isNaN(exp.getTime())) {
		return { tone: 'neutral', label: 'Invalid date', daysRemaining: null };
	}
	const diffMs = exp.getTime() - now.getTime();
	const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
	if (daysRemaining < 0) {
		return { tone: 'critical', label: `Overdue (${Math.abs(daysRemaining)}d)`, daysRemaining };
	}
	if (daysRemaining <= 30) {
		return { tone: 'caution', label: `Due in ${daysRemaining}d`, daysRemaining };
	}
	return { tone: 'pass', label: 'Current', daysRemaining };
}
