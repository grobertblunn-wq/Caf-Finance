import { error, fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import { hasPermission } from '#lib/permissions';
import { requireActiveBranch, requireAuth, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, hsStore, settingsStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const declarationSchema = z.object({
	staffName: z.string().trim().min(2, 'Full staff name is required').max(100),
	roleLabel: z.string().trim().min(2, 'Job title / role is required').max(100),
	agreed: z.literal(true, {
		message: 'You must tick the compliance declaration checkbox before submitting'
	})
});

const verifySchema = z.object({
	signoffId: z.string().uuid('Invalid certification record ID')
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
	const ctx = requireAuth(locals, url.pathname + url.search);
	const canManual = hasPermission(ctx.user, 'manual', 'read');
	const canSignoff = hasPermission(ctx.user, 'signoff', 'read');
	if (!canManual && !canSignoff) {
		error(403, 'Missing permission to access Training & Compliance');
	}

	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);

	const [sections, rawSignoffs, branch, orgSettings] = await Promise.all([
		canManual ? hsStore.listManualSections(actor) : Promise.resolve([]),
		canSignoff ? hsStore.listSignoffs(actor, branchId) : Promise.resolve([]),
		branchesStore.getBranchById(actor, branchId),
		settingsStore.getOrganisationSettings()
	]);

	const nowMs = Date.now();
	const validityMs = Math.max(30, orgSettings.certificationValidityDays) * 86_400_000;
	const soonThresholdMs = 30 * 86_400_000;

	const certifications = rawSignoffs.map((row) => {
		const effectiveExpiresAt = row.expiresAt ?? new Date(row.declaredAt.getTime() + validityMs);
		const msRemaining = effectiveExpiresAt.getTime() - nowMs;
		const certStatus: 'pending' | 'expired' | 'expiring_soon' | 'valid' = !row.verifiedAt
			? 'pending'
			: msRemaining <= 0
				? 'expired'
				: msRemaining <= soonThresholdMs
					? 'expiring_soon'
					: 'valid';

		return {
			...row,
			effectiveExpiresAt,
			certStatus
		};
	});

	const passedSections = sections.filter((s) => s.passed);
	const tabParam = url.searchParams.get('tab');
	const initialTab: 'modules' | 'certifications' | 'reference' =
		tabParam === 'certifications' && canSignoff
			? 'certifications'
			: tabParam === 'reference'
				? 'reference'
				: canManual
					? 'modules'
					: 'certifications';

	return {
		branchId,
		branch,
		orgSettings,
		sections,
		certifications,
		userQuizStats: {
			passedCount: passedSections.length,
			totalCount: sections.length
		},
		permissions: {
			canManual,
			canSignoff,
			canSubmit: hasPermission(ctx.user, 'signoff', 'submit'),
			canVerify: hasPermission(ctx.user, 'signoff', 'verify')
		},
		initialTab
	};
};

export const actions: Actions = {
	submitDeclaration: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'signoff', 'submit');
		const actor = toStoreActor(ctx.user);
		const branchId = requireActiveBranch(ctx);
		const fd = await request.formData();

		const agreed = fd.get('agreed') === 'on' || fd.get('agreed') === 'true';
		const parsed = declarationSchema.safeParse({
			staffName: String(fd.get('staffName') ?? ''),
			roleLabel: String(fd.get('roleLabel') ?? ''),
			agreed
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'submitDeclaration',
				error: parsed.error.issues[0]?.message ?? 'Invalid certification declaration'
			});
		}

		try {
			const row = await hsStore.submitSignoff(actor, {
				branchId,
				staffName: parsed.data.staffName,
				roleLabel: parsed.data.roleLabel
			});
			return {
				action: 'submitDeclaration',
				success: `Recorded compliance certification for ${row.staffName}. Awaiting manager verification.`
			};
		} catch (err) {
			return mapActionError('submitDeclaration', err);
		}
	},

	verifyDeclaration: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'signoff', 'verify');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const parsed = verifySchema.safeParse({
			signoffId: String(fd.get('signoffId') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'verifyDeclaration',
				error: parsed.error.issues[0]?.message ?? 'Invalid record ID'
			});
		}

		try {
			const updated = await hsStore.verifySignoff(actor, parsed.data.signoffId);
			return {
				action: 'verifyDeclaration',
				success: `Verified compliance certification for ${updated.staffName}.`
			};
		} catch (err) {
			return mapActionError('verifyDeclaration', err);
		}
	}
};
