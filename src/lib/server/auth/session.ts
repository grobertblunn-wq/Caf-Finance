import { eq } from 'drizzle-orm';
import { normalizeAppRole, normalizeBranchScope } from '#lib/permissions';
import { db, schema } from '#lib/server/db';
import type { AppSession, AppUser } from './guards';
import { auth } from './index';

function parseCustomPermissions(raw: unknown): Record<string, boolean> {
	if (!raw) return {};
	if (typeof raw === 'string') {
		try {
			const parsed = JSON.parse(raw) as unknown;
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
				const out: Record<string, boolean> = {};
				for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
					if (typeof v === 'boolean') out[k] = v;
				}
				return out;
			}
		} catch {
			return {};
		}
	}
	if (typeof raw === 'object' && !Array.isArray(raw)) {
		const out: Record<string, boolean> = {};
		for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
			if (typeof v === 'boolean') out[k] = v;
		}
		return out;
	}
	return {};
}

export interface ResolvedSessionResult {
	status: 'authenticated' | 'inactive' | 'anonymous';
	user: AppUser | null;
	session: AppSession | null;
}

export async function resolveSessionFromHeaders(headers: Headers): Promise<ResolvedSessionResult> {
	const result = await auth.api.getSession({ headers });
	if (!result?.user || !result?.session) {
		return { status: 'anonymous', user: null, session: null };
	}

	const [dbUser] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, result.user.id))
		.limit(1);

	if (!dbUser || !dbUser.active || dbUser.banned) {
		await db.delete(schema.session).where(eq(schema.session.id, result.session.id));
		return { status: 'inactive', user: null, session: null };
	}

	const appUser: AppUser = {
		id: dbUser.id,
		name: dbUser.name,
		displayName: dbUser.displayName || dbUser.name,
		email: dbUser.email,
		emailVerified: dbUser.emailVerified,
		image: dbUser.image,
		role: normalizeAppRole(dbUser.role),
		branchAccess: normalizeBranchScope(dbUser.branchAccess),
		jobTitle: dbUser.jobTitle,
		phone: dbUser.phone,
		active: dbUser.active,
		banned: dbUser.banned,
		customPermissions: parseCustomPermissions(dbUser.customPermissions)
	};

	const appSession: AppSession = {
		id: result.session.id,
		token: result.session.token,
		userId: result.session.userId,
		expiresAt: result.session.expiresAt,
		impersonatedBy:
			'impersonatedBy' in result.session && typeof result.session.impersonatedBy === 'string'
				? result.session.impersonatedBy
				: null
	};

	return { status: 'authenticated', user: appUser, session: appSession };
}
