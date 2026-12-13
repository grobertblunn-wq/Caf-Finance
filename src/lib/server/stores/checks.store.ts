import { error } from '@sveltejs/kit';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import {
	parseNumeric,
	snapToSundayISO,
	toNumericString
} from '#lib/domain/calculations';
import {
	applyInspectionOutcomeToSkill,
	canUserInspectTemplate,
	clampSkillGrade,
	DEFAULT_SHIFT_PATTERNS,
	evaluateInspectionRequirement,
	mergeSkillGrades,
	normalizeInspectionMode,
	normalizeInspectionPoints,
	resolveAssignmentsForDate,
	type AssignmentTargetType,
	type InspectionMode,
	type InspectionPointDef,
	type InspectionVerdict,
	type ResolvedTaskObligation,
	type SkillGrade,
	type SkillGradeConfig,
	type SkillGradeMeta,
	type TutorialStepDef,
	type WorkflowStatus
} from '#lib/domain/tasks';
import { DAY_KEYS, type BranchId, type DayKey } from '#lib/domain/types';
import { hasPermission } from '#lib/permissions';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type CheckCompletionRow,
	type CheckTemplateRow,
	type ShiftPatternRow,
	type StaffTaskSkillRow,
	type TaskAssignmentRow,
	type TaskInspectionRow,
	type TaskIssueRow
} from '#lib/server/db';

export type {
	CheckCompletionRow,
	CheckTemplateRow,
	ShiftPatternRow,
	StaffTaskSkillRow,
	TaskAssignmentRow,
	TaskInspectionRow,
	TaskIssueRow
};
import { writeAuditLog } from './audit';
import { getOrganisationSettings } from './settings.store';
import type { StoreActor } from './types';

export type CheckFrequency = 'per_shift' | 'daily' | 'weekly' | 'monthly';
export type CheckType = 'pass_fail' | 'numeric' | 'checklist' | 'cold_storage';
export type CheckStatus = 'pass' | 'caution' | 'fail';

export interface CreateCheckTemplateInput {
	branchId?: string | null;
	title: string;
	category: string;
	frequency: CheckFrequency;
	checkType: CheckType;
	unitLabel?: string;
	targetMin?: number | null;
	targetMax?: number | null;
	checklistItems?: string[];
	requiresCorrectiveAction?: boolean;
	inspectionMode?: InspectionMode;
	inspectionPoints?: InspectionPointDef[];
	quickNotes?: string[];
	tutorialSteps?: TutorialStepDef[];
}

export interface UpdateCheckTemplateInput {
	title?: string;
	category?: string;
	frequency?: CheckFrequency;
	inspectionMode?: InspectionMode;
	inspectionPoints?: InspectionPointDef[];
	quickNotes?: string[];
	tutorialSteps?: TutorialStepDef[];
	requiresCorrectiveAction?: boolean;
}

export interface LogCheckCompletionInput {
	templateId: string;
	branchId: BranchId;
	checkDate: string;
	shiftSlot?: 'AM' | 'PM' | 'ANY';
	shiftPatternId?: string | null;
	assignmentId?: string | null;
	assignedUserId?: string | null;
	reworkOfCompletionId?: string | null;
	status: CheckStatus;
	numericValue?: number | null;
	checklistResults?: Record<string, boolean>;
	notes?: string;
	correctiveAction?: string;
}

export interface InspectCheckCompletionInput {
	completionId: string;
	verdict: InspectionVerdict;
	pointResults?: Record<string, boolean>;
	selectedPresets?: string[];
	notes?: string;
}

export interface CreateShiftPatternInput {
	branchId?: string | null;
	code: string;
	name: string;
	startTime: string;
	endTime: string;
	daysOfWeek?: DayKey[];
}

export interface CreateTaskAssignmentInput {
	branchId: BranchId;
	templateId: string;
	targetType: AssignmentTargetType;
	shiftPatternId?: string | null;
	roleLabel?: string;
	assignedUserId?: string | null;
	daysOfWeek?: DayKey[];
}

export interface BranchStaffMember {
	id: string;
	name: string;
	displayName: string;
	role: string;
	jobTitle: string;
}

export interface ChecksDashboardData {
	branchId: BranchId;
	checkDate: string;
	gradeTable: Record<SkillGrade, SkillGradeMeta>;
	skillGradeConfig: SkillGradeConfig;
	templates: CheckTemplateRow[];
	completionsForDate: CheckCompletionRow[];
	recentCompletions: CheckCompletionRow[];
	shiftPatterns: ShiftPatternRow[];
	assignments: TaskAssignmentRow[];
	resolvedObligations: ResolvedTaskObligation[];
	inspectionsByCompletion: Record<string, TaskInspectionRow[]>;
	mySkills: StaffTaskSkillRow[];
	skillsMatrix: StaffTaskSkillRow[];
	branchStaff: BranchStaffMember[];
	inspectableTemplateIds: string[];
	canInspectAny: boolean;
	reworkCompletions: CheckCompletionRow[];
	awaitingInspectionCompletions: CheckCompletionRow[];
	summary: {
		totalActiveTemplates: number;
		completedTodayCount: number;
		attentionCount: number;
		pendingVerificationCount: number;
		awaitingInspectionCount: number;
		reworkCount: number;
		orphanedCount: number;
	};
}

function sanitizeQuickNotes(notes?: string[]): string[] {
	return (notes ?? []).map((n) => n.trim()).filter(Boolean).slice(0, 12);
}

function sanitizeTutorialSteps(steps?: TutorialStepDef[]): TutorialStepDef[] {
	return (steps ?? [])
		.map((s) => ({
			title: s.title.trim(),
			body: s.body.trim(),
			...(s.tip?.trim() ? { tip: s.tip.trim() } : {}),
			...(s.icon ? { icon: s.icon } : {})
		}))
		.filter((s) => s.title.length > 0 && s.body.length > 0)
		.slice(0, 6);
}

function sanitizeDaysOfWeek(days?: DayKey[]): DayKey[] {
	if (!days || days.length === 0) return [];
	const allowed = new Set<DayKey>(DAY_KEYS);
	return days.filter((d) => allowed.has(d));
}

export async function listCheckTemplates(
	actor: StoreActor,
	branchId: BranchId,
	includeInactive = false
): Promise<CheckTemplateRow[]> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });

	const branchCond = or(
		isNull(schema.checkTemplates.branchId),
		eq(schema.checkTemplates.branchId, branchId)
	);

	return db
		.select()
		.from(schema.checkTemplates)
		.where(includeInactive ? branchCond : and(branchCond, eq(schema.checkTemplates.active, true)))
		.orderBy(asc(schema.checkTemplates.sortOrder), asc(schema.checkTemplates.title));
}

