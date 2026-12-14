<script lang="ts">
	import { Download, ExternalLink, Gauge, PieChart, Users, Zap } from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import SimpleSvgChart from '$lib/components/SimpleSvgChart.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { downloadFile, formatGBP, formatNumber, formatPct, toCsv } from '$lib/format';
	import { formatMonthShort } from '../finance-meta';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function categorySharePct(matchers: readonly string[]): number {
		const sum = data.drivers
			.filter((d) => matchers.some((m) => d.category.toLowerCase().includes(m)))
			.reduce((s, d) => s + d.total, 0);
		return data.totalRevenue > 0 ? (sum / data.totalRevenue) * 100 : 0;
	}

	const benchmarks = $derived([
		{
			name: 'Food, Drink & Packaging COGS',
			actualPct: categorySharePct(['cogs', 'packaging']),
			bandLabel: '28% – 32%',
			low: 28,
			high: 32,
			detail: 'Includes wholesale food, coffee, milk & takeaway disposables'
		},
		{
			name: 'Staff Labour & Payroll',
			actualPct: categorySharePct(['payroll', 'wage']),
			bandLabel: '30% – 35%',
			low: 30,
			high: 35,
			detail: 'Direct bank wage disbursements + NEST pension (excl. unpaid HMRC PAYE)'
		},
		{
			name: 'Rent & Property',
			actualPct: categorySharePct(['rent']),
			bandLabel: '8% – 12%',
			low: 8,
			high: 12,
			detail: 'Quarterly commercial lease + property costs'
		},
		{
			name: 'Utilities & Waste',
			actualPct: categorySharePct(['utilit']),
			bandLabel: '4% – 6%',
			low: 4,
			high: 6,
			detail: 'Commercial electricity, water & trade waste collection'
		}
	]);

	function benchTone(actual: number, high: number): 'pass' | 'caution' | 'critical' {
		if (actual <= high) return 'pass';
		if (actual <= high + 5) return 'caution';
		return 'critical';
	}

	const trendLabels = $derived(data.monthlyTrend.map((m) => formatMonthShort(m.month)));
	const trendSeries = $derived([
		{
			name: 'COGS & Pkg % Rev',
			values: data.monthlyTrend.map((m) => m.cogsPct),
			color: '#2E6F56',
			kind: 'line' as const
		},
		{
			name: 'Labour % Rev',
			values: data.monthlyTrend.map((m) => m.labourPct),
			color: '#17231E',
			kind: 'line' as const
		},
		{
			name: 'Rent + Utilities % Rev',
			values: data.monthlyTrend.map((m) => m.rentUtilPct),
			color: '#B86E08',
			kind: 'line' as const
		}
	]);

	const totalEmployerCost = $derived(
		data.payrollBreakdown.grossPay +
			data.payrollBreakdown.employerNi +
			data.payrollBreakdown.employerPension
	);
	const loadedCostPerHr = $derived(
		data.payrollBreakdown.workedHours > 0
			? totalEmployerCost / data.payrollBreakdown.workedHours
			: 0
	);

	function exportDriversCsv(): void {
		const rows = data.drivers.map((d) => ({
			Category: d.category,
			CostBehavior: d.costBehavior,
			TTMTotal: d.total.toFixed(2),
			PctOfRevenue: d.pctOfRevenue.toFixed(1),
			PctOfOutflows: d.pctOfOutflows.toFixed(1),
			Transactions: d.txnCount
		}));
		downloadFile(toCsv(rows), `STB_Cost_Drivers_${new Date().toISOString().slice(0, 10)}.csv`);
	}
</script>

