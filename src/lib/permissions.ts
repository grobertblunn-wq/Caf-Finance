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
	andon: ['read', 'resolve'],
	inventory: ['readQty', 'count', 'managePar', 'readCost', 'manageSuppliers'],
	procurement: [
		'read',
		'receiveDelivery',
		'verifyInvoice',
		'createOrder',
		'approveOrder',
		'importHistory',
		'manageCatalogue'
	],
	commitments: ['read', 'manage'],
	marketIntel: ['read', 'manage']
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
	andon: ['read', 'resolve'],
	inventory: ['readQty', 'count', 'managePar', 'readCost', 'manageSuppliers'],
	procurement: [
		'read',
		'receiveDelivery',
		'verifyInvoice',
		'createOrder',
		'approveOrder',
		'importHistory',
		'manageCatalogue'
	],
	commitments: ['read', 'manage'],
	marketIntel: ['read', 'manage']
});

export const managerRole = ac.newRole({
	fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
	checks: ['read', 'log', 'verify', 'inspect', 'manageTemplates'],
	manual: ['read', 'takeQuiz'],
	signoff: ['read', 'submit', 'verify'],
	rota: ['view', 'manage', 'export'],
	wdb: ['read', 'edit', 'reset', 'export'],
	finance: ['wdbAnalytics', 'export'],
	team: ['read', 'createStaff', 'editStaff'],
	branches: ['read'],
	settings: ['read'],
	auditLog: [],
	andon: ['read', 'resolve'],
	inventory: ['readQty', 'count', 'managePar'],
	procurement: ['read', 'receiveDelivery', 'verifyInvoice', 'createOrder', 'approveOrder', 'manageCatalogue'],
	commitments: [],
	marketIntel: []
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
	andon: ['read'],
	inventory: [],
	procurement: ['read', 'receiveDelivery'],
	commitments: [],
	marketIntel: []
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

export function hasDefaultRolePermission<R extends PermissionResource>(
	role: AppRole,
	resource: R,
	action: PermissionAction<R>
): boolean {
	const roleStatements = ROLE_STATEMENTS[role];
	const allowed = roleStatements?.[resource as string];
	return Boolean(allowed && allowed.includes(action as string));
}

export interface ConfigurablePermissionItem<R extends PermissionResource = PermissionResource> {
	resource: R;
	action: PermissionAction<R>;
	label: string;
}

export interface ConfigurablePermissionGroup {
	id: string;
	label: string;
	items: readonly ConfigurablePermissionItem[];
}

export const CONFIGURABLE_PERMISSION_GROUPS: readonly ConfigurablePermissionGroup[] = [
	{
		id: 'fridge',
		label: 'Fridge & Freezer',
		items: [
			{ resource: 'fridge', action: 'read', label: 'View Fridge & Freezer' },
			{ resource: 'fridge', action: 'log', label: 'Log Temps' },
			{ resource: 'fridge', action: 'verify', label: 'Weekly EHO Verify' },
			{ resource: 'fridge', action: 'manageUnits', label: 'Manage Units' },
			{ resource: 'fridge', action: 'export', label: 'Export Logs' }
		]
	},
	{
		id: 'checks',
		label: 'Daily Checks',
		items: [
			{ resource: 'checks', action: 'read', label: 'View Daily Checks' },
			{ resource: 'checks', action: 'log', label: 'Log Checks' },
			{ resource: 'checks', action: 'verify', label: 'Verify Checks' },
			{ resource: 'checks', action: 'inspect', label: 'Inspect / Audit' },
			{ resource: 'checks', action: 'manageTemplates', label: 'Manage Templates' }
		]
	},
	{
		id: 'training',
		label: 'Training & Compliance',
		items: [
			{ resource: 'manual', action: 'read', label: 'Read H&S Manual' },
			{ resource: 'manual', action: 'takeQuiz', label: 'Take Quizzes' },
			{ resource: 'manual', action: 'manageContent', label: 'Manage Manual Content' },
			{ resource: 'signoff', action: 'read', label: 'View Sign-Offs' },
			{ resource: 'signoff', action: 'submit', label: 'Submit Sign-Off' },
			{ resource: 'signoff', action: 'verify', label: 'Verify Sign-Offs' }
		]
	},
	{
		id: 'rota',
		label: 'Rota & Scheduling',
		items: [
			{ resource: 'rota', action: 'view', label: 'View Rota' },
			{ resource: 'rota', action: 'manage', label: 'Manage Rota' },
			{ resource: 'rota', action: 'export', label: 'Export Rota' }
		]
	},
	{
		id: 'wdb',
		label: 'Weekly Daily Book (WDB)',
		items: [
			{ resource: 'wdb', action: 'read', label: 'View WDB' },
			{ resource: 'wdb', action: 'edit', label: 'Edit WDB' },
			{ resource: 'wdb', action: 'reset', label: 'Reset WDB' },
			{ resource: 'wdb', action: 'export', label: 'Export WDB' }
		]
	},
	{
		id: 'finance',
		label: 'Business & Finance',
		items: [
			{ resource: 'finance', action: 'wdbAnalytics', label: 'Ops / WDB Analytics' },
			{ resource: 'finance', action: 'pnl', label: 'P&L' },
			{ resource: 'finance', action: 'menu', label: 'Menu Engineering' },
			{ resource: 'finance', action: 'forecast', label: 'Forecast' },
			{ resource: 'finance', action: 'hypothetical', label: 'Hypothetical' },
			{ resource: 'finance', action: 'debt', label: 'Debt' },
			{ resource: 'finance', action: 'drivers', label: 'Drivers' },
			{ resource: 'finance', action: 'payroll', label: 'Payroll' },
			{ resource: 'finance', action: 'suppliers', label: 'Suppliers' },
			{ resource: 'finance', action: 'ledger', label: 'Ledger' },
			{ resource: 'finance', action: 'bookkeeping', label: 'Bookkeeping' },
			{ resource: 'finance', action: 'audit', label: 'Finance Audit' },
			{ resource: 'finance', action: 'export', label: 'Export Finance' }
		]
	},
	{
		id: 'ops',
		label: 'Issues & Operations',
		items: [
			{ resource: 'andon', action: 'read', label: 'View Issues Inbox' },
			{ resource: 'andon', action: 'resolve', label: 'Resolve Issues' }
		]
	},
	{
		id: 'procurement',
		label: 'Deliveries, Invoices & Orders',
		items: [
			{ resource: 'procurement', action: 'read', label: 'View Deliveries & Orders' },
			{ resource: 'procurement', action: 'receiveDelivery', label: 'Snap & Receive Deliveries' },
			{ resource: 'procurement', action: 'verifyInvoice', label: 'Verify & Post Invoices' },
			{ resource: 'procurement', action: 'createOrder', label: 'Draft Supplier Orders' },
			{ resource: 'procurement', action: 'approveOrder', label: 'Approve & Dispatch Orders' },
			{ resource: 'procurement', action: 'importHistory', label: 'Bulk Import Historic Invoices' },
			{ resource: 'procurement', action: 'manageCatalogue', label: 'Manage Supplier Catalogue' }
		]
	},
	{
		id: 'admin',
		label: 'Team & Branches',
		items: [
			{ resource: 'team', action: 'read', label: 'View Team & Roles' },
			{ resource: 'team', action: 'createStaff', label: 'Create Staff' },
			{ resource: 'team', action: 'editStaff', label: 'Edit Staff' },
			{ resource: 'branches', action: 'read', label: 'View Branches' }
		]
	}
] as const;

export function hasPermission<R extends PermissionResource>(
	subject: PermissionSubject | null | undefined,
	resource: R,
	action: PermissionAction<R>
): boolean {
	if (!subject || subject.active === false) return false;
	const compositeKey = `${resource as string}:${action as string}`;
	const custom = subject.customPermissions;

	if (custom) {
		if (custom[compositeKey] === false) {
			return false;
		}
		if (custom[compositeKey] === true) {
			if (
				subject.role !== 'admin' &&
				resource === 'finance' &&
				(action === 'bookkeepingPost' || action === 'importBankCsv')
			) {
				return false;
			}
			return true;
		}
	}

	if (hasDefaultRolePermission(subject.role, resource, action)) {
		return true;
	}

	// Managers may be granted individual finance tabs via legacy actionKey in customPermissions
	if (subject.role === 'manager' && resource === 'finance' && custom) {
		const actionKey = action as string;
		if (actionKey === 'bookkeepingPost' || actionKey === 'importBankCsv') {
			return false;
		}
		if (custom[actionKey] === true) {
			return true;
		}
		// Allow alias `wdb` -> `wdbAnalytics`
		if (actionKey === 'wdbAnalytics' && custom.wdb === true) {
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
	if (pathname.startsWith('/orders')) return hasPermission(subject, 'procurement', 'read');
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