async function ensureDefaultShiftPatterns(): Promise<void> {
	const existing = await db.select({ id: schema.shiftPatterns.id }).from(schema.shiftPatterns).limit(1);
	if (existing.length > 0) return;

	await db.insert(schema.shiftPatterns).values(
		DEFAULT_SHIFT_PATTERNS.map((p) => ({
			branchId: null,
			code: p.code,
			name: p.name,
			startTime: p.startTime,
			endTime: p.endTime,
			daysOfWeek: p.daysOfWeek,
			sortOrder: p.sortOrder,
			active: true
		}))
	);
}

export async function listShiftPatterns(
	actor: StoreActor,
	branchId: BranchId,
	includeInactive = false
): Promise<ShiftPatternRow[]> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });
	await ensureDefaultShiftPatterns();

	const branchCond = or(
		isNull(schema.shiftPatterns.branchId),
		eq(schema.shiftPatterns.branchId, branchId)
	);

	return db
		.select()
		.from(schema.shiftPatterns)
		.where(includeInactive ? branchCond : and(branchCond, eq(schema.shiftPatterns.active, true)))
		.orderBy(asc(schema.shiftPatterns.sortOrder), asc(schema.shiftPatterns.name));
}

export async function listTaskAssignments(
	actor: StoreActor,
	branchId: BranchId,
	includeInactive = false
): Promise<TaskAssignmentRow[]> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });

	const cond = includeInactive
		? eq(schema.taskAssignments.branchId, branchId)
		: and(eq(schema.taskAssignments.branchId, branchId), eq(schema.taskAssignments.active, true));

	return db
		.select()
		.from(schema.taskAssignments)
		.where(cond)
		.orderBy(asc(schema.taskAssignments.createdAt));
}

export async function listTeamForBranch(
	actor: StoreActor,
	branchId: BranchId
): Promise<BranchStaffMember[]> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });

	const rows = await db
		.select({
			id: schema.user.id,
			name: schema.user.name,
			displayName: schema.user.displayName,
			role: schema.user.role,
			jobTitle: schema.user.jobTitle,
			branchAccess: schema.user.branchAccess
		})
		.from(schema.user)
		.where(
			and(
				eq(schema.user.active, true),
				or(eq(schema.user.branchAccess, 'all'), eq(schema.user.branchAccess, branchId))
			)
		)
		.orderBy(asc(schema.user.name));

	return rows.map((r) => ({
		id: r.id,
		name: r.name,
		displayName: r.displayName || r.name,
		role: r.role,
		jobTitle: r.jobTitle
	}));
}

export async function getChecksDashboard(
	actor: StoreActor,
	branchId: BranchId,
	checkDate: string
): Promise<ChecksDashboardData> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });

	const weekEnding = snapToSundayISO(checkDate);
	const hasGlobalInspect = hasPermission(actor, 'checks', 'inspect');
	const canManage = hasPermission(actor, 'checks', 'manageTemplates');

	const [
		orgSettings,
		templates,
		completionsForDate,
		recentCompletions,
		shiftPatterns,
		assignments,
		branchStaff,
		rotaRows,
		mySkills
	] = await Promise.all([
		getOrganisationSettings(),
		listCheckTemplates(actor, branchId, true),
		db
			.select()
			.from(schema.checkCompletions)
			.where(
				and(
					eq(schema.checkCompletions.branchId, branchId),
					eq(schema.checkCompletions.checkDate, checkDate)
				)
			)
			.orderBy(desc(schema.checkCompletions.completedAt)),
		db
			.select()
			.from(schema.checkCompletions)
			.where(eq(schema.checkCompletions.branchId, branchId))
			.orderBy(desc(schema.checkCompletions.checkDate), desc(schema.checkCompletions.completedAt))
			.limit(60),
		listShiftPatterns(actor, branchId, true),
		listTaskAssignments(actor, branchId, true),
		listTeamForBranch(actor, branchId),
		db
			.select({
				staffUserId: schema.rotaEntries.staffUserId,
				staffName: schema.rotaEntries.staffName,
				roleLabel: schema.rotaEntries.roleLabel,
				shifts: schema.rotaEntries.shifts
			})
			.from(schema.rotaEntries)
			.where(
				and(
					eq(schema.rotaEntries.branchId, branchId),
					eq(schema.rotaEntries.weekEnding, weekEnding)
				)
			),
		db
			.select()
			.from(schema.staffTaskSkills)
			.where(eq(schema.staffTaskSkills.userId, actor.id))
	]);

	const templateIds = templates.map((t) => t.id);
	const recentCompletionIds = Array.from(
		new Set([...completionsForDate.map((c) => c.id), ...recentCompletions.map((c) => c.id)])
	);

	const [recentInspections, skillsMatrix] = await Promise.all([
		recentCompletionIds.length > 0
			? db
					.select()
					.from(schema.taskInspections)
					.where(inArray(schema.taskInspections.completionId, recentCompletionIds))
					.orderBy(desc(schema.taskInspections.inspectedAt))
			: Promise.resolve([] as TaskInspectionRow[]),
		(hasGlobalInspect || canManage) && templateIds.length > 0 && branchStaff.length > 0
			? db
					.select()
					.from(schema.staffTaskSkills)
					.where(
						and(
							inArray(schema.staffTaskSkills.templateId, templateIds),
							inArray(
								schema.staffTaskSkills.userId,
								branchStaff.map((s) => s.id)
							)
						)
					)
			: Promise.resolve(mySkills)
	]);

	const inspectionsByCompletion: Record<string, TaskInspectionRow[]> = {};
	for (const insp of recentInspections) {
		const list = inspectionsByCompletion[insp.completionId] ?? [];
		list.push(insp);
		inspectionsByCompletion[insp.completionId] = list;
	}

	const myGradeByTemplate = new Map<string, number>();
	for (const s of mySkills) {
		myGradeByTemplate.set(s.templateId, s.grade);
	}

	const inspectableTemplateIds = templates
		.filter((t) =>
			canUserInspectTemplate({
				hasInspectPermission: hasGlobalInspect,
				skillGradeForTemplate: myGradeByTemplate.get(t.id) ?? 0
			})
		)
		.map((t) => t.id);
	const inspectableSet = new Set(inspectableTemplateIds);
	const canInspectAny = hasGlobalInspect || inspectableTemplateIds.length > 0;

	const activeTemplates = templates.filter((t) => t.active);
	const activeTemplateIds = new Set(activeTemplates.map((t) => t.id));
	const staffNamesById = new Map(branchStaff.map((s) => [s.id, s.displayName || s.name]));

	const resolvedObligations = resolveAssignmentsForDate({
		dateIso: checkDate,
		shiftPatterns: shiftPatterns.map((p) => ({
			id: p.id,
			code: p.code,
			name: p.name,
			startTime: p.startTime,
			endTime: p.endTime,
			daysOfWeek: p.daysOfWeek ?? [...DAY_KEYS],
			active: p.active
		})),
		assignments: assignments.map((a) => ({
			id: a.id,
			templateId: a.templateId,
			targetType: a.targetType as AssignmentTargetType,
			shiftPatternId: a.shiftPatternId,
			roleLabel: a.roleLabel,
			assignedUserId: a.assignedUserId,
			daysOfWeek: a.daysOfWeek ?? [],
			active: a.active
		})),
		activeTemplateIds,
		rotaEntries: rotaRows,
		staffNamesById
	});

	const gradeTable = mergeSkillGrades(orgSettings.skillGradeConfig);
	const reworkCompletions = recentCompletions.filter((c) => c.workflowStatus === 'rework_required');
	const awaitingInspectionCompletions = recentCompletions.filter(
		(c) => c.workflowStatus === 'awaiting_inspection' && inspectableSet.has(c.templateId)
	);

	const completedTemplateIds = new Set(
		completionsForDate
			.filter((c) => c.workflowStatus !== 'rework_required')
			.map((c) => c.templateId)
	);
	const attentionCount = completionsForDate.filter((c) => c.status !== 'pass').length;
	const pendingVerificationCount = recentCompletions.filter((c) => !c.verifiedAt).length;
	const awaitingInspectionCount = recentCompletions.filter(
		(c) => c.workflowStatus === 'awaiting_inspection'
	).length;
	const reworkCount = reworkCompletions.length;
	const orphanedCount = resolvedObligations.filter((o) => o.isOrphaned).length;

	return {
		branchId,
		checkDate,
		gradeTable,
		skillGradeConfig: orgSettings.skillGradeConfig ?? {},
		templates,
		completionsForDate,
		recentCompletions,
		shiftPatterns,
		assignments,
		resolvedObligations,
		inspectionsByCompletion,
		mySkills,
		skillsMatrix,
		branchStaff,
		inspectableTemplateIds,
		canInspectAny,
		reworkCompletions,
		awaitingInspectionCompletions,
		summary: {
			totalActiveTemplates: activeTemplates.length,
			completedTodayCount: activeTemplates.filter((t) => completedTemplateIds.has(t.id)).length,
			attentionCount,
			pendingVerificationCount,
			awaitingInspectionCount,
			reworkCount,
			orphanedCount
		}
	};
}

