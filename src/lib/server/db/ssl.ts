const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Resolve `postgres-js` SSL option following standard libpq `sslmode` conventions:
 * 1. Honor explicit `?sslmode=...` query param if present.
 * 2. Default to `false` for loopback hosts (local Docker / local Postgres).
 * 3. Default to `'require'` for all remote hosts (e.g., Supabase / production).
 */
export function resolvePostgresSsl(
	connectionString: string | undefined
): 'require' | 'prefer' | boolean | undefined {
	if (!connectionString) return undefined;

	try {
		const url = new URL(connectionString);
		const sslMode = url.searchParams.get('sslmode')?.toLowerCase();

		if (sslMode === 'disable') return false;
		if (sslMode === 'prefer') return 'prefer';
		if (sslMode === 'require' || sslMode === 'verify-ca' || sslMode === 'verify-full') {
			return 'require';
		}

		if (LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
			return false;
		}
	} catch {
		// Fall through to safe default if URL cannot be parsed
	}

	return 'require';
}
