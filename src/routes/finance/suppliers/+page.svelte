<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Download, Search, X } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import FinancePeriodBar from '#lib/components/FinancePeriodBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import {
		periodToSearchParams,
		type FinancePeriodSelection
	} from '#lib/domain/finance-periods';
	import { downloadFile, formatGBP, formatPct, formatUKDate, toCsv } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function handlePeriodChange(next: FinancePeriodSelection): void {
		const params = new SvelteURLSearchParams(periodToSearchParams(next));
		void goto(`${page.url.pathname}?${params.toString()}`);
	}

	let search = $state('');
	let sourceFilter = $state('all');
	let onlyCreepAlerts = $state(false);
	let selectedSupplier = $state<string | null>(null);

	const thresholds = $derived(data.andon.thresholds);
	const supplierSignals = $derived(data.andon.signals.filter((s) => s.id === 'supplier_creep'));

	const filteredSuppliers = $derived(
		data.scorecards.filter((s) => {
			if (sourceFilter !== 'all' && s.primarySource !== sourceFilter) return false;
			if (
				onlyCreepAlerts &&
				(s.creepPct < thresholds.supplierCreepCautionPct ||
					s.invoiceCount < thresholds.supplierCreepMinInvoices)
			) {
				return false;
			}
			if (search.trim()) {
				const q = search.trim().toLowerCase();
				if (!s.supplier.toLowerCase().includes(q) && !s.category.toLowerCase().includes(q)) {
					return false;
				}
			}
			return true;
		})
	);

	const summary = $derived.by(() => {
		const totalSpend = filteredSuppliers.reduce((s, r) => s + r.totalSpend, 0);
		const creepAlerts = data.scorecards.filter(
			(s) =>
				s.creepPct >= thresholds.supplierCreepCautionPct &&
				s.invoiceCount >= thresholds.supplierCreepMinInvoices
		).length;
		const topSupplier = data.scorecards[0];
		return { totalSpend, creepAlerts, topSupplier };
	});

	const supplierInvoices = $derived.by(() => {
		if (!selectedSupplier) return [];
		return data.events
			.filter((e) => e.supplier === selectedSupplier)
			.sort((a, b) => b.date.localeCompare(a.date));
	});

	function exportSuppliersCsv(): void {
		const rows = filteredSuppliers.map((s) => ({
			Supplier: s.supplier,
			Source: s.primarySource,
			Category: s.category,
			TotalSpend: s.totalSpend.toFixed(2),
			Invoices: s.invoiceCount,
			AvgOrder: s.avgOrder.toFixed(2),
			PriorAvg: s.priorAvg.toFixed(2),
			LatestOrder: s.latestAmount.toFixed(2),
			CreepPct: s.creepPct.toFixed(1),
			LatestDate: s.latestDate
		}));
		downloadFile(
			toCsv(rows),
			`STB_Suppliers_Scorecard_${new Date().toISOString().slice(0, 10)}.csv`
		);
	}
</script>


