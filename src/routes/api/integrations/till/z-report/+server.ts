import { isHttpError, json } from '@sveltejs/kit';
import { tillZReportPayloadSchema } from '#lib/domain/till-sync';
import { tillsStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 30;
const deviceRequestTimestamps = new Map<string, number[]>();

function extractBearerToken(request: Request): string | null {
	const header = request.headers.get('authorization') ?? '';
	const match = header.match(/^Bearer\s+(.+)$/i);
	return match?.[1]?.trim() || null;
}

function checkDeviceRateLimit(deviceId: string): { allowed: boolean; retryAfterSec: number } {
	const now = Date.now();
	const cutoff = now - RATE_WINDOW_MS;
	const recent = (deviceRequestTimestamps.get(deviceId) ?? []).filter((ts) => ts > cutoff);

	if (recent.length >= RATE_MAX_REQUESTS) {
		const oldest = recent[0] ?? now;
		const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
		deviceRequestTimestamps.set(deviceId, recent);
		return { allowed: false, retryAfterSec };
	}

	recent.push(now);
	deviceRequestTimestamps.set(deviceId, recent);
	return { allowed: true, retryAfterSec: 0 };
}

/**
 * GET /api/integrations/till/z-report
 * Lightweight authenticated ping so a till script can verify its token and confirm
 * which branch (e.g. Battlefield vs Shawlands) it is bound to before syncing.
 */
export const GET: RequestHandler = async ({ request }) => {
	const rawToken = extractBearerToken(request);
	if (!rawToken) {
		return json({ error: 'Missing Authorization: Bearer <token> header.' }, { status: 401 });
	}

	const auth = await tillsStore.authenticateTillToken(rawToken);
	if (!auth) {
		return json({ error: 'Invalid or revoked till token.' }, { status: 401 });
	}

	return json({
		ok: true,
		tillId: auth.device.id,
		tillName: auth.device.name,
		branchId: auth.device.branchId,
		branchName: auth.branchName,
		lastSeenAt: auth.device.lastSeenAt
	});
};

/**
 * POST /api/integrations/till/z-report
 * Secure machine-to-machine endpoint for pushing daily Z-report totals from a till.
 * The Bearer token authoritatively determines the branch (Battlefield vs Shawlands).
 */
export const POST: RequestHandler = async ({ request }) => {
	const rawToken = extractBearerToken(request);
	if (!rawToken) {
		return json({ error: 'Missing Authorization: Bearer <token> header.' }, { status: 401 });
	}

	const auth = await tillsStore.authenticateTillToken(rawToken);
	if (!auth) {
		return json({ error: 'Invalid or revoked till token.' }, { status: 401 });
	}

	const rate = checkDeviceRateLimit(auth.device.id);
	if (!rate.allowed) {
		return json(
			{ error: 'Rate limit exceeded for this till device. Try again shortly.' },
			{ status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
		);
	}

	let rawBody: unknown;
	try {
		rawBody = await request.json();
	} catch {
		return json({ error: 'Invalid JSON request body.' }, { status: 400 });
	}

	const parsed = tillZReportPayloadSchema.safeParse(rawBody);
	if (!parsed.success) {
		return json(
			{
				error: parsed.error.issues[0]?.message ?? 'Invalid Z-report payload.',
				issues: parsed.error.issues
			},
			{ status: 400 }
		);
	}

	try {
		const result = await tillsStore.ingestTillZReport(auth.device, auth.branchName, parsed.data);
		return json({ ok: true, ...result }, { status: 200 });
	} catch (err) {
		if (isHttpError(err)) {
			return json({ error: err.body?.message ?? 'Till sync rejected.' }, { status: err.status });
		}
		console.error('[till-sync] Failed to ingest Z-report:', err);
		return json({ error: 'Internal error saving Z-report.' }, { status: 500 });
	}
};