export async function createCheckTemplate(
	actor: StoreActor,
	input: CreateCheckTemplateInput
): Promise<CheckTemplateRow> {
	const scopedBranch = input.branchId?.trim() || null;
	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		...(scopedBranch ? { branchId: scopedBranch } : {})
	});

	if (!scopedBranch && actor.branchAccess !== 'all') {
		error(403, 'Branch managers can only create check templates for their assigned branch');
	}

	const title = input.title.trim();
	if (!title) error(400, 'Check template title is required');

	const checklistItems = (input.checklistItems ?? []).map((s) => s.trim()).filter(Boolean);
	if (input.checkType === 'checklist' && checklistItems.length === 0) {
		error(400, 'Checklist templates must include at least one checklist item');
	}

	const inspectionMode = normalizeInspectionMode(input.inspectionMode);
	const inspectionPoints = normalizeInspectionPoints(input.inspectionPoints ?? []);
	const quickNotes = sanitizeQuickNotes(input.quickNotes);
	const tutorialSteps = sanitizeTutorialSteps(input.tutorialSteps);

	const [created] = await db
		.insert(schema.checkTemplates)
		.values({
			branchId: scopedBranch,
			title,
			category: input.category.trim() || 'Operations',
			frequency: input.frequency,
			checkType: input.checkType,
			unitLabel: (input.unitLabel ?? '').trim(),
			targetMin:
				input.targetMin !== null && input.targetMin !== undefined && Number.isFinite(input.targetMin)
					? toNumericString(input.targetMin, 2)
					: null,
			targetMax:
				input.targetMax !== null && input.targetMax !== undefined && Number.isFinite(input.targetMax)
					? toNumericString(input.targetMax, 2)
					: null,
			checklistItems,
			requiresCorrectiveAction: input.requiresCorrectiveAction ?? true,
			inspectionMode,
			inspectionPoints,
			quickNotes,
			tutorialSteps,
			active: true,
			sortOrder: 50
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'check_template_created',
		severity: 'admin',
		branch: scopedBranch ?? 'all',
		targetName: created.title,
		detail: `Created ${created.frequency} task template "${created.title}" (${created.checkType}, inspection: ${created.inspectionMode})`
	});

	return created;
}

export async function updateCheckTemplate(
	actor: StoreActor,
	templateId: string,
	input: UpdateCheckTemplateInput
): Promise<CheckTemplateRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, templateId))
		.limit(1);
	if (!existing) error(404, 'Check template not found');

	if (existing.branchId) {
		assertStoreAccess(actor, {
			resource: 'checks',
			action: 'manageTemplates',
			branchId: existing.branchId
		});
	} else if (actor.branchAccess !== 'all') {
		error(403, 'Only organisation-wide admins can modify global check templates');
	}

	const patch: Partial<typeof schema.checkTemplates.$inferInsert> = {
		updatedAt: new Date()
	};
	if (input.title !== undefined) {
		const trimmed = input.title.trim();
		if (!trimmed) error(400, 'Check template title is required');
		patch.title = trimmed;
	}
	if (input.category !== undefined) {
		patch.category = input.category.trim() || 'Operations';
	}
	if (input.frequency !== undefined) {
		patch.frequency = input.frequency;
	}
	if (input.inspectionMode !== undefined) {
		patch.inspectionMode = normalizeInspectionMode(input.inspectionMode);
	}
	if (input.inspectionPoints !== undefined) {
		patch.inspectionPoints = normalizeInspectionPoints(input.inspectionPoints);
	}
	if (input.quickNotes !== undefined) {
		patch.quickNotes = sanitizeQuickNotes(input.quickNotes);
	}
	if (input.tutorialSteps !== undefined) {
		patch.tutorialSteps = sanitizeTutorialSteps(input.tutorialSteps);
	}
	if (input.requiresCorrectiveAction !== undefined) {
		patch.requiresCorrectiveAction = input.requiresCorrectiveAction;
	}

	const [updated] = await db
		.update(schema.checkTemplates)
		.set(patch)
		.where(eq(schema.checkTemplates.id, templateId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'check_template_updated',
		severity: 'admin',
		branch: existing.branchId ?? 'all',
		targetName: updated.title,
		detail: `Updated task settings & inspection criteria for "${updated.title}"`
	});

	return updated;
}