<svelte:head>
	<title>Key Cost Drivers &amp; Benchmarks — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	<!-- 4 Benchmark KPI Cards -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		{#each benchmarks as b (b.name)}
			{@const tone = benchTone(b.actualPct, b.high)}
			<KpiCard
				label={b.name}
				value={formatPct(b.actualPct)}
				subtext={`UK Café Benchmark: ${b.bandLabel}`}
				tone={tone === 'critical' ? 'critical' : tone === 'caution' ? 'caution' : 'pass'}
				icon={Gauge}
			>
				{#snippet badge()}
					<StatusPill
						{tone}
						label={b.actualPct <= b.high
							? 'Within Band'
							: `+${(b.actualPct - b.high).toFixed(1)}pp Above`}
					/>
				{/snippet}
			</KpiCard>
		{/each}
	</div>

	<!-- Monthly Cost Driver Share Trend + Staff Payroll Cost Breakdown -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-7">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						Monthly Cost Drivers (% of Trading Revenue)
					</h2>
					<p class="text-xs text-ink-muted">
						Complete TTM months (Nov 2025 – Oct 2026) · Watch quarterly rent spikes in
						Dec/Mar/Jun/Sep
					</p>
				</div>
				<StatusPill tone="info" label="TTM Basis" />
			</div>
			<SimpleSvgChart
				type="line"
				labels={trendLabels}
				series={trendSeries}
				height={270}
				valueFormat="pct"
			/>
		</section>

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-5">
			<div class="mb-4 flex items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<Users class="size-4 text-sage-accent" />
					<h2 class="text-sm font-bold text-ink-primary">Staff Payroll Cost Driver Breakdown</h2>
				</div>
				<StatusPill tone="pass" label={`${data.payrollBreakdown.runsCount} verified runs`} />
			</div>

			<div class="space-y-3 text-xs">
				<div class="grid grid-cols-2 gap-3">
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3">
						<span class="text-ink-muted">Total Employer Cost</span>
						<p class="mt-1 text-lg font-bold text-pine-dark tabular-nums">
							{formatGBP(totalEmployerCost)}
						</p>
					</div>
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3">
						<span class="text-ink-muted">Loaded Cost / Worked Hr</span>
						<p class="mt-1 text-lg font-bold text-sage-accent tabular-nums">
							{formatGBP(loadedCostPerHr)}/hr
						</p>
					</div>
				</div>

				<div class="space-y-2 rounded-xl border border-border-sage p-3.5">
					<div class="flex justify-between">
						<span class="text-ink-muted">Gross Staff Wages (incl. Holiday Pay)</span>
						<span class="font-bold tabular-nums">{formatGBP(data.payrollBreakdown.grossPay)}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-ink-muted">Employer National Insurance</span>
						<span class="font-semibold tabular-nums">
							{formatGBP(data.payrollBreakdown.employerNi)}
						</span>
					</div>
					<div class="flex justify-between">
						<span class="text-ink-muted">Employer Pension (NEST)</span>
						<span class="font-semibold tabular-nums">
							{formatGBP(data.payrollBreakdown.employerPension)}
						</span>
					</div>
					<div class="flex justify-between border-t border-border-sage/70 pt-2">
						<span class="text-ink-muted">Holiday Pay Paid Out</span>
						<span class="font-semibold text-status-info tabular-nums">
							{formatGBP(data.payrollBreakdown.holidayPay)}
						</span>
					</div>
				</div>

				<div class="rounded-xl border border-border-sage bg-surface-tint/60 p-3.5">
					<p class="mb-2 font-bold text-pine-dark">
						Hours Mix ({formatNumber(data.payrollBreakdown.workedHours, 1)} worked hrs)
					</p>
					<div class="grid grid-cols-3 gap-2 text-center">
						<div class="rounded-lg bg-white p-2">
							<div class="text-[11px] text-ink-muted">Supervisors</div>
							<div class="font-bold text-pine-dark tabular-nums">
								{formatNumber(data.payrollBreakdown.supervisorHours, 0)}h
							</div>
						</div>
						<div class="rounded-lg bg-white p-2">
							<div class="text-[11px] text-ink-muted">Servers</div>
							<div class="font-bold text-sage-accent tabular-nums">
								{formatNumber(data.payrollBreakdown.serverHours, 0)}h
							</div>
						</div>
						<div class="rounded-lg bg-white p-2">
							<div class="text-[11px] text-ink-muted">Cleaners</div>
							<div class="font-bold text-ink-primary tabular-nums">
								{formatNumber(data.payrollBreakdown.cleanerHours, 0)}h
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>
	</div>

	<!-- Ranked Operating Cost Categories Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
		>
			<div class="flex items-center gap-2">
				<PieChart class="size-4 text-sage-accent" />
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						Ranked Operating Outflow Categories (TTM)
					</h2>
					<p class="text-xs text-ink-muted">
						TTM Revenue {formatGBP(data.totalRevenue)} · Operating Outflows {formatGBP(
							data.totalOpOutflows
						)}
					</p>
				</div>
			</div>
			<button
				type="button"
				onclick={exportDriversCsv}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Drivers CSV
			</button>
		</div>

		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-4 py-3 font-semibold">#</th>
						<th class="px-4 py-3 font-semibold">Cost Category</th>
						<th class="px-4 py-3 font-semibold">Cost Behavior</th>
						<th class="px-4 py-3 text-right font-semibold">Txns</th>
						<th class="px-4 py-3 text-right font-semibold">TTM Spend</th>
						<th class="px-4 py-3 text-right font-semibold">% of Revenue</th>
						<th class="px-4 py-3 text-right font-semibold">% of Outflows</th>
						<th class="px-4 py-3 font-semibold">Share Visual</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each data.drivers as d, idx (d.category)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-4 py-2.5 text-ink-light tabular-nums">{idx + 1}</td>
							<td class="px-4 py-2.5 font-semibold">
								<a
									href={`/finance/ledger?category=${encodeURIComponent(d.category)}`}
									class="inline-flex items-center gap-1 text-sage-accent hover:underline"
								>
									<span>{d.category}</span>
									<ExternalLink class="size-3" />
								</a>
							</td>
							<td class="px-4 py-2.5">
								<StatusPill tone="neutral" label={d.costBehavior} />
							</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">{d.txnCount}</td>
							<td class="px-4 py-2.5 text-right font-bold text-ink-primary tabular-nums">
								{formatGBP(d.total)}
							</td>
							<td class="px-4 py-2.5 text-right font-semibold text-pine-dark tabular-nums">
								{formatPct(d.pctOfRevenue)}
							</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
								{formatPct(d.pctOfOutflows)}
							</td>
							<td class="w-40 px-4 py-2.5">
								<div class="h-2 w-full overflow-hidden rounded-full bg-surface-tint">
									<div
										class="h-full rounded-full bg-sage-accent"
										style={`width: ${Math.min(100, Math.max(2, d.pctOfOutflows))}%;`}
									></div>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<!-- Café Health Callout -->
	<div
		class="flex items-start gap-3 rounded-2xl border border-border-strong bg-surface-tint p-4 text-xs text-pine-dark"
	>
		<Zap class="mt-0.5 size-4 shrink-0 text-sage-accent" />
		<p>
			<strong>UK Independent Café Prime Cost Rule:</strong> Combined COGS + Labour should remain
			below <strong>65% of net revenue</strong> to comfortably fund commercial rent, utilities, HMRC liabilities,
			debt service, and director drawings.
		</p>
	</div>
</div>
