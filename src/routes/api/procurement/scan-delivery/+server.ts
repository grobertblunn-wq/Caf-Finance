import { json } from '@sveltejs/kit';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { DocumentScannerError } from '#lib/server/document-scanner';
import { procurementStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const ctx = requirePermission(locals, 'procurement', 'receiveDelivery');
	const actor = toStoreActor(ctx.user);

	try {
		const fd = await request.formData();
		const branchId = String(fd.get('branchId') || locals.activeBranch || 'battlefield').trim();
		const purchaseOrderId = String(fd.get('purchaseOrderId') || '').trim() || null;
		const cooksafeStatusRaw = String(fd.get('cooksafeStatus') || 'na').trim();
		const cooksafeStatus = (['na', 'pass', 'caution', 'rejected'].includes(cooksafeStatusRaw)
			? cooksafeStatusRaw
			: 'na') as 'na' | 'pass' | 'caution' | 'rejected';
		const cooksafeTempRaw = String(fd.get('cooksafeTempC') || '').trim();
		const cooksafeTempC =
			cooksafeTempRaw !== '' && Number.isFinite(Number(cooksafeTempRaw))
				? Number(cooksafeTempRaw)
				: null;
		const cooksafeNotes = String(fd.get('cooksafeNotes') || '').trim();
		const sourceRaw = String(fd.get('source') || 'camera').trim();
		const source = (['camera', 'upload'].includes(sourceRaw) ? sourceRaw : 'camera') as
			| 'camera'
			| 'upload';

		const rawFiles = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
		if (rawFiles.length === 0) {
			const single = fd.get('file');
			if (single instanceof File && single.size > 0) rawFiles.push(single);
		}
		if (rawFiles.length === 0) {
			return json({ error: 'Photograph or upload at least one invoice page.' }, { status: 400 });
		}
		if (rawFiles.length > 6) {
			return json({ error: 'Maximum 6 pages per invoice scan.' }, { status: 400 });
		}

		const files: Array<{ fileName: string; mimeType: string; buffer: Buffer }> = [];
		for (const file of rawFiles) {
			if (file.size > 10 * 1024 * 1024) {
				return json({ error: `${file.name} exceeds the 10 MB limit.` }, { status: 400 });
			}
			files.push({
				fileName: file.name || 'delivery-invoice.jpg',
				mimeType: file.type || 'image/jpeg',
				buffer: Buffer.from(await file.arrayBuffer())
			});
		}

		const result = await procurementStore.createInvoiceFromScan(actor, {
			branchId,
			files,
			purchaseOrderId,
			cooksafeTempC,
			cooksafeStatus,
			cooksafeNotes,
			source
		});

		return json({ ok: true, ...result });
	} catch (err) {
		if (err instanceof DocumentScannerError) {
			return json({ error: err.message }, { status: err.status });
		}
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to scan delivery invoice.' },
			{ status: 500 }
		);
	}
};
