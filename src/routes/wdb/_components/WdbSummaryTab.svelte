<script lang="ts">
	import {
		AlertTriangle,
		ArrowRight,
		Banknote,
		CalendarDays,
		CheckCircle2,
		CreditCard,
		Percent,
		Receipt,
		Scale,
		TrendingUp,
		Users
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import SimpleSvgChart, { type ChartSeries } from '$lib/components/SimpleSvgChart.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { sumDayNumbers, type WdbComputedTotals } from '$lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type WdbDailyFigures } from '$lib/domain/types';
	import { formatGBP, formatNumber, formatPct } from '$lib/format';
	import {
		WDB_DAYS,
		getDailyOperationalHours,
		type SerializedRotaSummaryRow,
		type WdbTabId
	} from './wdb-constants';

	interface Props {
		weekEnding: string;
		dayDates: Record<DayKey, string>;
		dailyFigures: WdbDailyFigures;
		computed: WdbComputedTotals;
		rotaEntries: readonly SerializedRotaSummaryRow[];
		canRota: boolean;
		onSelectTab: (tab: WdbTabId) => void;
	}

	let { weekEnding, dayDates, dailyFigures, computed, rotaEntries, canRota, onSelectTab }: Props =
		$props();

	const dailyOpHrs = $derived(getDailyOperationalHours(rotaEntries));

	const cashVarianceStatus = $derived.by(() => {
		const v = computed.cashVariance;
		if (Math.abs(v) < 0.01) {
			return {
				tone: 'pass' as const,
				label: 'BALANCED',
				detail: 'Actual cash banked matches expected cash to bank within £0.01.'
			};
		}
		if (v > 0) {
			return {
				tone: 'caution' as const,
				label: `OVER ${formatGBP(v, { signed: true })}`,
				detail: 'More cash banked than expected — check till floats, vouchers, or petty cash.'
			};
		}
		return {
			tone: 'critical' as const,
			label: `SHORT ${formatGBP(v)}`,
			detail: 'Cash shortage detected — verify PDQ card batch, receipts, and banking slip.'
		};
	});

	const categoryDeltaTotal = $derived(sumDayNumbers(computed.daily.categoryCheck));
	const hourlyDeltaTotal = $derived(sumDayNumbers(computed.daily.hourlyCheck));
	const hasAnyCategoryData = $derived(Math.abs(categoryDeltaTotal + computed.grossSales) > 0.01);
	const hasAnyHourlyData = $derived(Math.abs(hourlyDeltaTotal + computed.grossSales) > 0.01);

	const crossCheckStatus = $derived.by(() => {
		const catOff = hasAnyCategoryData && Math.abs(categoryDeltaTotal) >= 0.01;
		const hrOff = hasAnyHourlyData && Math.abs(hourlyDeltaTotal) >= 0.01;
		if (!catOff && !hrOff) {
			return {
				tone: 'pass' as const,
				label: 'CROSS-CHECKS OK',
				detail:
					hasAnyCategoryData || hasAnyHourlyData
						? 'Category and Hourly totals align with Gross Sales.'
						: 'Enter Category or Hourly breakdowns to cross-check against Gross Sales.'
			};
		}
		const parts: string[] = [];
		if (catOff) parts.push(`Categories Δ ${formatGBP(categoryDeltaTotal, { signed: true })}`);
		if (hrOff) parts.push(`Hourly Δ ${formatGBP(hourlyDeltaTotal, { signed: true })}`);
		return {
			tone: 'caution' as const,
			label: 'CHECK VARIANCE',
			detail: parts.join(' · ')
		};
	});

	const pettyStatus = $derived.by(() => {
		const missing = computed.expensesMissingClassification;
		if (missing === 0) {
			return {
				tone: 'pass' as const,
				label: 'ALL CLASSIFIED',
				detail: `Food ${formatGBP(computed.pettyCashFood)} · Non-Food ${formatGBP(computed.pettyCashNonFood)}`
			};
		}
		return {
			tone: 'caution' as const,
			label: `${missing} UNCLASSIFIED`,
			detail: `${missing} petty cash receipt${missing === 1 ? '' : 's'} missing Food Stock (Yes/No) tag — affects True Food GP%.`
		};
	});

	const foodGpTone = $derived<'pass' | 'caution' | 'critical' | 'default'>(
		computed.netSales <= 0
			? 'default'
			: computed.foodGpPct >= 70
				? 'pass'
				: computed.foodGpPct >= 62
					? 'caution'
					: 'critical'
	);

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
	<!-- 3 End-of-Week Health Check Banners -->
	<div class="grid grid-cols-1 gap-3 lg:grid-cols-3">
		<button
			type="button"
			onclick={() => onSelectTab('wbd')}
			class="flex items-start gap-3 rounded-xl border border-border-sage bg-white p-4 text-left shadow-xs transition hover:border-border-strong"
		>
			<div
				class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg {cashVarianceStatus.tone ===
				'pass'
					? 'bg-status-pass-soft text-status-pass'
					: cashVarianceStatus.tone === 'caution'
						? 'bg-status-warn-soft text-status-warn'
						: 'bg-status-danger-soft text-status-danger'}"
			>
				{#if cashVarianceStatus.tone === 'pass'}
					<CheckCircle2 class="size-5" />
				{:else}
					<AlertTriangle class="size-5" />
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-xs font-bold tracking-wide text-ink-muted uppercase">
						1. Cash Reconciliation
					</p>
					<StatusPill tone={cashVarianceStatus.tone} label={cashVarianceStatus.label} />
				</div>
				<p class="mt-1 text-xs text-ink-muted">{cashVarianceStatus.detail}</p>
			</div>
		</button>

		<button
			type="button"
			onclick={() => onSelectTab('hourly')}
			class="flex items-start gap-3 rounded-xl border border-border-sage bg-white p-4 text-left shadow-xs transition hover:border-border-strong"
		>
			<div
				class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg {crossCheckStatus.tone ===
				'pass'
					? 'bg-status-pass-soft text-status-pass'
					: 'bg-status-warn-soft text-status-warn'}"
			>
				{#if crossCheckStatus.tone === 'pass'}
					<Scale class="size-5" />
				{:else}
					<AlertTriangle class="size-5" />
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-xs font-bold tracking-wide text-ink-muted uppercase">
						2. Category &amp; Hourly Check
					</p>
					<StatusPill tone={crossCheckStatus.tone} label={crossCheckStatus.label} />
				</div>
				<p class="mt-1 text-xs text-ink-muted">{crossCheckStatus.detail}</p>
			</div>
		</button>

		<button
			type="button"
			onclick={() => onSelectTab('expenses')}
			class="flex items-start gap-3 rounded-xl border border-border-sage bg-white p-4 text-left shadow-xs transition hover:border-border-strong"
		>
			<div
				class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg {pettyStatus.tone ===
				'pass'
					? 'bg-status-pass-soft text-status-pass'
					: 'bg-status-warn-soft text-status-warn'}"
			>
				{#if pettyStatus.tone === 'pass'}
					<Receipt class="size-5" />
				{:else}
					<AlertTriangle class="size-5" />
				{/if}
			</div>
			<div class="min-w-0 flex-1">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="text-xs font-bold tracking-wide text-ink-muted uppercase">
						3. Petty Cash Tagging
					</p>
					<StatusPill tone={pettyStatus.tone} label={pettyStatus.label} />
				</div>
				<p class="mt-1 text-xs text-ink-muted">{pettyStatus.detail}</p>
			</div>
		</button>
	</div>

	<!-- Executive KPI Grid -->
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="Gross Sales (Inc. VAT)"
			value={formatGBP(computed.grossSales)}
			subtext={computed.forecastSales > 0
				? `Forecast ${formatGBP(computed.forecastSales)} (${formatGBP(computed.grossSales - computed.forecastSales, { signed: true })})`
				: `UK 20% VAT: ${formatGBP(computed.vatAmount)} (VAT Sales ÷ 6)`}
			tone="dark"
			icon={TrendingUp}
		/>
		<KpiCard
			label="Net Sales (Excl. VAT & Vouchers)"
			value={formatGBP(computed.netSales)}
			subtext={`VAT ${formatGBP(computed.vatAmount)} · Discounts ${formatGBP(sumDayNumbers(dailyFigures.discountsTill))}`}
			tone="default"
			icon={Banknote}
		/>
		<KpiCard
			label="Card vs Cash Banked"
			value={formatGBP(computed.cardTakings)}
			subtext={`Card ${formatPct(cardSharePct, 1)} · Cash Banked ${formatGBP(computed.actualCashBanked)}`}
			tone="info"
			icon={CreditCard}
		/>
		<KpiCard
			label="Cash Variance"
			value={formatGBP(computed.cashVariance, { signed: true })}
			subtext={`Expected to bank ${formatGBP(computed.cashToBank)} · Petty ${formatGBP(computed.pettyCash)}`}
			tone={cashVarianceStatus.tone}
			icon={Scale}
		/>
		<KpiCard
			label="True Food & Drink GP%"
			value={formatPct(computed.foodGpPct, 1)}
			subtext={`Target ≥ 70.0% · Food Usage ${formatGBP(computed.foodUsage)}`}
			tone={foodGpTone}
			icon={Percent}
		>
			{#snippet badge()}
				<StatusPill
					tone={computed.netSales <= 0
						? 'neutral'
						: computed.foodGpPct >= 70
							? 'pass'
							: computed.foodGpPct >= 62
								? 'caution'
								: 'critical'}
					label={computed.netSales <= 0
						? 'No Sales'
						: computed.foodGpPct >= 70
							? 'On Target'
							: 'Below 70%'}
				/>
			{/snippet}
		</KpiCard>
		<KpiCard
			label="Non-Food & Total Purchases"
			value={formatPct(computed.totalPurchasesPct, 1)}
			subtext={`Non-Food Usage ${formatPct(computed.nonFoodUsagePct, 1)} · Total ${formatGBP(computed.foodPurchases + computed.nonFoodPurchases)}`}
			tone="default"
			icon={Receipt}
		/>
		<KpiCard
			label="Labour Operational Hrs"
			value={`${formatNumber(computed.rotaOperationalHrs, 1)} hrs`}
			subtext={`Actual ${formatNumber(computed.rotaActualHrs, 1)}h · Forecast ${formatNumber(computed.rotaForecastHrs, 1)}h`}
			tone="default"
			icon={Users}
			href={canRota ? `/rota?week=${weekEnding}` : undefined}
		/>
		<KpiCard
			label="Sales / Operational Man-Hr"
			value={computed.salesPerManHr > 0 ? formatGBP(computed.salesPerManHr) : '—'}
			subtext={`Wastage ${formatGBP(computed.wastageSalesVal)} · Refunds ${computed.refundCount} (${formatGBP(computed.refundValue)})`}
			tone={computed.salesPerManHr >= 45 ? 'pass' : 'default'}
			icon={CalendarDays}
		/>
	</div>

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
