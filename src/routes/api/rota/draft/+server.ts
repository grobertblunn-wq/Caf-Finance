import { json } from '@sveltejs/kit';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import {
	emptyDayNumbers,
	emptyDayStrings,
	parseNumeric,
	round2,
	snapToSundayISO
} from '#lib/domain/calculations';
import {
	normalizeStaffContractProfile,
	type RotaBusinessContext
} from '#lib/domain/rota-ai';
import { DAY_KEYS, type DayNumberMap, type DayStringMap } from '#lib/domain/types';
import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { db, schema } from '#lib/server/db';
import { draftRotaWithGemini, RotaAiError } from '#lib/server/rota-ai';
import { branchesStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

const draftRotaBodySchema = z.object({
	weekEnding: z.string().min(1),
	problemStatement: z.string().trim().max(2000).default(''),
	targetWeeklyHours: z
		.union([z.coerce.number().finite().min(0).max(1000), z.null(), z.literal('')])
		.transform((v) => (v === '' || v === null || Number.isNaN(v) ? null : v))
		.optional(),
	preserveLockedCodes: z.boolean().default(true),
	lockedEntries: z
		.array(
			z.object({
				staffUserId: z.string().nullable().optional(),
				staffName: z.string().trim().min(1).max(120),
				roleLabel: z.string().trim().max(80).default('Server'),
				contractHrs: z.coerce.number().finite().min(0).max(80).default(0),
				shifts: z.record(z.string(), z.string()).default({})
			})
		)
		.default([]),
	dailySalesForecast: z.record(z.string(), z.coerce.number().finite().min(0)).optional()
});

export const POST: RequestHandler = async ({ locals, request }) => {
	const ctx = requirePermission(locals, 'rota', 'manage');
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Invalid JSON request body.' }, { status: 400 });
	}

	const parsed = draftRotaBodySchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Invalid rota draft request.' },
			{ status: 400 }
		);
	}

	const weekEnding = snapToSundayISO(parsed.data.weekEnding);

	const [branch, activeUsers, shiftPatternRows, recentWdbWeeks] = await Promise.all([
		branchesStore.getBranchById(actor, branchId),
		db
			.select({
				id: schema.user.id,
				name: schema.user.name,
				displayName: schema.user.displayName,
				jobTitle: schema.user.jobTitle,
				schedulingProfile: schema.user.schedulingProfile
			})
			.from(schema.user)
			.where(
				and(
					eq(schema.user.active, true),
					or(eq(schema.user.branchAccess, branchId), eq(schema.user.branchAccess, 'all'))
				)
			)
			.orderBy(asc(schema.user.name)),
		db
			.select()
			.from(schema.shiftPatterns)
			.where(
				and(
					eq(schema.shiftPatterns.active, true),
					or(eq(schema.shiftPatterns.branchId, branchId), isNull(schema.shiftPatterns.branchId))
				)
			)
			.orderBy(asc(schema.shiftPatterns.sortOrder), asc(schema.shiftPatterns.startTime)),
		db
			.select()
			.from(schema.wdbWeeks)
			.where(eq(schema.wdbWeeks.branchId, branchId))
			.orderBy(desc(schema.wdbWeeks.weekEnding))
			.limit(8)
	]);

	const branchStaff = activeUsers.map((u) => ({
		userId: u.id,
		name: u.name,
		displayName: u.displayName || u.name,
		jobTitle: u.jobTitle,
		contract: normalizeStaffContractProfile(u.schedulingProfile)
	}));

	if (branchStaff.length === 0 && parsed.data.lockedEntries.length === 0) {
		return json(
			{
				error:
					'No active team members found for this branch. Add staff in Team & Roles or add rows to the rota first.'
			},
			{ status: 400 }
		);
	}

	// Derive historical daily sales & weekly labour averages from recent WDB weeks
	const salesWeeks = recentWdbWeeks.filter((w) => parseNumeric(w.grossSales) > 0).slice(0, 6);
	let historicalDailySalesAvg: DayNumberMap | null = null;
	let historicalWeeklySalesAvg: number | null = null;
	if (salesWeeks.length > 0) {
		const totals = emptyDayNumbers();
		let weeklyTotal = 0;
		for (const w of salesWeeks) {
			weeklyTotal += parseNumeric(w.grossSales);
			for (const d of DAY_KEYS) {
				totals[d] +=
					parseNumeric(w.dailyFigures?.salesVat?.[d]) +
					parseNumeric(w.dailyFigures?.salesNonVat?.[d]) +
					parseNumeric(w.dailyFigures?.voucherSales?.[d]);
			}
		}
		historicalDailySalesAvg = emptyDayNumbers();
		for (const d of DAY_KEYS) {
			historicalDailySalesAvg[d] = round2(totals[d] / salesWeeks.length);
		}
		historicalWeeklySalesAvg = round2(weeklyTotal / salesWeeks.length);
	}

	const labourWeeks = recentWdbWeeks
		.filter((w) => parseNumeric(w.rotaActualHrs) > 0 || parseNumeric(w.rotaForecastHrs) > 0)
		.slice(0, 6);
	const historicalWeeklyHoursAvg =
		labourWeeks.length > 0
			? round2(
					labourWeeks.reduce(
						(sum, w) =>
							sum + (parseNumeric(w.rotaActualHrs) || parseNumeric(w.rotaForecastHrs)),
						0
					) / labourWeeks.length
				)
			: null;

	// Pull most recent scheduled rota as a reference pattern
	const latestScheduledWeek = recentWdbWeeks.find(
		(w) =>
			w.weekEnding !== weekEnding &&
			(parseNumeric(w.rotaActualHrs) > 0 || parseNumeric(w.rotaForecastHrs) > 0)
	);
	const recentRotaRows = latestScheduledWeek
		? await db
				.select()
				.from(schema.rotaEntries)
				.where(eq(schema.rotaEntries.wdbWeekId, latestScheduledWeek.id))
				.orderBy(asc(schema.rotaEntries.sortOrder))
		: [];

	const businessContext: RotaBusinessContext = {
		shiftPatterns: shiftPatternRows.map((p) => ({
			code: p.code,
			name: p.name,
			startTime: p.startTime,
			endTime: p.endTime,
			daysOfWeek: Array.isArray(p.daysOfWeek) ? p.daysOfWeek : [...DAY_KEYS]
		})),
		historicalDailySalesAvg,
		historicalWeeklySalesAvg,
		historicalWeeklyHoursAvg,
		historicalWeeksSampled: salesWeeks.length,
		recentRotaWeekEnding: latestScheduledWeek?.weekEnding ?? null,
		recentRotaSample: recentRotaRows.map((r) => {
			const shifts = emptyDayStrings();
			for (const d of DAY_KEYS) {
				shifts[d] = typeof r.shifts?.[d] === 'string' ? r.shifts[d] : '';
			}
			return {
				staffName: r.staffName,
				roleLabel: r.roleLabel,
				shifts
			};
		})
	};

	try {
		const draft = await draftRotaWithGemini({
			branchId,
			branchName: branch?.name ?? branchId,
			weekEnding,
			problemStatement: parsed.data.problemStatement,
			targetWeeklyHours: parsed.data.targetWeeklyHours ?? null,
			preserveLockedCodes: parsed.data.preserveLockedCodes,
			lockedEntries: parsed.data.lockedEntries.map((e) => ({
				staffUserId: e.staffUserId ?? null,
				staffName: e.staffName,
				roleLabel: e.roleLabel,
				contractHrs: e.contractHrs,
				shifts: e.shifts as Partial<DayStringMap>
			})),
			staffPool: branchStaff,
			dailySalesForecast: parsed.data.dailySalesForecast as DayNumberMap | undefined,
			businessContext
		});

		return json({ ok: true, draft });
	} catch (err) {
		if (err instanceof RotaAiError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to generate AI rota draft.' },
			{ status: 500 }
		);
	}
};
