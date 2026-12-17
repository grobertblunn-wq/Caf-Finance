import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { assertStoreAccess, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { db } from '#lib/server/db';
import { supplierInvoices } from '#lib/server/db/schema';
import { loadInvoiceFileBytes } from '#lib/server/invoice-storage';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const ctx = requirePermission(locals, 'procurement', 'read');
	const actor = toStoreActor(ctx.user);

	const [inv] = await db
		.select()
		.from(supplierInvoices)
		.where(eq(supplierInvoices.id, params.invoiceId))
		.limit(1);

	if (!inv) {
		throw error(404, 'Invoice not found.');
	}
	assertStoreAccess(actor, { resource: 'procurement', action: 'read', branchId: inv.branchId });

	const bytes = await loadInvoiceFileBytes({
		storageProvider: inv.storageProvider,
		storagePath: inv.storagePath,
		fileDataBase64: inv.fileDataBase64
	});

	if (!bytes) {
		throw error(404, 'No stored document image/PDF for this invoice.');
	}

	return new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': inv.mimeType || 'application/octet-stream',
			'Content-Disposition': `inline; filename="${(inv.fileName || 'invoice').replace(/"/g, '')}"`,
			'Cache-Control': 'private, max-age=300'
		}
	});
};
