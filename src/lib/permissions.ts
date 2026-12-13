import { createAccessControl } from 'better-auth/plugins/access';
import { adminAc, defaultStatements } from 'better-auth/plugins/admin/access';
import type { AppRole, BranchId, BranchScope } from './domain/types';

export type { AppRole, BranchId, BranchScope };
export type BranchSlug = BranchId;

export const statement = {
	...defaultStatements,
	fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
	checks: ['read', 'log', 'verify', 'inspect', 'manageTemplates'],
	manual: ['read', 'takeQuiz', 'manageContent'],
	signoff: ['read', 'submit', 'verify'],
	rota: ['view', 'manage', 'export'],
	wdb: ['read', 'edit', 'reset', 'export'],
	finance: [
		'pnl',
		'wdbAnalytics',
		'menu',
		'forecast',
		'hypothetical',
		'debt',
		'drivers',
		'payroll',
		'suppliers',
		'ledger',
		'bookkeeping',
		'bookkeepingPost',
		'audit',
		'importBankCsv',
		'export'
	],
	team: [
		'read',
		'createStaff',
		'editStaff',
		'manageManagers',
		'manageAdmins',
		'resetPassword',
		'impersonate'
	],
	branches: ['read', 'manage'],
	settings: ['read', 'manage'],
	auditLog: ['read', 'export'],
	andon: ['read', 'resolve']
} as const;

export const ac = createAccessControl(statement);

export const adminRole = ac.newRole({
	...adminAc.statements,
	fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
	checks: ['read', 'log', 'verify', 'inspect', 'manageTemplates'],
	manual: ['read', 'takeQuiz', 'manageContent'],
	signoff: ['read', 'submit', 'verify'],
	rota: ['view', 'manage', 'export'],
	wdb: ['read', 'edit', 'reset', 'export'],
	finance: [
		'pnl',
		'wdbAnalytics',
		'menu',
		'forecast',
		'hypothetical',
		'debt',
		'drivers',
		'payroll',
		'suppliers',
		'ledger',
		'bookkeeping',
		'bookkeepingPost',
		'audit',
		'importBankCsv',
		'export'
	],
	team: [
		'read',
		'createStaff',
		'editStaff',
		'manageManagers',
		'manageAdmins',
		'resetPassword',
		'impersonate'
	],
	branches: ['read', 'manage'],
	settings: ['read', 'manage'],
	auditLog: ['read', 'export'],
	andon: ['read', 'resolve']
});

export const managerRole = ac.newRole({
	fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
	checks: ['read', 'log', 'verify', 'inspect', 'manageTemplates'],
	manual: ['read', 'takeQuiz'],
	signoff: ['read', 'submit', 'verify'],
	rota: ['view', 'manage', 'export'],
	wdb: ['read', 'edit', 'reset', 'export'],
	finance: ['wdbAnalytics', 'export'],
	team: [],
	branches: ['read'],
	settings: ['read'],
	auditLog: [],
	andon: ['read', 'resolve']
});

export const staffRole = ac.newRole({
	fridge: ['read', 'log', 'export'],
	checks: ['read', 'log'],
	manual: ['read', 'takeQuiz'],
	signoff: ['read', 'submit'],
	rota: ['view'],
	wdb: [],
	finance: [],
	team: [],
	branches: ['read'],
	settings: ['read'],
	auditLog: [],
	andon: ['read']
});

export const roles = {
	admin: adminRole,
	manager: managerRole,
	staff: staffRole
} as const;

export type Statement = typeof statement;
export type PermissionResource = keyof Statement;
export type PermissionAction<R extends PermissionResource> = Statement[R][number];

export type FinanceTabKey =
	| 'pnl'
	| 'wdb'
	| 'menu'
	| 'forecast'
	| 'hypothetical'
	| 'debt'
	| 'drivers'
	| 'payroll'
	| 'suppliers'
	| 'ledger'
	| 'bookkeeping'
	| 'audit';

export const FINANCE_TAB_PERMISSION: Record<FinanceTabKey, PermissionAction<'finance'>> = {
	pnl: 'pnl',
	wdb: 'wdbAnalytics',
	menu: 'menu',
	forecast: 'forecast',
	hypothetical: 'hypothetical',
	debt: 'debt',
	drivers: 'drivers',
	payroll: 'payroll',
	suppliers: 'suppliers',
	ledger: 'ledger',
	bookkeeping: 'bookkeeping',
	audit: 'audit'
};

export const FINANCE_TAB_ORDER: readonly FinanceTabKey[] = [
	'pnl',
	'wdb',
	'menu',
	'forecast',
	'hypothetical',
	'debt',
	'drivers',
	'payroll',
	'suppliers',
	'ledger',
	'bookkeeping',
	'audit'
];

export const ROLE_RANK: Record<AppRole, number> = {
	staff: 1,
	manager: 2,
	admin: 3
};

export interface PermissionSubject {
	id?: string;
	role: AppRole;
	branchAccess: BranchScope;
	active?: boolean;
	customPermissions?: Record<string, boolean> | null;
}

const ROLE_STATEMENTS: Record<AppRole, Record<string, readonly string[]>> = {
	admin: adminRole.statements as unknown as Record<string, readonly string[]>,
	manager: managerRole.statements as unknown as Record<string, readonly string[]>,
	staff: staffRole.statements as unknown as Record<string, readonly string[]>
};

export function normalizeAppRole(value: string | null | undefined): AppRole {
	if (value === 'admin' || value === 'owner') return 'admin';
	if (value === 'manager') return 'manager';
	return 'staff';
}

