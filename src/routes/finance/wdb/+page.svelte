<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { Download, Package, Wallet } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import {
		evaluateCashVarianceSignal,
		evaluateFoodGpSignal
	} from '#lib/domain/andon';
	import { formatGBP, formatNumber, formatPct, formatUKDate } from '#lib/format';
	import type { DayKey } from '#lib/domain/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selectedBranch = $state<string>('all');
	let selectedMonth = $state<string>('all');

	const filteredWeeks = $derived(
		data.weeks.filter((w) => {
			if (selectedBranch !== 'all' && w.branchId !== selectedBranch) return false;
			if (selectedMonth !== 'all' && w.month !== selectedMonth) return false;
			return true;
		})
	);

	const salesWeeks = $derived(filteredWeeks.filter((w) => w.hasSales && w.grossSales > 0));

	const kpis = $derived.by(() => {
		const totalGross = salesWeeks.reduce((s, w) => s + w.grossSales, 0);
		const totalCard = salesWeeks.reduce((s, w) => s + w.cardTakings, 0);
		const totalCashVar = salesWeeks.reduce((s, w) => s + w.cashVariance, 0);
		const totalOpHrs = salesWeeks.reduce((s, w) => s + w.rotaOperationalHrs, 0);
		const gpWeeks = salesWeeks.filter((w) => w.foodGpPct > 0);
		const avgFoodGp =
			gpWeeks.length > 0 ? gpWeeks.reduce((s, w) => s + w.foodGpPct, 0) / gpWeeks.length : 0;
		const cardSharePct = totalGross > 0 ? (totalCard / totalGross) * 100 : 0;
		const avgSalesPerHr = totalOpHrs > 0 ? totalGross / totalOpHrs : 0;
		return {
			totalGross,
			avgWeeklyGross: salesWeeks.length > 0 ? totalGross / salesWeeks.length : 0,
			cardSharePct,
			avgFoodGp,
			totalCashVar,
			avgSalesPerHr
		};
	});

	// Weekly trend chart (last 28 weeks of filtered slice for readability)
	const chartWeeks = $derived(salesWeeks.slice(-28));
	const chartLabels = $derived(chartWeeks.map((w) => w.weekEnding.slice(5)));
	const chartSeries = $derived([
		{
			name: 'Card Takings',
			values: chartWeeks.map((w) => w.cardTakings),
			color: '#2E6F56',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Cash Takings',
			values: chartWeeks.map((w) => w.cashTakings),
			color: '#4A9477',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Food GP %',
			values: chartWeeks.map((w) => w.foodGpPct),
			color: '#17231E',
			kind: 'line' as const,
			yAxis: 'right' as const
		}
	]);

	// Hour x Day-of-Week Intensity Heatmap
	const heatmapData = $derived.by(() => {
		const sums: Record<string, Record<DayKey, number>> = {};
		const counts: Record<string, Record<DayKey, number>> = {};
		for (const slot of data.hourSlots) {
			sums[slot] = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
			counts[slot] = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
		}
		for (const w of salesWeeks) {
			if (!w.hourlySales) continue;
			for (const [slot, dayMap] of Object.entries(w.hourlySales)) {
				if (!sums[slot]) continue;
				for (const d of data.dayKeys) {
					const val = Number(dayMap[d] ?? 0);
					if (val > 0) {
						sums[slot][d] += val;
						counts[slot][d] += 1;
					}
				}
			}
		}
		let maxAvg = 1;
		const avgGrid: Record<string, Record<DayKey, number>> = {};
		for (const slot of data.hourSlots) {
			avgGrid[slot] = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
			for (const d of data.dayKeys) {
				const avg = counts[slot][d] > 0 ? sums[slot][d] / counts[slot][d] : 0;
				avgGrid[slot][d] = avg;
				if (avg > maxAvg) maxAvg = avg;
			}
		}
		return { avgGrid, maxAvg };
	});

	function heatCellStyle(val: number, maxVal: number): string {
		if (val <= 0) return 'background-color: #F4F8F6; color: #748A80;';
		const ratio = Math.min(1, val / maxVal);
		if (ratio < 0.2) return 'background-color: #EAF2EE; color: #17221D;';
		if (ratio < 0.4) return 'background-color: #C9E0D3; color: #17221D;';
		if (ratio < 0.65) return 'background-color: #7BB59D; color: #17231E;';
		if (ratio < 0.85) return 'background-color: #2E6F56; color: #FFFFFF;';
		return 'background-color: #17231E; color: #D7EFE3;';
	}

	// Goods Received Rollup by Supplier
	const goodsBySupplier = $derived.by(() => {
		const map = new SvelteMap<
			string,
			{ supplier: string; group: string; total: number; deliveries: number }
		>();
		for (const g of data.goodsRollup) {
			if (selectedBranch !== 'all' && g.branchId !== selectedBranch) continue;
			if (selectedMonth !== 'all' && g.month !== selectedMonth) continue;
			const cur = map.get(g.supplier) ?? {
				supplier: g.supplier,
				group: g.supplierGroup,
				total: 0,
				deliveries: 0
			};
			cur.total += g.totalAmount;
			cur.deliveries += 1;
			map.set(g.supplier, cur);
		}
		return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 12);
	});

	// Petty Cash Rollup by Category
	const pettyByCategory = $derived.by(() => {
		const map = new SvelteMap<string, { category: string; total: number; items: number }>();
		for (const p of data.pettyCashRollup) {
			if (selectedBranch !== 'all' && p.branchId !== selectedBranch) continue;
			if (selectedMonth !== 'all' && p.month !== selectedMonth) continue;
			const cur = map.get(p.category) ?? { category: p.category, total: 0, items: 0 };
			cur.total += p.cost;
			cur.items += 1;
			map.set(p.category, cur);
		}
		return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 12);
	});

	const exportBranchParam = $derived(
		selectedBranch === 'all' && data.allowedBranches.length > 1
			? 'all'
			: selectedBranch !== 'all'
				? selectedBranch
				: (data.allowedBranches[0] ?? '')
	);

	function branchLabel(branchId: string): string {
		return data.branches.find((b) => b.id === branchId)?.name ?? branchId;
	}

	const filteredWdbSignals = $derived.by(() => {
		const t = data.andon.thresholds;
		const period = selectedMonth === 'all' ? 'All Months' : selectedMonth;
		const bId = selectedBranch === 'all' ? data.activeBranch : selectedBranch;
		return [
			evaluateFoodGpSignal({
				branchId: bId,
				periodKey: period,
				netSales: kpis.totalGross,
				foodGpPct: kpis.avgFoodGp,
				thresholds: t
			}),
			evaluateCashVarianceSignal({
				branchId: bId,
				periodKey: period,
				cashVariance: kpis.totalCashVar,
				hasSales: salesWeeks.length > 0,
				thresholds: t
			})
		];
	});

	function branchTone(branchId: string): 'info' | 'neutral' {
		const idx = data.branches.findIndex((b) => b.id === branchId);
		return idx === 0 ? 'info' : 'neutral';
	}
