import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import { and, asc, eq, or } from 'drizzle-orm';
import {
	getWeekStartFromEndingISO,
	parseNumeric,
	round2,
	snapToSundayISO
} from '#lib/domain/calculations';
import { normalizeStaffContractProfile } from '#lib/domain/rota-ai';
import { DAY_KEYS, type DayNumberMap, type DayStringMap } from '#lib/domain/types';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { db, schema } from '#lib/server/db';
import { branchesStore, wdbStore, type RotaEntrySaveInput } from '#lib/server/stores';
import {
	computeDailyGrossSales,
	normalizeDayNumberMap,
	normalizeDayStringMap
} from './_components/rota-helpers';
import type { Actions, PageServerLoad } from './$types';

const dayNumberMapSchema = z.object({
	Mon: z.coerce.number().finite().min(0).max(24).default(0),
	Tue: z.coerce.number().finite().min(0).max(24).default(0),
	Wed: z.coerce.number().finite().min(0).max(24).default(0),
	Thu: z.coerce.number().finite().min(0).max(24).default(0),
	Fri: z.coerce.number().finite().min(0).max(24).default(0),
	Sat: z.coerce.number().finite().min(0).max(24).default(0),
	Sun: z.coerce.number().finite().min(0).max(24).default(0)
});

const dayStringMapSchema = z.object({
	Mon: z.string().max(40).default(''),
	Tue: z.string().max(40).default(''),
	Wed: z.string().max(40).default(''),
	Thu: z.string().max(40).default(''),
	Fri: z.string().max(40).default(''),
	Sat: z.string().max(40).default(''),
	Sun: z.string().max(40).default('')
});

const rotaEntriesPayloadSchema = z.array(
	z.object({
		id: z.string().optional(),
		staffUserId: z.string().nullable().optional(),
		staffName: z.string().trim().min(1, 'Staff name is required').max(120),
		roleLabel: z.string().trim().max(80).default('Server'),
		contractHrs: z.coerce.number().finite().min(0).max(80).default(0),
		shifts: dayStringMapSchema,
		forecastHrs: dayNumberMapSchema,
		actualHrs: dayNumberMapSchema,
		sortOrder: z.coerce.number().int().min(0).optional()
	})
);

function parseJsonField<T>(raw: FormDataEntryValue | null): T | null {
	if (typeof raw !== 'string' || !raw.trim()) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'rota', 'view', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);
	const currentSunday = snapToSundayISO();

	const weekParam = url.searchParams.get('week');
	const requestedWeek = weekParam ? snapToSundayISO(weekParam) : currentSunday;

	const [branch, initialRota] = await Promise.all([
		branchesStore.getBranchById(actor, branchId),
		wdbStore.getRotaWeek(actor, branchId, requestedWeek)
	]);

	let rotaData = initialRota;
	if (!weekParam && initialRota.entries.length === 0) {
		const latestScheduled = initialRota.savedWeeks.find(
			(w) => parseNumeric(w.rotaActualHrs) > 0 && w.weekEnding !== requestedWeek
		);
		if (latestScheduled) {
			rotaData = await wdbStore.getRotaWeek(actor, branchId, latestScheduled.weekEnding);
		}
	}

	const savedWeeksMap = new Map(
		rotaData.savedWeeks.map((w) => [
			w.weekEnding,
			{
				weekEnding: w.weekEnding,
				weekStart: w.weekStart,
				rotaActualHrs: parseNumeric(w.rotaActualHrs)
			}
		])
	);
	if (!savedWeeksMap.has(rotaData.week.weekEnding)) {
		savedWeeksMap.set(rotaData.week.weekEnding, {
			weekEnding: rotaData.week.weekEnding,
			weekStart: rotaData.week.weekStart,
			rotaActualHrs: parseNumeric(rotaData.week.rotaActualHrs)
		});
	}

	const savedWeeks = Array.from(savedWeeksMap.values()).sort((a, b) =>
		b.weekEnding.localeCompare(a.weekEnding)
	);

	const canManage = hasPermission(ctx.user, 'rota', 'manage');
	const canExport = hasPermission(ctx.user, 'rota', 'export');
	const canWdb = hasPermission(ctx.user, 'wdb', 'read');

	const branchTeamRows = canManage
		? await db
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
				.orderBy(asc(schema.user.name))
		: [];

	const branchTeam = branchTeamRows.map((u) => {
		const sp = normalizeStaffContractProfile(u.schedulingProfile);
		return {
			userId: u.id,
			name: u.displayName || u.name,
			roleLabel: sp.defaultRoleLabel || u.jobTitle || 'Server',
			contractHrs: sp.minWeeklyHrs
		};
	});

	const modeParam = url.searchParams.get('mode');
	const initialMode: 'board' | 'edit' = canManage && modeParam === 'edit' ? 'edit' : 'board';

	return {
		branch: branch
			? {
					id: branch.id,
					name: branch.name,
					companyName: branch.companyName,
					location: branch.location
				}
			: {
					id: branchId,
					name: branchId,
					companyName: '',
					location: ''
				},
		activeBranch: branchId,
		weekEnding: rotaData.week.weekEnding,
		weekStart: getWeekStartFromEndingISO(rotaData.week.weekEnding),
		currentSunday,
		initialMode,
		permissions: {
			canManage,
			canExport,
			canWdb
		},
		linkedWdb: {
			updatedAt: rotaData.week.updatedAt.toISOString(),
			grossSales: parseNumeric(rotaData.week.grossSales),
			dailyGrossSales: computeDailyGrossSales(rotaData.week.dailyFigures)
		},
		entries: rotaData.entries.map((e) => ({
			id: e.id,
			staffUserId: e.staffUserId,
			staffName: e.staffName,
			roleLabel: e.roleLabel,
			contractHrs: parseNumeric(e.contractHrs),
			shifts: normalizeDayStringMap(e.shifts),
			forecastHrs: normalizeDayNumberMap(e.forecastHrs),
			actualHrs: normalizeDayNumberMap(e.actualHrs),
			sortOrder: e.sortOrder
		})),
		branchTeam,
		savedWeeks
	};
};

