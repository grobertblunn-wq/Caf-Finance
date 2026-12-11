import { fail, redirect } from '@sveltejs/kit';
import { APIError } from 'better-auth/api';
import { z } from 'zod';
import { normalizeAppRole, normalizeBranchScope, resolveActiveBranch } from '#lib/permissions';
import { auth } from '#lib/server/auth';
import { resolveSessionFromHeaders } from '#lib/server/auth/session';
import { branchesStore, writeAuditLog } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const signInSchema = z.object({
	email: z.string().trim().email('Please enter a valid email address'),
	password: z.string().min(1, 'Please enter your password'),
	next: z.string().optional()
});

function sanitizeNextPath(next: string | null | undefined): string {
	if (!next) return '/';
	const trimmed = next.trim();
	if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/auth/')) {
		return '/';
	}
	return trimmed;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const next = sanitizeNextPath(url.searchParams.get('next'));
	if (locals.user && locals.session) {
		redirect(303, next);
	}
	const branches = await branchesStore.listPublicBranches();
	return {
		next,
		reason: url.searchParams.get('reason') ?? '',
		branches
	};
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const formData = await request.formData();
		const email = String(formData.get('email') ?? '')
			.trim()
			.toLowerCase();
		const password = String(formData.get('password') ?? '');
		const next = sanitizeNextPath(String(formData.get('next') ?? ''));

		const parsed = signInSchema.safeParse({ email, password, next });
		if (!parsed.success) {
			return fail(400, {
				email,
				error: parsed.error.issues[0]?.message ?? 'Please check your credentials'
			});
		}

		interface SignedInUserPayload {
			id: string;
			name: string;
			email: string;
			active?: boolean | null;
			banned?: boolean | null;
			role?: string | null;
			branchAccess?: string | null;
		}

		let signedInUser: SignedInUserPayload;

		try {
			const res = await auth.api.signInEmail({
				body: {
					email: parsed.data.email,
					password: parsed.data.password
				},
				headers: request.headers
			});

			if (!res?.user) {
				return fail(401, {
					email,
					error: 'Invalid email address or password'
				});
			}

			signedInUser = res.user as unknown as SignedInUserPayload;
		} catch (err) {
			if (err instanceof APIError) {
				const code = typeof err.body?.code === 'string' ? err.body.code : '';
				if (code === 'BANNED_USER' || err.statusCode === 403) {
					return fail(403, {
						email,
						error:
							'Your account has been deactivated. Please speak with your café manager or owner.'
					});
				}
				if (err.statusCode >= 400 && err.statusCode < 500) {
					return fail(401, {
						email,
						error: 'Invalid email address or password.'
					});
				}
			}

			console.error('[auth/sign-in] Unexpected error during sign-in:', err);
			return fail(500, {
				email,
				error: 'Unable to sign in right now. Please try again later.'
			});
		}

		if (signedInUser && (signedInUser.active === false || signedInUser.banned === true)) {
			try {
				await auth.api.signOut({ headers: request.headers });
			} catch {
				// Best effort cleanup
			}
			return fail(403, {
				email,
				error: 'Your account has been deactivated. Please speak with your café manager or owner.'
			});
		}

		// Set default branch cookie from user's branch scope
		if (signedInUser) {
			const scope = normalizeBranchScope(signedInUser.branchAccess);
			const branchIds = await branchesStore.listBranchIds();
			const defaultBranch = resolveActiveBranch({ branchAccess: scope }, undefined, branchIds);
			if (defaultBranch) {
				cookies.set('stb_branch', defaultBranch, {
					path: '/',
					httpOnly: false,
					sameSite: 'lax',
					maxAge: 60 * 60 * 24 * 90
				});
			}

			const resolved = await resolveSessionFromHeaders(request.headers).catch(() => null);
			const actor = resolved?.user ?? {
				id: signedInUser.id,
				name: signedInUser.name,
				email: signedInUser.email,
				role: normalizeAppRole(signedInUser.role),
				branchAccess: scope,
				active: true,
				customPermissions: {}
			};

			await writeAuditLog({
				actor,
				eventType: 'sign_in',
				severity: 'info',
				branch: actor.branchAccess,
				targetName: actor.name,
				detail: `Signed in via email & password (${actor.email})`
			}).catch(() => {
				// Do not block sign-in on audit log failure
			});
		}

		redirect(303, next);
	}
};
