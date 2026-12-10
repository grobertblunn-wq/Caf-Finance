import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import {
	evaluateTempStatus,
	getTodayDayKey,
	parseNumeric,
	snapToMondayISO
} from '$lib/domain/calculations';
import { DAY_KEYS, type DayKey, type ShiftSlot } from '$lib/domain/types';
import { hasPermission, resolveActiveBranch } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { branchesStore, fridgeStore } from '$lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const DAY_KEY_SET = new Set<string>(DAY_KEYS);

const logReadingSchema = z.object({
	unitId: z.string().uuid('Invalid cold storage unit ID'),
	weekCommencing: z.string().min(8, 'Week commencing date is required'),
	dayKey: z.enum(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']),
	shift: z.enum(['AM', 'PM']),
	tempC: z.coerce.number().refine((v) => Number.isFinite(v) && v >= -50 && v <= 100, {
		message: 'Temperature must be a valid number between -50°C and 100°C'
	}),
	recordedTime: z.string().trim().min(1, 'Recorded time is required').max(10),
	initials: z
		.string()
		.trim()
		.min(1, 'Staff initials are required')
		.max(4, 'Initials must be 4 characters or fewer'),
	actionTaken: z.string().trim().max(1000).optional().default(''),
	recheckTempC: z.string().trim().max(20).optional().default(''),
	recheckTime: z.string().trim().max(10).optional().default(''),
	foodDiscarded: z.boolean().optional().default(false)
});

const updateUnitsSchema = z.array(
	z.object({
		id: z.string().uuid('Invalid unit ID'),
		code: z.string().trim().min(1, 'Unit code is required').max(24),
		name: z.string().trim().min(1, 'Unit name is required').max(80)
	})
);

const verifyWeekSchema = z.object({
	weekCommencing: z.string().min(8, 'Week commencing date is required'),
	probeCalibrated: z.boolean(),
	notes: z.string().trim().max(1000).optional().default('')
});

function mapActionError(action: string, err: unknown) {
	if (isHttpError(err)) {
		return fail(err.status, {
			action,
			error: err.body?.message ?? 'Action could not be completed'
		});
	}
	return fail(400, {
		action,
		error: err instanceof Error ? err.message : 'An unexpected error occurred'
	});
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'fridge', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);

	// Always snap ?week query param to canonical Monday (Fixes Bug #9)
	const requestedWeek = url.searchParams.get('week') || undefined;
	const weekCommencing = snapToMondayISO(requestedWeek);
	const currentWeekMonday = snapToMondayISO();

	const [weekData, branch] = await Promise.all([
		fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing),
		branchesStore.getBranchById(actor, branchId)
	]);

	const tabParam = url.searchParams.get('tab');
	const initialTab: 'checkin' | 'sheet' | 'actions' =
		tabParam === 'sheet' || tabParam === 'actions' ? tabParam : 'checkin';

	const dayParam = url.searchParams.get('day');
	const initialDay: DayKey =
		dayParam && DAY_KEY_SET.has(dayParam) ? (dayParam as DayKey) : getTodayDayKey();

	const shiftParam = url.searchParams.get('shift');
	const initialShift: ShiftSlot =
		shiftParam === 'AM' || shiftParam === 'PM'
			? shiftParam
			: new Date().getHours() < 13
				? 'AM'
				: 'PM';

	return {
		branchId,
		branch,
		weekCommencing: weekData.weekCommencing,
		currentWeekMonday,
		todayDayKey: getTodayDayKey(),
		initialTab,
		initialDay,
		initialShift,
		units: weekData.units,
		readings: weekData.readings,
		correctiveActions: weekData.correctiveActions,
		verification: weekData.verification,
		permissions: {
			canLog: hasPermission(ctx.user, 'fridge', 'log'),
			canVerify: hasPermission(ctx.user, 'fridge', 'verify'),
			canManageUnits: hasPermission(ctx.user, 'fridge', 'manageUnits'),
			canExport: hasPermission(ctx.user, 'fridge', 'export')
		}
	};
};

