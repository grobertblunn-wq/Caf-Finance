import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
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
	checkType: z.enum(['pass_fail', 'numeric', 'checklist']),
	scope: z.enum(['all', 'branch']),
	unitLabel: z.string().trim().optional(),
	targetMin: z.string().trim().optional(),
	targetMax: z.string().trim().optional(),
	checklistRaw: z.string().optional(),
	requiresCorrectiveAction: z.boolean()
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
	const ctx = requirePermission(locals, 'checks', 'read', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);
	const dateParam = url.searchParams.get('date') ?? '';
	const checkDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : getTodayISO();

	const [dashboard, branch, fridgeSummary] = await Promise.all([
		checksStore.getChecksDashboard(actor, branchId, checkDate),
		branchesStore.getBranchById(actor, branchId),
		hasPermission(ctx.user, 'fridge', 'read')
			? fridgeStore.getTodayFridgeSummary(actor, branchId)
			: Promise.resolve(null)
	]);

	return {
		branchId,
		branch: branch ? { id: branch.id, name: branch.name, location: branch.location } : null,
		checkDate,
		templates: dashboard.templates,
		completionsForDate: dashboard.completionsForDate,
		recentCompletions: dashboard.recentCompletions,
		summary: dashboard.summary,
		fridgeSummary,
		permissions: {
			canLog: hasPermission(ctx.user, 'checks', 'log'),
			canVerify: hasPermission(ctx.user, 'checks', 'verify'),
			canManageTemplates: hasPermission(ctx.user, 'checks', 'manageTemplates'),
			canFridge: hasPermission(ctx.user, 'fridge', 'read')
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

		const checklistJsonRaw = String(fd.get('checklistResultsJson') ?? '{}');
		let checklistResults: Record<string, boolean> = {};
		try {
			const parsed = JSON.parse(checklistJsonRaw) as unknown;
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
				for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
					checklistResults[k] = v === true;
				}
			}
		} catch {
			checklistResults = {};
		}

		try {
			await checksStore.logCheckCompletion(actor, {
				templateId,
				branchId,
				checkDate,
				shiftSlot,
				status,
				numericValue,
				checklistResults,
				notes: String(fd.get('notes') ?? ''),
				correctiveAction: String(fd.get('correctiveAction') ?? '')
			});
			return {
				action: 'logCheck',
				success: `Logged compliance check for ${checkDate}.`
			};
		} catch (err) {
			return mapActionError('logCheck', err);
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
			unitLabel: String(fd.get('unitLabel') ?? ''),
			targetMin: String(fd.get('targetMin') ?? ''),
			targetMax: String(fd.get('targetMax') ?? ''),
			checklistRaw: String(fd.get('checklistRaw') ?? ''),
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
		const checklistItems = (parsed.data.checklistRaw ?? '')
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);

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
				checklistItems,
				requiresCorrectiveAction: parsed.data.requiresCorrectiveAction
			});
			return {
				action: 'createTemplate',
				success: `Created recurring check "${created.title}".`
			};
		} catch (err) {
			return mapActionError('createTemplate', err);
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
	}
};
