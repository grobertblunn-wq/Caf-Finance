<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		Download,
		RotateCcw,
		Save
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { evaluateCashRunwaySignal } from '#lib/domain/andon';
	import { downloadFile, formatGBP, formatPct, toCsv } from '#lib/format';
	import {
		DEFAULT_FORECAST_LEVERS,
		computeForecastProjection,
		formatMonthShort,
		type ForecastLevers
	} from '../finance-meta';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let levers = $state<ForecastLevers>({ ...DEFAULT_FORECAST_LEVERS });
	let leversInitialized = $state(false);
	let overrides = $state<Record<string, number>>({});
	let scenarioName = $state('Working Forecast Plan');
	let activePreset = $state('base');

	$effect(() => {
		if (!leversInitialized) {
			levers = {
				...data.defaultLevers,
				debtServiceMonthly: data.activeDebtMonthly || data.defaultLevers.debtServiceMonthly
			};
			leversInitialized = true;
		} else if (levers.debtServiceMonthly === 0 && data.activeDebtMonthly > 0) {
			levers.debtServiceMonthly = data.activeDebtMonthly;
		}
	});

	interface QuickPreset {
		id: string;
		label: string;
		desc: string;
		apply: () => ForecastLevers;
	}

	const PRESETS: readonly QuickPreset[] = [
		{
			id: 'base',
			label: '1. Base Run-Rate',
			desc: 'Current menu baseline',
			apply: () => ({ ...DEFAULT_FORECAST_LEVERS, debtServiceMonthly: data.activeDebtMonthly })
		},
		{
			id: 'roster',
			label: '2. Roster + NEST',
			desc: 'Current roster basis with NEST pension active',
			apply: () => ({
				...DEFAULT_FORECAST_LEVERS,
				payrollBasis: 'roster',
				includeNest: true,
				debtServiceMonthly: data.activeDebtMonthly
			})
		},
		{
			id: 'full_statutory',
			label: '3. Full Statutory + Debt',
			desc: 'Includes NEST, Director ER NI & all debt payments',
			apply: () => ({
				...DEFAULT_FORECAST_LEVERS,
				includeNest: true,
				includeDirectorErNi: true,
				includeDebtService: true,
				debtServiceMonthly: data.activeDebtMonthly
			})
		},
		{
			id: 'turnaround',
			label: '4. Turnaround (+8% Sales)',
			desc: '+8% revenue, 24% COGS, −6% payroll',
			apply: () => ({
				...DEFAULT_FORECAST_LEVERS,
				salesGrowthPct: 8,
				cogsPct: 24,
				payrollBasis: 'roster',
				payrollDeltaPct: -6,
				includeNest: true,
				debtServiceMonthly: data.activeDebtMonthly
			})
		},
		{
			id: 'downside',
			label: '5. Winter Stress (−8%)',
			desc: '−8% sales, 28.5% COGS, £1,900 elec',
			apply: () => ({
				...DEFAULT_FORECAST_LEVERS,
				salesGrowthPct: -8,
				cogsPct: 28.5,
				electricityMonthly: 1900,
				includeDebtService: true,
				debtServiceMonthly: data.activeDebtMonthly
			})
		}
	];

	function applyPreset(p: QuickPreset): void {
		activePreset = p.id;
		levers = p.apply();
	}

	function loadSavedScenario(s: (typeof data.savedScenarios)[number]): void {
		scenarioName = s.name;
		activePreset = 'saved';
		const cfg = s.configJson;
		levers = {
			salesGrowthPct: Number(cfg.salesGrowthPct ?? DEFAULT_FORECAST_LEVERS.salesGrowthPct),
			cogsPct: Number(cfg.cogsPct ?? DEFAULT_FORECAST_LEVERS.cogsPct),
			payrollBasis: cfg.payrollBasis === 'roster' ? 'roster' : 'ttm',
			payrollDeltaPct: Number(cfg.payrollDeltaPct ?? 0),
			quarterlyRent: Number(cfg.quarterlyRent ?? 7000),
			electricityMonthly: Number(cfg.electricityMonthly ?? 1650),
			utilitiesOtherMonthly: Number(cfg.utilitiesOtherMonthly ?? 260),
			includeNest: Boolean(cfg.includeNest ?? false),
			nestMonthly: Number(cfg.nestMonthly ?? 220),
			directorDrawMonthly: Number(cfg.directorDrawMonthly ?? 2300),
			includeDirectorErNi: Boolean(cfg.includeDirectorErNi ?? false),
			directorErNiMonthly: Number(cfg.directorErNiMonthly ?? 462),
			hmrcPayeMonthly: Number(cfg.hmrcPayeMonthly ?? 2640),
			includeDebtService: Boolean(cfg.includeDebtService ?? false),
			debtServiceMonthly: Number(cfg.debtServiceMonthly ?? data.activeDebtMonthly)
		};
		overrides = { ...(s.overridesJson ?? {}) };
	}

	function setCellOverride(month: string, field: string, raw: string): void {
		const key = `${month}|${field}`;
		const trimmed = raw.trim();
		if (trimmed === '') {
			const next = { ...overrides };
			delete next[key];
			overrides = next;
			return;
		}
		const num = Number(trimmed);
		if (Number.isFinite(num)) {
			overrides = { ...overrides, [key]: num };
		}
	}

	const rows = $derived(computeForecastProjection(data.baseMonths, levers, overrides));

	const summary = $derived.by(() => {
		const totalRev = rows.reduce((s, r) => s + r.revenue, 0);
		const totalOut = rows.reduce((s, r) => s + r.totalOutflows, 0);
		const totalOpProfit = rows.reduce((s, r) => s + r.operatingCashProfit, 0);
		const totalNetMove = rows.reduce((s, r) => s + r.netCashMovement, 0);
		const endingCash = rows.length > 0 ? rows[rows.length - 1].closingBalance : 0;
		let minCash = rows.length > 0 ? rows[0].closingBalance : 0;
		let minMonth: string | null = rows.length > 0 ? rows[0].month : null;
		for (const r of rows) {
			if (r.closingBalance < minCash) {
				minCash = r.closingBalance;
				minMonth = r.month;
			}
		}
		const negativeMonths = rows.filter((r) => r.closingBalance < 0).length;
		return { totalRev, totalOut, totalOpProfit, totalNetMove, endingCash, minCash, minMonth, negativeMonths };
	});

	const liveForecastSignal = $derived([
		evaluateCashRunwaySignal({
			periodKey: new Date().toISOString().slice(0, 7),
			closingBalance: data.baseMonths[0]?.openingBalance ?? 0,
			lowestForecastTrough: rows.length > 0 ? summary.minCash : null,
			lowestTroughMonth: summary.minMonth,
			thresholds: data.andon.thresholds
		})
	]);

	const chartLabels = $derived(rows.map((r) => formatMonthShort(r.month)));
	const chartSeries = $derived([
		{
			name: 'Net Cash Movement',
			values: rows.map((r) => r.netCashMovement),
			color: '#2E6F56',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Projected Closing Cash',
			values: rows.map((r) => r.closingBalance),
			color: '#17231E',
			kind: 'line' as const,
			yAxis: 'right' as const
		}
	]);

	const overrideCount = $derived(Object.keys(overrides).length);

	function exportForecastCsv(): void {
		const csvRows = rows.map((r) => ({
			Month: r.month,
			OpeningBalance: r.openingBalance.toFixed(2),
			Revenue: r.revenue.toFixed(2),
			COGS: r.cogs.toFixed(2),
			Payroll: r.payroll.toFixed(2),
			Rent: r.rent.toFixed(2),
			Utilities: r.utilities.toFixed(2),
			HMRC_VAT: r.hmrcAndVat.toFixed(2),
			Fees_OpEx: r.feesAndOpEx.toFixed(2),
			DebtService: r.debtService.toFixed(2),
			TotalOutflows: r.totalOutflows.toFixed(2),
			OperatingProfit: r.operatingCashProfit.toFixed(2),
			DirectorDraw: r.directorDraw.toFixed(2),
			NetCashMovement: r.netCashMovement.toFixed(2),
			ClosingBalance: r.closingBalance.toFixed(2)
		}));
		downloadFile(toCsv(csvRows), `STB_12M_Forecast_${new Date().toISOString().slice(0, 10)}.csv`);
	}