export async function toggleCheckTemplate(
	actor: StoreActor,
	templateId: string,
	active: boolean
): Promise<CheckTemplateRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, templateId))
		.limit(1);
	if (!existing) error(404, 'Check template not found');

	if (existing.branchId) {
		assertStoreAccess(actor, {
			resource: 'checks',
			action: 'manageTemplates',
			branchId: existing.branchId
		});
	} else if (actor.branchAccess !== 'all') {
		error(403, 'Only organisation-wide admins can modify global check templates');
	}

	const [updated] = await db
		.update(schema.checkTemplates)
		.set({ active, updatedAt: new Date() })
		.where(eq(schema.checkTemplates.id, templateId))
		.returning();

	return updated;
}

export async function deleteCheckTemplate(actor: StoreActor, templateId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, templateId))
		.limit(1);
	if (!existing) error(404, 'Check template not found');

	if (existing.branchId) {
		assertStoreAccess(actor, {
			resource: 'checks',
			action: 'manageTemplates',
			branchId: existing.branchId
		});
	} else if (actor.branchAccess !== 'all') {
		error(403, 'Only organisation-wide admins can delete global check templates');
	}

	await db.delete(schema.checkTemplates).where(eq(schema.checkTemplates.id, templateId));

	await writeAuditLog({
		actor,
		eventType: 'check_template_deleted',
		severity: 'admin',
		branch: existing.branchId ?? 'all',
		targetName: existing.title,
		detail: `Deleted check template "${existing.title}"`
	});
}

export async function createShiftPattern(
	actor: StoreActor,
	input: CreateShiftPatternInput
): Promise<ShiftPatternRow> {
	const scopedBranch = input.branchId?.trim() || null;
	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		...(scopedBranch ? { branchId: scopedBranch } : {})
	});

	if (!scopedBranch && actor.branchAccess !== 'all') {
		error(403, 'Branch managers can only create shift patterns for their assigned branch');
	}

	const code = input.code.trim().toUpperCase();
	const name = input.name.trim();
	if (!code || !name) error(400, 'Shift pattern code and name are required');

	const days = sanitizeDaysOfWeek(input.daysOfWeek);

	const [created] = await db
		.insert(schema.shiftPatterns)
		.values({
			branchId: scopedBranch,
			code,
			name,
			startTime: input.startTime.trim() || '07:00',
			endTime: input.endTime.trim() || '12:00',
			daysOfWeek: days.length > 0 ? days : [...DAY_KEYS],
			sortOrder: 50,
			active: true
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'shift_pattern_created',
		severity: 'admin',
		branch: scopedBranch ?? 'all',
		targetName: created.name,
		detail: `Created shift pattern ${created.code} ("${created.name}", ${created.startTime}–${created.endTime})`
	});

	return created;
}

export async function toggleShiftPattern(
	actor: StoreActor,
	patternId: string,
	active: boolean
): Promise<ShiftPatternRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.shiftPatterns)
		.where(eq(schema.shiftPatterns.id, patternId))
		.limit(1);
	if (!existing) error(404, 'Shift pattern not found');

	if (existing.branchId) {
		assertStoreAccess(actor, {
			resource: 'checks',
			action: 'manageTemplates',
			branchId: existing.branchId
		});
	} else if (actor.branchAccess !== 'all') {
		error(403, 'Only organisation-wide admins can modify global shift patterns');
	}

	const [updated] = await db
		.update(schema.shiftPatterns)
		.set({ active, updatedAt: new Date() })
		.where(eq(schema.shiftPatterns.id, patternId))
		.returning();

	return updated;
}

export async function deleteShiftPattern(actor: StoreActor, patternId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.shiftPatterns)
		.where(eq(schema.shiftPatterns.id, patternId))
		.limit(1);
	if (!existing) error(404, 'Shift pattern not found');

	if (existing.branchId) {
		assertStoreAccess(actor, {
			resource: 'checks',
			action: 'manageTemplates',
			branchId: existing.branchId
		});
	} else if (actor.branchAccess !== 'all') {
		error(403, 'Only organisation-wide admins can delete global shift patterns');
	}

	await db.delete(schema.shiftPatterns).where(eq(schema.shiftPatterns.id, patternId));

	await writeAuditLog({
		actor,
		eventType: 'shift_pattern_deleted',
		severity: 'admin',
		branch: existing.branchId ?? 'all',
		targetName: existing.name,
		detail: `Deleted shift pattern "${existing.name}" (${existing.code})`
	});
}

export async function createTaskAssignment(
	actor: StoreActor,
	input: CreateTaskAssignmentInput
): Promise<TaskAssignmentRow> {
	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		branchId: input.branchId
	});

	const [template] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, input.templateId))
		.limit(1);
	if (!template) error(404, 'Task template not found');
	if (template.branchId && template.branchId !== input.branchId) {
		error(403, 'Task template belongs to another branch');
	}

	const shiftPatternId = input.shiftPatternId?.trim() || null;
	const roleLabel = (input.roleLabel ?? '').trim();
	const assignedUserId = input.assignedUserId?.trim() || null;

	if (input.targetType === 'shift_pattern' && !shiftPatternId) {
		error(400, 'Please select a shift pattern');
	}
	if (input.targetType === 'role' && !roleLabel) {
		error(400, 'Please specify a staff role');
	}
	if (input.targetType === 'shift_role' && (!shiftPatternId || !roleLabel)) {
		error(400, 'Please select both a shift pattern and a staff role');
	}
	if (input.targetType === 'individual' && !assignedUserId) {
		error(400, 'Please select a team member');
	}

	const [created] = await db
		.insert(schema.taskAssignments)
		.values({
			branchId: input.branchId,
			templateId: input.templateId,
			targetType: input.targetType,
			shiftPatternId,
			roleLabel,
			assignedUserId,
			daysOfWeek: sanitizeDaysOfWeek(input.daysOfWeek),
			active: true,
			createdByUserId: actor.id
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'task_assignment_created',
		severity: 'admin',
		branch: input.branchId,
		targetName: template.title,
		detail: `Assigned "${template.title}" via ${input.targetType}${roleLabel ? ` (${roleLabel})` : ''}`
	});

	return created;
}

export async function toggleTaskAssignment(
	actor: StoreActor,
	assignmentId: string,
	active: boolean
): Promise<TaskAssignmentRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.taskAssignments)
		.where(eq(schema.taskAssignments.id, assignmentId))
		.limit(1);
	if (!existing) error(404, 'Task assignment not found');

	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		branchId: existing.branchId
	});

	const [updated] = await db
		.update(schema.taskAssignments)
		.set({ active, updatedAt: new Date() })
		.where(eq(schema.taskAssignments.id, assignmentId))
		.returning();

	return updated;
}

