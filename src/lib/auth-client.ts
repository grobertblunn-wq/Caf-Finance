import { adminClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/svelte';
import { ac, roles } from '$lib/permissions';

export const authClient = createAuthClient({
	plugins: [
		adminClient({
			ac,
			roles
		})
	]
});