</script>

<svelte:head>
	<title>12-Month Cashflow Forecast — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	{#if form?.success}
		<div
			class="rounded-xl border border-status-pass/45 bg-status-pass-soft px-4 py-3 text-xs font-semibold text-ink-primary"
		>
			{form.success}
		</div>
	{/if}
	{#if form?.error}
		<div
			class="rounded-xl border border-status-danger/50 bg-status-danger-soft px-4 py-3 text-xs font-semibold text-ink-primary"
		>
			{form.error}
		</div>
	{/if}

	<!-- Quick Presets + Saved Scenarios -->
	<section class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-xs font-semibold tracking-wider text-ink-muted uppercase">Presets:</span>
				{#each PRESETS as p (p.id)}
					<button
						type="button"
						onclick={() => applyPreset(p)}
						title={p.desc}
						class={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
							activePreset === p.id
								? 'border-pine-dark bg-pine-dark text-white'
								: 'border-border-sage bg-surface-subtle text-ink-primary hover:bg-surface-tint'
						}`}
					>
						{p.label}
					</button>
				{/each}
			</div>

			<div class="flex flex-wrap items-center gap-2">
				{#if overrideCount > 0}
					<button
						type="button"
						onclick={() => (overrides = {})}
						class="inline-flex items-center gap-1 rounded-xl border border-status-warn/55 bg-status-warn-soft px-3 py-1.5 text-xs font-semibold text-ink-primary"
					>
						<RotateCcw class="size-3.5 text-status-warn" />
						Clear {overrideCount} Overrides
					</button>
				{/if}
				<button
					type="button"
					onclick={exportForecastCsv}
					class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-1.5 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
				>
					<Download class="size-3.5" />
					Export Forecast CSV
				</button>
			</div>
		</div>

		{#if data.savedScenarios.length > 0}
			<div class="mt-3 flex flex-wrap items-center gap-2 border-t border-border-sage/70 pt-3">
				<span class="text-[11px] font-semibold text-ink-muted uppercase">Saved Plans:</span>
				{#each data.savedScenarios as s (s.id)}
					<button
						type="button"
						onclick={() => loadSavedScenario(s)}
						class="rounded-full border border-border-strong bg-surface-tint px-3 py-1 text-xs font-semibold text-ink-primary hover:bg-surface-banner"
					>
						{s.name}
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Live Cash Runway ANDON -->
	<AndonPageStrip signals={liveForecastSignal} canResolve={false} title="Simulated Cash Runway" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: '12M Projected Revenue',
				value: formatGBP(summary.totalRev),
				subtext: `Avg ${formatGBP(summary.totalRev / 12)}/mo · Growth ${formatPct(levers.salesGrowthPct, 1, true)}`
			},
			{
				label: '12M Operating Cash Profit',
				value: formatGBP(summary.totalOpProfit, { signed: true }),
				subtext: `Total operating outflows: ${formatGBP(summary.totalOut)}`
			},
			{
				label: 'Ending Cash (Nov 2027)',
				value: formatGBP(summary.endingCash),
				subtext: `12M net movement: ${formatGBP(summary.totalNetMove, { signed: true })}`
			},
			{
				label: 'Lowest Cash Trough',
				value: formatGBP(Number.isFinite(summary.minCash) ? summary.minCash : 0),
				subtext:
					summary.negativeMonths > 0
						? `${summary.negativeMonths} of 12 months below £0`
						: 'Positive cash headroom all 12 months'
			}
		]}
	/>

	<!-- Levers Control Panel + Save Form -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-sm font-bold text-ink-primary">Cashflow Forecast Levers (13 Drivers)</h2>
				<p class="text-xs text-ink-muted">
					Adjust revenue, COGS, payroll basis, quarterly rent (Dec/Mar/Jun/Sep), utilities, HMRC
					&amp; debt
				</p>
			</div>
			<form
				method="POST"
				action="?/saveScenario"
				use:enhance
				class="flex flex-wrap items-center gap-2"
			>
				<input
					name="name"
					bind:value={scenarioName}
					placeholder="Scenario name..."
					class="w-48 rounded-xl border border-border-mid px-3 py-1.5 text-xs font-medium"
				/>
				<input type="hidden" name="configJson" value={JSON.stringify(levers)} />
				<input type="hidden" name="overridesJson" value={JSON.stringify(overrides)} />
				<button
					type="submit"
					class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sage-hover"
				>
					<Save class="size-3.5" />
					Save Scenario
				</button>
			</form>
		</div>

		<div class="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Sales Growth (%)</span>
				<input
					type="number"
					step="0.5"
					bind:value={levers.salesGrowthPct}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">COGS &amp; Pkg (% Rev)</span>
				<input
					type="number"
					step="0.5"
					bind:value={levers.cogsPct}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Payroll Basis</span>
				<select
					bind:value={levers.payrollBasis}
					class="w-full rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold"
				>
					<option value="ttm">TTM Historical (100%)</option>
					<option value="roster">Current Roster (92%)</option>
				</select>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Payroll Delta (%)</span>
				<input
					type="number"
					step="0.5"
					bind:value={levers.payrollDeltaPct}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Quarterly Rent (£)</span>
				<input
					type="number"
					step="100"
					bind:value={levers.quarterlyRent}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Electricity (£/mo)</span>
				<input
					type="number"
					step="50"
					bind:value={levers.electricityMonthly}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Other Utilities (£/mo)</span>
				<input
					type="number"
					step="20"
					bind:value={levers.utilitiesOtherMonthly}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">HMRC PAYE (£/mo)</span>
				<input
					type="number"
					step="50"
					bind:value={levers.hmrcPayeMonthly}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Director Draw (£/mo)</span>
				<input
					type="number"
					step="100"
					bind:value={levers.directorDrawMonthly}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
			<label class="space-y-1 text-xs">
				<span class="font-semibold text-ink-muted">Debt Service (£/mo)</span>
				<input
					type="number"
					step="50"
					bind:value={levers.debtServiceMonthly}
					class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-1.5 text-xs font-semibold tabular-nums"
				/>
			</label>
		</div>

		<div
			class="mt-3 flex flex-wrap items-center gap-4 border-t border-border-sage/70 pt-3 text-xs font-semibold text-ink-primary"
		>
			<label class="inline-flex items-center gap-2">
				<input type="checkbox" bind:checked={levers.includeNest} class="size-4 accent-[#2E6F56]" />
				<span>Include NEST Pension (+£{levers.nestMonthly}/mo)</span>
			</label>
			<label class="inline-flex items-center gap-2">
				<input
					type="checkbox"
					bind:checked={levers.includeDirectorErNi}
					class="size-4 accent-[#2E6F56]"
				/>
				<span>Include Director Employer NI (+£{levers.directorErNiMonthly}/mo)</span>
			</label>
			<label class="inline-flex items-center gap-2">
				<input
					type="checkbox"
					bind:checked={levers.includeDebtService}
					class="size-4 accent-[#2E6F56]"
				/>
				<span>Include Monthly Debt Repayments (+{formatGBP(levers.debtServiceMonthly)}/mo)</span>
			</label>
		</div>
	</section>

	<!-- 12M Projected Closing Cash & Net Movement Chart -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					12-Month Projected Net Movement &amp; Closing Bank Cash
				</h2>
				<p class="text-xs text-ink-muted">
					Quarterly £{levers.quarterlyRent.toLocaleString('en-GB')} rent spikes occur in Dec, Mar, Jun
					&amp; Sep
				</p>
			</div>
			<StatusPill
				tone={summary.endingCash >= 0 ? 'pass' : 'critical'}
				label={`Nov 2027 Cash: ${formatGBP(summary.endingCash)}`}
			/>
		</div>
		<SimpleSvgChart
			type="combo"
			labels={chartLabels}
			series={chartSeries}
			height={280}
			valueFormat="gbp"
			secondaryFormat="gbp"
		/>
	</section>

	<!-- Inline Editable 12-Month Projection Matrix -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
		>
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					12-Month Cashflow Matrix (Inline Cell Overrides)
				</h2>
				<p class="text-xs text-ink-muted">
					Blue-tinted Revenue, Payroll &amp; Rent cells accept manual per-month overrides
				</p>
			</div>
			<StatusPill
				tone="info"
				label={`${overrideCount} active cell override${overrideCount === 1 ? '' : 's'}`}
			/>
		</div>
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-3 py-2.5 font-semibold">Month</th>
						<th class="px-3 py-2.5 text-right font-semibold">Opening</th>
						<th class="px-3 py-2.5 text-right font-semibold">Revenue (Edit)</th>
						<th class="px-3 py-2.5 text-right font-semibold">COGS</th>
						<th class="px-3 py-2.5 text-right font-semibold">Payroll (Edit)</th>
						<th class="px-3 py-2.5 text-right font-semibold">Rent (Edit)</th>
						<th class="px-3 py-2.5 text-right font-semibold">Utilities</th>
						<th class="px-3 py-2.5 text-right font-semibold">HMRC/VAT</th>
						<th class="px-3 py-2.5 text-right font-semibold">Fees+Debt</th>
						<th class="px-3 py-2.5 text-right font-semibold">Dir Draw</th>
						<th class="px-3 py-2.5 text-right font-semibold">Net Move</th>
						<th class="px-3 py-2.5 text-right font-semibold">Closing</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each rows as r (r.month)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-3 py-2 font-semibold whitespace-nowrap text-ink-primary">
								{r.month}
							</td>
							<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(r.openingBalance, { decimals: 0 })}
							</td>
							<td class="px-2 py-1.5 text-right">
								<input
									type="number"
									step="50"
									value={Math.round(r.revenue)}
									onchange={(e) =>
										setCellOverride(
											r.month,
											'revenue',
											(e.currentTarget as HTMLInputElement).value
										)}
									class="w-24 rounded-lg border border-status-info/30 bg-cell-editable px-2 py-1 text-right text-xs font-semibold tabular-nums"
								/>
							</td>
							<td class="px-3 py-2 text-right tabular-nums">
								{formatGBP(r.cogs, { decimals: 0 })}
							</td>
							<td class="px-2 py-1.5 text-right">
								<input
									type="number"
									step="50"
									value={Math.round(r.payroll)}
									onchange={(e) =>
										setCellOverride(
											r.month,
											'payroll',
											(e.currentTarget as HTMLInputElement).value
										)}
									class="w-24 rounded-lg border border-status-info/30 bg-cell-editable px-2 py-1 text-right text-xs font-semibold tabular-nums"
								/>
							</td>
							<td class="px-2 py-1.5 text-right">
								<input
									type="number"
									step="100"
									value={Math.round(r.rent)}
									onchange={(e) =>
										setCellOverride(r.month, 'rent', (e.currentTarget as HTMLInputElement).value)}
									class="w-20 rounded-lg border border-status-info/30 bg-cell-editable px-2 py-1 text-right text-xs font-semibold tabular-nums"
								/>
							</td>
							<td class="px-3 py-2 text-right tabular-nums">
								{formatGBP(r.utilities, { decimals: 0 })}
							</td>
							<td class="px-3 py-2 text-right tabular-nums">
								{formatGBP(r.hmrcAndVat, { decimals: 0 })}
							</td>
							<td class="px-3 py-2 text-right tabular-nums">
								{formatGBP(r.feesAndOpEx + r.debtService, { decimals: 0 })}
							</td>
							<td class="px-3 py-2 text-right tabular-nums">
								{formatGBP(r.directorDraw, { decimals: 0 })}
							</td>
							<td
								class={`px-3 py-2 text-right font-semibold tabular-nums ${
									r.netCashMovement >= 0 ? 'text-status-pass' : 'text-status-danger'
								}`}
							>
								{formatGBP(r.netCashMovement, { decimals: 0, signed: true })}
							</td>
							<td
								class={`px-3 py-2 text-right font-bold tabular-nums ${
									r.closingBalance >= 0 ? 'text-pine-dark' : 'text-status-danger'
								}`}
							>
								{formatGBP(r.closingBalance, { decimals: 0 })}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>
