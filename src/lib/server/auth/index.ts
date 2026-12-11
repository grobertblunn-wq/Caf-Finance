import {
	BETTER_AUTH_SECRET,
	BETTER_AUTH_URL,
	DEPLOY_PRIME_URL,
	URL as NETLIFY_URL
} from '$app/env/private';
import { getRequestEvent } from '$app/server';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { admin } from 'better-auth/plugins';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { ac, roles } from '$lib/permissions';
import { db, schema } from '$lib/server/db';

const baseURL =
	BETTER_AUTH_URL ??
	process.env.BETTER_AUTH_URL ??
	NETLIFY_URL ??
	process.env.URL ??
	'http://localhost:5173';

const secret = BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;

function buildTrustedOrigins(): string[] {
	const origins = new Set<string>([
		'http://localhost:5173',
		'http://127.0.0.1:5173',
		'http://localhost:4173',
		'http://127.0.0.1:4173',
		'https://*.netlify.app'
	]);
	for (const candidate of [
		BETTER_AUTH_URL,
		process.env.BETTER_AUTH_URL,
		NETLIFY_URL,
		process.env.URL,
		DEPLOY_PRIME_URL,
		process.env.DEPLOY_PRIME_URL
	]) {
		if (candidate && candidate.trim()) {
			origins.add(candidate.trim().replace(/\/$/, ''));
		}
	}
	return [...origins];
}

export const auth = betterAuth({
	secret,
	baseURL,
	trustedOrigins: buildTrustedOrigins(),
	database: drizzleAdapter(db, {
		provider: 'pg',
		schema
	}),
	emailAndPassword: {
		enabled: true,
		autoSignIn: true
	},
	user: {
		additionalFields: {
			displayName: {
				type: 'string',
				required: false,
				defaultValue: ''
			},
			branchAccess: {
				type: 'string',
				required: false,
				defaultValue: 'battlefield'
			},
			jobTitle: {
				type: 'string',
				required: false,
				defaultValue: 'Server / Barista'
			},
			phone: {
				type: 'string',
				required: false,
				defaultValue: ''
			},
			active: {
				type: 'boolean',
				required: false,
				defaultValue: true
			},
			customPermissions: {
				type: 'string',
				required: false,
				input: false
			},
			legacyProfileId: {
				type: 'string',
				required: false,
				input: false
			}
		}
	},
	plugins: [
		admin({
			ac,
			roles,
			defaultRole: 'staff',
			adminRoles: ['admin']
		}),
		// Keep sveltekitCookies LAST so Better Auth sets cookies via SvelteKit's RequestEvent
		sveltekitCookies(getRequestEvent)
	]
});

export type BetterAuthInstance = typeof auth;
