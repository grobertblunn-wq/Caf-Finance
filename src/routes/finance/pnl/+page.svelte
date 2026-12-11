<script lang="ts">
	import {
		ArrowDownRight,
		ArrowUpRight,
		Download,
		ExternalLink,
		Landmark,
		TrendingUp
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import SimpleSvgChart from '$lib/components/SimpleSvgChart.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { downloadFile, formatGBP, formatPct, formatUKDate, toCsv } from '$lib/format';
	import { formatMonthShort } from '../finance-meta';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let periodMode = $state<'ttm' | 'all'>('ttm');

	const visibleMonths = $derived(
		periodMode === 'ttm' ? data.monthly.filter((m) => !m.isPartial) : data.monthly
	);

	const totals = $derived.by(() => {
		let operatingIn = 0;
		let nonOperatingIn = 0;
		let operatingOut = 0;
		let nonOperatingOut = 0;
		for (const m of visibleMonths) {
			operatingIn += m.operatingIn;
			nonOperatingIn += m.nonOperatingIn;
			operatingOut += m.operatingOut;
			nonOperatingOut += m.nonOperatingOut;
		}
		const operatingProfit = operatingIn - operatingOut;
		const operatingMargin = operatingIn > 0 ? (operatingProfit / operatingIn) * 100 : 0;
		const netCashFlow = operatingIn + nonOperatingIn - operatingOut - nonOperatingOut;
		return {
			operatingIn,
			nonOperatingIn,
			operatingOut,
			nonOperatingOut,
			operatingProfit,
			operatingMargin,
			netCashFlow
		};
	});

	const chartLabels = $derived(visibleMonths.map((m) => formatMonthShort(m.month)));
	const chartSeries = $derived([
		{
			name: 'Money In (Trading)',
			values: visibleMonths.map((m) => m.operatingIn),
			color: '#2E6F56',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Operating Outflows',
			values: visibleMonths.map((m) => m.operatingOut),
			color: '#C0322B',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Closing Bank Balance',
			values: visibleMonths.map((m) => m.closingBalance),
			color: '#17231E',
			kind: 'line' as const,
			yAxis: 'right' as const
		}
	]);

	const incomeCategories = $derived(
		data.categories
			.filter((c) => c.flowType === 'Operating Income' || c.flowType === 'Non-Operating Inflow')
			.sort((a, b) => (periodMode === 'ttm' ? b.ttmTotal - a.ttmTotal : b.allTotal - a.allTotal))
	);

	const expenseCategories = $derived(
		data.categories
			.filter((c) => c.flowType === 'Operating Expense' || c.flowType === 'Non-Operating Outflow')
			.sort((a, b) => (periodMode === 'ttm' ? b.ttmTotal - a.ttmTotal : b.allTotal - a.allTotal))
	);

	function exportPnlCsv(): void {
		const rows = visibleMonths.map((m) => ({
			Month: m.month,
			PeriodType: m.isPartial ? 'Partial' : 'Complete',
			OperatingIncome: m.operatingIn.toFixed(2),
			NonOperatingInflow: m.nonOperatingIn.toFixed(2),
			OperatingExpense: m.operatingOut.toFixed(2),
			NonOperatingOutflow: m.nonOperatingOut.toFixed(2),
			OperatingCashProfit: m.operatingProfit.toFixed(2),
			NetCashMovement: m.netCashFlow.toFixed(2),
			ClosingBalance: m.closingBalance.toFixed(2)
		}));
		downloadFile(toCsv(rows), `STB_PnL_${periodMode}_${new Date().toISOString().slice(0, 10)}.csv`);
	}
</script>

<svelte:head>
	<title>Money In &amp; Out (P&amp;L) — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	<!-- Controls Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-2">
			<span class="text-xs font-semibold tracking-wider text-ink-muted uppercase">Period:</span>
			<div class="inline-flex rounded-xl border border-border-sage bg-surface-subtle p-1">
				<button
					type="button"
					onclick={() => (periodMode = 'ttm')}
					class={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
						periodMode === 'ttm'
							? 'bg-pine-dark text-white shadow-xs'
							: 'text-ink-muted hover:text-ink-primary'
					}`}
				>
					TTM (12 Complete: Nov 2025–Oct 2026)
				</button>
				<button
					type="button"
					onclick={() => (periodMode = 'all')}
					class={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
						periodMode === 'all'
							? 'bg-pine-dark text-white shadow-xs'
							: 'text-ink-muted hover:text-ink-primary'
					}`}
				>
					All {data.monthly.length} Months (incl. Partial)
				</button>
			</div>

			{#if periodMode === 'all'}
				<StatusPill tone="caution" label="Partial months badged: 2025-10 & 2026-11" />
			{:else}
				<StatusPill tone="pass" label="Excludes partial months (2025-10 & 2026-11)" />
			{/if}
		</div>

		<button
			type="button"
			onclick={exportPnlCsv}
			class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark transition-colors hover:bg-surface-banner"
		>
			<Download class="size-3.5" />
			Export P&amp;L CSV
		</button>
	</div>

	<!-- 4 Executive KPI Cards -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label={periodMode === 'ttm' ? 'TTM Trading Money In' : 'All-Period Trading In'}
			value={formatGBP(totals.operatingIn)}
			subtext={`Avg ${formatGBP(visibleMonths.length > 0 ? totals.operatingIn / visibleMonths.length : 0)}/mo across ${visibleMonths.length} months`}
			tone="pass"
			icon={ArrowUpRight}
		/>
		<KpiCard
			label={periodMode === 'ttm' ? 'TTM Operating Outflows' : 'All-Period Op Outflows'}
			value={formatGBP(totals.operatingOut)}
			subtext={`Non-op outflows: ${formatGBP(totals.nonOperatingOut)} (drawings & transfers)`}
			tone="critical"
			icon={ArrowDownRight}
		/>
		<KpiCard
			label="Operating Cash Profit"
			value={formatGBP(totals.operatingProfit, { signed: true })}
			subtext={`Operating margin: ${formatPct(totals.operatingMargin)} · Net flow ${formatGBP(totals.netCashFlow, { signed: true })}`}
			tone={totals.operatingProfit >= 0 ? 'pass' : 'critical'}
			icon={TrendingUp}
		/>
		<KpiCard
			label="Reconciled Bank Balance"
			value={formatGBP(data.closingBalance)}
			subtext={data.latestPeriodEnd
				? `As of ${formatUKDate(data.latestPeriodEnd)} (${data.statementCount} RBS statements)`
				: `${data.statementCount} RBS statements`}
			tone="dark"
			href="/finance/audit"
			icon={Landmark}
		/>
	</div>

	<!-- Monthly Money In vs Outflows + Bank Balance Combo Chart -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					Monthly Money In vs Operating Outflows &amp; Closing Balance
				</h2>
				<p class="text-xs text-ink-muted">
					Botanical Sage inflows, red operating outflows, and Deep Pine closing bank balance line
				</p>
			</div>
			<StatusPill tone="info" label={`${visibleMonths.length} months charted`} />
		</div>
		<SimpleSvgChart
			type="combo"
			labels={chartLabels}
			series={chartSeries}
			height={290}
			valueFormat="gbp"
			secondaryFormat="gbp"
		/>
	</section>

	<!-- Monthly P&L Summary Matrix -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
		>
			<div>
				<h2 class="text-base font-bold text-ink-primary">Monthly Cash-Basis P&amp;L Matrix</h2>
				<p class="text-xs text-ink-muted">
					Click any month to inspect its reconciled transactions in the Bank Ledger
				</p>
			</div>
		</div>
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-4 py-3 font-semibold">Month</th>
						<th class="px-4 py-3 text-right font-semibold">Trading In</th>
						<th class="px-4 py-3 text-right font-semibold">Non-Op In</th>
						<th class="px-4 py-3 text-right font-semibold">Operating Out</th>
						<th class="px-4 py-3 text-right font-semibold">Non-Op Out</th>
						<th class="px-4 py-3 text-right font-semibold">Op Profit</th>
						<th class="px-4 py-3 text-right font-semibold">Net Cash</th>
						<th class="px-4 py-3 text-right font-semibold">Closing Bal</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each visibleMonths as m (m.month)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-4 py-2.5 font-semibold text-ink-primary">
								<a
									href={`/finance/ledger?month=${encodeURIComponent(m.month)}`}
									class="inline-flex items-center gap-1.5 text-sage-accent hover:underline"
								>
									<span>{m.month}</span>
									{#if m.isPartial}
										<StatusPill tone="caution" label="Partial" />
									{/if}
								</a>
							</td>
							<td class="px-4 py-2.5 text-right font-medium text-status-pass tabular-nums">
								{formatGBP(m.operatingIn)}
							</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
								{formatGBP(m.nonOperatingIn)}
							</td>
							<td class="px-4 py-2.5 text-right font-medium text-status-danger tabular-nums">
								{formatGBP(m.operatingOut)}
							</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
								{formatGBP(m.nonOperatingOut)}
							</td>
							<td
								class={`px-4 py-2.5 text-right font-bold tabular-nums ${
									m.operatingProfit >= 0 ? 'text-status-pass' : 'text-status-danger'
								}`}
							>
								{formatGBP(m.operatingProfit, { signed: true })}
							</td>
							<td
								class={`px-4 py-2.5 text-right font-semibold tabular-nums ${
									m.netCashFlow >= 0 ? 'text-status-pass' : 'text-status-danger'
								}`}
							>
								{formatGBP(m.netCashFlow, { signed: true })}
							</td>
							<td class="px-4 py-2.5 text-right font-bold text-pine-dark tabular-nums">
								{formatGBP(m.closingBalance)}
							</td>
						</tr>
					{/each}
				</tbody>
				<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold text-ink-primary">
					<tr>
						<td class="px-4 py-3">Total ({visibleMonths.length} months)</td>
						<td class="px-4 py-3 text-right text-status-pass tabular-nums">
							{formatGBP(totals.operatingIn)}
						</td>
						<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.nonOperatingIn)}</td>
						<td class="px-4 py-3 text-right text-status-danger tabular-nums">
							{formatGBP(totals.operatingOut)}
						</td>
						<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.nonOperatingOut)}</td>
						<td
							class={`px-4 py-3 text-right tabular-nums ${
								totals.operatingProfit >= 0 ? 'text-status-pass' : 'text-status-danger'
							}`}
						>
							{formatGBP(totals.operatingProfit, { signed: true })}
						</td>
						<td
							class={`px-4 py-3 text-right tabular-nums ${
								totals.netCashFlow >= 0 ? 'text-status-pass' : 'text-status-danger'
							}`}
						>
							{formatGBP(totals.netCashFlow, { signed: true })}
						</td>
						<td class="px-4 py-3 text-right text-pine-dark tabular-nums">
							{formatGBP(data.closingBalance)}
						</td>
					</tr>
				</tfoot>
			</table>
		</div>
	</section>

	<!-- Category Breakdown (Click-to-Drill into Ledger) -->
	<div class="grid gap-5 lg:grid-cols-2">
		<!-- Income Categories -->
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="border-b border-border-sage bg-surface-tint/60 px-5 py-3.5">
				<h3 class="text-sm font-bold text-pine-dark">Inflows by Category (Drill to Ledger)</h3>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Category</th>
							<th class="px-4 py-2.5 font-semibold">Type</th>
							<th class="px-4 py-2.5 text-right font-semibold">Period Total</th>
							<th class="px-4 py-2.5 text-right font-semibold">% of Trading</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each incomeCategories as cat (`${cat.flowType}-${cat.category}`)}
							{@const val = periodMode === 'ttm' ? cat.ttmTotal : cat.allTotal}
							{@const pct = totals.operatingIn > 0 ? (val / totals.operatingIn) * 100 : 0}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2.5 font-semibold">
									<a
										href={`/finance/ledger?category=${encodeURIComponent(cat.category)}`}
										class="inline-flex items-center gap-1 text-sage-accent hover:underline"
									>
										<span>{cat.category}</span>
										<ExternalLink class="size-3" />
									</a>
								</td>
								<td class="px-4 py-2.5">
									<StatusPill
										tone={cat.flowType === 'Operating Income' ? 'pass' : 'neutral'}
										label={cat.flowType === 'Operating Income' ? 'Trading' : 'Non-Op'}
									/>
								</td>
								<td class="px-4 py-2.5 text-right font-bold text-status-pass tabular-nums">
									{formatGBP(val)}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatPct(pct)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<!-- Expense Categories -->
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="border-b border-border-sage bg-surface-tint/60 px-5 py-3.5">
				<h3 class="text-sm font-bold text-pine-dark">Outflows by Category (Drill to Ledger)</h3>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Category</th>
							<th class="px-4 py-2.5 font-semibold">Type</th>
							<th class="px-4 py-2.5 text-right font-semibold">Period Total</th>
							<th class="px-4 py-2.5 text-right font-semibold">% of Trading</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each expenseCategories as cat (`${cat.flowType}-${cat.category}`)}
							{@const val = periodMode === 'ttm' ? cat.ttmTotal : cat.allTotal}
							{@const pct = totals.operatingIn > 0 ? (val / totals.operatingIn) * 100 : 0}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2.5 font-semibold">
									<a
										href={`/finance/ledger?category=${encodeURIComponent(cat.category)}`}
										class="inline-flex items-center gap-1 text-sage-accent hover:underline"
									>
										<span>{cat.category}</span>
										<ExternalLink class="size-3" />
									</a>
								</td>
								<td class="px-4 py-2.5">
									<StatusPill
										tone={cat.flowType === 'Operating Expense' ? 'critical' : 'caution'}
										label={cat.flowType === 'Operating Expense' ? 'Operating' : 'Non-Op'}
									/>
								</td>
								<td class="px-4 py-2.5 text-right font-bold text-ink-primary tabular-nums">
									{formatGBP(val)}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatPct(pct)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>
</div>
