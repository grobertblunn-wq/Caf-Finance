import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import {
	normalizeStaffContractProfile,
	type ContractType,
	type StaffContractProfile
} from '#lib/domain/rota-ai';
import { DAY_KEYS, type AppRole, type AuditSeverity, type BranchScope, type DayKey } from '#lib/domain/types';
import {
	CONFIGURABLE_PERMISSION_GROUPS,
	hasDefaultRolePermission,
	hasPermission,
	type PermissionSubject
} from '#lib/permissions';
import { requirePermission, requireRole, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, teamStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const createUserSchema = z.object({
	name: z.string().trim().min(2, 'Full name is required'),
	displayName: z.string().trim().optional(),
	email: z.string().trim().email('Valid email address is required'),
	password: z.string().min(8, 'Password must be at least 8 characters'),
	role: z.enum(['admin', 'manager', 'staff']),
	branchAccess: z.string().trim().min(1, 'Branch access is required'),
	jobTitle: z.string().trim().optional(),
	phone: z.string().trim().optional()
});

const updateUserSchema = z.object({
	targetUserId: z.string().min(1, 'User ID is required'),
	name: z.string().trim().min(2, 'Full name is required'),
	displayName: z.string().trim().optional(),
	role: z.enum(['admin', 'manager', 'staff']),
	branchAccess: z.string().trim().min(1, 'Branch access is required'),
	jobTitle: z.string().trim().optional(),
	phone: z.string().trim().optional()
});

const resetPasswordSchema = z.object({
	targetUserId: z.string().min(1, 'User ID is required'),
	newPassword: z.string().min(8, 'New password must be at least 8 characters')
});

function extractCustomPermissions(
	formData: FormData,
	actorSubject: PermissionSubject,
	targetRole: AppRole,
	existingCustomPermissions?: Record<string, boolean> | null
): Record<string, boolean> {
	const perms: Record<string, boolean> = { ...(existingCustomPermissions ?? {}) };
	if (formData.get('hasPermissionEditor') !== '1') {
		return perms;
	}
	for (const group of CONFIGURABLE_PERMISSION_GROUPS) {
		for (const item of group.items) {
			if (!hasPermission(actorSubject, item.resource, item.action)) {
				continue;
			}
			const compositeKey = `${item.resource}:${item.action}`;
			const fieldName = `perm_${item.resource}_${item.action}`;
			const isChecked = formData.get(fieldName) === 'on';
			const isDefault = hasDefaultRolePermission(targetRole, item.resource, item.action);
			if (isChecked && !isDefault) {
				perms[compositeKey] = true;
			} else if (!isChecked && isDefault) {
				perms[compositeKey] = false;
			} else {
				delete perms[compositeKey];
			}
		}
	}
	return perms;
}

function extractSchedulingProfile(formData: FormData): StaffContractProfile {
	const unavailableDays: DayKey[] = [];
	for (const day of DAY_KEYS) {
		if (formData.get(`unavail_${day}`) === 'on') {
			unavailableDays.push(day);
		}
	}
	const maxRaw = String(formData.get('maxWeeklyHrs') ?? '').trim();
	return normalizeStaffContractProfile({
		contractType: String(formData.get('contractType') ?? 'zero_hours') as ContractType,
		minWeeklyHrs: Number(formData.get('minWeeklyHrs') ?? 0),
		maxWeeklyHrs: maxRaw === '' ? null : Number(maxRaw),
		defaultRoleLabel: String(formData.get('defaultRoleLabel') ?? 'Server'),
		canOpen: formData.get('canOpen') === 'on',
		canClose: formData.get('canClose') === 'on',
		unavailableDays,
		schedulingNotes: String(formData.get('schedulingNotes') ?? '')
	});
}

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
	const ctx = requirePermission(locals, 'team', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);
	const canViewAudit = hasPermission(ctx.user, 'auditLog', 'read');

	const severityParam = url.searchParams.get('severity') ?? '';
	const branchParam = url.searchParams.get('branch') ?? '';
	const searchParam = url.searchParams.get('q') ?? '';
	const tabParam = url.searchParams.get('tab') ?? 'members';

	const branches = await branchesStore.listBranches(actor);
	const validSeverities = new Set<AuditSeverity>(['info', 'warning', 'security', 'admin']);
	const validBranches = new Set<BranchScope>(['all', ...branches.map((b) => b.id)]);

	const [users, auditLogs] = await Promise.all([
		teamStore.listUsers(actor),
		canViewAudit
			? teamStore.listAuditLogs(actor, {
					severity: validSeverities.has(severityParam as AuditSeverity)
						? (severityParam as AuditSeverity)
						: undefined,
					branch: validBranches.has(branchParam as BranchScope)
						? (branchParam as BranchScope)
						: undefined,
					search: searchParam.trim() || undefined,
					limit: 250
				})
			: Promise.resolve([])
	]);

	const activeAdminCount = users.filter((u) => u.role === 'admin' && u.active).length;

	const initialTab: 'members' | 'audit' | 'matrix' =
		tabParam === 'audit' && canViewAudit ? 'audit' : tabParam === 'matrix' ? 'matrix' : 'members';

	return {
		users,
		branches: branches.map((b) => ({ id: b.id, name: b.name, location: b.location })),
		activeAdminCount,
		canViewAudit,
		auditLogs,
		auditFilters: {
			severity: severityParam,
			branch: branchParam,
			q: searchParam
		},
		initialTab
	};
};

