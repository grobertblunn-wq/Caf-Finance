import { createHash } from 'node:crypto';
import { env } from '$env/dynamic/private';

export interface StoredInvoiceFile {
	storageProvider: 'supabase' | 'inline' | 'none';
	storagePath: string | null;
	fileDataBase64: string | null;
	sha256: string;
	fileName: string;
	mimeType: string;
	fileSizeBytes: number;
}

const MAX_INLINE_BYTES = 2_500_000;

function sanitizeFileName(name: string): string {
	return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'invoice';
}

export function computeSha256(buffer: Buffer): string {
	return createHash('sha256').update(buffer).digest('hex');
}

export async function storeInvoiceFile(input: {
	branchId: string;
	fileName: string;
	mimeType: string;
	buffer: Buffer;
}): Promise<StoredInvoiceFile> {
	const sha256 = computeSha256(input.buffer);
	const cleanName = sanitizeFileName(input.fileName);
	const supabaseUrl = (env.SUPABASE_URL ?? process.env.SUPABASE_URL)?.trim().replace(/\/+$/, '');
	const serviceRoleKey = (
		env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
	)?.trim();
	const bucket =
		(env.SUPABASE_INVOICE_BUCKET ?? process.env.SUPABASE_INVOICE_BUCKET)?.trim() ||
		'supplier-invoices';

	if (supabaseUrl && serviceRoleKey) {
		const storagePath = `${input.branchId}/${sha256.slice(0, 16)}_${cleanName}`;
		const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${storagePath}`;
		try {
			const res = await fetch(uploadUrl, {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${serviceRoleKey}`,
					apikey: serviceRoleKey,
					'Content-Type': input.mimeType || 'application/octet-stream',
					'x-upsert': 'true'
				},
				body: new Uint8Array(input.buffer),
				signal: AbortSignal.timeout(15_000)
			});

			if (res.ok) {
				return {
					storageProvider: 'supabase',
					storagePath: `${bucket}/${storagePath}`,
					fileDataBase64: null,
					sha256,
					fileName: cleanName,
					mimeType: input.mimeType || 'application/octet-stream',
					fileSizeBytes: input.buffer.length
				};
			}
		} catch {
			// Fall back cleanly to inline storage if Supabase Storage bucket isn't provisioned yet.
		}
	}

	if (input.buffer.length <= MAX_INLINE_BYTES) {
		return {
			storageProvider: 'inline',
			storagePath: null,
			fileDataBase64: input.buffer.toString('base64'),
			sha256,
			fileName: cleanName,
			mimeType: input.mimeType || 'application/octet-stream',
			fileSizeBytes: input.buffer.length
		};
	}

	return {
		storageProvider: 'none',
		storagePath: null,
		fileDataBase64: null,
		sha256,
		fileName: cleanName,
		mimeType: input.mimeType || 'application/octet-stream',
		fileSizeBytes: input.buffer.length
	};
}

export async function loadInvoiceFileBytes(input: {
	storageProvider: string;
	storagePath: string | null;
	fileDataBase64: string | null;
}): Promise<Buffer | null> {
	if (input.storageProvider === 'inline' && input.fileDataBase64) {
		return Buffer.from(input.fileDataBase64, 'base64');
	}

	if (input.storageProvider === 'supabase' && input.storagePath) {
		const supabaseUrl = (env.SUPABASE_URL ?? process.env.SUPABASE_URL)?.trim().replace(/\/+$/, '');
		const serviceRoleKey = (
			env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY
		)?.trim();
		if (!supabaseUrl || !serviceRoleKey) return null;

		const res = await fetch(`${supabaseUrl}/storage/v1/object/${input.storagePath}`, {
			headers: {
				Authorization: `Bearer ${serviceRoleKey}`,
				apikey: serviceRoleKey
			},
			signal: AbortSignal.timeout(15_000)
		});
		if (!res.ok) return null;
		return Buffer.from(await res.arrayBuffer());
	}

	return null;
}
