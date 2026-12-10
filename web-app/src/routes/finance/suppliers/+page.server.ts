import { parseNumeric, round2 } from '$lib/domain/calculations';
import { hasPermission } from '$lib/permissions';
import { requirePermission, toStoreActor } from '$lib/server/auth/guards';
import { financeStore } from '$lib/server/stores';
import type { PageServerLoad } from './$types';

export interface SupplierInvoiceEvent {
	id: string;
	date: string;
	source: 'Bank' | 'WDB Goods' | 'Petty Cash';
	supplier: string;
	category: string;
	description: string;
	amount: number;
}

export interface SupplierScorecardRow {
	supplier: string;
	primarySource: string;
	category: string;
	totalSpend: number;
	invoiceCount: number;
	avgOrder: number;
	latestAmount: number;
	priorAvg: number;
	creepPct: number;
	latestDate: string;
}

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

	// 2. WDB Goods Received (409 rows)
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

	// 3. WDB Petty Cash (1,162 rows)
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

	// Aggregate supplier scorecards & price creep (latest 3 orders vs prior avg)
	const bySupplier = new Map<string, SupplierInvoiceEvent[]>();
	for (const ev of events) {
		const list = bySupplier.get(ev.supplier) ?? [];
		list.push(ev);
		bySupplier.set(ev.supplier, list);
	}

	const scorecards: SupplierScorecardRow[] = [];
	for (const [supplier, list] of bySupplier.entries()) {
		const totalSpend = round2(list.reduce((s, e) => s + e.amount, 0));
		const invoiceCount = list.length;
		const avgOrder = invoiceCount > 0 ? round2(totalSpend / invoiceCount) : 0;
		const latest = list[list.length - 1];
		const recentSlice = list.slice(-Math.min(3, list.length));
		const priorSlice = list.slice(0, Math.max(0, list.length - recentSlice.length));
		const recentAvg =
			recentSlice.reduce((s, e) => s + e.amount, 0) / Math.max(1, recentSlice.length);
		const priorAvg =
			priorSlice.length > 0
				? round2(priorSlice.reduce((s, e) => s + e.amount, 0) / priorSlice.length)
				: avgOrder;
		const creepPct =
			priorAvg > 0 && priorSlice.length > 0 ? round2(((recentAvg - priorAvg) / priorAvg) * 100) : 0;

		scorecards.push({
			supplier,
			primarySource: latest.source,
			category: latest.category,
			totalSpend,
			invoiceCount,
			avgOrder,
			latestAmount: latest.amount,
			priorAvg,
			creepPct,
			latestDate: latest.date
		});
	}

	scorecards.sort((a, b) => b.totalSpend - a.totalSpend);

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
