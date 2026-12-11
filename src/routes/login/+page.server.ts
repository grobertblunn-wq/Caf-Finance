import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const next = url.searchParams.get('next');
	const target = next ? `/auth/sign-in?next=${encodeURIComponent(next)}` : '/auth/sign-in';
	redirect(303, target);
};
