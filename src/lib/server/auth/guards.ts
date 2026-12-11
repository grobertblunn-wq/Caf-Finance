import { error, redirect } from '@sveltejs/kit';
import type { AppRole, BranchId, BranchScope } from '#lib/domain/types';
import {
	canAccessBranch,
	canManageTargetUser,
	hasPermission,
	type PermissionAction,
	type PermissionResource
} from '#lib/permissions';

export interface AppUser {
	id: string;
	name: string;
	displayName: string;
	email: string;
	emailVerified: boolean;
	image: string | null;
	role: AppRole;
	branchAccess: BranchScope;
	jobTitle: string;
	phone: string;
	active: boolean;
	banned: boolean;
	customPermissions: Record<string, boolean>;
}

export interface AppSession {
	id: string;
	token: string;
	userId: string;
	expiresAt: Date;
	impersonatedBy: string | null;
}

export interface AuthContext {
	user: AppUser;
	session: AppSession;
	activeBranch: BranchId;
}

export interface StoreActor {
	id: string;
	name: string;
	displayName?: string;
	email: string;
	role: AppRole;
	branchAccess: BranchScope;
	active: boolean;
	customPermissions: Record<string, boolean>;
}

export class AuthorizationError extends Error {
	readonly status: 401 | 403;

	constructor(message: string, status: 401 | 403 = 403) {
		super(message);
		this.name = 'AuthorizationError';
		this.status = status;
	}
}

export function toStoreActor(user: AppUser): StoreActor {
	return {
		id: user.id,
		name: user.name,
		displayName: user.displayName,
		email: user.email,
		role: user.role,
		branchAccess: user.branchAccess,
		active: user.active,
		customPermissions: user.customPermissions
	};
}

export function requireAuth(locals: App.Locals, nextPath?: string): AuthContext {
	if (!locals.user || !locals.session) {
		const target = nextPath
			? `/auth/sign-in?next=${encodeURIComponent(nextPath)}`
			: '/auth/sign-in';
		redirect(303, target);
	}
	if (!locals.user.active || locals.user.banned) {
		redirect(303, '/auth/sign-in?reason=inactive');
	}
	return {
		user: locals.user,
		session: locals.session,
		activeBranch: locals.activeBranch
	};
}

export function requireApiAuth(locals: App.Locals): AuthContext {
	if (!locals.user || !locals.session) {
		error(401, 'Authentication required');
	}
	if (!locals.user.active || locals.user.banned) {
		error(403, 'Account is deactivated');
	}
	return {
		user: locals.user,
		session: locals.session,
		activeBranch: locals.activeBranch
	};
}

export function requireRole(
	locals: App.Locals,
	allowedRoles: readonly AppRole[],
	nextPath?: string
): AuthContext {
	const ctx = requireAuth(locals, nextPath);
	if (!allowedRoles.includes(ctx.user.role)) {
		error(403, 'You do not have permission to access this resource');
	}
	return ctx;
}

export function requirePermission<R extends PermissionResource>(
	locals: App.Locals,
	resource: R,
	action: PermissionAction<R>,
	nextPath?: string
): AuthContext {
	const ctx = requireAuth(locals, nextPath);
	if (!hasPermission(ctx.user, resource, action)) {
		error(403, `Missing required permission: ${String(resource)}:${String(action)}`);
	}
	return ctx;
}

export function requireBranchAccess(
	locals: App.Locals,
	targetBranch: BranchId,
	nextPath?: string
): AuthContext {
	const ctx = requireAuth(locals, nextPath);
	if (!canAccessBranch(ctx.user, targetBranch)) {
		error(403, `Branch access denied for ${targetBranch}`);
	}
	return ctx;
}

export function requireActiveBranch(ctx: AuthContext): BranchId {
	if (ctx.activeBranch) {
		return ctx.activeBranch;
	}
	if (hasPermission(ctx.user, 'branches', 'manage')) {
		redirect(303, '/branches?setup=1');
	}
	error(400, 'No branches are configured yet. Please ask an administrator to add a branch.');
}

export interface StoreAccessRequirement<R extends PermissionResource = PermissionResource> {
	roles?: readonly AppRole[];
	resource?: R;
	action?: PermissionAction<R>;
	branchId?: BranchId;
	throwHttpError?: boolean;
}

function failAccess(status: 401 | 403, msg: string, throwHttpError?: boolean): never {
	if (throwHttpError === false) {
		throw new AuthorizationError(msg, status);
	}
	error(status, msg);
}

export function assertStoreAccess<R extends PermissionResource = PermissionResource>(
	actor: StoreActor | null | undefined,
	req: StoreAccessRequirement<R> = {}
): asserts actor is StoreActor {
	if (!actor) {
		failAccess(401, 'Authentication required', req.throwHttpError);
	}
	if (!actor.active) {
		failAccess(403, 'Account is deactivated', req.throwHttpError);
	}
	if (req.roles && !req.roles.includes(actor.role)) {
		failAccess(403, 'Insufficient role privileges', req.throwHttpError);
	}
	if (req.resource && req.action && !hasPermission(actor, req.resource, req.action)) {
		failAccess(
			403,
			`Forbidden: missing ${String(req.resource)}:${String(req.action)}`,
			req.throwHttpError
		);
	}
	if (req.branchId && !canAccessBranch(actor, req.branchId)) {
		failAccess(403, `Forbidden: no access to branch ${req.branchId}`, req.throwHttpError);
	}
}

export function assertCanManageTargetUser(
	actor: StoreActor,
	target: { id: string; role: AppRole; branchAccess: BranchScope }
): void {
	if (!canManageTargetUser(actor, target)) {
		error(403, 'Forbidden: cannot manage this user account');
	}
}