</script>

<svelte:head>
	<title>Daily Ops &amp; Rota Analytics — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	<!-- Filters & Export Strip -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-3">
			{#if data.allowedBranches.length > 1}
				<label class="flex items-center gap-2 text-xs font-semibold text-ink-muted">
					<span>Branch:</span>
					<select
						bind:value={selectedBranch}
						class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
					>
						<option value="all">All Branches ({data.weeks.length} wks)</option>
						{#each data.branches as branch (branch.id)}
							<option value={branch.id}>{branch.name}</option>
						{/each}
					</select>
				</label>
			{:else}
				<StatusPill
					tone="info"
					label={`Branch: ${branchLabel(data.allowedBranches[0] ?? '')}`}
				/>
			{/if}

			<label class="flex items-center gap-2 text-xs font-semibold text-ink-muted">
				<span>Month:</span>
				<select
					bind:value={selectedMonth}
					class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
				>
					<option value="all">All Months ({data.months.length})</option>
					{#each data.months as m (m)}
						<option value={m}>{m}</option>
					{/each}
				</select>
			</label>

			<StatusPill tone="pass" label={`${salesWeeks.length} trading weeks`} />
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<a
				href={`/api/export/wdb-weekly?branch=${encodeURIComponent(exportBranchParam)}`}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				WDB Weekly CSV
			</a>
			<a
				href={`/api/export/petty-cash?branch=${encodeURIComponent(exportBranchParam)}`}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-sage bg-white px-3 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-subtle"
			>
				<Download class="size-3.5" />
				Petty Cash CSV
			</a>
		</div>
	</div>

	<!-- ANDON Controls for Filtered WDB Slice -->
	<AndonPageStrip signals={filteredWdbSignals} canResolve={false} title="Trading & Cash Controls" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Cumulative Gross Takings',
				value: formatGBP(kpis.totalGross),
				subtext: `Avg ${formatGBP(kpis.avgWeeklyGross)}/wk · Card share ${formatPct(kpis.cardSharePct)}`
			},
			{
				label: 'Avg True Food GP%',
				value: formatPct(kpis.avgFoodGp),
				subtext: `Target ≥ ${data.andon.thresholds.foodGpCautionPct.toFixed(1)}% across WDB weeks`
			},
			{
				label: 'Sales per Operational Hr',
				value: formatGBP(kpis.avgSalesPerHr),
				subtext: `Target ≥ ${formatGBP(data.andon.thresholds.salesPerManHrCautionGbp)}/hr`
			},
			{
				label: 'Cumulative Cash Variance',
				value: formatGBP(kpis.totalCashVar, { signed: true }),
				subtext: 'Actual Cash Banked − Expected Cash to Bank'
			}
		]}
	/>

	<!-- Weekly Gross Takings (Card vs Cash) + Food GP% Combo Chart -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					Weekly Gross Takings (Card vs Cash) &amp; Food GP% Trend
				</h2>
				<p class="text-xs text-ink-muted">
					Showing most recent {chartWeeks.length} trading weeks in current filter
				</p>
			</div>
			<StatusPill tone="pass" label="Live Trading Data" />
		</div>
		<SimpleSvgChart
			type="combo"
			labels={chartLabels}
			series={chartSeries}
			height={280}
			valueFormat="gbp"
			secondaryFormat="pct"
		/>
	</section>

	<!-- Hour x Day-of-Week Sales Intensity Heatmap -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					Hour × Day-of-Week Sales Intensity Heatmap
				</h2>
				<p class="text-xs text-ink-muted">
					Average hourly gross takings (£) across all WDB weeks with hourly data — Botanical Sage
					ramp
				</p>
			</div>
			<div class="flex items-center gap-1.5 text-[11px] text-ink-muted">
				<span>Low</span>
				<span class="size-3 rounded-xs bg-[#EAF2EE]"></span>
				<span class="size-3 rounded-xs bg-[#C9E0D3]"></span>
				<span class="size-3 rounded-xs bg-[#7BB59D]"></span>
				<span class="size-3 rounded-xs bg-[#2E6F56]"></span>
				<span class="size-3 rounded-xs bg-[#17231E]"></span>
				<span>Peak</span>
			</div>
		</div>

		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-center text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="px-3 py-2 text-left font-semibold">Hour Band</th>
						{#each data.dayKeys as day (day)}
							<th class="px-2.5 py-2 font-semibold">{day}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each data.hourSlots as slot (slot)}
						<tr class="border-b border-border-sage/50">
							<td class="bg-surface-subtle px-3 py-2 text-left font-semibold text-ink-primary">
								{slot}
							</td>
							{#each data.dayKeys as day (day)}
								{@const val = heatmapData.avgGrid[slot]?.[day] ?? 0}
								<td
									class="border border-white/60 px-2 py-2 font-semibold tabular-nums"
									style={heatCellStyle(val, heatmapData.maxAvg)}
								>
									{val > 0 ? formatGBP(val, { decimals: 0 }) : '—'}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<!-- Goods Received & Petty Cash Rollups -->
	<div class="grid gap-5 lg:grid-cols-2">
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="flex items-center justify-between border-b border-border-sage px-5 py-3.5">
				<div class="flex items-center gap-2">
					<Package class="size-4 text-sage-accent" />
					<h3 class="text-sm font-bold text-ink-primary">Top Goods Received Suppliers</h3>
				</div>
				<span class="text-xs text-ink-muted">Top 12 by spend</span>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Supplier</th>
							<th class="px-4 py-2.5 font-semibold">Group</th>
							<th class="px-4 py-2.5 text-right font-semibold">Deliveries</th>
							<th class="px-4 py-2.5 text-right font-semibold">Total Spend</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each goodsBySupplier as g (g.supplier)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2 font-semibold text-ink-primary">{g.supplier}</td>
								<td class="px-4 py-2">
									<StatusPill
										tone={g.group === 'food' ? 'pass' : 'neutral'}
										label={g.group === 'food' ? 'Food' : 'Non-Food'}
									/>
								</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">{g.deliveries}</td>
								<td class="px-4 py-2 text-right font-bold text-ink-primary tabular-nums">
									{formatGBP(g.total)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="flex items-center justify-between border-b border-border-sage px-5 py-3.5">
				<div class="flex items-center gap-2">
					<Wallet class="size-4 text-sage-accent" />
					<h3 class="text-sm font-bold text-ink-primary">Petty Cash by Category</h3>
				</div>
				<span class="text-xs text-ink-muted">Top 12 categories</span>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Category</th>
							<th class="px-4 py-2.5 text-right font-semibold">Receipts</th>
							<th class="px-4 py-2.5 text-right font-semibold">Total Paid</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each pettyByCategory as p (p.category)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2 font-semibold text-ink-primary">{p.category}</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">{p.items}</td>
								<td class="px-4 py-2 text-right font-bold text-ink-primary tabular-nums">
									{formatGBP(p.total)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>

	<!-- Weekly Bank Reconciliation & Rota Productivity Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
		>
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					Weekly Till, Bank Reconciliation &amp; Rota Register
				</h2>
				<p class="text-xs text-ink-muted">
					All {filteredWeeks.length} matching WDB weeks (most recent first)
				</p>
			</div>
		</div>
		<div class="max-h-[460px] overflow-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="sticky top-0 bg-table-head text-white">
					<tr>
						<th class="px-3.5 py-2.5 font-semibold">Week Ending</th>
						<th class="px-3.5 py-2.5 font-semibold">Branch</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Gross Sales</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Card</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Petty Cash</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Exp Cash</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Banked</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Cash Var</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Food GP%</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Op Hrs</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">£/Hr</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each [...filteredWeeks].reverse() as w (w.id)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-3.5 py-2 font-semibold text-ink-primary">
								{formatUKDate(w.weekEnding)}
							</td>
							<td class="px-3.5 py-2">
								<StatusPill tone={branchTone(w.branchId)} label={branchLabel(w.branchId)} />
							</td>
							<td class="px-3.5 py-2 text-right font-semibold tabular-nums">
								{formatGBP(w.grossSales)}
							</td>
							<td class="px-3.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(w.cardTakings)}
							</td>
							<td class="px-3.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(w.pettyCash)}
							</td>
							<td class="px-3.5 py-2 text-right tabular-nums">{formatGBP(w.cashToBank)}</td>
							<td class="px-3.5 py-2 text-right tabular-nums">{formatGBP(w.actualCashBanked)}</td>
							<td
								class={`px-3.5 py-2 text-right font-semibold tabular-nums ${
									Math.abs(w.cashVariance) < 0.05
										? 'text-status-pass'
										: Math.abs(w.cashVariance) <= 20
											? 'text-status-warn'
											: 'text-status-danger'
								}`}
							>
								{formatGBP(w.cashVariance, { signed: true })}
							</td>
							<td class="px-3.5 py-2 text-right font-semibold tabular-nums">
								{w.foodGpPct > 0 ? formatPct(w.foodGpPct) : '—'}
							</td>
							<td class="px-3.5 py-2 text-right text-ink-muted tabular-nums">
								{formatNumber(w.rotaOperationalHrs, 1)}
							</td>
							<td class="px-3.5 py-2 text-right font-medium text-sage-accent tabular-nums">
								{w.salesPerManHr > 0 ? formatGBP(w.salesPerManHr) : '—'}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>
