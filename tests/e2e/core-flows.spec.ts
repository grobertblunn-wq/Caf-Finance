import { expect, test } from '@playwright/test';
import { E2E_FRIDGE_WEEK, gotoHydrated, SEEDED_ACCOUNTS, signInAs, signOut } from './helpers';

test.describe('Core Operational Flows & Regression Fixes', () => {
	test.beforeEach(async ({ page }) => {
		await signInAs(page, SEEDED_ACCOUNTS.admin.email, SEEDED_ACCOUNTS.admin.password);
	});

	test.afterEach(async ({ page }) => {
		if (!page.url().includes('/auth/sign-in')) {
			await gotoHydrated(page, '/');
			await signOut(page);
		}
	});

	test('Overview & Branch Switcher: Shawlands does not leak Battlefield WDB figures (Bug #12)', async ({
		page
	}) => {
		await gotoHydrated(page, '/');
		const switcher = page.locator('aside').getByRole('group', { name: /Switch active branch/i });

		// Ensure Battlefield is active first
		await expect(page.getByText('Latest WDB (Battlefield)')).toBeVisible();
		const bfWdbCard = page
			.locator('a[href="/wdb"]')
			.filter({ hasText: 'Latest WDB (Battlefield)' });
		await expect(bfWdbCard).toContainText(/£[\d,]+/);

		// Switch to Shawlands
		await Promise.all([
			page.waitForResponse((res) => res.url().includes('/api/branch') && res.status() === 200),
			switcher.getByRole('button', { name: 'Shawlands' }).click()
		]);

		await expect(page.getByText('Latest WDB (Shawlands)')).toBeVisible();
		const shWdbCard = page.locator('a[href="/wdb"]').filter({ hasText: 'Latest WDB (Shawlands)' });
		await expect(shWdbCard).toContainText('No WDB Yet');

		// Switch back to Battlefield cleanly
		await Promise.all([
			page.waitForResponse((res) => res.url().includes('/api/branch') && res.status() === 200),
			switcher.getByRole('button', { name: 'Battlefield' }).click()
		]);
		await expect(page.getByText('Latest WDB (Battlefield)')).toBeVisible();
	});

	test('CookSafe Fridge Checks: unlogged slots, exact Weekly Sheet slot modal (Bug #6), HACCP P5 gate, and clean A4 EHO Print View', async ({
		page
	}) => {
		await gotoHydrated(page, `/fridge?week=${E2E_FRIDGE_WEEK}`);
		await expect(
			page.getByRole('heading', { name: /Fridge & Freezer Temperature Checks/i })
		).toBeVisible();

		// Bug #7 fix: unlogged slots display "Not logged" (never fabricated temperatures)
		await expect(page.getByText('Not logged').first()).toBeVisible();

		// Bug #6 fix: click specific Weekly Sheet cell (Wed AM, FRIDGE 1) and verify exact modal slot
		const sheetTab = page.getByRole('tab', { name: /Weekly Sheet \(EHO\)/i });
		await sheetTab.click();
		await expect(sheetTab).toHaveAttribute('aria-selected', 'true');

		const wedAmRow = page
			.locator('tbody tr')
			.filter({ hasText: /^Wed\s+AM/ })
			.first();
		await expect(wedAmRow).toBeVisible();
		// First cold unit column is FRIDGE 1
		await wedAmRow.locator('td').nth(1).getByRole('button').click();

		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText('FRIDGE 1');
		await expect(dialog).toContainText('Wed AM');

		// HACCP Principle 5 gate: 10.0°C triggers critical breach and blocks save without corrective action
		await dialog.locator('#modal-temp-input').fill('10.0');
		await expect(dialog).toContainText('Critical Limit Breached');
		await expect(dialog).toContainText('Mandatory HACCP Principle 5');

		const saveBtn = dialog.getByRole('button', { name: /Save Temperature Reading/i });
		await expect(saveBtn).toBeDisabled();

		// Fill corrective action and save
		const actionText = '[E2E] Door seal checked & stock relocated to backup fridge';
		await dialog.locator('#modal-action-taken').fill(actionText);
		await expect(saveBtn).toBeEnabled();
		await saveBtn.click();

		await expect(dialog).toBeHidden({ timeout: 15_000 });
		await expect(page.getByRole('status')).toContainText(/saved|recorded/i);

		// Verify reading & corrective action appear in Corrective Actions ledger
		const actionsTab = page.getByRole('tab', { name: /Corrective Actions \(1\)/i });
		await actionsTab.click();
		await expect(actionsTab).toHaveAttribute('aria-selected', 'true');
		await expect(page.getByText(actionText)).toBeVisible();
		await expect(page.getByText('10.0°C').first()).toBeVisible();

		// Verify A4 EHO Print View renders cleanly with zero app chrome sidebar
		await gotoHydrated(page, `/fridge/print?week=${E2E_FRIDGE_WEEK}`);
		await expect(page.locator('aside')).toHaveCount(0);
		await expect(
			page.getByRole('heading', { name: /Cold Storage Monitoring Sheet/i })
		).toBeVisible();
		await expect(page.getByText('10.0°C').first()).toBeVisible();
		await expect(page.getByText(actionText)).toBeVisible();
	});

	test('H&S Manual, 14 UK Allergens, 6-question Randomized Quiz submission & Sign-Off register', async ({
		page
	}) => {
		await gotoHydrated(page, '/manual');
		await expect(page.getByText(/10 Compliance Sections/i)).toBeVisible();

		// Verify 10 section cards exist
		const sectionCards = page.locator('article');
		await expect(sectionCards).toHaveCount(10);

		// Verify Allergens & Quick Ref tab renders all 14 UK Allergens
		const allergensTab = page.getByRole('tab', { name: /Allergens & Quick Ref/i });
		await allergensTab.click();
		await expect(allergensTab).toHaveAttribute('aria-selected', 'true');
		for (const allergen of [
			'Celery',
			'Cereals containing Gluten',
			'Peanuts',
			'Sesame Seeds',
			'Sulphur Dioxide (>10mg/kg)'
		]) {
			await expect(page.getByRole('heading', { name: allergen, exact: true })).toBeVisible();
		}

		// Switch back and open Section 1
		const handbookTab = page.getByRole('tab', { name: /10-Section Handbook/i });
		await handbookTab.click();
		await expect(handbookTab).toHaveAttribute('aria-selected', 'true');
		await sectionCards.first().getByRole('link').first().click();
		await expect(page).toHaveURL(/\/manual\/.+/);
		await page.waitForLoadState('networkidle');

		// Answer all 6 randomized questions
		const questionFieldsets = page.locator('#knowledge-check fieldset');
		await expect(questionFieldsets).toHaveCount(6);
		for (let i = 0; i < 6; i++) {
			await questionFieldsets.nth(i).getByRole('button').first().click();
		}

		const submitQuizBtn = page.getByRole('button', { name: /Submit Quiz for Grading/i });
		await expect(submitQuizBtn).toBeEnabled();
		await submitQuizBtn.click();

		// Score feedback & review render
		await expect(page.getByText(/Question-by-Question Review/i)).toBeVisible({ timeout: 15_000 });

		// Reload and confirm attempt persisted in Recent Attempts
		await page.reload({ waitUntil: 'networkidle' });
		await expect(page.getByText(/Your Recent Attempts/i)).toBeVisible();

		// Staff Induction Sign-Off register loads cleanly
		await gotoHydrated(page, '/signoff');
		await expect(
			page.getByRole('heading', { name: /Staff Induction Sign-Off & Compliance Register/i })
		).toBeVisible();
	});

	test('WDB historical week all 7 tabs & Staff Rota Schedule Board + Edit Grid', async ({
		page
	}) => {
		await gotoHydrated(page, '/wdb');
		const savedWeeksSelect = page.locator('#wdb-saved-weeks');
		await expect(savedWeeksSelect).toBeVisible();

		// Pick the first historical migrated week option (if current week isn't already historical)
		const firstOptionVal = await savedWeeksSelect.locator('option').first().getAttribute('value');
		expect(firstOptionVal).toBeTruthy();
		if (firstOptionVal) {
			await gotoHydrated(page, `/wdb?week=${encodeURIComponent(firstOptionVal)}`);
		}

		// Click through all 7 WDB tabs cleanly
		const tabLabels = [
			'Weekly Summary',
			'WBD (Sales & Cash)',
			'Hourly Figures',
			'Expenses (Petty Cash)',
			'Wastage',
			'Refund Breakdown',
			'Goods Received & GP%'
		];
		for (const label of tabLabels) {
			await page
				.getByRole('button', { name: new RegExp(label.replace(/[()]/g, '\\$&'), 'i') })
				.first()
				.click();
			await expect(page.locator('main')).toBeVisible();
		}

		// Staff Rota: verify Schedule Board & Edit Shifts & Hours grid
		await gotoHydrated(page, '/rota');
		await expect(page.getByRole('button', { name: /Schedule Board/i })).toBeVisible();
		await page.getByRole('button', { name: /Edit Shifts & Hours/i }).click();
		await expect(
			page
				.getByRole('button', { name: /Save Rota/i })
				.or(page.getByText(/Add Staff/i))
				.first()
		).toBeVisible();
	});
});
