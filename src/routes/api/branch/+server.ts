import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { canAccessBranch } from '#lib/permissions';
import { requireApiAuth, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

const branchPayloadSchema = z.object({
	branch: z.string().trim().min(1)
});

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	const ctx = requireApiAuth(locals);

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		error(400, 'Invalid request body');
	}

	const parsed = branchPayloadSchema.safeParse(rawBody);
	if (!parsed.success) {
		error(400, 'Branch code is required');
	}

	const targetBranch = parsed.data.branch.toLowerCase();
	if (!(await branchesStore.branchExists(targetBranch))) {
		error(400, `Unknown branch "${targetBranch}"`);
	}
	if (!canAccessBranch(ctx.user, targetBranch)) {
		error(403, `Forbidden: your account does not have access to ${targetBranch}`);
	}

	await branchesStore.recordBranchSwitch(toStoreActor(ctx.user), targetBranch);

	cookies.set('stb_branch', targetBranch, {
		path: '/',
		httpOnly: false,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 90
	});

	return json({ activeBranch: targetBranch });
};
