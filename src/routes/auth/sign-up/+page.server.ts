import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { auth } from '#lib/server/auth';
import { branchesStore, writeAuditLog } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const signUpSchema = z
	.object({
		name: z.string().trim().min(2, 'Please enter your full name'),
		email: z.string().trim().email('Please enter a valid email address'),
		password: z.string().min(8, 'Password must be at least 8 characters'),
		confirmPassword: z.string(),
		branchAccess: z.string().trim().min(1, 'Please select a branch')
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: 'Passwords do not match',
		path: ['confirmPassword']
	});

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user && locals.session) {
		redirect(303, '/');
	}
	const branches = await branchesStore.listPublicBranches();
	return { branches };
};

export const actions: Actions = {
	default: async ({ request, cookies }) => {
		const formData = await request.formData();
		const name = String(formData.get('name') ?? '').trim();
		const email = String(formData.get('email') ?? '')
			.trim()
			.toLowerCase();
		const password = String(formData.get('password') ?? '');
		const confirmPassword = String(formData.get('confirmPassword') ?? '');
		const rawBranch = String(formData.get('branchAccess') ?? '')
			.trim()
			.toLowerCase();
		const branchAccess = rawBranch;

		const parsed = signUpSchema.safeParse({
			name,
			email,
			password,
			confirmPassword,
			branchAccess
		});

		if (!parsed.success) {
			return fail(400, {
				name,
				email,
				branchAccess,
				error: parsed.error.issues[0]?.message ?? 'Please check your registration details'
			});
		}

		if (!(await branchesStore.branchExists(parsed.data.branchAccess))) {
			return fail(400, {
				name,
				email,
				branchAccess,
				error: 'Selected branch is invalid or no longer exists'
			});
		}

		const displayName = parsed.data.name.split(/\s+/)[0] || parsed.data.name;

		let createdUserId = '';
		try {
			const res = await auth.api.signUpEmail({
				body: {
					name: parsed.data.name,
					email: parsed.data.email,
					password: parsed.data.password,
					displayName,
					branchAccess: parsed.data.branchAccess,
					jobTitle: 'Server / Barista',
					phone: '',
					active: true
				},
				headers: request.headers
			});

			if (res?.user?.id) {
				createdUserId = res.user.id;
			}
		} catch (err) {
			const message = err instanceof Error ? err.message : 'Unable to create account';
			const duplicate =
				message.toLowerCase().includes('exist') || message.toLowerCase().includes('unique');
			return fail(duplicate ? 409 : 400, {
				name,
				email,
				branchAccess,
				error: duplicate
					? 'An account with this email address already exists. Try signing in instead.'
					: message
			});
		}

		cookies.set('stb_branch', branchAccess, {
			path: '/',
			httpOnly: false,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 90
		});

		if (createdUserId) {
			await writeAuditLog({
				actor: {
					id: createdUserId,
					name: parsed.data.name,
					displayName,
					email: parsed.data.email,
					role: 'staff',
					branchAccess,
					active: true,
					customPermissions: {}
				},
				eventType: 'self_sign_up',
				severity: 'info',
				branch: branchAccess,
				targetName: parsed.data.name,
				detail: `New staff account registered for ${branchAccess} branch (${parsed.data.email})`
			}).catch(() => {
				// Best effort audit log
			});
		}

		redirect(303, '/');
	}
};
