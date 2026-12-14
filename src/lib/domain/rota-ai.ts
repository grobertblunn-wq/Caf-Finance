import { z } from 'zod';
import {
	emptyDayNumbers,
	emptyDayStrings,
	parseShiftHours,
	round2,
	sumDayNumbers
} from './calculations';
import { DAY_KEYS, type DayKey, type DayNumberMap, type DayStringMap } from './types';

export const CONTRACT_TYPES = ['salaried', 'guaranteed_min', 'zero_hours', 'casual'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const CONTRACT_TYPE_LABELS: Record<ContractType, string> = {
	salaried: 'Salaried',
	guaranteed_min: 'Guaranteed Min Hours',
	zero_hours: 'Zero-Hours',
	casual: 'Casual / Bank'
};

export interface StaffContractProfile {
	contractType: ContractType;
	minWeeklyHrs: number;
	maxWeeklyHrs: number | null;
	defaultRoleLabel: string;
	canOpen: boolean;
	canClose: boolean;
	unavailableDays: DayKey[];
	schedulingNotes: string;
}

export const DEFAULT_STAFF_CONTRACT_PROFILE: StaffContractProfile = {
	contractType: 'zero_hours',
	minWeeklyHrs: 0,
	maxWeeklyHrs: null,
	defaultRoleLabel: 'Server',
	canOpen: false,
	canClose: false,
	unavailableDays: [],
	schedulingNotes: ''
};

export const dayKeySchema = z.enum(DAY_KEYS);

export const staffContractProfileSchema = z.object({
	contractType: z.enum(CONTRACT_TYPES).default('zero_hours'),
	minWeeklyHrs: z.coerce.number().finite().min(0).max(80).default(0),
	maxWeeklyHrs: z
		.union([z.coerce.number().finite().min(0).max(80), z.null(), z.literal('')])
		.transform((v) => (v === '' || v === null || Number.isNaN(v) ? null : round2(v)))
		.default(null),
	defaultRoleLabel: z.string().trim().max(80).default('Server'),
	canOpen: z.boolean().default(false),
	canClose: z.boolean().default(false),
	unavailableDays: z.array(dayKeySchema).default([]),
	schedulingNotes: z.string().trim().max(500).default('')
});

export function normalizeStaffContractProfile(
	raw?: Partial<StaffContractProfile> | null
): StaffContractProfile {
	if (!raw || typeof raw !== 'object') {
		return { ...DEFAULT_STAFF_CONTRACT_PROFILE, unavailableDays: [] };
	}
	const parsed = staffContractProfileSchema.safeParse(raw);
	if (parsed.success) {
		const data = parsed.data;
		// Deduplicate unavailable days in canonical order
		const daySet = new Set(data.unavailableDays);
		const unavailableDays = DAY_KEYS.filter((d) => daySet.has(d));
		return {
			...data,
			minWeeklyHrs: round2(data.minWeeklyHrs),
			maxWeeklyHrs:
				data.maxWeeklyHrs !== null && data.maxWeeklyHrs < data.minWeeklyHrs
					? round2(data.minWeeklyHrs)
					: data.maxWeeklyHrs,
			defaultRoleLabel: data.defaultRoleLabel || 'Server',
			unavailableDays
		};
	}
	return { ...DEFAULT_STAFF_CONTRACT_PROFILE, unavailableDays: [] };
}

export interface RotaLockedEntry {
	staffUserId: string | null;
	staffName: string;
	roleLabel: string;
	contractHrs: number;
	shifts: Partial<DayStringMap>;
}

export interface RotaStaffPoolMember {
	userId: string;
	name: string;
	displayName: string;
	jobTitle: string;
	contract: StaffContractProfile;
}

export interface RotaBusinessContext {
	shiftPatterns: Array<{
		code: string;
		name: string;
		startTime: string;
		endTime: string;
		daysOfWeek: string[];
	}>;
	historicalDailySalesAvg: DayNumberMap | null;
	historicalWeeklySalesAvg: number | null;
	historicalWeeklyHoursAvg: number | null;
	historicalWeeksSampled: number;
	recentRotaWeekEnding: string | null;
	recentRotaSample: Array<{
		staffName: string;
		roleLabel: string;
		shifts: DayStringMap;
	}>;
}

export interface RotaDraftRequest {
	branchId: string;
	branchName: string;
	weekEnding: string;
	problemStatement: string;
	targetWeeklyHours?: number | null;
	preserveLockedCodes: boolean;
	lockedEntries: RotaLockedEntry[];
	staffPool: RotaStaffPoolMember[];
	dailySalesForecast?: DayNumberMap;
	businessContext?: RotaBusinessContext;
}

export interface RotaDraftWarning {
	severity: 'info' | 'warning' | 'critical';
	staffName?: string;
	day?: DayKey;
	message: string;
}

export interface RotaDraftEntry {
	staffUserId: string | null;
	staffName: string;
	roleLabel: string;
	contractHrs: number;
	shifts: DayStringMap;
	forecastHrs: DayNumberMap;
}

export interface RotaDraftResponse {
	model: string;
	entries: RotaDraftEntry[];
	summary: {
		totalForecastHrs: number;
		rationale: string[];
	};
	warnings: RotaDraftWarning[];
}

const dayStringPartialSchema = z
	.object({
		Mon: z.string().max(40).optional(),
		Tue: z.string().max(40).optional(),
		Wed: z.string().max(40).optional(),
		Thu: z.string().max(40).optional(),
		Fri: z.string().max(40).optional(),
		Sat: z.string().max(40).optional(),
		Sun: z.string().max(40).optional()
	})
	.default({});

const dayNumberPartialSchema = z
	.object({
		Mon: z.coerce.number().finite().min(0).max(24).optional(),
		Tue: z.coerce.number().finite().min(0).max(24).optional(),
		Wed: z.coerce.number().finite().min(0).max(24).optional(),
		Thu: z.coerce.number().finite().min(0).max(24).optional(),
		Fri: z.coerce.number().finite().min(0).max(24).optional(),
		Sat: z.coerce.number().finite().min(0).max(24).optional(),
		Sun: z.coerce.number().finite().min(0).max(24).optional()
	})
	.default({});

const rawGeminiRotaSchema = z.object({
	entries: z
		.array(
			z.object({
				staffUserId: z.string().nullable().optional(),
				staffName: z.string().trim().min(1).max(120),
				roleLabel: z.string().trim().max(80).optional(),
				contractHrs: z.coerce.number().finite().min(0).max(80).optional(),
				shifts: dayStringPartialSchema,
				forecastHrs: dayNumberPartialSchema.optional()
			})
		)
		.min(1, 'AI returned an empty rota with no staff entries.'),
	rationale: z.array(z.string().trim().min(1)).default([]),
	warnings: z
		.array(
			z.object({
				severity: z.enum(['info', 'warning', 'critical']).default('warning'),
				staffName: z.string().trim().optional(),
				day: z.enum(DAY_KEYS).optional(),
				message: z.string().trim().min(1)
			})
		)
		.default([])
});

function stripMarkdownFences(raw: string): string {
	const trimmed = raw.trim();
	const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	return match ? match[1].trim() : trimmed;
}

/**
 * Parses and normalizes the structured JSON returned by Gemini into a clean
 * RotaDraftResponse, recalculating shift hours deterministically and checking
 * contractual minimums / maximums / unavailable days.
 */
export function parseRotaDraftGeminiJson(
	rawText: string,
	model: string,
	staffPool: readonly RotaStaffPoolMember[]
): RotaDraftResponse {
	let parsedJson: unknown;
	try {
		parsedJson = JSON.parse(stripMarkdownFences(rawText));
	} catch {
		throw new Error('Gemini returned malformed JSON for the draft rota. Please try again.');
	}

	const validated = rawGeminiRotaSchema.safeParse(parsedJson);
	if (!validated.success) {
		throw new Error(
			validated.error.issues[0]?.message ?? 'Gemini draft rota did not match the expected schema.'
		);
	}

	const poolById = new Map(staffPool.map((m) => [m.userId, m]));
	const poolByName = new Map(
		staffPool.flatMap((m) => [
			[m.name.trim().toLowerCase(), m] as const,
			[m.displayName.trim().toLowerCase(), m] as const
		])
	);

	const seenNames = new Set<string>();
	const entries: RotaDraftEntry[] = [];
	const warnings: RotaDraftWarning[] = [...validated.data.warnings];
	let totalForecastHrs = 0;

	for (const rawEntry of validated.data.entries) {
		const normName = rawEntry.staffName.trim().toLowerCase();
		if (seenNames.has(normName)) continue;
		seenNames.add(normName);

		const matchedStaff =
			(rawEntry.staffUserId ? poolById.get(rawEntry.staffUserId) : undefined) ??
			poolByName.get(normName);

		const shifts = emptyDayStrings();
		const forecastHrs = emptyDayNumbers();

		for (const d of DAY_KEYS) {
			const shiftStr = (rawEntry.shifts[d] ?? '').trim();
			shifts[d] = shiftStr;
			const parsedHrs = parseShiftHours(shiftStr);
			if (parsedHrs !== null) {
				forecastHrs[d] = round2(parsedHrs);
			} else {
				const upper = shiftStr.toUpperCase();
				const isOff = ['', 'X', 'OFF', 'H', 'HOL', 'HOLIDAY', 'S', 'SICK'].includes(upper);
				forecastHrs[d] = isOff ? 0 : round2(rawEntry.forecastHrs?.[d] ?? 0);
			}
		}

		const weeklyHrs = sumDayNumbers(forecastHrs);
		totalForecastHrs = round2(totalForecastHrs + weeklyHrs);

		const contractHrs = round2(
			matchedStaff ? matchedStaff.contract.minWeeklyHrs : (rawEntry.contractHrs ?? 0)
		);

		// Deterministic contract compliance checks so warnings are never missed
		if (matchedStaff) {
			const c = matchedStaff.contract;
			if (c.minWeeklyHrs > 0 && weeklyHrs < c.minWeeklyHrs) {
				const alreadyFlagged = warnings.some(
					(w) =>
						w.staffName?.toLowerCase() === rawEntry.staffName.toLowerCase() &&
						w.message.toLowerCase().includes('min')
				);
				if (!alreadyFlagged) {
					warnings.push({
						severity: 'warning',
						staffName: rawEntry.staffName,
						message: `Scheduled ${weeklyHrs}h — below ${c.minWeeklyHrs}h contractual minimum.`
					});
				}
			}
			if (c.maxWeeklyHrs !== null && weeklyHrs > c.maxWeeklyHrs) {
				warnings.push({
					severity: 'warning',
					staffName: rawEntry.staffName,
					message: `Scheduled ${weeklyHrs}h — exceeds ${c.maxWeeklyHrs}h weekly cap.`
				});
			}
			for (const unavailDay of c.unavailableDays) {
				if (forecastHrs[unavailDay] > 0) {
					warnings.push({
						severity: 'critical',
						staffName: rawEntry.staffName,
						day: unavailDay,
						message: `Scheduled on ${unavailDay} (${shifts[unavailDay]}), which is marked unavailable.`
					});
				}
			}
		}

		entries.push({
			staffUserId: matchedStaff?.userId ?? rawEntry.staffUserId ?? null,
			staffName: rawEntry.staffName.trim(),
			roleLabel:
				rawEntry.roleLabel?.trim() ||
				matchedStaff?.contract.defaultRoleLabel ||
				matchedStaff?.jobTitle ||
				'Server',
			contractHrs,
			shifts,
			forecastHrs
		});
	}

	return {
		model,
		entries,
		summary: {
			totalForecastHrs,
			rationale: validated.data.rationale.slice(0, 6)
		},
		warnings
	};
}
