import { json, error } from '@sveltejs/kit';
import { z } from 'zod';
import { requireApiAuth, toStoreActor } from '#lib/server/auth/guards';
import { checksStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

const bodySchema = z.object({
	issueId: z.string().trim().min(1),
	status: z.enum(['acknowledged', 'resolved']),
	resolutionNote: z.string().trim().max(500).optional()
});

export const POST: RequestHandler = async ({ locals, request }) => {
	const ctx = requireApiAuth(locals);
	const actor = toStoreActor(ctx.user);

	let raw: unknown;
	try {
		raw = await request.json();
	} catch {
		error(400, 'Invalid JSON body');
	}

	const parsed = bodySchema.safeParse(raw);
	if (!parsed.success) {
		error(400, parsed.error.issues[0]?.message ?? 'Invalid issue update payload');
	}

	const updated = await checksStore.updateTaskIssueStatus(actor, parsed.data);
	return json({ issue: updated });
};
