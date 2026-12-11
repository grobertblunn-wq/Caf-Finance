import { expect, test } from '@playwright/test';
import { SEEDED_ACCOUNTS, signInAs, signOut } from './helpers';

test.describe('Role-Based Access Control (RBAC) & Branch Isolation', () => {
	test('Staff role: frontline routes work, Finance/WDB/Team hidden in nav and return HTTP 403', async ({
		page
	}) => {
		await signInAs(page, SEEDED_ACCOUNTS.staff.email, SEEDED_ACCOUNTS.staff.password);

		// Sidebar hides Finance, WDB, and Team links
		const nav = page.locator('aside nav');
		await expect(nav.getByRole('link', { name: /Overview/i })).toBeVisible();
		await expect(nav.getByRole('link', { name: /Fridge & Freezer/i })).toBeVisible();
		await expect(nav.getByRole('link', { name: /H&S Manual/i })).toBeVisible();
		await expect(nav.getByRole('link', { name: /Staff Sign-Off/i })).toBeVisible();
		await expect(nav.getByRole('link', { name: /Staff Rota/i })).toBeVisible();

		await expect(nav.getByRole('link', { name: /Weekly Day Book/i })).toHaveCount(0);
		await expect(nav.getByRole('link', { name: /Business & Finance/i })).toHaveCount(0);
		await expect(nav.getByRole('link', { name: /Team & Roles/i })).toHaveCount(0);

		// Allowed frontline pages load 200
		for (const route of ['/fridge', '/manual', '/signoff', '/rota']) {
			const res = await page.goto(route);
			expect(res?.status(), `Expected 200 for staff on ${route}`).toBe(200);
		}

		// Rota is view-only: Schedule Board visible, Edit Shifts & Hours hidden
		await expect(page.getByRole('button', { name: /Schedule Board/i })).toBeVisible();
		await expect(page.getByRole('button', { name: /Edit Shifts & Hours/i })).toHaveCount(0);

		// Restricted server routes return HTTP 403
		for (const forbidden of ['/wdb', '/finance/pnl', '/team', '/api/export/audit-logs']) {
			const res = await page.goto(forbidden);
			expect(res?.status(), `Expected 403 for staff on ${forbidden}`).toBe(403);
		}

		await page.goto('/');
		await signOut(page);
	});

	test('Manager role: Battlefield-locked, WDB & Rota Edit & Team allowed, Audit Log & P&L/Books blocked (403)', async ({
		page
	}) => {
		await signInAs(page, SEEDED_ACCOUNTS.manager.email, SEEDED_ACCOUNTS.manager.password);

		// Sidebar shows locked Battlefield branch
		await expect(page.locator('aside')).toContainText('Battlefield Branch');
		await expect(page.locator('aside')).toContainText('Locked');

		// Cross-branch switch API rejected with 403
		const switchRes = await page.request.post('/api/branch', {
			data: { branch: 'shawlands' }
		});
		expect(switchRes.status()).toBe(403);

		// Operational modules allowed
		for (const route of ['/fridge', '/wdb', '/manual', '/signoff']) {
			const res = await page.goto(route);
			expect(res?.status(), `Expected 200 for manager on ${route}`).toBe(200);
		}

		// Rota includes Edit mode for managers
		const rotaRes = await page.goto('/rota');
		expect(rotaRes?.status()).toBe(200);
		await expect(page.getByRole('button', { name: /Edit Shifts & Hours/i })).toBeVisible();

		// Team allowed, but Admin-only Audit Log tab is hidden
		const teamRes = await page.goto('/team');
		expect(teamRes?.status()).toBe(200);
		await expect(page.getByRole('tab', { name: /Team & Roles/i })).toBeVisible();
		await expect(page.getByRole('tab', { name: /Access & Activity Audit Log/i })).toHaveCount(0);

		// Default manager allowed /finance/wdb but blocked from /finance/pnl and /finance/bookkeeping
		const wdbFinRes = await page.goto('/finance/wdb');
		expect(wdbFinRes?.status()).toBe(200);

		for (const forbidden of ['/finance/pnl', '/finance/bookkeeping', '/api/export/audit-logs']) {
			const res = await page.goto(forbidden);
			expect(res?.status(), `Expected 403 for manager on ${forbidden}`).toBe(403);
		}

		await page.goto('/');
		await signOut(page);
	});

	test('Admin role: full access to branch switcher, Team & Audit Log, and all 12 Finance tabs', async ({
		page
	}) => {
		await signInAs(page, SEEDED_ACCOUNTS.admin.email, SEEDED_ACCOUNTS.admin.password);

		// Branch switcher buttons visible
		const switcher = page.locator('aside').getByRole('group', { name: /Switch active branch/i });
		await expect(switcher.getByRole('button', { name: 'Battlefield' })).toBeVisible();
		await expect(switcher.getByRole('button', { name: 'Shawlands' })).toBeVisible();

		// Team & Audit Log visible
		const teamRes = await page.goto('/team');
		expect(teamRes?.status()).toBe(200);
		await expect(page.getByRole('tab', { name: /Access & Activity Audit Log/i })).toBeVisible();

		// All 12 Finance tabs return HTTP 200
		const financeTabs = [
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
		for (const tab of financeTabs) {
			const res = await page.goto(`/finance/${tab}`);
			expect(res?.status(), `Expected 200 for admin on /finance/${tab}`).toBe(200);
		}

		await signOut(page);
	});
});
