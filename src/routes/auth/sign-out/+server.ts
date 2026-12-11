import { json, redirect } from '@sveltejs/kit';
import { auth } from '#lib/server/auth';
import { toStoreActor } from '#lib/server/auth/guards';
import { writeAuditLog } from '#lib/server/stores';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals, cookies }) => {
	if (locals.user) {
		await writeAuditLog({
			actor: toStoreActor(locals.user),
			eventType: 'sign_out',
			severity: 'info',
			branch: locals.activeBranch,
			targetName: locals.user.name,
			detail: `Signed out from ${locals.activeBranch} workspace`
		}).catch(() => {
			// Best effort audit write
		});
	}

	try {
		await auth.api.signOut({ headers: request.headers });
	} catch {
		// Ignore if session already expired
	}

	cookies.delete('stb_branch', { path: '/' });

	const accept = request.headers.get('accept') ?? '';
	if (accept.includes('application/json')) {
		return json({ ok: true });
	}

	redirect(303, '/auth/sign-in');
};