export async function deleteTaskAssignment(actor: StoreActor, assignmentId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const [existing] = await db
		.select()
		.from(schema.taskAssignments)
		.where(eq(schema.taskAssignments.id, assignmentId))
		.limit(1);
	if (!existing) error(404, 'Task assignment not found');

	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		branchId: existing.branchId
	});

	await db.delete(schema.taskAssignments).where(eq(schema.taskAssignments.id, assignmentId));

	await writeAuditLog({
		actor,
		eventType: 'task_assignment_deleted',
		severity: 'admin',
		branch: existing.branchId,
		targetName: existing.id,
		detail: `Removed task assignment (${existing.targetType})`
	});
}

async function getSkillRow(userId: string, templateId: string): Promise<StaffTaskSkillRow | null> {
	const [row] = await db
		.select()
		.from(schema.staffTaskSkills)
		.where(
			and(
				eq(schema.staffTaskSkills.userId, userId),
				eq(schema.staffTaskSkills.templateId, templateId)
			)
		)
		.limit(1);
	return row ?? null;
}

export async function logCheckCompletion(
	actor: StoreActor,
	input: LogCheckCompletionInput
): Promise<CheckCompletionRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'log', branchId: input.branchId });

	const [template] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, input.templateId))
		.limit(1);
	if (!template) error(404, 'Check template not found');
	if (!template.active) error(400, 'This check template is archived');
	if (template.branchId && template.branchId !== input.branchId) {
		error(403, 'Check template belongs to another branch');
	}

	let resolvedStatus: CheckStatus = input.status;
	let numericValueStr: string | null = null;

	if (template.checkType === 'numeric') {
		if (
			input.numericValue === null ||
			input.numericValue === undefined ||
			!Number.isFinite(input.numericValue)
		) {
			error(400, `A numeric value (${template.unitLabel || 'reading'}) is required for this check`);
		}
		numericValueStr = toNumericString(input.numericValue, 2);
		const minVal = template.targetMin !== null ? parseNumeric(template.targetMin) : null;
		const maxVal = template.targetMax !== null ? parseNumeric(template.targetMax) : null;
		const outOfRange =
			(minVal !== null && input.numericValue < minVal) ||
			(maxVal !== null && input.numericValue > maxVal);
		resolvedStatus = outOfRange ? 'fail' : 'pass';
	} else if (template.checkType === 'checklist') {
		const results = input.checklistResults ?? {};
		const allChecked =
			template.checklistItems.length > 0 &&
			template.checklistItems.every((item) => results[item] === true);
		if (!allChecked && resolvedStatus === 'pass') {
			resolvedStatus = 'caution';
		}
	}

	const correctiveAction = (input.correctiveAction ?? '').trim();
	if (resolvedStatus !== 'pass' && template.requiresCorrectiveAction && !correctiveAction) {
		error(
			400,
			'A corrective action note is mandatory whenever a check records Caution or Fail.'
		);
	}

	const now = new Date();
	const completedByName = actor.displayName || actor.name;
	const criteriaSnapshot = normalizeInspectionPoints(
		(template as CheckTemplateRow & { inspectionPoints?: unknown }).inspectionPoints ?? []
	);

	// Rework resubmission path
	const reworkId = input.reworkOfCompletionId?.trim() || null;
	if (reworkId) {
		const [existingRework] = await db
			.select()
			.from(schema.checkCompletions)
			.where(eq(schema.checkCompletions.id, reworkId))
			.limit(1);
		if (!existingRework) error(404, 'Rework task record not found');
		if (existingRework.branchId !== input.branchId || existingRework.templateId !== template.id) {
			error(400, 'Rework record does not match branch or task');
		}

		const [resubmitted] = await db
			.update(schema.checkCompletions)
			.set({
				status: resolvedStatus,
				workflowStatus: 'awaiting_inspection' satisfies WorkflowStatus,
				inspectionRequired: true,
				inspectionReason: 'rework_resubmission',
				criteriaSnapshot:
					existingRework.criteriaSnapshot.length > 0
						? existingRework.criteriaSnapshot
						: criteriaSnapshot,
				reworkCount: existingRework.reworkCount + 1,
				numericValue: numericValueStr,
				checklistResults: input.checklistResults ?? {},
				notes: (input.notes ?? '').trim(),
				correctiveAction,
				completedByUserId: actor.id,
				completedByName,
				completedAt: now,
				verifiedByUserId: null,
				verifiedByName: null,
				verifiedAt: null
			})
			.where(eq(schema.checkCompletions.id, reworkId))
			.returning();

		await writeAuditLog({
			actor,
			eventType: 'task_rework_resubmitted',
			severity: 'info',
			branch: input.branchId,
			targetName: template.title,
			detail: `Resubmitted reworked "${template.title}" (rework #${resubmitted.reworkCount}) for inspection`
		});

		if (resolvedStatus !== 'pass') {
			const summary =
				[correctiveAction, (input.notes ?? '').trim()].filter(Boolean).join(' — ') ||
				'Issue reported';
			await db.insert(schema.taskIssues).values({
				branchId: input.branchId,
				templateId: template.id,
				completionId: resubmitted.id,
				title: template.title,
				severity: resolvedStatus,
				status: 'open',
				summary,
				reportedByUserId: actor.id,
				reportedByName: completedByName,
				reportedAt: now
			});
		}

		return resubmitted;
	}

	// Evaluate adaptive skip-lot inspection requirement against actor's skill record
	const [existingSkill, orgSettings] = await Promise.all([
		getSkillRow(actor.id, template.id),
		getOrganisationSettings()
	]);
	const gradeTable = mergeSkillGrades(orgSettings.skillGradeConfig);
	const req = evaluateInspectionRequirement({
		inspectionMode: normalizeInspectionMode(
			(template as CheckTemplateRow & { inspectionMode?: string }).inspectionMode
		),
		skill: {
			grade: existingSkill?.grade ?? 0,
			turnsSinceInspection: existingSkill?.turnsSinceInspection ?? 0,
			lastCompletedAt: existingSkill?.lastCompletedAt ?? null
		},
		gradeTable,
		now
	});

	// Non-pass submissions always demand inspection follow-up
	const inspectionRequired = req.required || resolvedStatus !== 'pass';
	const inspectionReason =
		!req.required && resolvedStatus !== 'pass' ? 'non_pass_escalation' : req.reason;
	const workflowStatus: WorkflowStatus = inspectionRequired ? 'awaiting_inspection' : 'completed';

	const [created] = await db
		.insert(schema.checkCompletions)
		.values({
			templateId: template.id,
			branchId: input.branchId,
			checkDate: input.checkDate,
			shiftSlot: input.shiftSlot ?? 'ANY',
			shiftPatternId: input.shiftPatternId?.trim() || null,
			assignmentId: input.assignmentId?.trim() || null,
			assignedUserId: input.assignedUserId?.trim() || null,
			status: resolvedStatus,
			workflowStatus,
			inspectionRequired,
			inspectionReason,
			criteriaSnapshot,
			reworkCount: 0,
			numericValue: numericValueStr,
			checklistResults: input.checklistResults ?? {},
			notes: (input.notes ?? '').trim(),
			correctiveAction,
			completedByUserId: actor.id,
			completedByName
		})
		.returning();

	// Upsert actor skill completion counters
	if (existingSkill) {
		await db
			.update(schema.staffTaskSkills)
			.set({
				turnsSinceInspection: existingSkill.turnsSinceInspection + 1,
				totalCompletions: existingSkill.totalCompletions + 1,
				lastCompletedAt: now,
				updatedAt: now
			})
			.where(eq(schema.staffTaskSkills.id, existingSkill.id));
	} else {
		await db
			.insert(schema.staffTaskSkills)
			.values({
				userId: actor.id,
				templateId: template.id,
				grade: 0,
				consecutiveClean: 0,
				turnsSinceInspection: 1,
				totalCompletions: 1,
				totalInspections: 0,
				lastCompletedAt: now,
				updatedAt: now
			})
			.onConflictDoNothing();
	}

	await writeAuditLog({
		actor,
		eventType: 'check_completed',
		severity: resolvedStatus === 'fail' ? 'warning' : 'info',
		branch: input.branchId,
		targetName: template.title,
		detail: `Completed "${template.title}" on ${input.checkDate} (${resolvedStatus.toUpperCase()}, ${workflowStatus})${numericValueStr ? ` — ${numericValueStr}${template.unitLabel}` : ''}`
	});

	if (resolvedStatus !== 'pass') {
		const summary =
			[correctiveAction, (input.notes ?? '').trim()].filter(Boolean).join(' — ') ||
			'Issue reported';
		await db.insert(schema.taskIssues).values({
			branchId: input.branchId,
			templateId: template.id,
			completionId: created.id,
			title: template.title,
			severity: resolvedStatus,
			status: 'open',
			summary,
			reportedByUserId: actor.id,
			reportedByName: completedByName,
			reportedAt: now
		});
	}

	return created;
}

