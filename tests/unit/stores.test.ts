import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertStoreAccess, AuthorizationError, type StoreActor } from '#lib/server/auth/guards';

const {
	mockDbSelectLimit,
	mockDbTransaction,
	mockDbInsert,
	mockDbUpdate,
	mockDbDelete,
	mockSelectChain
} = vi.hoisted(() => {
	const selectLimit = vi.fn();
	const selectChain = {
		from: vi.fn(() => ({
			where: vi.fn(() => ({
				limit: selectLimit,
				orderBy: vi.fn(() => ({ limit: selectLimit }))
			})),
			orderBy: vi.fn(() => Promise.resolve([]))
		}))
	};
	return {
		mockDbSelectLimit: selectLimit,
		mockDbTransaction: vi.fn(),
		mockDbInsert: vi.fn(),
		mockDbUpdate: vi.fn(),
		mockDbDelete: vi.fn(),
		mockSelectChain: selectChain
	};
});

vi.mock('#lib/server/db', () => ({
	db: {
		select: vi.fn(() => mockSelectChain),
		transaction: mockDbTransaction,
		insert: mockDbInsert,
		update: mockDbUpdate,
		delete: mockDbDelete
	},
	schema: {
		branches: { id: 'id', name: 'name', companyName: 'company_name', location: 'location' },
		coldUnits: { id: 'id', branchId: 'branch_id', active: 'active', sortOrder: 'sort_order' },
		tempReadings: {
			id: 'id',
			branchId: 'branch_id',
			weekCommencing: 'week_commencing',
			dayKey: 'day_key',
			shift: 'shift',
			unitId: 'unit_id'
		},
		correctiveActions: {
			id: 'id',
			branchId: 'branch_id',
			weekCommencing: 'week_commencing',
			createdAt: 'created_at'
		},
		weeklyTempVerifications: {
			id: 'id',
			branchId: 'branch_id',
			weekCommencing: 'week_commencing'
		},
		bankTransactions: { txnDate: 'txn_date', externalTxnId: 'external_txn_id' },
		bankStatements: { periodStart: 'period_start' },
		chartOfAccounts: { code: 'code' },
		journalEntries: { isManual: 'is_manual' },
		journalLines: {},
		wdbWeeks: { branchId: 'branch_id', weekEnding: 'week_ending' },
		organisationSettings: { id: 'id' },
		checkTemplates: { id: 'id', branchId: 'branch_id', active: 'active', sortOrder: 'sort_order', title: 'title' },
		checkCompletions: { id: 'id', templateId: 'template_id', branchId: 'branch_id', checkDate: 'check_date', completedAt: 'completed_at' },
		orgSuppliers: { id: 'id', name: 'name', supplierGroup: 'supplier_group', active: 'active', sortOrder: 'sort_order' },
		bankClassificationRules: { id: 'id', matchPattern: 'match_pattern', priority: 'priority', active: 'active' },
		andonResolutions: {
			id: 'id',
			signalId: 'signal_id',
			branchId: 'branch_id',
			periodKey: 'period_key',
			status: 'status'
		},
		user: { id: 'id', email: 'email', role: 'role', name: 'name', active: 'active' },
		account: {}
	}
}));

vi.mock('#lib/server/stores/audit', () => ({
	writeAuditLog: vi.fn(() => Promise.resolve())
}));

import * as branchesStore from '#lib/server/stores/branches.store';
import * as checksStore from '#lib/server/stores/checks.store';
import * as financeStore from '#lib/server/stores/finance.store';
import * as fridgeStore from '#lib/server/stores/fridge.store';
import * as settingsStore from '#lib/server/stores/settings.store';
import * as teamStore from '#lib/server/stores/team.store';
import * as wdbStore from '#lib/server/stores/wdb.store';

const adminActor: StoreActor = {
	id: 'u-admin',
	name: 'Robert Blunn',
	email: 'g.robert.blunn@gmail.com',
	role: 'admin',
	branchAccess: 'all',
	active: true,
	customPermissions: {}
};

const managerBfActor: StoreActor = {
	id: 'u-mgr-bf',
	name: 'Callum Manager',
	email: 'callum@spillthebeans.local',
	role: 'manager',
	branchAccess: 'battlefield',
	active: true,
	customPermissions: {}
};

const staffBfActor: StoreActor = {
	id: 'u-staff-bf',
	name: 'Frontline Staff',
	email: 'staff@spillthebeans.local',
	role: 'staff',
	branchAccess: 'battlefield',
	active: true,
	customPermissions: {}
};

const inactiveActor: StoreActor = {
	...adminActor,
	id: 'u-inactive',
	active: false
};

