import { randomUUID } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { hashPassword } from 'better-auth/crypto';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import {
	normalizeStaffContractProfile,
	type StaffContractProfile
} from '#lib/domain/rota-ai';
import type { AuditSeverity, BranchScope } from '#lib/domain/types';
import { assertCanManageTargetUser, assertStoreAccess } from '#lib/server/auth/guards';
import { db, schema, type AuditLogRow, type UserRow } from '#lib/server/db';
import { writeAuditLog } from './audit';
import { branchExists } from './branches.store';
import type { CreateTeamUserInput, StoreActor, UpdateTeamUserInput } from './types';

export interface SafeUserDto {
	id: string;
	name: string;
	displayName: string;
	email: string;
	role: UserRow['role'];
	branchAccess: UserRow['branchAccess'];
	jobTitle: string;
	phone: string;
	active: boolean;
	banned: boolean;
	customPermissions: Record<string, boolean>;
	schedulingProfile: StaffContractProfile;
	createdAt: Date;
	updatedAt: Date;
}

function toSafeUserDto(row: UserRow): SafeUserDto {
	return {
		id: row.id,
		name: row.name,
		displayName: row.displayName || row.name,
		email: row.email,
		role: row.role,
		branchAccess: row.branchAccess,
		jobTitle: row.jobTitle,
		phone: row.phone,
		active: row.active,
		banned: row.banned,
		customPermissions: row.customPermissions ?? {},
		schedulingProfile: normalizeStaffContractProfile(row.schedulingProfile),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt
	};
}

async function countActiveAdmins(): Promise<number> {
	const [res] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.user)
		.where(and(eq(schema.user.role, 'admin'), eq(schema.user.active, true)));
	return res?.count ?? 0;
}

export async function listUsers(actor: StoreActor): Promise<SafeUserDto[]> {
	assertStoreAccess(actor, { resource: 'team', action: 'read' });

	const rows = await db
		.select()
		.from(schema.user)
		.orderBy(asc(schema.user.role), asc(schema.user.name));

	if (actor.role === 'admin') {
		return rows.map(toSafeUserDto);
	}

	// Managers see users within their branch scope (plus all-branch staff/admins for context, without edit rights)
	return rows
		.filter(
			(u) =>
				actor.branchAccess === 'all' ||
				u.branchAccess === actor.branchAccess ||
				u.branchAccess === 'all'
		)
		.map(toSafeUserDto);
}

export async function getUserById(actor: StoreActor, userId: string): Promise<SafeUserDto | null> {
	assertStoreAccess(actor, { resource: 'team', action: 'read' });
	const [row] = await db.select().from(schema.user).where(eq(schema.user.id, userId)).limit(1);
	if (!row) return null;
	if (
		actor.role === 'manager' &&
		actor.branchAccess !== 'all' &&
		row.branchAccess !== actor.branchAccess &&
		row.branchAccess !== 'all'
	) {
		error(403, 'Forbidden: user belongs to another branch');
	}
	return toSafeUserDto(row);
}

