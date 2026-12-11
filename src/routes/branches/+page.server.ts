import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import { slugifyBranchName } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const createBranchSchema = z.object({
	name: z.string().trim().min(2, 'Branch name must be at least 2 characters'),
	id: z.string().trim().optional(),
	companyName: z.string().trim().min(2, 'Company / legal entity name is required'),
	location: z.string().trim().min(2, 'Location is required'),
	premises: z.string().trim().optional(),
	firstAider: z.string().trim().optional(),
	fireAssembly: z.string().trim().optional(),
	shutoffs: z.string().trim().optional(),
	localEho: z.string().trim().optional(),
	nearestAe: z.string().trim().optional(),
	gasEmergency: z.string().trim().optional()
});

const updateBranchSchema = z.object({
	branchId: z.string().trim().min(1, 'Branch ID is required'),
	name: z.string().trim().min(2, 'Branch name must be at least 2 characters'),
	companyName: z.string().trim().min(2, 'Company / legal entity name is required'),
	location: z.string().trim().min(2, 'Location is required'),
	premises: z.string().trim().optional(),
	firstAider: z.string().trim().optional(),
	fireAssembly: z.string().trim().optional(),
	shutoffs: z.string().trim().optional(),
	localEho: z.string().trim().optional(),
	nearestAe: z.string().trim().optional(),
	gasEmergency: z.string().trim().optional()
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
	const ctx = requirePermission(locals, 'branches', 'manage', url.pathname);
	const actor = toStoreActor(ctx.user);

	const branches = await branchesStore.listBranchesWithStats(actor);

	return {
		branches
	};
};

export const actions: Actions = {
	createBranch: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'branches', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const name = String(formData.get('name') ?? '');
		const rawId = String(formData.get('id') ?? '').trim();

		const parsed = createBranchSchema.safeParse({
			name,
			id: rawId || slugifyBranchName(name),
			companyName: String(formData.get('companyName') ?? ''),
			location: String(formData.get('location') ?? ''),
			premises: String(formData.get('premises') ?? ''),
			firstAider: String(formData.get('firstAider') ?? ''),
			fireAssembly: String(formData.get('fireAssembly') ?? ''),
			shutoffs: String(formData.get('shutoffs') ?? ''),
			localEho: String(formData.get('localEho') ?? ''),
			nearestAe: String(formData.get('nearestAe') ?? ''),
			gasEmergency: String(formData.get('gasEmergency') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'createBranch',
				error: parsed.error.issues[0]?.message ?? 'Invalid branch details'
			});
		}

		try {
			const created = await branchesStore.createBranch(actor, parsed.data);
			return {
				action: 'createBranch',
				success: `Created branch "${created.name}" (${created.id}).`
			};
		} catch (err) {
			return mapActionError('createBranch', err);
		}
	},

	updateBranch: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'branches', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = updateBranchSchema.safeParse({
			branchId: String(formData.get('branchId') ?? ''),
			name: String(formData.get('name') ?? ''),
			companyName: String(formData.get('companyName') ?? ''),
			location: String(formData.get('location') ?? ''),
			premises: String(formData.get('premises') ?? ''),
			firstAider: String(formData.get('firstAider') ?? ''),
			fireAssembly: String(formData.get('fireAssembly') ?? ''),
			shutoffs: String(formData.get('shutoffs') ?? ''),
			localEho: String(formData.get('localEho') ?? ''),
			nearestAe: String(formData.get('nearestAe') ?? ''),
			gasEmergency: String(formData.get('gasEmergency') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'updateBranch',
				error: parsed.error.issues[0]?.message ?? 'Invalid branch update details'
			});
		}

		try {
			const { branchId, ...input } = parsed.data;
			const updated = await branchesStore.updateBranch(actor, branchId, input);
			return {
				action: 'updateBranch',
				success: `Updated branch "${updated.name}" (${updated.id}).`
			};
		} catch (err) {
			return mapActionError('updateBranch', err);
		}
	},

	deleteBranch: async ({ locals, request, cookies }) => {
		const ctx = requirePermission(locals, 'branches', 'manage');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const branchId = String(formData.get('branchId') ?? '').trim();
		const force = formData.get('force') === 'on' || formData.get('force') === 'true';

		if (!branchId) {
			return fail(400, { action: 'deleteBranch', error: 'Branch ID is required' });
		}

		try {
			const result = await branchesStore.deleteBranch(actor, branchId, { force });

			if (cookies.get('stb_branch') === branchId) {
				const remainingIds = await branchesStore.listBranchIds();
				if (remainingIds[0]) {
					cookies.set('stb_branch', remainingIds[0], {
						path: '/',
						httpOnly: false,
						sameSite: 'lax',
						maxAge: 60 * 60 * 24 * 90
					});
				} else {
					cookies.delete('stb_branch', { path: '/' });
				}
			}

			return {
				action: 'deleteBranch',
				success: `Deleted branch "${result.deletedName}" (${result.deletedId}).`
			};
		} catch (err) {
			return mapActionError('deleteBranch', err);
		}
	}
};