async function expectHttpStatus(
	promise: Promise<unknown>,
	expectedStatus: number,
	textMatch?: RegExp
) {
	let caught: unknown;
	try {
		await promise;
	} catch (err) {
		caught = err;
	}
	expect(caught).toBeDefined();
	const httpErr = caught as { status?: number; body?: { message?: string } };
	expect(httpErr.status).toBe(expectedStatus);
	if (textMatch) {
		expect(httpErr.body?.message ?? '').toMatch(textMatch);
	}
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe('assertStoreAccess authorization guard', () => {
	it('throws AuthorizationError (401) for missing actor when throwHttpError is false', () => {
		expect(() => assertStoreAccess(null, { throwHttpError: false })).toThrow(AuthorizationError);
		try {
			assertStoreAccess(null, { throwHttpError: false });
		} catch (err) {
			expect(err).toBeInstanceOf(AuthorizationError);
			expect((err as AuthorizationError).status).toBe(401);
		}
	});

	it('throws AuthorizationError (403) for deactivated actors, missing permissions, or wrong branch', () => {
		expect(() =>
			assertStoreAccess(inactiveActor, {
				resource: 'fridge',
				action: 'read',
				throwHttpError: false
			})
		).toThrow(AuthorizationError);

		expect(() =>
			assertStoreAccess(staffBfActor, {
				resource: 'finance',
				action: 'pnl',
				throwHttpError: false
			})
		).toThrow(AuthorizationError);

		expect(() =>
			assertStoreAccess(managerBfActor, {
				resource: 'fridge',
				action: 'read',
				branchId: 'shawlands',
				throwHttpError: false
			})
		).toThrow(AuthorizationError);
	});

	it('permits authorized actors with matching role and branch scope', () => {
		expect(() =>
			assertStoreAccess(managerBfActor, {
				resource: 'wdb',
				action: 'edit',
				branchId: 'battlefield',
				throwHttpError: false
			})
		).not.toThrow();

		expect(() =>
			assertStoreAccess(adminActor, {
				resource: 'finance',
				action: 'bookkeepingPost',
				branchId: 'shawlands',
				throwHttpError: false
			})
		).not.toThrow();
	});
});

describe('store-level RBAC & branch isolation', () => {
	it('blocks staff from WDB and Finance stores before touching the database', async () => {
		await expectHttpStatus(wdbStore.listWdbWeeks(staffBfActor, 'battlefield'), 403);
		await expectHttpStatus(financeStore.getPnlOverview(staffBfActor), 403);
		await expectHttpStatus(teamStore.listUsers(staffBfActor), 403);
		expect(mockDbSelectLimit).not.toHaveBeenCalled();
	});

	it('blocks Battlefield manager from Shawlands fridge/WDB reads and from Finance P&L / Manual JE posting', async () => {
		await expectHttpStatus(
			fridgeStore.getFridgeWeekData(managerBfActor, 'shawlands', '2026-04-06'),
			403,
			/shawlands/i
		);
		await expectHttpStatus(wdbStore.listWdbWeeks(managerBfActor, 'shawlands'), 403, /shawlands/i);
		await expectHttpStatus(financeStore.getPnlOverview(managerBfActor), 403, /finance:pnl/i);
		await expectHttpStatus(
			financeStore.postManualJournalEntry(managerBfActor, {
				entryDate: '2026-04-06',
				book: 'accrual',
				reference: 'TEST',
				memo: 'Blocked manager JE',
				lines: [
					{ accountCode: '1010', description: 'DR', debitPence: 1000, creditPence: 0 },
					{ accountCode: '4010', description: 'CR', debitPence: 0, creditPence: 1000 }
				]
			}),
			403,
			/bookkeepingPost/i
		);
	});

	it('blocks managers from creating any user accounts (Owner/Admin only)', async () => {
		await expectHttpStatus(
			teamStore.createUser(managerBfActor, {
				name: 'New Staff',
				email: 'newstaff@spillthebeans.test',
				password: 'Password123!',
				role: 'staff',
				branchAccess: 'battlefield'
			}),
			403,
			/team:createStaff/i
		);

		await expectHttpStatus(
			teamStore.createUser(managerBfActor, {
				name: 'New Mgr',
				email: 'newmgr@spillthebeans.test',
				password: 'Password123!',
				role: 'manager',
				branchAccess: 'battlefield'
			}),
			403,
			/team:createStaff/i
		);
		expect(mockDbTransaction).not.toHaveBeenCalled();
	});
});

describe('fridgeStore HACCP Principle 5 validation', () => {
	it('rejects non-pass (caution/critical) temperature reading when actionTaken is empty before DB transaction', async () => {
		mockDbSelectLimit.mockResolvedValueOnce([
			{
				id: 'unit-fridge-1',
				branchId: 'battlefield',
				code: 'FRIDGE 1',
				name: 'Main Kitchen Prep',
				type: 'fridge',
				targetMin: '0.0',
				targetMax: '5.0',
				criticalLimit: '8.0',
				active: true
			}
		]);

		await expectHttpStatus(
			fridgeStore.logTempReading(staffBfActor, {
				branchId: 'battlefield',
				unitId: 'unit-fridge-1',
				weekCommencing: '2026-04-06',
				dayKey: 'Mon',
				shift: 'AM',
				tempC: 10.0,
				recordedTime: '08:15',
				initials: 'FS',
				actionTaken: '   '
			}),
			400,
			/HACCP Principle 5/i
		);
		expect(mockDbTransaction).not.toHaveBeenCalled();
	});

	it('rejects missing staff initials and non-finite temperatures before querying units', async () => {
		await expectHttpStatus(
			fridgeStore.logTempReading(staffBfActor, {
				branchId: 'battlefield',
				unitId: 'unit-fridge-1',
				weekCommencing: '2026-04-06',
				dayKey: 'Mon',
				shift: 'AM',
				tempC: Number.NaN,
				recordedTime: '08:15',
				initials: 'FS'
			}),
			400
		);

		await expectHttpStatus(
			fridgeStore.logTempReading(staffBfActor, {
				branchId: 'battlefield',
				unitId: 'unit-fridge-1',
				weekCommencing: '2026-04-06',
				dayKey: 'Mon',
				shift: 'AM',
				tempC: 3.5,
				recordedTime: '08:15',
				initials: '   '
			}),
			400,
			/initials/i
		);
		expect(mockDbSelectLimit).not.toHaveBeenCalled();
	});
});

describe('financeStore double-entry journal validation', () => {
	it('rejects unbalanced manual journal entries before any DB read or write', async () => {
		await expectHttpStatus(
			financeStore.postManualJournalEntry(adminActor, {
				entryDate: '2026-04-06',
				book: 'accrual',
				reference: 'UNBAL-1',
				memo: 'Should fail',
				lines: [
					{ accountCode: '1010', description: 'DR', debitPence: 5000, creditPence: 0 },
					{ accountCode: '4010', description: 'CR', debitPence: 0, creditPence: 4999 }
				]
			}),
			400,
			/Unbalanced journal entry/i
		);
		expect(mockDbTransaction).not.toHaveBeenCalled();
		expect(mockDbInsert).not.toHaveBeenCalled();
	});
});

describe('branchesStore dynamic branch RBAC & validation', () => {
	it('blocks non-admin users from creating, updating, or deleting branches', async () => {
		await expectHttpStatus(
			branchesStore.createBranch(managerBfActor, {
				name: 'West End',
				companyName: 'West End Ltd',
				location: 'Glasgow'
			}),
			403,
			/branches:manage/i
		);

		await expectHttpStatus(
			branchesStore.deleteBranch(staffBfActor, 'battlefield'),
			403,
			/branches:manage/i
		);
		expect(mockDbTransaction).not.toHaveBeenCalled();
	});

	it('rejects invalid branch slugs and reserved "all" slug', async () => {
		await expectHttpStatus(
			branchesStore.createBranch(adminActor, {
				id: 'all',
				name: 'All Stores',
				companyName: 'Test Ltd',
				location: 'Glasgow'
			}),
			400,
			/slug/i
		);

		await expectHttpStatus(
			branchesStore.createBranch(adminActor, {
				id: 'Invalid Slug!',
				name: 'Invalid',
				companyName: 'Test Ltd',
				location: 'Glasgow'
			}),
			400,
			/slug/i
		);
	});
});

describe('checksStore & settingsStore SaaS RBAC & validation', () => {
	it('blocks staff from creating recurring check templates and non-admins from updating org settings', async () => {
		await expectHttpStatus(
			checksStore.createCheckTemplate(staffBfActor, {
				branchId: 'battlefield',
				title: 'Opening Checklist',
				category: 'Operations',
				frequency: 'daily',
				checkType: 'pass_fail'
			}),
			403,
			/checks:manageTemplates/i
		);

		await expectHttpStatus(
			settingsStore.updateOrganisationSettings(managerBfActor, {
				orgName: 'Unauthorized Rename'
			}),
			403,
			/settings:manage/i
		);
	});

	it('requires corrective action on non-pass checks when template requires it', async () => {
		mockDbSelectLimit.mockResolvedValueOnce([
			{
				id: 'tpl-1',
				branchId: null,
				title: 'Probe Calibration',
				category: 'Food Safety',
				frequency: 'weekly',
				checkType: 'numeric',
				unitLabel: '°C',
				targetMin: '-1.00',
				targetMax: '1.00',
				checklistItems: [],
				requiresCorrectiveAction: true,
				active: true,
				sortOrder: 1
			}
		]);

		await expectHttpStatus(
			checksStore.logCheckCompletion(staffBfActor, {
				templateId: 'tpl-1',
				branchId: 'battlefield',
				checkDate: '2026-12-11',
				status: 'pass',
				numericValue: 4.5,
				correctiveAction: ''
			}),
			400,
			/corrective action/i
		);
		expect(mockDbInsert).not.toHaveBeenCalled();
	});
});
