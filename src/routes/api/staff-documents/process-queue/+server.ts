import { json } from '@sveltejs/kit';
import { requirePermission } from '#lib/server/auth/guards';
import { processStaffDocumentExtractionQueue } from '#lib/server/contract-extractor';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	requirePermission(locals, 'team', 'read');

	let documentId: string | undefined;
	try {
		const body = (await request.json()) as { documentId?: string };
		if (typeof body?.documentId === 'string' && body.documentId.trim()) {
			documentId = body.documentId.trim();
		}
	} catch {
		// empty body is fine — process all due jobs
	}

	const result = await processStaffDocumentExtractionQueue({ documentId, limit: 3 });
	return json({ ok: true, result });
};
