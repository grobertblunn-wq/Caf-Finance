import { describe, expect, it } from 'vitest';
import {
	computePettyCashRowHash,
	extractRawDataFromDashboardHtml,
	mapLegacyBranchId,
	mapLegacyBranchScope,
	mapLegacyTierToRole,
	mapSupplierGroup,
	normalizeAuditSeverity,
	normalizeDayKey,
	transformDailyArraysToFigures,
	transformGeneralJournalRows,
	transformHourlyGridToMap,
	transformLegacyAuditEntry,
	transformLegacyProfile,
	transformRotaStaffRows
} from '#lib/domain/migration-transforms';

describe('extractRawDataFromDashboardHtml', () => {
	it('extracts nested JSON object even when string literals contain braces and escaped quotes', () => {
		const html = `
			<!doctype html>
			<script>
				const OTHER = 1;
				const RAW_DATA = {"excluded":[{"file":"a\\"{b}.pdf","account":"RBS","reason":"dup"}],"wdb":{"hourLabels":["08:00-09:00"],"weeks":[]}};
				console.log(RAW_DATA);
			</script>
		`;
		const parsed = extractRawDataFromDashboardHtml(html);
		expect(parsed.excluded).toHaveLength(1);
		expect(parsed.excluded?.[0].file).toBe('a"{b}.pdf');
		expect(parsed.wdb?.hourLabels).toEqual(['08:00-09:00']);
	});

	it('throws when RAW_DATA marker is missing or unterminated', () => {
		expect(() => extractRawDataFromDashboardHtml('<html>no data</html>')).toThrow(/RAW_DATA/);
		expect(() => extractRawDataFromDashboardHtml('const RAW_DATA = {"a": 1')).toThrow(
			/Unterminated/
		);
	});
});

describe('legacy profile & audit transforms', () => {
	it('maps legacy tiers and branch scopes cleanly', () => {
		expect(mapLegacyTierToRole('owner', true)).toBe('admin');
		expect(mapLegacyTierToRole('admin', false)).toBe('admin');
		expect(mapLegacyTierToRole('manager', false)).toBe('manager');
		expect(mapLegacyTierToRole('staff', false)).toBe('staff');
		expect(mapLegacyTierToRole(undefined, false)).toBe('staff');

		expect(mapLegacyBranchScope('ALL')).toBe('all');
		expect(mapLegacyBranchScope('shawlands')).toBe('shawlands');
		expect(mapLegacyBranchScope('other')).toBe('battlefield');
		expect(mapLegacyBranchId('Shawlands')).toBe('shawlands');
		expect(mapLegacyBranchId('all')).toBe('battlefield');
	});

	it('transforms owner, manager (with finance perms mapping wdb->wdbAnalytics), and staff profiles', () => {
		const owner = transformLegacyProfile({
			id: 'p-owner',
			name: 'Robert Blunn',
			tier: 'owner',
			isOwner: true,
			branch: 'battlefield',
			email: 'G.ROBERT.BLUNN@GMAIL.COM',
			jobTitle: 'Owner'
		});
		expect(owner.role).toBe('admin');
		expect(owner.branchAccess).toBe('all');
		expect(owner.email).toBe('g.robert.blunn@gmail.com');
		expect(owner.displayName).toBe('Robert');

		const manager = transformLegacyProfile({
			id: 'p-mgr',
			name: 'Callum Smith',
			tier: 'manager',
			branch: 'battlefield',
			perms: { wdb: true, menu: true, pnl: false, bookkeepingPost: true }
		});
		expect(manager.role).toBe('manager');
		expect(manager.email).toBe('callum@spillthebeans.local');
		expect(manager.customPermissions).toEqual({ wdbAnalytics: true, menu: true });

		const staff = transformLegacyProfile(
			{
				id: 'p-staff',
				name: 'Alex Jones',
				tier: 'staff',
				branch: 'shawlands',
				perms: { pnl: true }
			},
			{ 'p-staff': 'alex@spillthebeans.local' }
		);
		expect(staff.role).toBe('staff');
		expect(staff.email).toBe('alex@spillthebeans.local');
		expect(staff.branchAccess).toBe('shawlands');
		expect(staff.customPermissions).toEqual({});
	});

	it('transforms legacy audit entries and resolves actorUserId from map', () => {
		expect(normalizeAuditSeverity('security')).toBe('security');
		expect(normalizeAuditSeverity('warning')).toBe('warning');
		expect(normalizeAuditSeverity('admin')).toBe('admin');
		expect(normalizeAuditSeverity('unknown')).toBe('info');

		const map = new Map([['p-owner', 'u-123']]);
		const transformed = transformLegacyAuditEntry(
			{
				id: 'aud-1',
				timestamp: '2026-03-01T09:30:00.000Z',
				eventType: 'profile_created',
				severity: 'admin',
				actorId: 'p-owner',
				actorName: 'Robert Blunn',
				actorTier: 'owner',
				branch: 'all',
				targetName: 'Callum',
				detail: 'Created manager profile'
			},
			map
		);
		expect(transformed.actorUserId).toBe('u-123');
		expect(transformed.branch).toBe('all');
		expect(transformed.occurredAt.toISOString()).toBe('2026-03-01T09:30:00.000Z');
		expect(transformed.metadata).toEqual({ legacyActorTier: 'owner' });
	});
});

