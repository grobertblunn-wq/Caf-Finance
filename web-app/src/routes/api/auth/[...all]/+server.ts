import { toSvelteKitHandler } from 'better-auth/svelte-kit';
import { auth } from '$lib/server/auth';
import type { RequestHandler } from './$types';

const handler = toSvelteKitHandler(auth);

export const GET: RequestHandler = (event) => handler(event);
export const POST: RequestHandler = (event) => handler(event);
export const PATCH: RequestHandler = (event) => handler(event);
export const PUT: RequestHandler = (event) => handler(event);
export const DELETE: RequestHandler = (event) => handler(event);
