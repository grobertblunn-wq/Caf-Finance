<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Download, ExternalLink, PieChart, Users, Zap } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import FinancePeriodBar from '#lib/components/FinancePeriodBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { round2 } from '#lib/domain/calculations';
	import {
		periodToSearchParams,
		type FinancePeriodSelection
	} from '#lib/domain/finance-periods';
	import { downloadFile, formatGBP, formatNumber, formatPct, toCsv } from '#lib/format';
	import { formatMonthShort } from '../finance-meta';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function handlePeriodChange(next: FinancePeriodSelection): void {
		const params = new SvelteURLSearchParams(periodToSearchParams(next));
		void goto(`${page.url.pathname}?${params.toString()}`);
	}

	function ledgerCategoryHref(category: string): string {
		const params = new SvelteURLSearchParams();
		params.set('category', category);
		const months = data.resolvedPeriod.months;
		if (months.length === 1) {
			params.set('month', months[0]);
		} else if (months.length > 1) {
			params.set('monthFrom', months[0]);
			params.set('monthTo', months[months.length - 1]);
		}
		return `/finance/ledger?${params.toString()}`;
	}

	const driverSignals = $derived(data.andon.signals.filter((s) => s.id === 'prime_cost'));

	function categorySharePct(matchers: readonly string[]): number {
		const sum = data.drivers
			.filter((d) => matchers.some((m) => d.category.toLowerCase().includes(m)))
			.reduce((s, d) => s + d.total, 0);
		return data.totalRevenue > 0 ? (sum / data.totalRevenue) * 100 : 0;
	}

	const cogsShare = $derived(categorySharePct(['cogs', 'packaging']));
	const labourShare = $derived(categorySharePct(['payroll', 'wage']));
	const primeCostPct = $derived(round2(cogsShare + labourShare));

	const benchmarks = $derived([
		{
			name: 'Food + Staff Cost',
			actualPct: primeCostPct,
			bandLabel: `≤ ${data.andon.thresholds.primeCostCautionPct}%`,
			high: data.andon.thresholds.primeCostCautionPct,
			action: 'Reprice low-margin menu items & trim quiet-hour rota shifts'
		},
		{
			name: 'Food, Drink & Packaging',
			actualPct: cogsShare,
			bandLabel: `≤ ${data.andon.thresholds.cogsMaxPct}%`,
			high: data.andon.thresholds.cogsMaxPct,
			action: 'Check supplier price increases & food wastage'
		},
		{
			name: 'Staff Labour & Payroll',
			actualPct: labourShare,
			bandLabel: `≤ ${data.andon.thresholds.labourMaxPct}%`,
			high: data.andon.thresholds.labourMaxPct,
			action: 'Review rota hours vs hourly sales heatmap'
		},
		{
			name: 'Rent & Property',
			actualPct: categorySharePct(['rent']),
			bandLabel: `≤ ${data.andon.thresholds.rentMaxPct}%`,
			high: data.andon.thresholds.rentMaxPct,
			action: 'Fixed lease cost — grow off-peak ticket average'
		},
		{
			name: 'Utilities & Waste',
			actualPct: categorySharePct(['utilit']),
			bandLabel: `≤ ${data.andon.thresholds.utilitiesMaxPct}%`,
			high: data.andon.thresholds.utilitiesMaxPct,
			action: 'Audit oven/fridge schedules & tariff renewal'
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
			name: 'Food & Pkg (% of sales)',
			values: data.monthlyTrend.map((m) => m.cogsPct),
			color: '#2E6F56',
			kind: 'line' as const
		},
		{
			name: 'Staff (% of sales)',
			values: data.monthlyTrend.map((m) => m.labourPct),
			color: '#17231E',
			kind: 'line' as const
		},
		{
			name: 'Rent + Utilities (% of sales)',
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


<div class="space-y-5">
	<!-- Historic Period Selector -->
	<FinancePeriodBar
		availableMonths={data.availableMonths}
		partialMonths={data.partialMonths}
		resolved={data.resolvedPeriod}
		onSelect={handlePeriodChange}
	>
		{#snippet actions()}
			<button
				type="button"
				onclick={exportDriversCsv}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Drivers CSV
			</button>
		{/snippet}
	</FinancePeriodBar>

	<!-- ANDON Prime Cost Control -->
	<AndonPageStrip signals={driverSignals} canResolve={data.andon.canResolve} title="Cost Alerts" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{ label: 'Food + Staff Cost', value: formatPct(primeCostPct), subtext: `Target ≤ ${data.andon.thresholds.primeCostCautionPct}%` },
			{ label: 'Food & Packaging', value: formatPct(cogsShare), subtext: `Target ≤ ${data.andon.thresholds.cogsMaxPct}%` },
			{ label: 'Staff Cost', value: formatPct(labourShare), subtext: `Target ≤ ${data.andon.thresholds.labourMaxPct}%` },
			{ label: `${data.resolvedPeriod.shortLabel} Revenue`, value: formatGBP(data.totalRevenue), subtext: `Costs ${formatGBP(data.totalOpOutflows)}` }
		]}
	/>

	<!-- Cost Health Benchmark Matrix -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="border-b border-border-sage px-5 py-3.5">
			<h2 class="text-sm font-bold text-ink-primary">Key Cost Targets</h2>
			<p class="text-xs text-ink-muted">{data.resolvedPeriod.label} vs hospitality target limits</p>
		</div>
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-surface-subtle text-ink-muted">
					<tr>
						<th class="px-4 py-2.5 font-semibold">Cost Driver</th>
						<th class="px-4 py-2.5 text-right font-semibold">Actual %</th>
						<th class="px-4 py-2.5 text-right font-semibold">Target</th>
						<th class="px-4 py-2.5 font-semibold">Status</th>
						<th class="px-4 py-2.5 font-semibold">Action Plan When Over Band</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each benchmarks as b (b.name)}
						{@const tone = benchTone(b.actualPct, b.high)}
						<tr>
							<td class="px-4 py-2.5 font-semibold text-ink-primary">{b.name}</td>
							<td class="px-4 py-2.5 text-right font-bold tabular-nums">{formatPct(b.actualPct)}</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">{b.bandLabel}</td>
							<td class="px-4 py-2.5">
								<StatusPill
									{tone}
									label={b.actualPct <= b.high
										? 'Within Target'
										: `+${(b.actualPct - b.high).toFixed(1)}% Over Target`}
								/>
							</td>
							<td class="px-4 py-2.5 text-ink-muted">
								{b.actualPct <= b.high ? 'No action required' : b.action}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<!-- Monthly Cost Driver Share Trend + Staff Payroll Cost Breakdown -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-7">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						Monthly Costs (% of Sales)
					</h2>
					<p class="text-xs text-ink-muted">
						Last 12 full months · Watch quarterly rent spikes in Dec/Mar/Jun/Sep
					</p>
				</div>
				<StatusPill tone="info" label="Last 12 Months" />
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
					<h2 class="text-sm font-bold text-ink-primary">Staff Payroll Breakdown</h2>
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
						<span class="text-ink-muted">Hourly Staff Cost</span>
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
						Spending by Category ({data.resolvedPeriod.shortLabel})
					</h2>
					<p class="text-xs text-ink-muted">
						Period Revenue {formatGBP(data.totalRevenue)} · Operating Costs {formatGBP(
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
						<th class="px-4 py-3 text-right font-semibold">Transactions</th>
						<th class="px-4 py-3 text-right font-semibold">Period Spend</th>
						<th class="px-4 py-3 text-right font-semibold">% of Revenue</th>
						<th class="px-4 py-3 text-right font-semibold">% of Outflows</th>
						<th class="px-4 py-3 font-semibold">Share Visual</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each data.drivers as d, idx (d.category)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-4 py-2.5 text-ink-muted tabular-nums">{idx + 1}</td>
							<td class="px-4 py-2.5 font-semibold">
								<a
									href={ledgerCategoryHref(d.category)}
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
			<strong>UK Independent Café Rule:</strong> Combined Food + Staff Cost should remain
			below <strong>{data.andon.thresholds.primeCostCautionPct}% of net revenue</strong> to comfortably fund commercial rent, utilities, HMRC liabilities,
			debt service, and director drawings.
		</p>
	</div>
</div>