export const actions: Actions = {
	createUser: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'createStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const roleRaw = String(formData.get('role') ?? 'staff') as AppRole;
		const branchRaw = String(formData.get('branchAccess') ?? ctx.activeBranch) as BranchScope;

		const parsed = createUserSchema.safeParse({
			name: String(formData.get('name') ?? ''),
			displayName: String(formData.get('displayName') ?? ''),
			email: String(formData.get('email') ?? ''),
			password: String(formData.get('password') ?? ''),
			role: roleRaw,
			branchAccess: branchRaw,
			jobTitle: String(formData.get('jobTitle') ?? ''),
			phone: String(formData.get('phone') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'createUser',
				error: parsed.error.issues[0]?.message ?? 'Invalid team member details'
			});
		}

		try {
			const customPermissions = extractCustomPermissions(
				formData,
				ctx.user,
				parsed.data.role
			);

			const schedulingProfile = extractSchedulingProfile(formData);

			const created = await teamStore.createUser(actor, {
				...parsed.data,
				customPermissions,
				schedulingProfile
			});

			return {
				action: 'createUser',
				success: `Created ${created.role} account for ${created.name}.`
			};
		} catch (err) {
			return mapActionError('createUser', err);
		}
	},

	updateUser: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = updateUserSchema.safeParse({
			targetUserId: String(formData.get('targetUserId') ?? ''),
			name: String(formData.get('name') ?? ''),
			displayName: String(formData.get('displayName') ?? ''),
			role: String(formData.get('role') ?? 'staff') as AppRole,
			branchAccess: String(formData.get('branchAccess') ?? ctx.activeBranch) as BranchScope,
			jobTitle: String(formData.get('jobTitle') ?? ''),
			phone: String(formData.get('phone') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'updateUser',
				error: parsed.error.issues[0]?.message ?? 'Invalid user update details'
			});
		}

		try {
			const existingTarget = await teamStore.getUserById(actor, parsed.data.targetUserId);
			const customPermissions = extractCustomPermissions(
				formData,
				ctx.user,
				parsed.data.role,
				existingTarget?.customPermissions
			);

			const schedulingProfile = extractSchedulingProfile(formData);

			const updated = await teamStore.updateUser(actor, parsed.data.targetUserId, {
				name: parsed.data.name,
				displayName: parsed.data.displayName,
				role: parsed.data.role,
				branchAccess: parsed.data.branchAccess,
				jobTitle: parsed.data.jobTitle,
				phone: parsed.data.phone,
				customPermissions,
				schedulingProfile
			});

			return {
				action: 'updateUser',
				success: `Updated ${updated.name} (${updated.role} · ${updated.branchAccess}).`
			};
		} catch (err) {
			return mapActionError('updateUser', err);
		}
	},

	toggleActive: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const targetUserId = String(formData.get('targetUserId') ?? '');
		const nextActive = String(formData.get('active') ?? '') === 'true';

		if (!targetUserId) {
			return fail(400, { action: 'toggleActive', error: 'User ID is required' });
		}

		try {
			const updated = await teamStore.setUserActive(actor, targetUserId, nextActive);
			return {
				action: 'toggleActive',
				success: `${updated.name} has been ${nextActive ? 'activated' : 'deactivated (sessions revoked)'}.`
			};
		} catch (err) {
			return mapActionError('toggleActive', err);
		}
	},

	resetPassword: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'resetPassword');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const parsed = resetPasswordSchema.safeParse({
			targetUserId: String(formData.get('targetUserId') ?? ''),
			newPassword: String(formData.get('newPassword') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'resetPassword',
				error: parsed.error.issues[0]?.message ?? 'Password must be at least 8 characters'
			});
		}

		try {
			await teamStore.resetUserPassword(actor, parsed.data.targetUserId, parsed.data.newPassword);
			return {
				action: 'resetPassword',
				success: 'Password updated and active sessions revoked for security.'
			};
		} catch (err) {
			return mapActionError('resetPassword', err);
		}
	},

	deleteUser: async ({ locals, request }) => {
		const ctx = requireRole(locals, ['admin']);
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const targetUserId = String(formData.get('targetUserId') ?? '');

		if (!targetUserId) {
			return fail(400, { action: 'deleteUser', error: 'User ID is required' });
		}
		if (targetUserId === ctx.user.id) {
			return fail(400, { action: 'deleteUser', error: 'You cannot delete your own account' });
		}

		try {
			await teamStore.deleteUser(actor, targetUserId);
			return {
				action: 'deleteUser',
				success: 'User account permanently deleted.'
			};
		} catch (err) {
			return mapActionError('deleteUser', err);
		}
	}
};
