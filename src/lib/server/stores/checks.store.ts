import { error } from '@sveltejs/kit';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import { parseNumeric, toNumericString } from '#lib/domain/calculations';
import type { BranchId } from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type CheckCompletionRow,
	type CheckTemplateRow
} from '#lib/server/db';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';

export type CheckFrequency = 'per_shift' | 'daily' | 'weekly' | 'monthly';
export type CheckType = 'pass_fail' | 'numeric' | 'checklist';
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
}

export interface LogCheckCompletionInput {
	templateId: string;
	branchId: BranchId;
	checkDate: string;
	shiftSlot?: 'AM' | 'PM' | 'ANY';
	status: CheckStatus;
	numericValue?: number | null;
	checklistResults?: Record<string, boolean>;
	notes?: string;
	correctiveAction?: string;
}

export interface ChecksDashboardData {
	branchId: BranchId;
	checkDate: string;
	templates: CheckTemplateRow[];
	completionsForDate: CheckCompletionRow[];
	recentCompletions: CheckCompletionRow[];
	summary: {
		totalActiveTemplates: number;
		completedTodayCount: number;
		attentionCount: number;
		pendingVerificationCount: number;
	};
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

export async function getChecksDashboard(
	actor: StoreActor,
	branchId: BranchId,
	checkDate: string
): Promise<ChecksDashboardData> {
	assertStoreAccess(actor, { resource: 'checks', action: 'read', branchId });

	const [templates, completionsForDate, recentCompletions] = await Promise.all([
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
			.limit(60)
	]);

	const activeTemplates = templates.filter((t) => t.active);
	const completedTemplateIds = new Set(completionsForDate.map((c) => c.templateId));
	const attentionCount = completionsForDate.filter((c) => c.status !== 'pass').length;
	const pendingVerificationCount = recentCompletions.filter((c) => !c.verifiedAt).length;

	return {
		branchId,
		checkDate,
		templates,
		completionsForDate,
		recentCompletions,
		summary: {
			totalActiveTemplates: activeTemplates.length,
			completedTodayCount: activeTemplates.filter((t) => completedTemplateIds.has(t.id)).length,
			attentionCount,
			pendingVerificationCount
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
		detail: `Created ${created.frequency} check template "${created.title}" (${created.checkType})`
	});

	return created;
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

	const completedByName = actor.displayName || actor.name;
	const [created] = await db
		.insert(schema.checkCompletions)
		.values({
			templateId: template.id,
			branchId: input.branchId,
			checkDate: input.checkDate,
			shiftSlot: input.shiftSlot ?? 'ANY',
			status: resolvedStatus,
			numericValue: numericValueStr,
			checklistResults: input.checklistResults ?? {},
			notes: (input.notes ?? '').trim(),
			correctiveAction,
			completedByUserId: actor.id,
			completedByName
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'check_completed',
		severity: resolvedStatus === 'fail' ? 'warning' : 'info',
		branch: input.branchId,
		targetName: template.title,
		detail: `Completed "${template.title}" on ${input.checkDate} (${resolvedStatus.toUpperCase()})${numericValueStr ? ` — ${numericValueStr}${template.unitLabel}` : ''}`
	});

	return created;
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
