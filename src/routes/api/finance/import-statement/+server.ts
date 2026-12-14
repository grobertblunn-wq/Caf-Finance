import { json } from '@sveltejs/kit';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { parseUnifiedBankStatement } from '#lib/server/bank-statement-importer';
import { financeStore, settingsStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const ctx = requirePermission(locals, 'finance', 'importBankCsv');
	const actor = toStoreActor(ctx.user);

	try {
		const fd = await request.formData();
		const mode = String(fd.get('mode') ?? 'preview');
		const stmtLabel = String(fd.get('stmtLabel') ?? '').trim();
		const rawText = String(fd.get('text') ?? '').trim();
		const file = fd.get('file');

		let text = rawText;
		let fileName = '';
		let mimeType = '';
		let pdfBase64: string | undefined;

		if (file instanceof File && file.size > 0) {
			fileName = file.name;
			mimeType = file.type;
			if (mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')) {
				const buf = Buffer.from(await file.arrayBuffer());
				pdfBase64 = buf.toString('base64');
			} else {
				text = await file.text();
			}
		}

		const bankRules = await settingsStore.listBankClassificationRules(true);
		const preview = await parseUnifiedBankStatement({
			text,
			fileName,
			mimeType,
			pdfBase64,
			stmtLabel,
			rules: bankRules
		});

		if (preview.rows.length === 0) {
			return json(
				{
					error:
						'No transactions could be parsed from this file. Check that it is a valid UK bank CSV, OFX, QIF, or PDF statement.'
				},
				{ status: 400 }
			);
		}

		if (mode === 'commit') {
			const result = await financeStore.importBankTransactions(actor, preview.rows);
			return json({
				ok: true,
				committed: true,
				insertedCount: result.insertedCount,
				skippedCount: result.skippedCount,
				bankName: preview.bankName,
				format: preview.format,
				periodStart: preview.periodStart,
				periodEnd: preview.periodEnd
			});
		}

		return json({
			ok: true,
			committed: false,
			preview: {
				bankName: preview.bankName,
				format: preview.format,
				periodStart: preview.periodStart,
				periodEnd: preview.periodEnd,
				openingBalance: preview.openingBalance,
				closingBalance: preview.closingBalance,
				reconciledExact: preview.reconciledExact,
				discrepancyPence: preview.discrepancyPence,
				warnings: preview.warnings,
				totalRows: preview.rows.length,
				sampleRows: preview.rows.slice(0, 12)
			}
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Failed to parse bank statement.';
		return json({ error: message }, { status: 400 });
	}
};