export const actions: Actions = {
	saveRota: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'rota', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'saveRota', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		const rawJson = parseJsonField<unknown>(formData.get('entries'));
		const parsed = rotaEntriesPayloadSchema.safeParse(rawJson);
		if (!parsed.success) {
			return fail(400, {
				action: 'saveRota',
				error: parsed.error.issues[0]?.message ?? 'Invalid rota schedule data.'
			});
		}

		// Deduplicate staff names cleanly (DB unique constraint on (wdbWeekId, staffName))
		const seenNames = new Set<string>();
		const entries: RotaEntrySaveInput[] = [];
		for (let i = 0; i < parsed.data.length; i++) {
			const row = parsed.data[i];
			const trimmedName = row.staffName.trim();
			const normKey = trimmedName.toLowerCase();
			if (!trimmedName || seenNames.has(normKey)) {
				return fail(400, {
					action: 'saveRota',
					error: `Duplicate or empty staff name "${trimmedName || '(blank)'}". Each row must have a unique name.`
				});
			}
			seenNames.add(normKey);

			const shifts = {} as DayStringMap;
			const forecastHrs = {} as DayNumberMap;
			const actualHrs = {} as DayNumberMap;
			for (const d of DAY_KEYS) {
				shifts[d] = row.shifts[d].trim();
				forecastHrs[d] = round2(row.forecastHrs[d]);
				actualHrs[d] = round2(row.actualHrs[d]);
			}

			entries.push({
				staffUserId: row.staffUserId ?? null,
				staffName: trimmedName,
				roleLabel: row.roleLabel.trim() || 'Server',
				contractHrs: round2(row.contractHrs),
				shifts,
				forecastHrs,
				actualHrs,
				sortOrder: row.sortOrder ?? i + 1
			});
		}

		await wdbStore.saveRotaEntries(actor, ctx.activeBranch, weekEnding, entries);

		return {
			success: true,
			action: 'saveRota',
			message: `Saved ${entries.length} staff schedule row${entries.length === 1 ? '' : 's'} for W/E ${weekEnding} and synced WDB labour totals.`
		};
	},

	removeStaffRow: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'rota', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const entryId = String(formData.get('entryId') ?? '').trim();
		if (!entryId) {
			return fail(400, { action: 'removeStaffRow', error: 'Missing rota entry ID.' });
		}

		await wdbStore.removeRotaStaffRow(actor, ctx.activeBranch, entryId);
		return {
			success: true,
			action: 'removeStaffRow',
			message: 'Removed staff member from this week’s rota.'
		};
	},

	copyPrevWeek: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'rota', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'copyPrevWeek', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		try {
			const copied = await wdbStore.copyPreviousRotaWeek(actor, ctx.activeBranch, weekEnding);
			return {
				success: true,
				action: 'copyPrevWeek',
				message: `Copied ${copied.length} staff schedule row${copied.length === 1 ? '' : 's'} from the previous week into W/E ${weekEnding}.`
			};
		} catch (err) {
			if (isHttpError(err) && err.status === 404) {
				return fail(404, {
					action: 'copyPrevWeek',
					error: err.body.message || 'No previous week rota found to copy.'
				});
			}
			throw err;
		}
	},

	resetRota: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'rota', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const weekEndingRaw = String(formData.get('weekEnding') ?? '');
		if (!weekEndingRaw) {
			return fail(400, { action: 'resetRota', error: 'Missing week ending date.' });
		}
		const weekEnding = snapToSundayISO(weekEndingRaw);

		await wdbStore.resetRotaWeek(actor, ctx.activeBranch, weekEnding);
		return {
			success: true,
			action: 'resetRota',
			message: `Cleared all staff shifts for W/E ${weekEnding}.`
		};
	}
};
