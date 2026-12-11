<script lang="ts">
	import { ArrowRight } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import SimpleSvgChart, { type ChartSeries } from '#lib/components/SimpleSvgChart.svelte';
	import {
		evaluateCashVarianceSignal,
		evaluateFoodGpSignal,
		evaluateRefundsSignal,
		evaluateRotaLabourSignal,
		evaluateWastageSignal,
		evaluateWdbHygieneSignal,
		type AndonThresholds
	} from '#lib/domain/andon';
	import { sumDayNumbers, type WdbComputedTotals } from '#lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type WdbDailyFigures } from '#lib/domain/types';
	import { formatGBP, formatNumber, formatPct } from '#lib/format';
	import {
		WDB_DAYS,
		getDailyOperationalHours,
		type SerializedRotaSummaryRow,
		type WdbTabId
	} from './wdb-constants';

	interface Props {
		branchId: string;
		weekEnding: string;
		dayDates: Record<DayKey, string>;
		dailyFigures: WdbDailyFigures;
		computed: WdbComputedTotals;
		rotaEntries: readonly SerializedRotaSummaryRow[];
		canRota: boolean;
		thresholds: AndonThresholds;
		canResolve: boolean;
		onSelectTab: (tab: WdbTabId) => void;
	}

	let {
		branchId,
		weekEnding,
		dayDates,
		dailyFigures,
		computed,
		rotaEntries,
		canRota,
		thresholds,
		canResolve,
		onSelectTab
	}: Props = $props();

	const dailyOpHrs = $derived(getDailyOperationalHours(rotaEntries));

	const categoryDeltaTotal = $derived(sumDayNumbers(computed.daily.categoryCheck));
	const hourlyDeltaTotal = $derived(sumDayNumbers(computed.daily.hourlyCheck));
	const hasAnyCategoryData = $derived(Math.abs(categoryDeltaTotal + computed.grossSales) > 0.01);
	const hasAnyHourlyData = $derived(Math.abs(hourlyDeltaTotal + computed.grossSales) > 0.01);

	const weekSignals = $derived([
		evaluateCashVarianceSignal({
			branchId,
			periodKey: weekEnding,
			cashVariance: computed.cashVariance,
			hasSales: computed.grossSales > 0,
			thresholds
		}),
		evaluateWdbHygieneSignal({
			branchId,
			periodKey: weekEnding,
			unclassifiedPettyCash: computed.expensesMissingClassification,
			categoryDelta: categoryDeltaTotal,
			hourlyDelta: hourlyDeltaTotal,
			hasCategoryData: hasAnyCategoryData,
			hasHourlyData: hasAnyHourlyData
		}),
		evaluateFoodGpSignal({
			branchId,
			periodKey: weekEnding,
			netSales: computed.netSales,
			foodGpPct: computed.foodGpPct,
			thresholds
		}),
		evaluateWastageSignal({
			branchId,
			periodKey: weekEnding,
			grossSales: computed.grossSales,
			wastageSalesVal: computed.wastageSalesVal,
			thresholds
		}),
		evaluateRefundsSignal({
			branchId,
			periodKey: weekEnding,
			grossSales: computed.grossSales,
			refundValue: computed.refundValue,
			refundCount: computed.refundCount,
			thresholds
		}),
		evaluateRotaLabourSignal({
			branchId,
			periodKey: weekEnding,
			forecastHrs: computed.rotaForecastHrs,
			actualHrs: computed.rotaActualHrs,
			operationalHrs: computed.rotaOperationalHrs,
			grossSales: computed.grossSales,
			thresholds
		})
	]);

	const cardSharePct = $derived(
		computed.grossSales > 0 ? (computed.cardTakings / computed.grossSales) * 100 : 0
	);

	const dailyChartLabels = $derived(WDB_DAYS.map((d) => `${d.key} ${dayDates[d.key]}`));

	const dailyChartSeries = $derived<ChartSeries[]>([
		{
			name: 'Gross Sales',
			values: DAY_KEYS.map((d) => computed.daily.grossSales[d]),
			color: '#2E6F56',
			kind: 'bar'
		},
		{
			name: 'Forecast',
			values: DAY_KEYS.map((d) => dailyFigures.forecastSales[d]),
			color: '#17231E',
			kind: 'line'
		}
	]);

	const paymentChartSeries = $derived<ChartSeries[]>([
		{
			name: 'Card Takings',
			values: DAY_KEYS.map((d) => dailyFigures.cardTakings[d]),
			color: '#225E8A',
			kind: 'bar'
		},
		{
			name: 'Cash Banked',
			values: DAY_KEYS.map((d) => dailyFigures.actualCashBanked[d]),
			color: '#4A9477',
			kind: 'bar'
		}
	]);
