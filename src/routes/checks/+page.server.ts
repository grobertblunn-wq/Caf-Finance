import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import {
	canAuthorDutyPlaybook,
	resolveDutyPresentation,
	type CompetencyTier,
	type DutyPresentation,
	type DutyRequirementLevel
} from '#lib/domain/autonomy';
import {
	evaluateTempStatus,
	parseNumeric,
	snapToMondayISO
} from '#lib/domain/calculations';
import {
	clampSkillGrade,
	getDayKeyFromISODate,
	type AssignmentTargetType,
	type InspectionMode,
	type InspectionPointDef,
	type InspectionVerdict,
	type TutorialStepDef
} from '#lib/domain/tasks';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, checksStore, fridgeStore } from '#lib/server/stores';
import type { CheckFrequency, CheckStatus, CheckType } from '#lib/server/stores/checks.store';
import type { Actions, PageServerLoad } from './$types';

const getTodayISO = () => new Date().toISOString().slice(0, 10);

const createTemplateSchema = z.object({
	title: z.string().trim().min(2, 'Template title must be at least 2 characters'),
	category: z.string().trim().min(2, 'Category is required'),
	frequency: z.enum(['per_shift', 'daily', 'weekly', 'monthly']),
	checkType: z.enum(['pass_fail', 'numeric', 'checklist', 'cold_storage']),
	scope: z.enum(['all', 'branch']),
	inspectionMode: z.enum(['adaptive', 'always', 'none']).default('adaptive'),
	unitLabel: z.string().trim().optional(),
	targetMin: z.string().trim().optional(),
	targetMax: z.string().trim().optional(),
	checklistRaw: z.string().optional(),
	inspectionPointsRaw: z.string().optional(),
	quickNotesRaw: z.string().optional(),
	requiresCorrectiveAction: z.boolean()
});

function parseInspectionPointsRaw(raw: string): InspectionPointDef[] {
	return raw
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.map((label, idx) => ({ id: `pt-${idx + 1}`, label, required: true }));
}

function parseLines(raw: string): string[] {
	return raw
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
}

function parseTutorialStepsRaw(raw: string): TutorialStepDef[] {
	return raw
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
		.map((line) => {
			const [title = '', body = '', tip = ''] = line.split('|').map((p) => p.trim());
			return {
				title,
				body: body || title,
				...(tip ? { tip } : {})
			};
		})
		.filter((s) => s.title.length > 0);
}

function parseJsonObject(raw: string): Record<string, boolean> {
	const out: Record<string, boolean> = {};
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
				out[k] = v === true;
			}
		}
	} catch {
		return {};
	}
	return out;
}

