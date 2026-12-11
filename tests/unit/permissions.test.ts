import { describe, expect, it } from 'vitest';
import {
	canAccessBranch,
	canAccessRoute,
	canManageTargetUser,
	FINANCE_TAB_ORDER,
	getAllowedBranches,
	getAllowedFinanceTabs,
	hasPermission,
	normalizeAppRole,
	normalizeBranchId,
	normalizeBranchScope,
	resolveActiveBranch,
	type PermissionSubject
} from '#lib/permissions';

const adminAll: PermissionSubject = {
	id: 'user-admin',
	role: 'admin',
	branchAccess: 'all',
	active: true
};

const managerBattlefield: PermissionSubject = {
	id: 'user-mgr-bf',
	role: 'manager',
	branchAccess: 'battlefield',
	active: true
};

const managerWithCustomFinance: PermissionSubject = {
	id: 'user-mgr-custom',
	role: 'manager',
	branchAccess: 'battlefield',
	active: true,
	customPermissions: {
		pnl: true,
		menu: true,
		bookkeepingPost: true,
		importBankCsv: true
	}
};

const managerAllBranches: PermissionSubject = {
	id: 'user-mgr-all',
	role: 'manager',
	branchAccess: 'all',
	active: true
};

const staffBattlefield: PermissionSubject = {
	id: 'user-staff-bf',
	role: 'staff',
	branchAccess: 'battlefield',
	active: true
};

const inactiveAdmin: PermissionSubject = {
	id: 'user-inactive',
	role: 'admin',
	branchAccess: 'all',
	active: false
};

describe('normalization helpers', () => {
	it('normalizes legacy and modern role strings', () => {
		expect(normalizeAppRole('admin')).toBe('admin');
		expect(normalizeAppRole('owner')).toBe('admin');
		expect(normalizeAppRole('manager')).toBe('manager');
		expect(normalizeAppRole('staff')).toBe('staff');
		expect(normalizeAppRole('unknown')).toBe('staff');
		expect(normalizeAppRole(null)).toBe('staff');
	});

	it('normalizes branch scopes and branch IDs dynamically', () => {
		expect(normalizeBranchScope('ALL')).toBe('all');
		expect(normalizeBranchScope(' Shawlands ')).toBe('shawlands');
		expect(normalizeBranchScope('west-end')).toBe('west-end');
		expect(normalizeBranchScope(undefined)).toBe('');

		expect(normalizeBranchId('shawlands')).toBe('shawlands');
		expect(normalizeBranchId('SHAWLANDS')).toBe('shawlands');
		expect(normalizeBranchId('west-end')).toBe('west-end');
		expect(normalizeBranchId('all')).toBe('');
		expect(normalizeBranchId('all', 'west-end')).toBe('west-end');
	});
});