export function isValidBranchSlug(slug: string): boolean {
	return (
		slug.length > 0 &&
		slug.length <= 64 &&
		slug !== 'all' &&
		/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
	);
}

export function slugifyBranchName(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64);
}

export function normalizeBranchScope(value: string | null | undefined): BranchScope {
	const v = (value ?? '').trim().toLowerCase();
	return v || '';
}

export function normalizeBranchId(
	value: string | null | undefined,
	fallback: BranchId = ''
): BranchId {
	const v = (value ?? '').trim().toLowerCase();
	return !v || v === 'all' ? fallback : v;
}

export function hasPermission<R extends PermissionResource>(
	subject: PermissionSubject | null | undefined,
	resource: R,
	action: PermissionAction<R>
): boolean {
	if (!subject || subject.active === false) return false;
	const roleStatements = ROLE_STATEMENTS[subject.role];
	const allowed = roleStatements?.[resource as string];
	if (allowed && allowed.includes(action as string)) {
		return true;
	}
	// Trusted staff (or managers) may be granted checks:inspect via customPermissions
	if (resource === 'checks' && action === 'inspect' && subject.customPermissions) {
		if (subject.customPermissions['checks:inspect'] === true) {
			return true;
		}
	}
	// Managers may be granted individual finance tabs via customPermissions by an admin
	if (subject.role === 'manager' && resource === 'finance' && subject.customPermissions) {
		const actionKey = action as string;
		if (actionKey === 'bookkeepingPost' || actionKey === 'importBankCsv') {
			return false;
		}
		if (subject.customPermissions[actionKey] === true) {
			return true;
		}
		// Allow alias `wdb` -> `wdbAnalytics`
		if (actionKey === 'wdbAnalytics' && subject.customPermissions.wdb === true) {
			return true;
		}
	}
	return false;
}

export function canAccessBranch(
	subject: Pick<PermissionSubject, 'branchAccess' | 'active'> | null | undefined,
	targetBranch: BranchId
): boolean {
	if (!subject || subject.active === false || !targetBranch) return false;
	if (subject.branchAccess === 'all') return true;
	return subject.branchAccess === targetBranch;
}

export function getAllowedBranches(
	subject: Pick<PermissionSubject, 'branchAccess'> | null | undefined,
	availableBranchIds?: readonly BranchId[]
): BranchId[] {
	if (!subject) return [];
	if (subject.branchAccess === 'all') {
		return availableBranchIds ? [...availableBranchIds] : [];
	}
	if (!subject.branchAccess) return [];
	if (availableBranchIds) {
		return availableBranchIds.includes(subject.branchAccess) ? [subject.branchAccess] : [];
	}
	return [subject.branchAccess];
}

export function resolveActiveBranch(
	subject: Pick<PermissionSubject, 'branchAccess'>,
	requested?: string | null,
	availableBranchIds?: readonly BranchId[]
): BranchId {
	if (subject.branchAccess !== 'all') {
		return subject.branchAccess;
	}
	const clean = (requested ?? '').trim().toLowerCase();
	if (availableBranchIds && availableBranchIds.length > 0) {
		return clean && availableBranchIds.includes(clean) ? clean : availableBranchIds[0];
	}
	return clean && clean !== 'all' ? clean : '';
}

export function getAllowedFinanceTabs(
	subject: PermissionSubject | null | undefined
): FinanceTabKey[] {
	if (!subject || subject.active === false) return [];
	return FINANCE_TAB_ORDER.filter((tab) =>
		hasPermission(subject, 'finance', FINANCE_TAB_PERMISSION[tab])
	);
}

export function canAccessRoute(
	subject: PermissionSubject | null | undefined,
	pathname: string
): boolean {
	if (!subject || subject.active === false) {
		return pathname.startsWith('/auth/') || pathname === '/login';
	}

	if (pathname === '/' || pathname === '') return true;
	if (pathname.startsWith('/auth/') || pathname === '/login') return true;
	if (pathname.startsWith('/fridge')) return hasPermission(subject, 'fridge', 'read');
	if (pathname.startsWith('/checks')) return hasPermission(subject, 'checks', 'read');
	if (pathname.startsWith('/training')) {
		return hasPermission(subject, 'manual', 'read') || hasPermission(subject, 'signoff', 'read');
	}
	if (pathname.startsWith('/manual')) return hasPermission(subject, 'manual', 'read');
	if (pathname.startsWith('/signoff')) return hasPermission(subject, 'signoff', 'read');
	if (pathname.startsWith('/rota')) return hasPermission(subject, 'rota', 'view');
	if (pathname.startsWith('/wdb')) return hasPermission(subject, 'wdb', 'read');
	if (pathname.startsWith('/team')) return hasPermission(subject, 'team', 'read');
	if (pathname.startsWith('/branches')) return hasPermission(subject, 'branches', 'manage');
	if (pathname.startsWith('/settings')) return hasPermission(subject, 'settings', 'manage');

	if (pathname === '/finance' || pathname === '/finance/') {
		return getAllowedFinanceTabs(subject).length > 0;
	}
	if (pathname.startsWith('/finance/')) {
		const segment = pathname.slice('/finance/'.length).split('/')[0] as FinanceTabKey;
		const perm = FINANCE_TAB_PERMISSION[segment];
		if (!perm) return false;
		return hasPermission(subject, 'finance', perm);
	}

	return true;
}

export function canManageTargetUser(
	actor: PermissionSubject,
	target: { id?: string; role: AppRole; branchAccess: BranchScope }
): boolean {
	if (actor.active === false) return false;
	if (actor.id && target.id && actor.id === target.id) return false;

	return actor.role === 'admin';
}