export const actions: Actions = {
	logReading: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'fridge', 'log');
		const actor = toStoreActor(ctx.user);
		const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);
		const formData = await request.formData();

		const parsed = logReadingSchema.safeParse({
			unitId: String(formData.get('unitId') ?? ''),
			weekCommencing: String(formData.get('weekCommencing') ?? ''),
			dayKey: String(formData.get('dayKey') ?? ''),
			shift: String(formData.get('shift') ?? ''),
			tempC: formData.get('tempC'),
			recordedTime: String(formData.get('recordedTime') ?? '08:00'),
			initials: String(formData.get('initials') ?? ''),
			actionTaken: String(formData.get('actionTaken') ?? ''),
			recheckTempC: String(formData.get('recheckTempC') ?? ''),
			recheckTime: String(formData.get('recheckTime') ?? ''),
			foodDiscarded:
				formData.get('foodDiscarded') === 'on' || formData.get('foodDiscarded') === 'true'
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'logReading',
				error: parsed.error.issues[0]?.message ?? 'Invalid temperature entry'
			});
		}

		const weekCommencing = snapToMondayISO(parsed.data.weekCommencing);

		try {
			// Verify HACCP Principle 5 gate cleanly before persisting (store also enforces this)
			const weekData = await fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing);
			const unit = weekData.units.find((u) => u.id === parsed.data.unitId);
			if (!unit) {
				return fail(404, {
					action: 'logReading',
					error: 'Cold storage unit not found for this branch'
				});
			}

			const liveStatus = evaluateTempStatus(
				{
					type: unit.type,
					targetMax: parseNumeric(unit.targetMax),
					criticalLimit: parseNumeric(unit.criticalLimit)
				},
				parsed.data.tempC
			);

			if (liveStatus !== 'pass' && !parsed.data.actionTaken.trim()) {
				return fail(400, {
					action: 'logReading',
					error:
						'Mandatory HACCP Principle 5: you must record corrective action taken for any Caution or Critical temperature.'
				});
			}

			const result = await fridgeStore.logTempReading(actor, {
				branchId,
				unitId: parsed.data.unitId,
				weekCommencing,
				dayKey: parsed.data.dayKey,
				shift: parsed.data.shift,
				tempC: parsed.data.tempC,
				recordedTime: parsed.data.recordedTime,
				initials: parsed.data.initials,
				actionTaken: parsed.data.actionTaken,
				recheckTempC: parsed.data.recheckTempC,
				recheckTime: parsed.data.recheckTime,
				foodDiscarded: parsed.data.foodDiscarded
			});

			return {
				action: 'logReading',
				success: `Logged ${unit.code} (${parsed.data.dayKey} ${parsed.data.shift}): ${parsed.data.tempC.toFixed(1)}°C [${result.status.toUpperCase()}].`
			};
		} catch (err) {
			return mapActionError('logReading', err);
		}
	},

	updateUnits: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'fridge', 'manageUnits');
		const actor = toStoreActor(ctx.user);
		const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);
		const formData = await request.formData();

		const rawJson = String(formData.get('unitsJson') ?? '[]');
		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(rawJson);
		} catch {
			return fail(400, { action: 'updateUnits', error: 'Invalid cold unit payload' });
		}

		const parsed = updateUnitsSchema.safeParse(parsedJson);
		if (!parsed.success) {
			return fail(400, {
				action: 'updateUnits',
				error: parsed.error.issues[0]?.message ?? 'Invalid unit names'
			});
		}

		try {
			await fridgeStore.updateColdUnits(actor, branchId, parsed.data);
			return {
				action: 'updateUnits',
				success: `Updated ${parsed.data.length} cold storage unit labels for ${branchId}.`
			};
		} catch (err) {
			return mapActionError('updateUnits', err);
		}
	},

	verifyWeek: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'fridge', 'verify');
		const actor = toStoreActor(ctx.user);
		const branchId = resolveActiveBranch(ctx.user, ctx.activeBranch);
		const formData = await request.formData();

		const parsed = verifyWeekSchema.safeParse({
			weekCommencing: String(formData.get('weekCommencing') ?? ''),
			probeCalibrated:
				formData.get('probeCalibrated') === 'on' || formData.get('probeCalibrated') === 'true',
			notes: String(formData.get('notes') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'verifyWeek',
				error: parsed.error.issues[0]?.message ?? 'Invalid weekly verification details'
			});
		}

		const weekCommencing = snapToMondayISO(parsed.data.weekCommencing);

		try {
			await fridgeStore.verifyFridgeWeek(actor, {
				branchId,
				weekCommencing,
				probeCalibrated: parsed.data.probeCalibrated,
				notes: parsed.data.notes
			});
			return {
				action: 'verifyWeek',
				success: `Weekly CookSafe verification signed off for WC ${weekCommencing}.`
			};
		} catch (err) {
			return mapActionError('verifyWeek', err);
		}
	}
};