describe('hasPermission', () => {
	it('denies null, undefined, or deactivated subjects', () => {
		expect(hasPermission(null, 'fridge', 'read')).toBe(false);
		expect(hasPermission(undefined, 'fridge', 'read')).toBe(false);
		expect(hasPermission(inactiveAdmin, 'fridge', 'read')).toBe(false);
		expect(hasPermission(inactiveAdmin, 'finance', 'pnl')).toBe(false);
	});

	it('grants full access to admin across operations, finance, team, and audit log', () => {
		expect(hasPermission(adminAll, 'fridge', 'manageUnits')).toBe(true);
		expect(hasPermission(adminAll, 'manual', 'manageContent')).toBe(true);
		expect(hasPermission(adminAll, 'wdb', 'reset')).toBe(true);
		expect(hasPermission(adminAll, 'finance', 'pnl')).toBe(true);
		expect(hasPermission(adminAll, 'finance', 'bookkeepingPost')).toBe(true);
		expect(hasPermission(adminAll, 'finance', 'importBankCsv')).toBe(true);
		expect(hasPermission(adminAll, 'team', 'manageAdmins')).toBe(true);
		expect(hasPermission(adminAll, 'auditLog', 'export')).toBe(true);
	});

	it('scopes manager permissions accurately by default', () => {
		expect(hasPermission(managerBattlefield, 'fridge', 'verify')).toBe(true);
		expect(hasPermission(managerBattlefield, 'wdb', 'edit')).toBe(true);
		expect(hasPermission(managerBattlefield, 'rota', 'manage')).toBe(true);
		expect(hasPermission(managerBattlefield, 'checks', 'verify')).toBe(true);
		expect(hasPermission(managerBattlefield, 'finance', 'wdbAnalytics')).toBe(true);

		expect(hasPermission(managerBattlefield, 'finance', 'pnl')).toBe(false);
		expect(hasPermission(managerBattlefield, 'finance', 'bookkeeping')).toBe(false);
		expect(hasPermission(managerBattlefield, 'finance', 'bookkeepingPost')).toBe(false);
		expect(hasPermission(managerBattlefield, 'team', 'read')).toBe(false);
		expect(hasPermission(managerBattlefield, 'team', 'createStaff')).toBe(false);
		expect(hasPermission(managerBattlefield, 'team', 'manageManagers')).toBe(false);
		expect(hasPermission(managerBattlefield, 'team', 'manageAdmins')).toBe(false);
		expect(hasPermission(managerBattlefield, 'settings', 'manage')).toBe(false);
		expect(hasPermission(managerBattlefield, 'branches', 'manage')).toBe(false);
		expect(hasPermission(managerBattlefield, 'auditLog', 'read')).toBe(false);
	});

	it('honors admin-granted custom finance tab permissions for managers while blocking write-only bookkeepingPost and importBankCsv', () => {
		expect(hasPermission(managerWithCustomFinance, 'finance', 'pnl')).toBe(true);
		expect(hasPermission(managerWithCustomFinance, 'finance', 'menu')).toBe(true);
		expect(hasPermission(managerWithCustomFinance, 'finance', 'debt')).toBe(false);
		// Hard-blocked even if present in customPermissions
		expect(hasPermission(managerWithCustomFinance, 'finance', 'bookkeepingPost')).toBe(false);
		expect(hasPermission(managerWithCustomFinance, 'finance', 'importBankCsv')).toBe(false);

		const aliasMgr: PermissionSubject = {
			role: 'manager',
			branchAccess: 'shawlands',
			active: true,
			customPermissions: { wdb: true }
		};
		expect(hasPermission(aliasMgr, 'finance', 'wdbAnalytics')).toBe(true);
	});

	it('restricts staff to frontline operations only and ignores customPermissions', () => {
		const staffWithCustom: PermissionSubject = {
			...staffBattlefield,
			customPermissions: { pnl: true }
		};

		expect(hasPermission(staffWithCustom, 'fridge', 'read')).toBe(true);
		expect(hasPermission(staffWithCustom, 'fridge', 'log')).toBe(true);
		expect(hasPermission(staffWithCustom, 'fridge', 'verify')).toBe(false);
		expect(hasPermission(staffWithCustom, 'manual', 'takeQuiz')).toBe(true);
		expect(hasPermission(staffWithCustom, 'signoff', 'submit')).toBe(true);
		expect(hasPermission(staffWithCustom, 'signoff', 'verify')).toBe(false);
		expect(hasPermission(staffWithCustom, 'rota', 'view')).toBe(true);
		expect(hasPermission(staffWithCustom, 'rota', 'manage')).toBe(false);
		expect(hasPermission(staffWithCustom, 'wdb', 'read')).toBe(false);
		expect(hasPermission(staffWithCustom, 'finance', 'pnl')).toBe(false);
		expect(hasPermission(staffWithCustom, 'finance', 'wdbAnalytics')).toBe(false);
		expect(hasPermission(staffWithCustom, 'team', 'read')).toBe(false);
		expect(hasPermission(staffWithCustom, 'auditLog', 'read')).toBe(false);
	});
});