export async function inspectCheckCompletion(
	actor: StoreActor,
	input: InspectCheckCompletionInput
): Promise<{
	completion: CheckCompletionRow;
	inspection: TaskInspectionRow;
	gradeBefore: SkillGrade;
	gradeAfter: SkillGrade;
	promoted: boolean;
	demoted: boolean;
}> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read' });

	const [existing] = await db
		.select()
		.from(schema.checkCompletions)
		.where(eq(schema.checkCompletions.id, input.completionId))
		.limit(1);
	if (!existing) error(404, 'Task completion record not found');

	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId: existing.branchId });

	const hasGlobalInspect = hasPermission(actor, 'checks', 'inspect');
	const actorSkill = await getSkillRow(actor.id, existing.templateId);
	const allowed = canUserInspectTemplate({
		hasInspectPermission: hasGlobalInspect,
		skillGradeForTemplate: actorSkill?.grade ?? 0
	});
	if (!allowed) {
		error(403, 'You need inspection permission or Grade 3 proficiency on this task to inspect it.');
	}

	const [template] = await db
		.select()
		.from(schema.checkTemplates)
		.where(eq(schema.checkTemplates.id, existing.templateId))
		.limit(1);

	// Self-inspection is allowed (no solo-shift deadlock), but never promotes grades
	const isSelfInspection = existing.completedByUserId === actor.id;
	const now = new Date();
	const inspectorName = actor.displayName || actor.name;

	let gradeBefore: SkillGrade = 0;
	let gradeAfter: SkillGrade = 0;
	let promoted = false;
	let demoted = false;

	if (existing.completedByUserId) {
		const targetSkill =
			existing.completedByUserId === actor.id
				? actorSkill
				: await getSkillRow(existing.completedByUserId, existing.templateId);

		const orgSettings = await getOrganisationSettings();
		const gradeTable = mergeSkillGrades(orgSettings.skillGradeConfig);
		gradeBefore = clampSkillGrade(targetSkill?.grade ?? 0);
		const outcome = applyInspectionOutcomeToSkill({
			currentGrade: gradeBefore,
			currentConsecutiveClean: targetSkill?.consecutiveClean ?? 0,
			verdict: input.verdict,
			isSelfInspection,
			gradeTable
		});
		gradeAfter = outcome.nextGrade;
		promoted = outcome.promoted;
		demoted = outcome.demoted;

		if (targetSkill) {
			await db
				.update(schema.staffTaskSkills)
				.set({
					grade: outcome.nextGrade,
					consecutiveClean: outcome.nextConsecutiveClean,
					turnsSinceInspection: outcome.nextTurnsSinceInspection,
					totalInspections: targetSkill.totalInspections + 1,
					lastInspectedAt: existing.completedByUserId === actor.id ? now : targetSkill.lastInspectedAt,
					updatedAt: now
				})
				.where(eq(schema.staffTaskSkills.id, targetSkill.id));
		} else {
			await db.insert(schema.staffTaskSkills).values({
				userId: existing.completedByUserId,
				templateId: existing.templateId,
				grade: outcome.nextGrade,
				consecutiveClean: outcome.nextConsecutiveClean,
				turnsSinceInspection: 0,
				totalCompletions: 1,
				totalInspections: 1,
				lastInspectedAt: existing.completedByUserId === actor.id ? now : null,
				updatedAt: now
			});
		}
	}

	// Update inspector's own lastInspectedAt if inspecting someone else
	if (!isSelfInspection) {
		if (actorSkill) {
			await db
				.update(schema.staffTaskSkills)
				.set({ lastInspectedAt: now, updatedAt: now })
				.where(eq(schema.staffTaskSkills.id, actorSkill.id));
		} else {
			await db
				.insert(schema.staffTaskSkills)
				.values({
					userId: actor.id,
					templateId: existing.templateId,
					grade: 0,
					consecutiveClean: 0,
					turnsSinceInspection: 0,
					totalCompletions: 0,
					totalInspections: 0,
					lastInspectedAt: now,
					updatedAt: now
				})
				.onConflictDoNothing();
		}
	}

	const selectedPresets = (input.selectedPresets ?? []).map((p) => p.trim()).filter(Boolean);
	const [inspection] = await db
		.insert(schema.taskInspections)
		.values({
			completionId: existing.id,
			branchId: existing.branchId,
			templateId: existing.templateId,
			inspectorUserId: actor.id,
			inspectorName,
			verdict: input.verdict,
			pointResults: input.pointResults ?? {},
			selectedPresets,
			notes: (input.notes ?? '').trim(),
			isSelfInspection,
			gradeBefore,
			gradeAfter,
			inspectedAt: now
		})
		.returning();

	const nextWorkflowStatus: WorkflowStatus =
		input.verdict === 'rework_required' ? 'rework_required' : 'completed';

	const [updatedCompletion] = await db
		.update(schema.checkCompletions)
		.set({
			workflowStatus: nextWorkflowStatus,
			verifiedByUserId: actor.id,
			verifiedByName: inspectorName,
			verifiedAt: now
		})
		.where(eq(schema.checkCompletions.id, existing.id))
		.returning();

	const gradeNote =
		promoted
			? ` · Promoted ${existing.completedByName} to Grade ${gradeAfter}`
			: demoted
				? ` · Stepped ${existing.completedByName} down to Grade ${gradeAfter}`
				: '';

	await writeAuditLog({
		actor,
		eventType: 'task_inspected',
		severity: input.verdict === 'rework_required' ? 'warning' : 'admin',
		branch: existing.branchId,
		targetName: template?.title ?? existing.templateId,
		detail: `Inspected "${template?.title ?? existing.id}" (${existing.completedByName}): ${input.verdict}${isSelfInspection ? ' [self-inspection]' : ''}${gradeNote}`
	});

	return {
		completion: updatedCompletion,
		inspection,
		gradeBefore,
		gradeAfter,
		promoted,
		demoted
	};
}

