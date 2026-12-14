import { json } from '@sveltejs/kit';
import { requirePermission } from '#lib/server/auth/guards';
import { DocumentScannerError, scanSupplierInvoice } from '#lib/server/document-scanner';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	requirePermission(locals, 'wdb', 'edit');

	try {
		const fd = await request.formData();
		const file = fd.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return json({ error: 'Upload or photograph a delivery note or invoice first.' }, { status: 400 });
		}
		if (file.size > 10 * 1024 * 1024) {
			return json({ error: 'File must be under 10 MB.' }, { status: 400 });
		}

		const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
		const mimeType = file.type || 'image/jpeg';
		const result = await scanSupplierInvoice(base64, mimeType);
		return json({ ok: true, result });
	} catch (err) {
		if (err instanceof DocumentScannerError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to scan invoice.' },
			{ status: 500 }
		);
	}
};
