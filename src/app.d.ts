import type { BranchId } from '#lib/domain/types';
import type { AppSession, AppUser } from '#lib/server/auth/guards';

// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			user: AppUser | null;
			session: AppSession | null;
			activeBranch: BranchId;
		}
	}
}

export {};
