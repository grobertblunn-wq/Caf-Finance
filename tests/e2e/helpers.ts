import { expect, type Page } from '@playwright/test';

export const SEEDED_ACCOUNTS = {
	admin: {
		email: 'g.robert.blunn@gmail.com',
		password: 'SpillTheBeans2026!',
		displayName: 'Graeme'
	},
	manager: {
		email: 'callum@spillthebeans.local',
		password: 'ManagerPass2026!',
		displayName: 'Callum'
	},
	staff: {
		email: 'staff@spillthebeans.local',
		password: 'StaffPass2026!'
	}
} as const;

export const E2E_FRIDGE_WEEK = '2099-01-05';

export async function gotoHydrated(page: Page, url: string): Promise<void> {
	await page.goto(url, { waitUntil: 'networkidle' });
}

export async function signInAs(page: Page, email: string, password: string): Promise<void> {
	await page.goto('/auth/sign-in', { waitUntil: 'networkidle' });
	await page.locator('#email').fill(email);
	await page.locator('#password').fill(password);
	await Promise.all([
		page.waitForURL((url) => !url.pathname.startsWith('/auth/sign-in'), { timeout: 20_000 }),
		page.getByRole('button', { name: 'Sign In', exact: true }).click()
	]);
	await page.waitForLoadState('networkidle');
	await expect(page.locator('aside')).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
	const signOutBtn = page.locator('aside').getByRole('button', { name: /Sign Out/i });
	await Promise.all([page.waitForURL(/\/auth\/sign-in/, { timeout: 20_000 }), signOutBtn.click()]);
}
