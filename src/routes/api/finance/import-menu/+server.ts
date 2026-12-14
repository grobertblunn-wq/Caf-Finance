import { json } from '@sveltejs/kit';
import { parseCsvRecords } from '#lib/core/statement-ingestion';
import { round2 } from '#lib/domain/calculations';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

function parsePrice(raw: string | undefined): number {
	const cleaned = (raw ?? '').replace(/[£$,\s]/g, '').trim();
	const n = Number(cleaned);
	return Number.isFinite(n) && n >= 0 ? round2(n) : 0;
}

export const POST: RequestHandler = async ({ request, locals }) => {
	const ctx = requirePermission(locals, 'finance', 'menu');
	const actor = toStoreActor(ctx.user);

	try {
		const fd = await request.formData();
		const mode = String(fd.get('mode') ?? 'preview');
		const file = fd.get('file');
		let text = String(fd.get('text') ?? '').trim();

		if (file instanceof File && file.size > 0) {
			text = (await file.text()).trim();
		}

		if (!text) {
			return json(
				{ error: 'Paste rows from Excel/Google Sheets or upload a CSV file first.' },
				{ status: 400 }
			);
		}

		// Convert tab-separated paste from Excel/Google Sheets to CSV
		const normalized = text.includes('\t')
			? text
					.split(/\r?\n/)
					.map((line) =>
						line
							.split('\t')
							.map((cell) => `"${cell.replace(/"/g, '""').trim()}"`)
							.join(',')
					)
					.join('\n')
			: text;

		const table = parseCsvRecords(normalized);
		if (table.rows.length === 0) {
			return json(
				{
					error:
						'No menu rows found. Include a header row with columns like Category, Item, Price, Cost.'
				},
				{ status: 400 }
			);
		}

		const pick = (row: Record<string, string>, keys: string[]): string => {
			for (const [k, v] of Object.entries(row)) {
				const norm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
				if (keys.includes(norm) && v.trim()) return v.trim();
			}
			return '';
		};

		const parsedRows = table.rows
			.map((row) => {
				const item = pick(row, ['item', 'name', 'menuitem', 'product', 'dish', 'drink']);
				if (!item) return null;
				const category = pick(row, ['category', 'section', 'group', 'type']) || 'General';
				const variant = pick(row, ['variant', 'size', 'option']) || '';
				const primarySupplier = pick(row, ['supplier', 'primarysupplier', 'vendor']) || '';
				const menuPriceIncVat = parsePrice(
					pick(row, ['price', 'sellprice', 'menuprice', 'menupriceincvat', 'retail', 'rrp'])
				);
				const estIngredientCost = parsePrice(
					pick(row, ['cost', 'ingredientcost', 'estingredientcost', 'cogs', 'unitcost'])
				);
				return {
					category,
					item,
					variant,
					primarySupplier,
					menuPriceIncVat,
					estIngredientCost
				};
			})
			.filter((r): r is NonNullable<typeof r> => r !== null);

		if (parsedRows.length === 0) {
			return json(
				{
					error:
						'Could not match an Item/Name column. Expected headers such as: Category, Item, Price, Cost.'
				},
				{ status: 400 }
			);
		}

		if (mode === 'commit') {
			const existing = await financeStore.listMenuItems(actor);
			const existingByKey = new Map(
				existing.map((e) => [
					`${e.category.toLowerCase()}|${e.item.toLowerCase()}|${(e.variant ?? '').toLowerCase()}`,
					e.id
				])
			);

			let created = 0;
			let updated = 0;
			for (const row of parsedRows) {
				const key = `${row.category.toLowerCase()}|${row.item.toLowerCase()}|${row.variant.toLowerCase()}`;
				const id = existingByKey.get(key);
				await financeStore.upsertMenuItem(actor, {
					id,
					category: row.category,
					item: row.item,
					variant: row.variant,
					primarySupplier: row.primarySupplier,
					menuPriceIncVat: row.menuPriceIncVat,
					estIngredientCost: row.estIngredientCost,
					active: true
				});
				if (id) updated++;
				else created++;
			}

			return json({
				ok: true,
				committed: true,
				createdCount: created,
				updatedCount: updated,
				totalCount: parsedRows.length
			});
		}

		return json({
			ok: true,
			committed: false,
			totalRows: parsedRows.length,
			sampleRows: parsedRows.slice(0, 12)
		});
	} catch (err) {
		return json(
			{ error: err instanceof Error ? err.message : 'Failed to parse menu data.' },
			{ status: 400 }
		);
	}
};
