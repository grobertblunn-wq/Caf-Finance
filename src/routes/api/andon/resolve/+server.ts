import { error, isHttpError, json } from '@sveltejs/kit';
import { z } from 'zod';
import { requireApiAuth, toStoreActor } from '#lib/server/auth/guards';
import { andonStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

const resolveSchema = z.object({
	signalId: z.string().trim().min(1).max(64),
	branchId: z.string().trim().min(1).max(64),
	periodKey: z.string().trim().min(1).max(32),
	status: z.enum(['acknowledged', 'resolved', 'snoozed']),
	severityAtLog: z.enum(['caution', 'critical']),
	actionTaken: z.string().trim().min(3, 'Please enter at least 3 characters').max(400),
	ownerName: z.string().trim().max(80).optional(),
	snoozeDays: z.number().int().min(1).max(30).optional()
});

const reopenSchema = z.object({
	id: z.string().uuid()
});

export const POST: RequestHandler = async ({ request, locals }) => {
	const ctx = requireApiAuth(locals);
	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		error(400, 'Invalid request body');
	}

	const parsed = resolveSchema.safeParse(rawBody);
	if (!parsed.success) {
		error(400, parsed.error.issues[0]?.message ?? 'Invalid alert update details');
	}

	try {
		const resolution = await andonStore.resolveAndonSignal(toStoreActor(ctx.user), parsed.data);
		return json({ ok: true, resolution });
	} catch (err) {
		if (isHttpError(err)) throw err;
		error(400, err instanceof Error ? err.message : 'Unable to save action log');
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const ctx = requireApiAuth(locals);
	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		error(400, 'Invalid request body');
	}

	const parsed = reopenSchema.safeParse(rawBody);
	if (!parsed.success) {
		error(400, 'Valid alert ID is required');
	}

	try {
		await andonStore.reopenAndonSignal(toStoreActor(ctx.user), parsed.data.id);
		return json({ ok: true });
	} catch (err) {
		if (isHttpError(err)) throw err;
		error(400, err instanceof Error ? err.message : 'Unable to reopen alert');
	}
};