describe('branch scoping helpers', () => {
	it('enforces canAccessBranch for all, battlefield, shawlands, and inactive users', () => {
		expect(canAccessBranch(adminAll, 'battlefield')).toBe(true);
		expect(canAccessBranch(adminAll, 'shawlands')).toBe(true);

		expect(canAccessBranch(managerBattlefield, 'battlefield')).toBe(true);
		expect(canAccessBranch(managerBattlefield, 'shawlands')).toBe(false);

		const shawlandsStaff: PermissionSubject = {
			role: 'staff',
			branchAccess: 'shawlands',
			active: true
		};
		expect(canAccessBranch(shawlandsStaff, 'shawlands')).toBe(true);
		expect(canAccessBranch(shawlandsStaff, 'battlefield')).toBe(false);

		expect(canAccessBranch(inactiveAdmin, 'battlefield')).toBe(false);
		expect(canAccessBranch(null, 'battlefield')).toBe(false);
	});

	it('returns allowed branch lists accurately', () => {
		expect(getAllowedBranches(adminAll, ['battlefield', 'shawlands', 'west-end'])).toEqual([
			'battlefield',
			'shawlands',
			'west-end'
		]);
		expect(getAllowedBranches(adminAll)).toEqual([]);
		expect(getAllowedBranches(managerBattlefield)).toEqual(['battlefield']);
		expect(getAllowedBranches({ branchAccess: 'shawlands' })).toEqual(['shawlands']);
		expect(
			getAllowedBranches({ branchAccess: 'west-end' }, ['battlefield', 'shawlands'])
		).toEqual([]);
		expect(getAllowedBranches(null)).toEqual([]);
	});

	it('resolves active branch while locking single-branch users against tampering', () => {
		const available = ['battlefield', 'shawlands', 'west-end'];
		expect(resolveActiveBranch(adminAll, 'shawlands', available)).toBe('shawlands');
		expect(resolveActiveBranch(adminAll, 'west-end', available)).toBe('west-end');
		expect(resolveActiveBranch(adminAll, 'invalid', available)).toBe('battlefield');
		expect(resolveActiveBranch(adminAll, null, available)).toBe('battlefield');

		// Single-branch users ignore requested branch
		expect(resolveActiveBranch(managerBattlefield, 'shawlands', available)).toBe('battlefield');
		expect(resolveActiveBranch({ branchAccess: 'shawlands' }, 'battlefield', available)).toBe(
			'shawlands'
		);
	});
});

