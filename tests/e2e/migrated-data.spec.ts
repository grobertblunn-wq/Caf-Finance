import { expect, test } from '@playwright/test';
import { SEEDED_ACCOUNTS, signInAs, signOut } from './helpers';

test.describe('Day-One Migrated Legacy Financial & Operational Data Verification', () => {
	test.beforeEach(async ({ page }) => {
		await signInAs(page, SEEDED_ACCOUNTS.admin.email, SEEDED_ACCOUNTS.admin.password);
	});

	test.afterEach(async ({ page }) => {
		if (!page.url().includes('/auth/sign-in')) {
			await signOut(page);
		}
	});

	test('/finance/pnl renders migrated TTM (Nov 2025–Oct 2026) Money In & Out KPIs and monthly matrix', async ({
		page
	}) => {
		await page.goto('/finance/pnl');
		await expect(
			page.getByRole('button', { name: /TTM \(12 Complete: Nov 2025–Oct 2026\)/i })
		).toBeVisible();
		await expect(page.getByText('TTM Trading Money In')).toBeVisible();
		await expect(page.locator('table').first()).toBeVisible();
		await expect(page.locator('tbody tr').first()).toBeVisible();
	});

	test('/finance/wdb renders 61+ migrated WDB weeks and hourly sales heatmap', async ({ page }) => {
		await page.goto('/finance/wdb', { waitUntil: 'networkidle' });
		await expect(page.locator('option', { hasText: /All Branches \(6[1-9] wks\)/ })).toBeAttached();
		await expect(page.getByText(/Heatmap|Hourly/i).first()).toBeVisible();
	});

	test('/finance/menu renders all 64 migrated menu items', async ({ page }) => {
		await page.goto('/finance/menu', { waitUntil: 'networkidle' });
		await expect(page.getByText('Menu Items Tracked')).toBeVisible();
		await expect(page.getByText('64 / 64')).toBeVisible();
	});

	test('/finance/debt renders 7 migrated creditors and 60-month payoff simulator', async ({
		page
	}) => {
		await page.goto('/finance/debt', { waitUntil: 'networkidle' });
		await expect(page.getByText('Total Company Debt')).toBeVisible();
		await expect(page.getByText(/7 creditors/i)).toBeVisible();
		await expect(page.getByText(/Avalanche/i).first()).toBeVisible();
	});

	test('/finance/payroll renders 27 payroll runs and 10 holiday balances (£8,608.44)', async ({
		page
	}) => {
		await page.goto('/finance/payroll', { waitUntil: 'networkidle' });
		await expect(page.getByText(/All Tax Years \(27 runs\)/i)).toBeAttached();
		await expect(page.getByText('£8,608.44').first()).toBeVisible();
	});

	test('/finance/ledger renders 1,612 migrated RBS bank transactions with working search filter', async ({
		page
	}) => {
		await page.goto('/finance/ledger', { waitUntil: 'networkidle' });
		await expect(page.getByText('Matching Transactions')).toBeVisible();
		await expect(page.getByText('1,612', { exact: true }).first()).toBeVisible();

		// Apply a live search filter and confirm server-side filtering narrows results
		await page.locator('input[name="q"]').fill('RBS');
		await page.getByRole('button', { name: 'Apply' }).click();
		await expect(page).toHaveURL(/q=RBS/);
		await expect(page.getByText('1,612', { exact: true })).toHaveCount(0);
	});

	test('/finance/bookkeeping renders 12-point verification matrix (CHK-01..CHK-12) and balanced Trial Balance across 36 accounts', async ({
		page
	}) => {
		await page.goto('/finance/bookkeeping', { waitUntil: 'networkidle' });
		await expect(page.getByText('BALANCED', { exact: true })).toBeVisible();
		await expect(page.getByText(/36 UK FRS 105 GL accounts active/i)).toBeVisible();
		await expect(page.getByText('CHK-01', { exact: true })).toBeVisible();
		await expect(page.getByText('CHK-12', { exact: true })).toBeVisible();

		// Switch to Trial Balance sub-tab and confirm DR === CR table renders
		await page.getByRole('button', { name: /2\. Trial Balance/i }).click();
		await expect(page.locator('table').first()).toBeVisible();
	});

	test('/finance/audit renders 14 RBS statements, closing £8,507.62, and 5 excluded files', async ({
		page
	}) => {
		await page.goto('/finance/audit', { waitUntil: 'networkidle' });
		await expect(page.getByText('14 Statements', { exact: true })).toBeVisible();
		await expect(page.getByText('100% Penny Exact')).toBeVisible();
		await expect(page.getByText('£8,507.62').first()).toBeVisible();
		await expect(page.getByText('5 Files', { exact: true })).toBeVisible();
	});
});
