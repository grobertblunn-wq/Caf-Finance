import { building } from '$app/env';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { resolveActiveBranch } from '#lib/permissions';
import { auth } from '#lib/server/auth';
import { resolveSessionFromHeaders } from '#lib/server/auth/session';
import { branchesStore } from '#lib/server/stores';

const BRANCH_COOKIE_NAME = 'stb_branch';

function isPublicPath(pathname: string): boolean {
	return (
		pathname.startsWith('/api/auth/') ||
		pathname === '/api/auth' ||
		pathname.startsWith('/api/integrations/till/') ||
		pathname.startsWith('/auth/') ||
		pathname === '/login' ||
		pathname === '/favicon.ico' ||
		pathname.startsWith('/_app/')
	);
}

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = null;
	event.locals.session = null;
	event.locals.activeBranch = '';

	if (!building) {
		if (event.url.pathname.startsWith('/api/auth')) {
			return svelteKitHandler({ event, resolve, auth, building });
		}

		const resolved = await resolveSessionFromHeaders(event.request.headers);

		if (resolved.status === 'inactive') {
			if (event.url.pathname.startsWith('/api/')) {
				return new Response(JSON.stringify({ error: 'Account deactivated' }), {
					status: 403,
					headers: { 'content-type': 'application/json' }
				});
			}
			if (!isPublicPath(event.url.pathname)) {
				redirect(303, '/auth/sign-in?reason=inactive');
			}
		} else if (resolved.status === 'authenticated' && resolved.user && resolved.session) {
			event.locals.user = resolved.user;
			event.locals.session = resolved.session;
			const branchIds = await branchesStore.listBranchIds();
			event.locals.activeBranch = resolveActiveBranch(
				resolved.user,
				event.cookies.get(BRANCH_COOKIE_NAME),
				branchIds
			);
		}

		if (!event.locals.user && !isPublicPath(event.url.pathname)) {
			if (event.url.pathname.startsWith('/api/')) {
				return new Response(JSON.stringify({ error: 'Unauthorized' }), {
					status: 401,
					headers: { 'content-type': 'application/json' }
				});
			}
			const next = `${event.url.pathname}${event.url.search}`;
			redirect(303, `/auth/sign-in?next=${encodeURIComponent(next)}`);
		}
	}

	return svelteKitHandler({ event, resolve, auth, building });
};
