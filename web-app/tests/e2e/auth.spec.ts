import { expect, test } from '@playwright/test';
import { SEEDED_ACCOUNTS, signInAs, signOut } from './helpers';

test.describe('Authentication & Session Lifecycle', () => {
	test('redirects unauthenticated visitors from / to /auth/sign-in', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveURL(/\/auth\/sign-in/);
		await expect(page.getByRole('heading', { name: /Sign in to your account/i })).toBeVisible();
	});

	test('shows clear error message on invalid password without signing in', async ({ page }) => {
		await page.goto('/auth/sign-in');
		await page.locator('#email').fill(SEEDED_ACCOUNTS.admin.email);
		await page.locator('#password').fill('WrongPassword999!');
		await page.getByRole('button', { name: 'Sign In', exact: true }).click();

		await expect(page).toHaveURL(/\/auth\/sign-in/);
		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.locator('aside')).toHaveCount(0);
	});

	test('allows Admin sign-in, persists across reload, and revokes session on Sign Out', async ({
		page
	}) => {
		await signInAs(page, SEEDED_ACCOUNTS.admin.email, SEEDED_ACCOUNTS.admin.password);
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByRole('heading', { name: /Welcome back, Robert/i })).toBeVisible();

		// Session persists across hard reload
		await page.reload();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByRole('heading', { name: /Welcome back, Robert/i })).toBeVisible();

		// Sign out revokes session and redirects to sign-in
		await signOut(page);
		await expect(page).toHaveURL(/\/auth\/sign-in/);

		// Subsequent access to / is redirected back to sign-in
		await page.goto('/');
		await expect(page).toHaveURL(/\/auth\/sign-in/);
	});

	test('self-registration (/auth/sign-up) creates a Staff-scoped user blocked from Finance & Team', async ({
		page
	}) => {
		const uniqueEmail = `e2e-staff-${Date.now()}@spillthebeans.test`;

		await page.goto('/auth/sign-up');
		await page.locator('#name').fill('E2E Test Barista');
		await page.locator('#email').fill(uniqueEmail);
		await page.locator('#password').fill('E2eStaffPass2026!');
		await page.locator('#confirmPassword').fill('E2eStaffPass2026!');

		await Promise.all([
			page.waitForURL((url) => !url.pathname.startsWith('/auth/sign-up'), { timeout: 20_000 }),
			page.getByRole('button', { name: /Create Staff Account/i }).click()
		]);

		await expect(page).toHaveURL(/\/$/);
		await expect(page.locator('aside')).toContainText('Team Staff');

		// Self-registered user defaults to staff role: blocked from /finance/pnl and /team
		const pnlRes = await page.goto('/finance/pnl');
		expect(pnlRes?.status()).toBe(403);

		const teamRes = await page.goto('/team');
		expect(teamRes?.status()).toBe(403);

		// Cleanly sign out (globalTeardown deletes e2e-*@spillthebeans.test from Supabase)
		await page.goto('/');
		await signOut(page);
	});
});
