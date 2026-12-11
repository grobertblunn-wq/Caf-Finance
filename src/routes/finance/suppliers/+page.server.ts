import {
	computeSupplierScorecards,
	type SupplierInvoiceEventInput,
	type SupplierScorecardRow
} from '#lib/domain/andon';
import { parseNumeric } from '#lib/domain/calculations';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export type SupplierInvoiceEvent = SupplierInvoiceEventInput;
export type { SupplierScorecardRow };

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'suppliers', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [suppData, wdbData] = await Promise.all([
		financeStore.getSuppliersAnalytics(actor),
		hasPermission(ctx.user, 'finance', 'wdbAnalytics')
			? financeStore.getHistoricalWdbAnalytics(actor)
			: Promise.resolve(null)
	]);

	const events: SupplierInvoiceEvent[] = [];

	// 1. Bank Outflow Transactions (exclude wages/transfers/tax so supplier scorecard stays focused)
	for (const tx of suppData.transactions) {
		const amt = parseNumeric(tx.withdrawn);
		if (amt <= 0) continue;
		if (tx.flowType !== 'Operating Expense') continue;
		if (tx.category === 'Payroll & Wages' || tx.category === 'Taxes & HMRC') continue;
		events.push({
			id: `bank-${tx.id}`,
			date: tx.txnDate,
			source: 'Bank',
			supplier: tx.supplier || 'Unknown Supplier',
			category: tx.category,
			description: tx.description,
			amount: amt
		});
	}

	// 2. WDB Goods Received
	for (const g of suppData.goodsReceived) {
		const amt = parseNumeric(g.totalAmount);
		if (amt <= 0) continue;
		events.push({
			id: `wdb-${g.id}`,
			date: g.weekEnding,
			source: 'WDB Goods',
			supplier: g.supplier,
			category: g.supplierGroup === 'food' ? 'WDB Food Goods' : 'WDB Non-Food Goods',
			description: `WDB WE ${g.weekEnding} (${g.branchId})`,
			amount: amt
		});
	}

	// 3. WDB Petty Cash
	if (wdbData) {
		for (const p of wdbData.pettyCash) {
			const amt = parseNumeric(p.cost);
			if (amt <= 0) continue;
			events.push({
				id: `pc-${p.id}`,
				date: p.entryDate || p.weekEnding,
				source: 'Petty Cash',
				supplier: p.category ? `Petty Cash: ${p.category}` : 'Petty Cash Misc',
				category: p.category || 'Petty Cash',
				description: p.description,
				amount: amt
			});
		}
	}

	events.sort((a, b) => a.date.localeCompare(b.date));
	const scorecards = computeSupplierScorecards(events);

	return {
		scorecards,
		events,
		counts: {
			bankEvents: events.filter((e) => e.source === 'Bank').length,
			goodsEvents: events.filter((e) => e.source === 'WDB Goods').length,
			pettyEvents: events.filter((e) => e.source === 'Petty Cash').length
		}
	};
};