function parseJsonStringArray(raw: string): string[] {
	try {
		const parsed = JSON.parse(raw) as unknown;
		if (Array.isArray(parsed)) {
			return parsed.map((v) => String(v).trim()).filter(Boolean);
		}
	} catch {
		return [];
	}
	return [];
}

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
	const ctx = requirePermission(locals, 'checks', 'read', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);
	const dateParam = url.searchParams.get('date') ?? '';
	const checkDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : getTodayISO();

	const weekCommencing = snapToMondayISO(checkDate);
	const canFridge = hasPermission(ctx.user, 'fridge', 'read');

	const [dashboard, branch, fridgeSummary, fridgeWeek] = await Promise.all([
		checksStore.getChecksDashboard(actor, branchId, checkDate),
		branchesStore.getBranchById(actor, branchId),
		canFridge ? fridgeStore.getTodayFridgeSummary(actor, branchId) : Promise.resolve(null),
		canFridge ? fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing) : Promise.resolve(null)
	]);

	const todayTempReadings = (fridgeWeek?.readings ?? []).filter(
		(r) => r.readingDate === checkDate
	);

	const rawTier = (ctx.user as { competencyTier?: string }).competencyTier;
	const competencyTier: CompetencyTier =
		rawTier === 'onboarding' || rawTier === 'mentor' ? rawTier : 'independent';
	const canAuthorPlaybook = canAuthorDutyPlaybook(ctx.user.role, competencyTier);
	const dutyPresentations: Record<string, DutyPresentation> = {};
	for (const tpl of dashboard.templates) {
		const rawReq = (tpl as { requirementLevel?: string }).requirementLevel;
		const reqLevel: DutyRequirementLevel =
			rawReq === 'guidance' || rawReq === 'statutory' ? rawReq : 'operational';
		dutyPresentations[tpl.id] = resolveDutyPresentation(competencyTier, reqLevel);
	}

	return {
		currentUserId: ctx.user.id,
		currentUserRole: ctx.user.role,
		currentUserJobTitle: ctx.user.jobTitle,
		competencyTier,
		canAuthorPlaybook,
		dutyPresentations,
		branchId,
		branch: branch ? { id: branch.id, name: branch.name, location: branch.location } : null,
		checkDate,
		gradeTable: dashboard.gradeTable,
		templates: dashboard.templates,
		completionsForDate: dashboard.completionsForDate,
		recentCompletions: dashboard.recentCompletions,
		shiftPatterns: dashboard.shiftPatterns,
		assignments: dashboard.assignments,
		resolvedObligations: dashboard.resolvedObligations,
		inspectionsByCompletion: dashboard.inspectionsByCompletion,
		mySkills: dashboard.mySkills,
		skillsMatrix: dashboard.skillsMatrix,
		branchStaff: dashboard.branchStaff,
		inspectableTemplateIds: dashboard.inspectableTemplateIds,
		canInspectAny: dashboard.canInspectAny,
		reworkCompletions: dashboard.reworkCompletions,
		awaitingInspectionCompletions: dashboard.awaitingInspectionCompletions,
		summary: dashboard.summary,
		fridgeSummary,
		coldUnits: fridgeWeek?.units ?? [],
		todayTempReadings,
		permissions: {
			canLog: hasPermission(ctx.user, 'checks', 'log'),
			canVerify: hasPermission(ctx.user, 'checks', 'verify'),
			canInspect: hasPermission(ctx.user, 'checks', 'inspect'),
			canManageTemplates: hasPermission(ctx.user, 'checks', 'manageTemplates'),
			canFridge,
			canWdb: hasPermission(ctx.user, 'wdb', 'read')
		},
		canScopeAllBranches: ctx.user.branchAccess === 'all'
	};
};