describe('granular finance tabs and route gating', () => {
	it('computes allowed finance tabs by role and customPermissions', () => {
		expect(getAllowedFinanceTabs(adminAll)).toEqual([...FINANCE_TAB_ORDER]);
		expect(getAllowedFinanceTabs(managerBattlefield)).toEqual(['wdb']);
		expect(getAllowedFinanceTabs(managerWithCustomFinance)).toEqual(['pnl', 'wdb', 'menu']);
		expect(getAllowedFinanceTabs(staffBattlefield)).toEqual([]);
		expect(getAllowedFinanceTabs(inactiveAdmin)).toEqual([]);
	});

	it('enforces canAccessRoute across all app routes', () => {
		// Unauthenticated
		expect(canAccessRoute(null, '/auth/sign-in')).toBe(true);
		expect(canAccessRoute(null, '/')).toBe(false);
		expect(canAccessRoute(null, '/fridge')).toBe(false);

		// Staff
		expect(canAccessRoute(staffBattlefield, '/')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/checks')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/training')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/fridge')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/manual/sec-1')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/signoff')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/rota')).toBe(true);
		expect(canAccessRoute(staffBattlefield, '/wdb')).toBe(false);
		expect(canAccessRoute(staffBattlefield, '/team')).toBe(false);
		expect(canAccessRoute(staffBattlefield, '/branches')).toBe(false);
		expect(canAccessRoute(staffBattlefield, '/settings')).toBe(false);
		expect(canAccessRoute(staffBattlefield, '/finance')).toBe(false);
		expect(canAccessRoute(staffBattlefield, '/finance/pnl')).toBe(false);

		// Manager (default)
		expect(canAccessRoute(managerBattlefield, '/checks')).toBe(true);
		expect(canAccessRoute(managerBattlefield, '/training')).toBe(true);
		expect(canAccessRoute(managerBattlefield, '/wdb')).toBe(true);
		expect(canAccessRoute(managerBattlefield, '/team')).toBe(false);
		expect(canAccessRoute(managerBattlefield, '/branches')).toBe(false);
		expect(canAccessRoute(managerBattlefield, '/settings')).toBe(false);
		expect(canAccessRoute(managerBattlefield, '/finance')).toBe(true);
		expect(canAccessRoute(managerBattlefield, '/finance/wdb')).toBe(true);
		expect(canAccessRoute(managerBattlefield, '/finance/pnl')).toBe(false);
		expect(canAccessRoute(managerBattlefield, '/finance/bookkeeping')).toBe(false);
		expect(canAccessRoute(managerBattlefield, '/finance/nonexistent')).toBe(false);

		// Manager with custom permissions
		expect(canAccessRoute(managerWithCustomFinance, '/finance/pnl')).toBe(true);
		expect(canAccessRoute(managerWithCustomFinance, '/finance/menu')).toBe(true);
		expect(canAccessRoute(managerWithCustomFinance, '/finance/audit')).toBe(false);

		// Admin
		for (const tab of FINANCE_TAB_ORDER) {
			expect(canAccessRoute(adminAll, `/finance/${tab}`)).toBe(true);
		}
		expect(canAccessRoute(adminAll, '/team')).toBe(true);
		expect(canAccessRoute(adminAll, '/branches')).toBe(true);
		expect(canAccessRoute(adminAll, '/settings')).toBe(true);
		expect(canAccessRoute(adminAll, '/checks')).toBe(true);
		expect(canAccessRoute(adminAll, '/training')).toBe(true);
	});
});

describe('canManageTargetUser', () => {
	it('prevents self-management for any role', () => {
		expect(
			canManageTargetUser(adminAll, { id: 'user-admin', role: 'admin', branchAccess: 'all' })
		).toBe(false);
		expect(
			canManageTargetUser(managerBattlefield, {
				id: 'user-mgr-bf',
				role: 'manager',
				branchAccess: 'battlefield'
			})
		).toBe(false);
	});

	it('allows active admin to manage any other user', () => {
		expect(
			canManageTargetUser(adminAll, {
				id: 'other-admin',
				role: 'admin',
				branchAccess: 'all'
			})
		).toBe(true);
		expect(
			canManageTargetUser(adminAll, {
				id: 'user-mgr-bf',
				role: 'manager',
				branchAccess: 'battlefield'
			})
		).toBe(true);
		expect(
			canManageTargetUser(inactiveAdmin, {
				id: 'user-staff-bf',
				role: 'staff',
				branchAccess: 'battlefield'
			})
		).toBe(false);
	});

	it('reserves user account management strictly for active admins', () => {
		expect(
			canManageTargetUser(managerBattlefield, {
				id: 'user-staff-bf',
				role: 'staff',
				branchAccess: 'battlefield'
			})
		).toBe(false);
		expect(
			canManageTargetUser(managerBattlefield, {
				id: 'user-staff-sh',
				role: 'staff',
				branchAccess: 'shawlands'
			})
		).toBe(false);
		expect(
			canManageTargetUser(managerBattlefield, {
				id: 'other-mgr',
				role: 'manager',
				branchAccess: 'battlefield'
			})
		).toBe(false);
		expect(
			canManageTargetUser(managerAllBranches, {
				id: 'user-staff-sh',
				role: 'staff',
				branchAccess: 'shawlands'
			})
		).toBe(false);
	});

	it('denies staff from managing anyone', () => {
		expect(
			canManageTargetUser(staffBattlefield, {
				id: 'other-staff',
				role: 'staff',
				branchAccess: 'battlefield'
			})
		).toBe(false);
	});
});
