import { json } from '@sveltejs/kit';
import { requirePermission } from '#lib/server/auth/guards';
import { DocumentScannerError, scanPayrollSummary } from '#lib/server/document-scanner';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	requirePermission(locals, 'finance', 'payroll');

	try {
		const fd = await request.formData();
		const file = fd.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return json({ error: 'Upload a payroll summary PDF or image first.' }, { status: 400 });
		}
		if (file.size > 12 * 1024 * 1024) {
			return json({ error: 'File must be under 12 MB.' }, { status: 400 });
		}

		const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
		const mimeType = file.type || 'application/pdf';
		const result = await scanPayrollSummary(base64, mimeType);
		return json({ ok: true, result });
	} catch (err) {
		if (err instanceof DocumentScannerError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to scan payroll summary.' },
			{ status: 500 }
		);
	}
};
