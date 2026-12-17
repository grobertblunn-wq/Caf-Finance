import { json } from '@sveltejs/kit';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { procurementStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const ctx = requirePermission(locals, 'procurement', 'importHistory');
	const actor = toStoreActor(ctx.user);

	try {
		const fd = await request.formData();
		const branchId = String(fd.get('branchId') || locals.activeBranch || 'battlefield').trim();
		const csvFile = fd.get('csvFile');
		const zipFile = fd.get('zipFile');
		const runImmediateOcrCount = Number(fd.get('runImmediateOcrCount') ?? 2);

		const csvText =
			csvFile instanceof File && csvFile.size > 0 ? await csvFile.text() : null;
		const zipBuffer =
			zipFile instanceof File && zipFile.size > 0
				? Buffer.from(await zipFile.arrayBuffer())
				: null;

		if (!csvText && !zipBuffer) {
			return json(
				{ error: 'Upload a Dext CSV export, a Dext ZIP archive, or both.' },
				{ status: 400 }
			);
		}

		const summary = await procurementStore.importDextBatch(actor, {
			branchId,
			csvText,
			zipBuffer,
			runImmediateOcrCount: Number.isFinite(runImmediateOcrCount) ? runImmediateOcrCount : 2
		});

		return json({ ok: true, summary });
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Dext import failed.' },
			{ status: 500 }
		);
	}
};