</script>

<div class="space-y-6">
	<!-- Week ANDON Signals (Cash, Hygiene, GP%, Wastage, Refunds, Labour) -->
	<AndonPageStrip signals={weekSignals} {canResolve} title="Weekly Trading & Cash-Up Controls" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Gross Sales (Inc. VAT)',
				value: formatGBP(computed.grossSales),
				subtext:
					computed.forecastSales > 0
						? `Forecast ${formatGBP(computed.forecastSales)} (${formatGBP(computed.grossSales - computed.forecastSales, { signed: true })})`
						: `UK 20% VAT: ${formatGBP(computed.vatAmount)}`
			},
			{
				label: 'Net Sales (Excl. VAT)',
				value: formatGBP(computed.netSales),
				subtext: `Discounts ${formatGBP(sumDayNumbers(dailyFigures.discountsTill))} · Petty ${formatGBP(computed.pettyCash)}`
			},
			{
				label: 'Card vs Cash Banked',
				value: formatGBP(computed.cardTakings),
				subtext: `Card ${formatPct(cardSharePct, 1)} · Cash Banked ${formatGBP(computed.actualCashBanked)}`
			},
			{
				label: 'Operational Labour',
				value: `${formatNumber(computed.rotaOperationalHrs, 1)} hrs`,
				subtext: `Actual ${formatNumber(computed.rotaActualHrs, 1)}h · Forecast ${formatNumber(computed.rotaForecastHrs, 1)}h`,
				href: canRota ? `/rota?week=${weekEnding}` : undefined
			}
		]}
	/>

	<!-- Charts Row -->
	<div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
		<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-3 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">Daily Gross Sales vs Forecast</h2>
					<p class="text-xs text-ink-muted">Mon–Sun takings compared to daily forecast line</p>
				</div>
				<button
					type="button"
					onclick={() => onSelectTab('wbd')}
					class="no-print inline-flex items-center gap-1 text-xs font-semibold text-sage-accent hover:text-sage-hover"
				>
					Edit Sales <ArrowRight class="size-3.5" />
				</button>
			</div>
			<SimpleSvgChart
				type="combo"
				labels={dailyChartLabels}
				series={dailyChartSeries}
				height={240}
				valueFormat="gbp"
				emptyMessage="Enter daily sales in the WBD tab to see the weekly chart."
			/>
		</div>

		<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-3 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">Card Takings vs Cash Banked</h2>
					<p class="text-xs text-ink-muted">Daily tender split &amp; banking mix</p>
				</div>
				{#if canRota}
					<a
						href={`/rota?week=${weekEnding}`}
						class="no-print inline-flex items-center gap-1 text-xs font-semibold text-sage-accent hover:text-sage-hover"
					>
						Open Linked Rota <ArrowRight class="size-3.5" />
					</a>
				{/if}
			</div>
			<SimpleSvgChart
				type="grouped-bar"
				labels={dailyChartLabels}
				series={paymentChartSeries}
				height={240}
				valueFormat="gbp"
				emptyMessage="Enter card and cash figures in the WBD tab."
			/>
		</div>
	</div>

	<!-- Daily Executive Rollup Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<div>
				<h2 class="text-sm font-bold text-ink-primary">Mon–Sun Executive Breakdown</h2>
				<p class="text-xs text-ink-muted">
					Live UK 20% VAT, banking reconciliation &amp; synced Rota productivity
				</p>
			</div>
			<span class="text-xs font-medium text-ink-muted">
				Cleaning: {formatNumber(computed.rotaCleaningHrs, 1)}h · Training: {formatNumber(
					computed.rotaTrainingHrs,
					1
				)}h
			</span>
		</div>
		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[780px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="px-3.5 py-2.5 text-left font-semibold">Metric</th>
						{#each WDB_DAYS as day (day.key)}
							<th class="px-2.5 py-2.5 text-right font-semibold">
								<div>{day.key}</div>
								<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
							</th>
						{/each}
						<th class="bg-pine-dark px-3.5 py-2.5 text-right font-bold">Week Total</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					<tr>
						<td class="px-3.5 py-2 font-semibold text-ink-primary">Gross Sales</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right font-semibold text-ink-primary tabular-nums">
								{formatGBP(computed.daily.grossSales[d])}
							</td>
						{/each}
						<td
							class="bg-surface-tint px-3.5 py-2 text-right font-bold text-pine-dark tabular-nums"
						>
							{formatGBP(computed.grossSales)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 text-ink-muted">UK 20% VAT (Sales VAT ÷ 6)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.vatAmount[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.vatAmount)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">
							Net Sales (Excl. VAT &amp; Vouchers)
						</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-primary tabular-nums">
								{formatGBP(computed.daily.netSales[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-bold tabular-nums">
							{formatGBP(computed.netSales)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Card Takings (PDQ)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(dailyFigures.cardTakings[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.cardTakings)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Petty Cash Paid Out</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.pettyCash[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.pettyCash)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Expected Cash to Bank</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.cashToBank[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.cashToBank)}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Actual Cash Banked</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-primary tabular-nums">
								{formatGBP(dailyFigures.actualCashBanked[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-bold tabular-nums">
							{formatGBP(computed.actualCashBanked)}
						</td>
					</tr>
					<tr class="bg-surface-subtle/60">
						<td class="px-3.5 py-2 font-bold text-ink-primary">Cash Variance</td>
						{#each DAY_KEYS as d (d)}
							{@const v = computed.daily.cashVariance[d]}
							<td
								class="px-2.5 py-2 text-right font-semibold tabular-nums {Math.abs(v) < 0.01
									? 'text-status-pass'
									: v > 0
										? 'text-status-warn'
										: 'text-status-danger'}"
							>
								{formatGBP(v, { signed: true })}
							</td>
						{/each}
						<td
							class="bg-surface-tint px-3.5 py-2 text-right font-bold tabular-nums {Math.abs(
								computed.cashVariance
							) < 0.01
								? 'text-status-pass'
								: computed.cashVariance > 0
									? 'text-status-warn'
									: 'text-status-danger'}"
						>
							{formatGBP(computed.cashVariance, { signed: true })}
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Operational Labour Hours (Rota)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2.5 py-2 text-right text-ink-muted tabular-nums">
								{formatNumber(dailyOpHrs[d], 1)}h
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatNumber(computed.rotaOperationalHrs, 1)}h
						</td>
					</tr>
					<tr>
						<td class="px-3.5 py-2 font-semibold text-sage-accent">Sales / Operational Man-Hr</td>
						{#each DAY_KEYS as d (d)}
							{@const sm = dailyOpHrs[d] > 0 ? computed.daily.grossSales[d] / dailyOpHrs[d] : 0}
							<td class="px-2.5 py-2 text-right font-medium text-sage-accent tabular-nums">
								{sm > 0 ? formatGBP(sm) : '—'}
							</td>
						{/each}
						<td
							class="bg-surface-tint px-3.5 py-2 text-right font-bold text-sage-accent tabular-nums"
						>
							{computed.salesPerManHr > 0 ? formatGBP(computed.salesPerManHr) : '—'}
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>
</div>