<div class="space-y-5">
	<!-- Historic Period Selector -->
	<FinancePeriodBar
		availableMonths={data.availableMonths}
		resolved={data.resolvedPeriod}
		onSelect={handlePeriodChange}
	/>

	<!-- ANDON Supplier Price Creep Control -->
	<AndonPageStrip signals={supplierSignals} canResolve={data.andon.canResolve} title="Supplier Price Alerts" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Active Suppliers Tracked',
				value: String(data.scorecards.length),
				subtext: `Bank (${data.counts.bankEvents}) · Goods (${data.counts.goodsEvents}) · Petty Cash (${data.counts.pettyEvents})`
			},
			{
				label: 'Total Spend',
				value: formatGBP(summary.totalSpend),
				subtext: `Across ${filteredSuppliers.length} matching suppliers`
			},
			{
				label: 'Largest Supplier',
				value: summary.topSupplier ? formatGBP(summary.topSupplier.totalSpend) : '—',
				subtext: summary.topSupplier ? summary.topSupplier.supplier : 'No supplier data'
			},
			{
				label: `Price Increases (≥ +${thresholds.supplierCreepCautionPct}%)`,
				value: String(summary.creepAlerts),
				subtext: `Min ${thresholds.supplierCreepMinInvoices} orders · Recent 3 vs prior avg`
			}
		]}
	/>

	<!-- Filter Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-3">
			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
				/>
				<input
					type="search"
					bind:value={search}
					placeholder="Search supplier or category..."
					class="w-60 rounded-xl border border-border-mid bg-white py-1.5 pr-3 pl-8 text-xs"
				/>
			</div>
			<select
				bind:value={sourceFilter}
				class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold"
			>
				<option value="all">All Sources</option>
				<option value="Bank">Bank Transactions</option>
				<option value="WDB Goods">Weekly Deliveries</option>
				<option value="Petty Cash">Petty Cash</option>
			</select>
			<label class="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
				<input type="checkbox" bind:checked={onlyCreepAlerts} class="size-4 accent-[#B86E08]" />
				<span>Show Price Increases ≥ +{thresholds.supplierCreepCautionPct}% Only</span>
			</label>
		</div>

		<button
			type="button"
			onclick={exportSuppliersCsv}
			class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
		>
			<Download class="size-3.5" />
			Export Suppliers CSV
		</button>
	</div>

	<!-- Interactive Supplier Invoice Timeline Card -->
	{#if selectedSupplier}
		<section class="rounded-2xl border-2 border-sage-accent bg-white p-5 shadow-md">
			<div
				class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-sage pb-3"
			>
				<div>
					<span class="text-[11px] font-semibold tracking-wider text-sage-accent uppercase">
						Supplier Invoice Timeline
					</span>
					<h3 class="text-base font-bold text-pine-dark">
						{selectedSupplier} ({supplierInvoices.length} records · Total {formatGBP(
							supplierInvoices.reduce((s, e) => s + e.amount, 0)
						)})
					</h3>
				</div>
				<button
					type="button"
					onclick={() => (selectedSupplier = null)}
					class="inline-flex items-center gap-1 rounded-xl border border-border-sage px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface-subtle"
				>
					<X class="size-3.5" />
					Close Timeline
				</button>
			</div>

			<div class="max-h-72 overflow-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="sticky top-0 bg-table-head text-white">
						<tr>
							<th class="px-3.5 py-2 font-semibold">Date</th>
							<th class="px-3.5 py-2 font-semibold">Source</th>
							<th class="px-3.5 py-2 font-semibold">Category</th>
							<th class="px-3.5 py-2 font-semibold">Description</th>
							<th class="px-3.5 py-2 text-right font-semibold">Amount</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each supplierInvoices as inv (inv.id)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-3.5 py-2 font-semibold whitespace-nowrap">
									{formatUKDate(inv.date)}
								</td>
								<td class="px-3.5 py-2">
									<StatusPill
										tone={inv.source === 'Bank'
											? 'info'
											: inv.source === 'WDB Goods'
												? 'pass'
												: 'neutral'}
										label={inv.source}
									/>
								</td>
								<td class="px-3.5 py-2 text-ink-muted">{inv.category}</td>
								<td class="max-w-md truncate px-3.5 py-2 text-ink-primary">{inv.description}</td>
								<td class="px-3.5 py-2 text-right font-bold tabular-nums">
									{formatGBP(inv.amount)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}

	<!-- Supplier Scorecard Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="max-h-[540px] overflow-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="sticky top-0 bg-table-head text-white">
					<tr>
						<th class="px-4 py-3 font-semibold">Supplier</th>
						<th class="px-4 py-3 font-semibold">Source</th>
						<th class="px-4 py-3 font-semibold">Category</th>
						<th class="px-4 py-3 text-right font-semibold">Orders</th>
						<th class="px-4 py-3 text-right font-semibold">Total Spend</th>
						<th class="px-4 py-3 text-right font-semibold">Avg Order</th>
						<th class="px-4 py-3 text-right font-semibold">Latest Order</th>
						<th class="px-4 py-3 text-right font-semibold">Price Change</th>
						<th class="px-4 py-3 font-semibold">Last Seen</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each filteredSuppliers as s (s.supplier)}
						<tr
							class={`cursor-pointer hover:bg-surface-tint/60 ${
								selectedSupplier === s.supplier ? 'bg-surface-tint' : ''
							}`}
							onclick={() => (selectedSupplier = s.supplier)}
						>
							<td class="px-4 py-2.5 font-bold text-sage-accent underline-offset-2 hover:underline">
								{s.supplier}
							</td>
							<td class="px-4 py-2.5">
								<StatusPill
									tone={s.primarySource === 'Bank'
										? 'info'
										: s.primarySource === 'WDB Goods'
											? 'pass'
											: 'neutral'}
									label={s.primarySource}
								/>
							</td>
							<td class="px-4 py-2.5 text-ink-muted">{s.category}</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">{s.invoiceCount}</td>
							<td class="px-4 py-2.5 text-right font-bold text-ink-primary tabular-nums">
								{formatGBP(s.totalSpend)}
							</td>
							<td class="px-4 py-2.5 text-right tabular-nums">{formatGBP(s.avgOrder)}</td>
							<td class="px-4 py-2.5 text-right font-semibold tabular-nums">
								{formatGBP(s.latestAmount)}
							</td>
							<td class="px-4 py-2.5 text-right">
								{#if s.invoiceCount < thresholds.supplierCreepMinInvoices}
									<StatusPill tone="neutral" label="New" />
								{:else if s.creepPct >= thresholds.supplierCreepCriticalPct}
									<StatusPill tone="critical" label={formatPct(s.creepPct, 1, true)} />
								{:else if s.creepPct >= thresholds.supplierCreepCautionPct}
									<StatusPill tone="caution" label={formatPct(s.creepPct, 1, true)} />
								{:else if s.creepPct <= -thresholds.supplierCreepCautionPct}
									<StatusPill tone="pass" label={formatPct(s.creepPct, 1, true)} />
								{:else}
									<StatusPill tone="neutral" label={formatPct(s.creepPct, 1, true)} />
								{/if}
							</td>
							<td class="px-4 py-2.5 whitespace-nowrap text-ink-muted">
								{formatUKDate(s.latestDate)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>
