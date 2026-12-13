import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { hasPermission } from '#lib/permissions';
import { requireApiAuth } from '#lib/server/auth/guards';
import { scanZReadWithGemini, ZReadScannerError } from '#lib/server/zread-scanner';
import type { RequestHandler } from './$types';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 10;
const userScanTimestamps = new Map<string, number[]>();

const scanRequestSchema = z.object({
	imageBase64: z
		.string()
		.trim()
		.min(20, 'Image payload is empty or invalid')
		.max(7_000_000, 'Image or PDF exceeds the 5 MB upload limit'),
	mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
});

function checkUserRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
	const now = Date.now();
	const cutoff = now - RATE_WINDOW_MS;
	const recent = (userScanTimestamps.get(userId) ?? []).filter((ts) => ts > cutoff);

	if (recent.length >= RATE_MAX_REQUESTS) {
		const oldest = recent[0] ?? now;
		const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
		userScanTimestamps.set(userId, recent);
		return { allowed: false, retryAfterSec };
	}

	recent.push(now);
	userScanTimestamps.set(userId, recent);
	return { allowed: true, retryAfterSec: 0 };
}

export const POST: RequestHandler = async ({ locals, request }) => {
	const ctx = requireApiAuth(locals);

	if (!hasPermission(ctx.user, 'wdb', 'edit')) {
		error(403, 'You do not have permission to import Z-read figures');
	}

	const rate = checkUserRateLimit(ctx.user.id);
	if (!rate.allowed) {
		return json(
			{ error: 'Too many scan requests. Please wait a moment and try again.' },
			{
				status: 429,
				headers: { 'Retry-After': String(rate.retryAfterSec) }
			}
		);
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Invalid JSON request body.' }, { status: 400 });
	}

	const parsed = scanRequestSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{ error: parsed.error.issues[0]?.message ?? 'Invalid Z-read scan payload.' },
			{ status: 400 }
		);
	}

	try {
		const scan = await scanZReadWithGemini(parsed.data.imageBase64, parsed.data.mimeType);
		return json({ scan });
	} catch (err) {
		if (err instanceof ZReadScannerError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json(
			{ error: 'Failed to scan Z-read. Please try again or enter the figures manually.' },
			{ status: 500 }
		);
	}
};
