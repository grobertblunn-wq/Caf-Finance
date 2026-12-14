import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { getStaffDocumentFile } from '#lib/server/stores/staff-profile.store';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	const ctx = requirePermission(locals, 'team', 'read');
	const actor = toStoreActor(ctx.user);

	const file = await getStaffDocumentFile(actor, params.documentId);

	return new Response(new Uint8Array(file.buffer), {
		headers: {
			'Content-Type': file.mimeType,
			'Content-Disposition': `attachment; filename="${file.fileName.replace(/"/g, '')}"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