export async function verifyCheckCompletion(
	actor: StoreActor,
	completionId: string
): Promise<CheckCompletionRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'verify' });

	const [existing] = await db
		.select()
		.from(schema.checkCompletions)
		.where(eq(schema.checkCompletions.id, completionId))
		.limit(1);
	if (!existing) error(404, 'Check completion record not found');

	assertStoreAccess(actor, { resource: 'checks', action: 'verify', branchId: existing.branchId });

	const [updated] = await db
		.update(schema.checkCompletions)
		.set({
			workflowStatus: 'completed',
			verifiedByUserId: actor.id,
			verifiedByName: actor.displayName || actor.name,
			verifiedAt: new Date()
		})
		.where(eq(schema.checkCompletions.id, completionId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'check_verified',
		severity: 'admin',
		branch: existing.branchId,
		targetName: existing.id,
		detail: `Verified compliance check completion on ${existing.checkDate} (originally logged by ${existing.completedByName})`
	});

	return updated;
}

export async function setStaffTaskSkillGrade(
	actor: StoreActor,
	input: {
		branchId: BranchId;
		userId: string;
		templateId: string;
		grade: SkillGrade;
		note?: string;
	}
): Promise<StaffTaskSkillRow> {
	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'manageTemplates',
		branchId: input.branchId
	});

	const grade = clampSkillGrade(input.grade);
	const now = new Date();
	const existing = await getSkillRow(input.userId, input.templateId);
	const note = (input.note ?? '').trim();

	let saved: StaffTaskSkillRow;
	if (existing) {
		const [updated] = await db
			.update(schema.staffTaskSkills)
			.set({
				grade,
				consecutiveClean: 0,
				turnsSinceInspection: 0,
				manualOverrideByUserId: actor.id,
				manualOverrideNote: note,
				updatedAt: now
			})
			.where(eq(schema.staffTaskSkills.id, existing.id))
			.returning();
		saved = updated;
	} else {
		const [inserted] = await db
			.insert(schema.staffTaskSkills)
			.values({
				userId: input.userId,
				templateId: input.templateId,
				grade,
				consecutiveClean: 0,
				turnsSinceInspection: 0,
				totalCompletions: 0,
				totalInspections: 0,
				manualOverrideByUserId: actor.id,
				manualOverrideNote: note,
				updatedAt: now
			})
			.returning();
		saved = inserted;
	}

	await writeAuditLog({
		actor,
		eventType: 'staff_skill_grade_set',
		severity: 'admin',
		branch: input.branchId,
		targetName: input.templateId,
		detail: `Set skill grade to Grade ${grade} for user ${input.userId}${note ? ` (${note})` : ''}`
	});

	return saved;
}

export async function updateSkillGradeConfig(
	actor: StoreActor,
	config: SkillGradeConfig
): Promise<Record<SkillGrade, SkillGradeMeta>> {
	assertStoreAccess(actor, { resource: 'checks', action: 'manageTemplates' });

	const normalizedTable = mergeSkillGrades(config);
	const cleanConfig: SkillGradeConfig = {
		'0': {
			label: normalizedTable[0].label,
			cadence: normalizedTable[0].cadence,
			cleanToPromote: normalizedTable[0].cleanToPromote
		},
		'1': {
			label: normalizedTable[1].label,
			cadence: normalizedTable[1].cadence,
			cleanToPromote: normalizedTable[1].cleanToPromote
		},
		'2': {
			label: normalizedTable[2].label,
			cadence: normalizedTable[2].cadence,
			cleanToPromote: normalizedTable[2].cleanToPromote
		},
		'3': {
			label: normalizedTable[3].label,
			cadence: normalizedTable[3].cadence,
			cleanToPromote: null
		}
	};

	await getOrganisationSettings();
	await db
		.update(schema.organisationSettings)
		.set({ skillGradeConfig: cleanConfig, updatedAt: new Date() })
		.where(eq(schema.organisationSettings.id, 'default'));

	await writeAuditLog({
		actor,
		eventType: 'skill_grade_config_updated',
		severity: 'admin',
		branch: 'all',
		targetName: 'Skill Grade Intervals',
		detail: `Updated skip-lot grade intervals: G0 1:${normalizedTable[0].cadence}, G1 1:${normalizedTable[1].cadence}, G2 1:${normalizedTable[2].cadence}, G3 1:${normalizedTable[3].cadence}`
	});

	return normalizedTable;
}

export async function listOpenTaskIssues(actor: StoreActor): Promise<TaskIssueRow[]> {
	if (!actor.active) return [];
	if (!hasPermission(actor, 'checks', 'inspect')) return [];

	const statusCond = inArray(schema.taskIssues.status, ['open', 'acknowledged']);
	if (actor.branchAccess === 'all') {
		return db
			.select()
			.from(schema.taskIssues)
			.where(statusCond)
			.orderBy(desc(schema.taskIssues.reportedAt))
			.limit(50);
	}

	return db
		.select()
		.from(schema.taskIssues)
		.where(and(statusCond, eq(schema.taskIssues.branchId, actor.branchAccess)))
		.orderBy(desc(schema.taskIssues.reportedAt))
		.limit(50);
}