export async function createUser(
	actor: StoreActor,
	input: CreateTeamUserInput
): Promise<SafeUserDto> {
	assertStoreAccess(actor, { resource: 'team', action: 'createStaff' });

	if (input.role === 'admin') {
		assertStoreAccess(actor, { resource: 'team', action: 'manageAdmins' });
	} else if (input.role === 'manager') {
		assertStoreAccess(actor, { resource: 'team', action: 'manageManagers' });
	}

	// Single-branch managers may only create staff in their own branch
	if (actor.role === 'manager') {
		if (input.role !== 'staff') {
			error(403, 'Managers can only create Staff accounts');
		}
		if (actor.branchAccess !== 'all' && input.branchAccess !== actor.branchAccess) {
			error(403, `Managers can only assign users to ${actor.branchAccess}`);
		}
	}

	const email = input.email.trim().toLowerCase();
	if (!email || !email.includes('@')) {
		error(400, 'A valid email address is required');
	}
	if (!input.password || input.password.length < 8) {
		error(400, 'Password must be at least 8 characters');
	}

	const resolvedBranchAccess =
		input.role === 'admin' ? 'all' : input.branchAccess.trim().toLowerCase();
	if (resolvedBranchAccess !== 'all' && !(await branchExists(resolvedBranchAccess))) {
		error(400, `Unknown branch "${input.branchAccess}"`);
	}

	const [existing] = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.email, email))
		.limit(1);
	if (existing) {
		error(409, 'An account with this email already exists');
	}

	const userId = randomUUID();
	const passwordHash = await hashPassword(input.password);
	const customPermissions = actor.role === 'admin' ? (input.customPermissions ?? {}) : {};

	const created = await db.transaction(async (tx) => {
		const [u] = await tx
			.insert(schema.user)
			.values({
				id: userId,
				name: input.name.trim(),
				displayName: (input.displayName?.trim() || input.name.trim().split(' ')[0] || '').trim(),
				email,
				emailVerified: true,
				role: input.role,
				branchAccess: resolvedBranchAccess,
				jobTitle: (input.jobTitle?.trim() || 'Server / Barista').trim(),
				phone: (input.phone?.trim() || '').trim(),
				active: true,
				banned: false,
				customPermissions,
				schedulingProfile: input.schedulingProfile
					? normalizeStaffContractProfile(input.schedulingProfile)
					: null
			})
			.returning();

		await tx.insert(schema.account).values({
			id: randomUUID(),
			accountId: userId,
			providerId: 'credential',
			userId,
			password: passwordHash
		});

		return u;
	});

	await writeAuditLog({
		actor,
		eventType: 'profile_created',
		severity: 'admin',
		branch: created.branchAccess,
		targetName: created.name,
		detail: `Created ${created.role} account for ${created.name} (${created.email}) with branch scope ${created.branchAccess}`
	});

	return toSafeUserDto(created);
}

export async function updateUser(
	actor: StoreActor,
	targetUserId: string,
	input: UpdateTeamUserInput
): Promise<SafeUserDto> {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const [target] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, targetUserId))
		.limit(1);
	if (!target) {
		error(404, 'User not found');
	}

	assertCanManageTargetUser(actor, target);

	if (actor.role === 'manager') {
		if (input.role && input.role !== 'staff') {
			error(403, 'Managers cannot promote users above staff role');
		}
		if (
			input.branchAccess &&
			actor.branchAccess !== 'all' &&
			input.branchAccess !== actor.branchAccess
		) {
			error(403, 'Managers cannot move users outside their branch');
		}
	}

	// Prevent demoting the last active admin
	if (target.role === 'admin' && input.role && input.role !== 'admin') {
		const activeAdmins = await countActiveAdmins();
		if (activeAdmins <= 1) {
			error(400, 'Cannot demote the last active admin account');
		}
	}

	const nextEmail = input.email ? input.email.trim().toLowerCase() : target.email;
	const nextRole = input.role ?? target.role;
	const rawBranchAccess =
		nextRole === 'admin' ? 'all' : (input.branchAccess ?? target.branchAccess);
	const nextBranchAccess = rawBranchAccess.trim().toLowerCase();

	if (nextBranchAccess !== 'all' && !(await branchExists(nextBranchAccess))) {
		error(400, `Unknown branch "${rawBranchAccess}"`);
	}

	const [updated] = await db
		.update(schema.user)
		.set({
			name: input.name !== undefined ? input.name.trim() : target.name,
			displayName: input.displayName !== undefined ? input.displayName.trim() : target.displayName,
			email: nextEmail,
			role: nextRole,
			branchAccess: nextBranchAccess,
			jobTitle: input.jobTitle !== undefined ? input.jobTitle.trim() : target.jobTitle,
			phone: input.phone !== undefined ? input.phone.trim() : target.phone,
			customPermissions:
				actor.role === 'admin' && input.customPermissions !== undefined
					? input.customPermissions
					: target.customPermissions,
			schedulingProfile:
				input.schedulingProfile !== undefined
					? normalizeStaffContractProfile(input.schedulingProfile)
					: target.schedulingProfile,
			updatedAt: new Date()
		})
		.where(eq(schema.user.id, targetUserId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: input.customPermissions ? 'permissions_updated' : 'profile_updated',
		severity: 'admin',
		branch: updated.branchAccess,
		targetName: updated.name,
		detail: `Updated user ${updated.name} (role: ${updated.role}, branch: ${updated.branchAccess})`
	});

	return toSafeUserDto(updated);
}

