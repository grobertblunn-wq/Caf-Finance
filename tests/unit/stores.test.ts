import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertStoreAccess, AuthorizationError, type StoreActor } from '$lib/server/auth/guards';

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

vi.mock('$lib/server/db', () => ({
	db: {
		select: vi.fn(() => mockSelectChain),
		transaction: mockDbTransaction,
		insert: mockDbInsert,
		update: mockDbUpdate,
		delete: mockDbDelete
	},
	schema: {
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
		user: { id: 'id', email: 'email', role: 'role', name: 'name', active: 'active' },
		account: {}
	}
}));

vi.mock('$lib/server/stores/audit', () => ({
	writeAuditLog: vi.fn(() => Promise.resolve())
}));

import * as financeStore from '$lib/server/stores/finance.store';
import * as fridgeStore from '$lib/server/stores/fridge.store';
import * as teamStore from '$lib/server/stores/team.store';
import * as wdbStore from '$lib/server/stores/wdb.store';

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

	it('blocks managers from creating managers, admins, or cross-branch staff', async () => {
		await expectHttpStatus(
			teamStore.createUser(managerBfActor, {
				name: 'New Mgr',
				email: 'newmgr@spillthebeans.test',
				password: 'Password123!',
				role: 'manager',
				branchAccess: 'battlefield'
			}),
			403
		);

		await expectHttpStatus(
			teamStore.createUser(managerBfActor, {
				name: 'Shawlands Staff',
				email: 'shstaff@spillthebeans.test',
				password: 'Password123!',
				role: 'staff',
				branchAccess: 'shawlands'
			}),
			403,
			/battlefield/i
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