describe('transformGeneralJournalRows', () => {
	it('groups lines by JournalID, sets book=both for BANK and accrual for PAYROLL, and verifies integer pence balance', () => {
		const entries = transformGeneralJournalRows([
			{
				JournalID: 'JE-0001',
				Date: '2026-01-15',
				Source: 'BANK',
				Reference: 'RBS-1',
				AccountCode: '1010',
				Description: 'Card takings',
				Debit: '500.25',
				Credit: '0'
			},
			{
				JournalID: 'JE-0001',
				Date: '2026-01-15',
				Source: 'BANK',
				Reference: 'RBS-1',
				AccountCode: '4010',
				Description: 'Sales revenue',
				Debit: '0',
				Credit: '500.25'
			},
			{
				JournalID: 'JE-0002',
				Date: '2026-01-31',
				Source: 'PAYROLL',
				Reference: 'PAY-JAN',
				AccountCode: '6100',
				Description: 'Gross wages',
				Debit: '1200.00',
				Credit: '0'
			},
			{
				JournalID: 'JE-0002',
				Date: '2026-01-31',
				Source: 'PAYROLL',
				Reference: 'PAY-JAN',
				AccountCode: '2200',
				Description: 'Wages payable',
				Debit: '0',
				Credit: '1200.00'
			}
		]);

		expect(entries).toHaveLength(2);
		expect(entries[0].book).toBe('both');
		expect(entries[0].lines[0].debitPence).toBe(50025);
		expect(entries[0].lines[1].creditPence).toBe(50025);
		expect(entries[1].book).toBe('accrual');
		expect(entries[1].isManual).toBe(false);
	});

	it('throws immediately on an unbalanced CSV journal entry', () => {
		expect(() =>
			transformGeneralJournalRows([
				{
					JournalID: 'JE-BAD',
					Date: '2026-01-15',
					Source: 'BANK',
					Reference: 'BAD',
					AccountCode: '1010',
					Description: 'DR',
					Debit: '100.00',
					Credit: '0'
				},
				{
					JournalID: 'JE-BAD',
					Date: '2026-01-15',
					Source: 'BANK',
					Reference: 'BAD',
					AccountCode: '4010',
					Description: 'CR',
					Debit: '0',
					Credit: '99.99'
				}
			])
		).toThrow(/JE-BAD/);
	});
});

describe('WDB petty cash, goods, daily/hourly, and rota transforms', () => {
	it('generates deterministic idempotent SHA-256 petty cash row hashes', () => {
		const row = {
			we: '2026-03-08',
			store: 'Battlefield',
			dt: '2026-03-04',
			day: 'Wed',
			desc: 'Milk top-up',
			cat: 'Dairy',
			cost: '12.5'
		};
		const h1 = computePettyCashRowHash(row, 0);
		const h2 = computePettyCashRowHash({ ...row, store: ' battlefield ', cost: '12.50' }, 0);
		const h3 = computePettyCashRowHash(row, 1);

		expect(h1).toHaveLength(64);
		expect(h1).toBe(h2);
		expect(h1).not.toBe(h3);
	});

	it('normalizes day keys and supplier groups', () => {
		expect(normalizeDayKey('Wednesday')).toBe('Wed');
		expect(normalizeDayKey('sun')).toBe('Sun');
		expect(normalizeDayKey('unknown')).toBe('Mon');

		expect(mapSupplierGroup('Food & Drink')).toBe('food');
		expect(mapSupplierGroup('Non-Food / Packaging')).toBe('nonfood');
	});

	it('hydrates daily arrays and hourly grids cleanly', () => {
		expect(
			transformDailyArraysToFigures({
				id: 'w1',
				store: 'battlefield',
				src: 'excel',
				we: '2026-03-08',
				ws: '2026-03-02',
				m: '2026-03',
				file: 'w.xlsx',
				hs: false
			})
		).toBeNull();

		const figs = transformDailyArraysToFigures({
			id: 'w2',
			store: 'battlefield',
			src: 'excel',
			we: '2026-03-08',
			ws: '2026-03-02',
			m: '2026-03',
			file: 'w.xlsx',
			hs: true,
			dS: [100, 200, 300, 400, 500, 600, 700],
			dC: [80, 150, 250, 300, 400, 500, 600],
			dK: [20, 50, 50, 100, 100, 100, 100],
			dFc: [110, 210, 310, 410, 510, 610, 710]
		});
		expect(figs?.salesVat.Mon).toBe(100);
		expect(figs?.salesVat.Sun).toBe(700);
		expect(figs?.cardTakings.Fri).toBe(400);
		expect(figs?.actualCashBanked.Tue).toBe(50);

		const hourly = transformHourlyGridToMap([[10, 20, 30, 40, 50, 60, 70]], ['08:00-09:00']);
		expect(hourly?.['08:00-09:00'].Wed).toBe(30);
		expect(transformHourlyGridToMap([], ['08:00-09:00'])).toBeNull();
	});

	it('transforms rota rows, deduplicates duplicate names, and preserves exact historical totals when source differs', () => {
		const rows = transformRotaStaffRows([
			{
				n: 'Callum',
				sh: ['08:00-16:00', '08:00-16:00', 'OFF', '', '', '', ''],
				fc: 16,
				ac: 15
			},
			{
				n: 'Callum',
				sh: ['custom', '', '', '', '', '', ''],
				fc: 12,
				ac: 10
			}
		]);

		expect(rows).toHaveLength(2);
		expect(rows[0].staffName).toBe('Callum');
		expect(rows[1].staffName).toBe('Callum #2');

		// Row 0: parsed = 16h, fc = 16h (unchanged), ac = 15h (scaled cleanly to sum to 15)
		expect(rows[0].forecastHrs.Mon + rows[0].forecastHrs.Tue).toBe(16);
		expect(rows[0].actualHrs.Mon + rows[0].actualHrs.Tue).toBe(15);

		// Row 1: unparseable shift falls back to placing exact totals on Mon
		expect(rows[1].forecastHrs.Mon).toBe(12);
		expect(rows[1].actualHrs.Mon).toBe(10);
	});
});
