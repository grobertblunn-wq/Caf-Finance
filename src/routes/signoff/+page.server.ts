import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, hsStore, settingsStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const submitSignoffSchema = z.object({
	staffName: z.string().trim().min(2, 'Full staff name is required').max(100),
	roleLabel: z.string().trim().min(2, 'Job title / role is required').max(100),
	handbookVersion: z.string().trim().max(40).optional().default('v3.0 (2026)'),
	agreed: z.literal(true, {
		message: 'You must tick the legal compliance agreement checkbox before signing off'
	})
});

const verifySignoffSchema = z.object({
	signoffId: z.string().uuid('Invalid sign-off record ID')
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
	const ctx = requirePermission(locals, 'signoff', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);

	const [signoffs, manualSections, branch, orgSettings] = await Promise.all([
		hsStore.listSignoffs(actor, branchId),
		hasPermission(ctx.user, 'manual', 'read')
			? hsStore.listManualSections(actor)
			: Promise.resolve([]),
		branchesStore.getBranchById(actor, branchId),
		settingsStore.getOrganisationSettings()
	]);

	const passedSections = manualSections.filter((s) => s.passed);

	return {
		branchId,
		branch,
		orgSettings,
		signoffs,
		userQuizStats: {
			passedCount: passedSections.length,
			totalCount: manualSections.length || 10,
			passedCodes: passedSections.map((s) => s.code)
		},
		permissions: {
			canSubmit: hasPermission(ctx.user, 'signoff', 'submit'),
			canVerify: hasPermission(ctx.user, 'signoff', 'verify')
		}
	};
};

export const actions: Actions = {
	submitSignOff: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'signoff', 'submit');
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const formData = await request.formData();

		const agreed = formData.get('agreed') === 'on' || formData.get('agreed') === 'true';

		const parsed = submitSignoffSchema.safeParse({
			staffName: String(formData.get('staffName') ?? ''),
			roleLabel: String(formData.get('roleLabel') ?? ''),
			handbookVersion: String(formData.get('handbookVersion') ?? 'v3.0 (2026)'),
			agreed
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'submitSignOff',
				error: parsed.error.issues[0]?.message ?? 'Invalid sign-off submission'
			});
		}

		try {
			const row = await hsStore.submitSignoff(actor, {
				branchId,
				staffName: parsed.data.staffName,
				roleLabel: parsed.data.roleLabel,
				handbookVersion: parsed.data.handbookVersion
			});

			return {
				action: 'submitSignOff',
				success: `Digital induction sign-off recorded for ${row.staffName} (${row.sectionsPassed.length}/10 quizzes verified). Awaiting manager verification.`
			};
		} catch (err) {
			return mapActionError('submitSignOff', err);
		}
	},

	verifySignOff: async ({ locals, request }) => {
		// Strictly enforced server-side: only Managers & Admins hold signoff:verify
		const ctx = requirePermission(locals, 'signoff', 'verify');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = verifySignoffSchema.safeParse({
			signoffId: String(formData.get('signoffId') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'verifySignOff',
				error: parsed.error.issues[0]?.message ?? 'Invalid sign-off ID'
			});
		}

		try {
			const updated = await hsStore.verifySignoff(actor, parsed.data.signoffId);
			return {
				action: 'verifySignOff',
				success: `Verified H&S induction sign-off for ${updated.staffName}.`
			};
		} catch (err) {
			return mapActionError('verifySignOff', err);
		}
	}
};