export async function setUserActive(
	actor: StoreActor,
	targetUserId: string,
	active: boolean
): Promise<SafeUserDto> {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const [target] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, targetUserId))
		.limit(1);
	if (!target) {
		error(404, 'User not found');
	}

	assertCanManageTargetUser(actor, target);

	if (!active && target.role === 'admin') {
		const activeAdmins = await countActiveAdmins();
		if (activeAdmins <= 1) {
			error(400, 'Cannot deactivate the last active admin account');
		}
	}

	const updated = await db.transaction(async (tx) => {
		const [u] = await tx
			.update(schema.user)
			.set({
				active,
				banned: !active,
				banReason: active ? null : 'Deactivated by administrator',
				updatedAt: new Date()
			})
			.where(eq(schema.user.id, targetUserId))
			.returning();

		if (!active) {
			// Immediately revoke all active sessions for the deactivated user
			await tx.delete(schema.session).where(eq(schema.session.userId, targetUserId));
		}

		return u;
	});

	await writeAuditLog({
		actor,
		eventType: 'profile_status_changed',
		severity: 'security',
		branch: updated.branchAccess,
		targetName: updated.name,
		detail: `${active ? 'Activated' : 'Deactivated'} user account ${updated.name} (${updated.email})`
	});

	return toSafeUserDto(updated);
}

export async function resetUserPassword(
	actor: StoreActor,
	targetUserId: string,
	newPassword: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'team', action: 'resetPassword' });
	if (!newPassword || newPassword.length < 8) {
		error(400, 'Password must be at least 8 characters');
	}

	const [target] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, targetUserId))
		.limit(1);
	if (!target) {
		error(404, 'User not found');
	}
	assertCanManageTargetUser(actor, target);

	const passwordHash = await hashPassword(newPassword);

	await db.transaction(async (tx) => {
		const [existingAcc] = await tx
			.select({ id: schema.account.id })
			.from(schema.account)
			.where(
				and(eq(schema.account.userId, targetUserId), eq(schema.account.providerId, 'credential'))
			)
			.limit(1);

		if (existingAcc) {
			await tx
				.update(schema.account)
				.set({ password: passwordHash, updatedAt: new Date() })
				.where(eq(schema.account.id, existingAcc.id));
		} else {
			await tx.insert(schema.account).values({
				id: randomUUID(),
				accountId: targetUserId,
				providerId: 'credential',
				userId: targetUserId,
				password: passwordHash
			});
		}

		// Revoke existing sessions on password reset for security
		await tx.delete(schema.session).where(eq(schema.session.userId, targetUserId));
	});

	await writeAuditLog({
		actor,
		eventType: 'password_reset',
		severity: 'security',
		branch: target.branchAccess,
		targetName: target.name,
		detail: `Reset password and revoked active sessions for ${target.name}`
	});
}

export async function deleteUser(actor: StoreActor, targetUserId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const [target] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, targetUserId))
		.limit(1);
	if (!target) {
		error(404, 'User not found');
	}
	assertCanManageTargetUser(actor, target);

	if (target.role === 'admin') {
		const activeAdmins = await countActiveAdmins();
		if (activeAdmins <= 1) {
			error(400, 'Cannot delete the last active admin account');
		}
	}

	await db.delete(schema.user).where(eq(schema.user.id, targetUserId));

	await writeAuditLog({
		actor,
		eventType: 'profile_deleted',
		severity: 'security',
		branch: target.branchAccess,
		targetName: target.name,
		detail: `Deleted user account ${target.name} (${target.email})`
	});
}

export interface AuditLogQueryFilters {
	severity?: AuditSeverity;
	branch?: BranchScope;
	search?: string;
	limit?: number;
}

export async function listAuditLogs(
	actor: StoreActor,
	filters: AuditLogQueryFilters = {}
): Promise<AuditLogRow[]> {
	assertStoreAccess(actor, { resource: 'auditLog', action: 'read' });

	const conditions = [];
	if (filters.severity) {
		conditions.push(eq(schema.auditLogs.severity, filters.severity));
	}
	if (filters.branch) {
		conditions.push(eq(schema.auditLogs.branch, filters.branch));
	}
	if (filters.search && filters.search.trim()) {
		const pattern = `%${filters.search.trim()}%`;
		conditions.push(
			or(
				ilike(schema.auditLogs.actorName, pattern),
				ilike(schema.auditLogs.detail, pattern),
				ilike(schema.auditLogs.eventType, pattern),
				ilike(schema.auditLogs.targetName, pattern)
			)
		);
	}

	const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000);

	return db
		.select()
		.from(schema.auditLogs)
		.where(conditions.length > 0 ? and(...conditions) : undefined)
		.orderBy(desc(schema.auditLogs.occurredAt))
		.limit(limit);
}