export const actions: Actions = {
	logCheck: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'log');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const branchId = requireActiveBranch(ctx);
		const templateId = String(fd.get('templateId') ?? '').trim();
		const checkDateRaw = String(fd.get('checkDate') ?? '').trim();
		const checkDate = /^\d{4}-\d{2}-\d{2}$/.test(checkDateRaw) ? checkDateRaw : getTodayISO();
		const shiftSlotRaw = String(fd.get('shiftSlot') ?? 'ANY').toUpperCase();
		const shiftSlot =
			shiftSlotRaw === 'AM' || shiftSlotRaw === 'PM' ? shiftSlotRaw : ('ANY' as const);

		const rawStatus = String(fd.get('status') ?? 'pass').toLowerCase();
		const status: CheckStatus =
			rawStatus === 'fail' ? 'fail' : rawStatus === 'caution' ? 'caution' : 'pass';

		const numRaw = String(fd.get('numericValue') ?? '').trim();
		const numericValue = numRaw !== '' ? Number(numRaw) : null;
		const checklistResults = parseJsonObject(String(fd.get('checklistResultsJson') ?? '{}'));

		const shiftPatternId = String(fd.get('shiftPatternId') ?? '').trim() || null;
		const assignmentId = String(fd.get('assignmentId') ?? '').trim() || null;
		const assignedUserId = String(fd.get('assignedUserId') ?? '').trim() || null;
		const reworkOfCompletionId = String(fd.get('reworkOfCompletionId') ?? '').trim() || null;

		try {
			const saved = await checksStore.logCheckCompletion(actor, {
				templateId,
				branchId,
				checkDate,
				shiftSlot,
				shiftPatternId,
				assignmentId,
				assignedUserId,
				reworkOfCompletionId,
				status,
				numericValue,
				checklistResults,
				notes: String(fd.get('notes') ?? ''),
				correctiveAction: String(fd.get('correctiveAction') ?? '')
			});
			const msg =
				saved.workflowStatus === 'awaiting_inspection'
					? `Task logged for ${checkDate} and queued for inspection.`
					: `Task logged for ${checkDate} (no inspection needed at your current skill grade).`;
			return {
				action: 'logCheck',
				success: msg
			};
		} catch (err) {
			return mapActionError('logCheck', err);
		}
	},

	logColdStorageTask: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'log');
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const fd = await request.formData();

		const templateId = String(fd.get('templateId') ?? '').trim();
		const checkDateRaw = String(fd.get('checkDate') ?? '').trim();
		const checkDate = /^\d{4}-\d{2}-\d{2}$/.test(checkDateRaw) ? checkDateRaw : getTodayISO();
		const shiftSlotRaw = String(fd.get('shiftSlot') ?? 'AM').toUpperCase();
		const shiftSlot = shiftSlotRaw === 'PM' ? ('PM' as const) : ('AM' as const);
		const shiftPatternId = String(fd.get('shiftPatternId') ?? '').trim() || null;
		const reworkOfCompletionId = String(fd.get('reworkOfCompletionId') ?? '').trim() || null;
		const notes = String(fd.get('notes') ?? '').trim();
		const correctiveAction = String(fd.get('correctiveAction') ?? '').trim();

		const weekCommencing = snapToMondayISO(checkDate);
		const dayKey = getDayKeyFromISODate(checkDate);
		const recordedTime = new Date().toISOString().slice(11, 16);
		const initialsRaw = (actor.displayName || actor.name)
			.split(/\s+/)
			.map((p) => p[0] ?? '')
			.join('')
			.toUpperCase();
		const initials = initialsRaw || 'ST';

		try {
			const fridgeWeek = await fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing);
			const readingsToSave: Array<{
				unitId: string;
				code: string;
				tempC: number;
				status: 'pass' | 'caution' | 'critical';
			}> = [];

			for (const unit of fridgeWeek.units) {
				const raw = String(fd.get(`unit_${unit.id}`) ?? '').trim();
				if (!raw) continue;
				const tempC = Number(raw);
				if (!Number.isFinite(tempC)) {
					return fail(400, {
						action: 'logColdStorageTask',
						error: `Invalid temperature for ${unit.code}`
					});
				}
				const status = evaluateTempStatus(
					{
						type: unit.type,
						targetMax: parseNumeric(unit.targetMax),
						criticalLimit: parseNumeric(unit.criticalLimit)
					},
					tempC
				);
				readingsToSave.push({ unitId: unit.id, code: unit.code, tempC, status });
			}

			if (readingsToSave.length === 0) {
				return fail(400, {
					action: 'logColdStorageTask',
					error: 'Enter at least one unit temperature.'
				});
			}

			const hasCritical = readingsToSave.some((r) => r.status === 'critical');
			const hasCaution = readingsToSave.some((r) => r.status === 'caution');
			if ((hasCritical || hasCaution) && !correctiveAction) {
				return fail(400, {
					action: 'logColdStorageTask',
					error: 'Please record what action you took for the warm unit.'
				});
			}

			for (const r of readingsToSave) {
				await fridgeStore.logTempReading(actor, {
					branchId,
					unitId: r.unitId,
					weekCommencing,
					dayKey,
					shift: shiftSlot,
					tempC: r.tempC,
					recordedTime,
					initials,
					actionTaken: r.status !== 'pass' ? correctiveAction : ''
				});
			}

			const readingsSummary = readingsToSave
				.map((r) => `${r.code}: ${r.tempC.toFixed(1)}°C`)
				.join(', ');
			const combinedNotes = [readingsSummary, notes].filter(Boolean).join(' — ');
			const overallStatus: CheckStatus = hasCritical ? 'fail' : hasCaution ? 'caution' : 'pass';

			const saved = await checksStore.logCheckCompletion(actor, {
				templateId,
				branchId,
				checkDate,
				shiftSlot,
				shiftPatternId,
				reworkOfCompletionId,
				status: overallStatus,
				notes: combinedNotes,
				correctiveAction
			});

			return {
				action: 'logColdStorageTask',
				success:
					saved.workflowStatus === 'awaiting_inspection'
						? `Logged ${shiftSlot} temperatures (${readingsSummary}) and queued for inspection.`
						: `Logged ${shiftSlot} temperatures (${readingsSummary}).`
			};
		} catch (err) {
			return mapActionError('logColdStorageTask', err);
		}
	},

	inspectCompletion: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'read');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const completionId = String(fd.get('completionId') ?? '').trim();
		const rawVerdict = String(fd.get('verdict') ?? 'clean').trim();
		const verdict: InspectionVerdict =
			rawVerdict === 'rework_required'
				? 'rework_required'
				: rawVerdict === 'notes_minor'
					? 'notes_minor'
					: 'clean';

		if (!completionId) {
			return fail(400, { action: 'inspectCompletion', error: 'Completion ID is required' });
		}

		try {
			const res = await checksStore.inspectCheckCompletion(actor, {
				completionId,
				verdict,
				pointResults: parseJsonObject(String(fd.get('pointResultsJson') ?? '{}')),
				selectedPresets: parseJsonStringArray(String(fd.get('selectedPresetsJson') ?? '[]')),
				notes: String(fd.get('notes') ?? '')
			});

			let msg =
				verdict === 'rework_required'
					? 'Inspection recorded: sent back for rework.'
					: 'Inspection recorded and signed off.';
			if (res.promoted) {
				msg += ` Team member promoted to Grade ${res.gradeAfter}!`;
			} else if (res.demoted) {
				msg += ` Skill grade stepped down to Grade ${res.gradeAfter}.`;
			}

			return {
				action: 'inspectCompletion',
				success: msg
			};
		} catch (err) {
			return mapActionError('inspectCompletion', err);
		}
	},

	verifyCompletion: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'verify');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const completionId = String(fd.get('completionId') ?? '').trim();

		if (!completionId) {
			return fail(400, { action: 'verifyCompletion', error: 'Completion ID is required' });
		}

		try {
			await checksStore.verifyCheckCompletion(actor, completionId);
			return {
				action: 'verifyCompletion',
				success: 'Check completion verified.'
			};
		} catch (err) {
			return mapActionError('verifyCompletion', err);
		}
	},

	createTemplate: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const parsed = createTemplateSchema.safeParse({
			title: String(fd.get('title') ?? ''),
			category: String(fd.get('category') ?? 'Operations'),
			frequency: String(fd.get('frequency') ?? 'daily') as CheckFrequency,
			checkType: String(fd.get('checkType') ?? 'pass_fail') as CheckType,
			scope: String(fd.get('scope') ?? 'branch') === 'all' ? 'all' : 'branch',
			inspectionMode: String(fd.get('inspectionMode') ?? 'adaptive') as InspectionMode,
			unitLabel: String(fd.get('unitLabel') ?? ''),
			targetMin: String(fd.get('targetMin') ?? ''),
			targetMax: String(fd.get('targetMax') ?? ''),
			checklistRaw: String(fd.get('checklistRaw') ?? ''),
			inspectionPointsRaw: String(fd.get('inspectionPointsRaw') ?? ''),
			quickNotesRaw: String(fd.get('quickNotesRaw') ?? ''),
			requiresCorrectiveAction: fd.get('requiresCorrectiveAction') === 'on'
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'createTemplate',
				error: parsed.error.issues[0]?.message ?? 'Invalid check template fields'
			});
		}

		const activeBranch = requireActiveBranch(ctx);
		const branchId = parsed.data.scope === 'all' ? null : activeBranch;

		const targetMin =
			parsed.data.targetMin && parsed.data.targetMin !== ''
				? Number(parsed.data.targetMin)
				: null;
		const targetMax =
			parsed.data.targetMax && parsed.data.targetMax !== ''
				? Number(parsed.data.targetMax)
				: null;

		try {
			const created = await checksStore.createCheckTemplate(actor, {
				branchId,
				title: parsed.data.title,
				category: parsed.data.category,
				frequency: parsed.data.frequency,
				checkType: parsed.data.checkType,
				unitLabel: parsed.data.unitLabel,
				targetMin,
				targetMax,
				checklistItems: parseLines(parsed.data.checklistRaw ?? ''),
				inspectionMode: parsed.data.inspectionMode,
				inspectionPoints: parseInspectionPointsRaw(parsed.data.inspectionPointsRaw ?? ''),
				quickNotes: parseLines(parsed.data.quickNotesRaw ?? ''),
				requiresCorrectiveAction: parsed.data.requiresCorrectiveAction
			});
			return {
				action: 'createTemplate',
				success: `Created task "${created.title}".`
			};
		} catch (err) {
			return mapActionError('createTemplate', err);
		}
	},

	updateTemplate: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const templateId = String(fd.get('templateId') ?? '').trim();
		const inspectionMode = String(fd.get('inspectionMode') ?? 'adaptive') as InspectionMode;
		const inspectionPoints = parseInspectionPointsRaw(String(fd.get('inspectionPointsRaw') ?? ''));
		const quickNotes = parseLines(String(fd.get('quickNotesRaw') ?? ''));
		const tutorialSteps = parseTutorialStepsRaw(String(fd.get('tutorialStepsRaw') ?? ''));

		try {
			const updated = await checksStore.updateCheckTemplate(actor, templateId, {
				inspectionMode,
				inspectionPoints,
				quickNotes,
				tutorialSteps
			});
			return {
				action: 'updateTemplate',
				success: `Updated inspection criteria & guide for "${updated.title}".`
			};
		} catch (err) {
			return mapActionError('updateTemplate', err);
		}
	},

	toggleTemplate: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const templateId = String(fd.get('templateId') ?? '');
		const active = String(fd.get('active') ?? '') === 'true';

		try {
			await checksStore.toggleCheckTemplate(actor, templateId, active);
			return {
				action: 'toggleTemplate',
				success: `Check template ${active ? 'enabled' : 'archived'}.`
			};
		} catch (err) {
			return mapActionError('toggleTemplate', err);
		}
	},

	deleteTemplate: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const templateId = String(fd.get('templateId') ?? '');

		try {
			await checksStore.deleteCheckTemplate(actor, templateId);
			return { action: 'deleteTemplate', success: 'Deleted check template.' };
		} catch (err) {
			return mapActionError('deleteTemplate', err);
		}
	},

	createShiftPattern: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const activeBranch = requireActiveBranch(ctx);
		const scope = String(fd.get('scope') ?? 'branch') === 'all' ? 'all' : 'branch';

		try {
			const created = await checksStore.createShiftPattern(actor, {
				branchId: scope === 'all' ? null : activeBranch,
				code: String(fd.get('code') ?? ''),
				name: String(fd.get('name') ?? ''),
				startTime: String(fd.get('startTime') ?? '07:00'),
				endTime: String(fd.get('endTime') ?? '12:00')
			});
			return {
				action: 'createShiftPattern',
				success: `Created shift pattern "${created.name}" (${created.code}).`
			};
		} catch (err) {
			return mapActionError('createShiftPattern', err);
		}
	},

	toggleShiftPattern: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		try {
			await checksStore.toggleShiftPattern(
				actor,
				String(fd.get('patternId') ?? ''),
				String(fd.get('active') ?? '') === 'true'
			);
			return { action: 'toggleShiftPattern', success: 'Updated shift pattern.' };
		} catch (err) {
			return mapActionError('toggleShiftPattern', err);
		}
	},

	deleteShiftPattern: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		try {
			await checksStore.deleteShiftPattern(actor, String(fd.get('patternId') ?? ''));
			return { action: 'deleteShiftPattern', success: 'Deleted shift pattern.' };
		} catch (err) {
			return mapActionError('deleteShiftPattern', err);
		}
	},

	createAssignment: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const fd = await request.formData();

		const targetType = String(fd.get('targetType') ?? 'shift_pattern') as AssignmentTargetType;

		try {
			await checksStore.createTaskAssignment(actor, {
				branchId,
				templateId: String(fd.get('templateId') ?? ''),
				targetType,
				shiftPatternId: String(fd.get('shiftPatternId') ?? '').trim() || null,
				roleLabel: String(fd.get('roleLabel') ?? '').trim(),
				assignedUserId: String(fd.get('assignedUserId') ?? '').trim() || null
			});
			return { action: 'createAssignment', success: 'Task assignment added.' };
		} catch (err) {
			return mapActionError('createAssignment', err);
		}
	},

	toggleAssignment: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		try {
			await checksStore.toggleTaskAssignment(
				actor,
				String(fd.get('assignmentId') ?? ''),
				String(fd.get('active') ?? '') === 'true'
			);
			return { action: 'toggleAssignment', success: 'Updated task assignment.' };
		} catch (err) {
			return mapActionError('toggleAssignment', err);
		}
	},

	deleteAssignment: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		try {
			await checksStore.deleteTaskAssignment(actor, String(fd.get('assignmentId') ?? ''));
			return { action: 'deleteAssignment', success: 'Removed task assignment.' };
		} catch (err) {
			return mapActionError('deleteAssignment', err);
		}
	},

	setSkillGrade: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const fd = await request.formData();

		try {
			await checksStore.setStaffTaskSkillGrade(actor, {
				branchId,
				userId: String(fd.get('userId') ?? ''),
				templateId: String(fd.get('templateId') ?? ''),
				grade: clampSkillGrade(Number(fd.get('grade') ?? 0)),
				note: String(fd.get('note') ?? '')
			});
			return { action: 'setSkillGrade', success: 'Updated team member skill grade.' };
		} catch (err) {
			return mapActionError('setSkillGrade', err);
		}
	},

	saveGradeConfig: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'manageTemplates');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const reset = String(fd.get('reset') ?? '') === 'true';

		try {
			if (reset) {
				await checksStore.updateSkillGradeConfig(actor, {});
				return {
					action: 'saveGradeConfig',
					success: 'Reset skill grade intervals to defaults.'
				};
			}

			await checksStore.updateSkillGradeConfig(actor, {
				'0': {
					cadence: Number(fd.get('cadence_0') ?? 1),
					cleanToPromote: Number(fd.get('promote_0') ?? 3)
				},
				'1': {
					cadence: Number(fd.get('cadence_1') ?? 2),
					cleanToPromote: Number(fd.get('promote_1') ?? 3)
				},
				'2': {
					cadence: Number(fd.get('cadence_2') ?? 3),
					cleanToPromote: Number(fd.get('promote_2') ?? 3)
				},
				'3': {
					cadence: Number(fd.get('cadence_3') ?? 5),
					cleanToPromote: null
				}
			});
			return {
				action: 'saveGradeConfig',
				success: 'Saved configurable skill grade inspection intervals.'
			};
		} catch (err) {
			return mapActionError('saveGradeConfig', err);
		}
	},

	markTutorialSeen: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'checks', 'read');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const templateId = String(fd.get('templateId') ?? '').trim();
		const mode = String(fd.get('mode') ?? 'task') === 'inspection' ? 'inspection' : 'task';

		if (templateId) {
			await checksStore.markTutorialSeen(actor, templateId, mode);
		}
		return { action: 'markTutorialSeen', ok: true };
	}
};