export async function updateTaskIssueStatus(
	actor: StoreActor,
	input: {
		issueId: string;
		status: 'acknowledged' | 'resolved';
		resolutionNote?: string;
	}
): Promise<TaskIssueRow> {
	assertStoreAccess(actor, { resource: 'checks', action: 'inspect' });

	const [existing] = await db
		.select()
		.from(schema.taskIssues)
		.where(eq(schema.taskIssues.id, input.issueId))
		.limit(1);
	if (!existing) error(404, 'Reported issue not found');

	assertStoreAccess(actor, {
		resource: 'checks',
		action: 'inspect',
		branchId: existing.branchId
	});

	const now = new Date();
	const actorName = actor.displayName || actor.name;
	const note = (input.resolutionNote ?? '').trim();

	const [updated] = await db
		.update(schema.taskIssues)
		.set({
			status: input.status,
			...(input.status === 'resolved'
				? {
						resolvedByUserId: actor.id,
						resolvedByName: actorName,
						resolvedAt: now,
						resolutionNote: note
					}
				: note
					? { resolutionNote: note }
					: {})
		})
		.where(eq(schema.taskIssues.id, input.issueId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: input.status === 'resolved' ? 'task_issue_resolved' : 'task_issue_acknowledged',
		severity: 'admin',
		branch: existing.branchId,
		targetName: existing.title,
		detail: `${input.status === 'resolved' ? 'Resolved' : 'Acknowledged'} issue on "${existing.title}"${note ? ` — ${note}` : ''}`
	});

	return updated;
}

export interface TaskAuditRow {
	completionId: string;
	branchId: string;
	templateId: string;
	taskTitle: string;
	category: string;
	checkType: string;
	checkDate: string;
	shiftSlot: string;
	status: string;
	workflowStatus: string;
	numericValue: string | null;
	unitLabel: string;
	notes: string;
	correctiveAction: string;
	completedByName: string;
	completedAt: string;
	inspectedByName: string | null;
	inspectedAt: string | null;
	inspectionVerdict: string | null;
	inspectionNotes: string | null;
	issueStatus: string | null;
	issueResolvedBy: string | null;
	issueResolutionNote: string | null;
}

export async function getTaskAuditReport(
	actor: StoreActor,
	input: {
		branchId: BranchId;
		templateId?: string;
		fromDate?: string;
		toDate?: string;
		limit?: number;
	}
): Promise<TaskAuditRow[]> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId: input.branchId });

	const conditions = [eq(schema.checkCompletions.branchId, input.branchId)];
	if (input.templateId?.trim()) {
		conditions.push(eq(schema.checkCompletions.templateId, input.templateId.trim()));
	}
	if (input.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(input.fromDate)) {
		conditions.push(gte(schema.checkCompletions.checkDate, input.fromDate));
	}
	if (input.toDate && /^\d{4}-\d{2}-\d{2}$/.test(input.toDate)) {
		conditions.push(lte(schema.checkCompletions.checkDate, input.toDate));
	}

	const [templates, completions] = await Promise.all([
		listCheckTemplates(actor, input.branchId, true),
		db
			.select()
			.from(schema.checkCompletions)
			.where(and(...conditions))
			.orderBy(desc(schema.checkCompletions.checkDate), desc(schema.checkCompletions.completedAt))
			.limit(input.limit ?? 250)
	]);

	if (completions.length === 0) return [];

	const templateMap = new Map(templates.map((t) => [t.id, t]));
	const completionIds = completions.map((c) => c.id);

	const [inspections, issues] = await Promise.all([
		db
			.select()
			.from(schema.taskInspections)
			.where(inArray(schema.taskInspections.completionId, completionIds))
			.orderBy(desc(schema.taskInspections.inspectedAt)),
		db
			.select()
			.from(schema.taskIssues)
			.where(inArray(schema.taskIssues.completionId, completionIds))
			.orderBy(desc(schema.taskIssues.reportedAt))
	]);

	const latestInspectionByComp = new Map<string, TaskInspectionRow>();
	for (const insp of inspections) {
		if (!latestInspectionByComp.has(insp.completionId)) {
			latestInspectionByComp.set(insp.completionId, insp);
		}
	}

	const latestIssueByComp = new Map<string, TaskIssueRow>();
	for (const iss of issues) {
		if (iss.completionId && !latestIssueByComp.has(iss.completionId)) {
			latestIssueByComp.set(iss.completionId, iss);
		}
	}

	return completions.map((c) => {
		const tpl = templateMap.get(c.templateId);
		const insp = latestInspectionByComp.get(c.id);
		const iss = latestIssueByComp.get(c.id);
		return {
			completionId: c.id,
			branchId: c.branchId,
			templateId: c.templateId,
			taskTitle: tpl?.title ?? 'Task',
			category: tpl?.category ?? '',
			checkType: tpl?.checkType ?? 'pass_fail',
			checkDate: c.checkDate,
			shiftSlot: c.shiftSlot,
			status: c.status,
			workflowStatus: c.workflowStatus,
			numericValue: c.numericValue,
			unitLabel: tpl?.unitLabel ?? '',
			notes: c.notes,
			correctiveAction: c.correctiveAction,
			completedByName: c.completedByName,
			completedAt: c.completedAt.toISOString(),
			inspectedByName: insp?.inspectorName ?? c.verifiedByName ?? null,
			inspectedAt: insp?.inspectedAt.toISOString() ?? (c.verifiedAt ? c.verifiedAt.toISOString() : null),
			inspectionVerdict: insp?.verdict ?? null,
			inspectionNotes: insp
				? [...(insp.selectedPresets ?? []), insp.notes].filter(Boolean).join(' · ')
				: null,
			issueStatus: iss?.status ?? null,
			issueResolvedBy: iss?.resolvedByName ?? null,
			issueResolutionNote: iss?.resolutionNote ?? null
		};
	});
}

export async function markTutorialSeen(
	actor: StoreActor,
	templateId: string,
	mode: 'task' | 'inspection'
): Promise<void> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read' });
	const now = new Date();
	const existing = await getSkillRow(actor.id, templateId);

	if (existing) {
		await db
			.update(schema.staffTaskSkills)
			.set({
				...(mode === 'inspection'
					? { lastInspectionTutorialSeenAt: now }
					: { lastTutorialSeenAt: now }),
				updatedAt: now
			})
			.where(eq(schema.staffTaskSkills.id, existing.id));
	} else {
		await db
			.insert(schema.staffTaskSkills)
			.values({
				userId: actor.id,
				templateId,
				grade: 0,
				consecutiveClean: 0,
				turnsSinceInspection: 0,
				totalCompletions: 0,
				totalInspections: 0,
				lastTutorialSeenAt: mode === 'task' ? now : null,
				lastInspectionTutorialSeenAt: mode === 'inspection' ? now : null,
				updatedAt: now
			})
			.onConflictDoNothing();
	}
}
