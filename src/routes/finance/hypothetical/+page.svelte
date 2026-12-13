<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		Download,
		FlaskConical,
		Save
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { evaluateCashRunwaySignal } from '#lib/domain/andon';
	import { round2 } from '#lib/domain/calculations';
	import { downloadFile, formatGBP, formatPct, toCsv } from '#lib/format';
	import {
		HYPOTHETICAL_PRESETS,
		formatMonthShort,
		projectHypothetical,
		type HypotheticalLevers,
		type HypotheticalPresetId
	} from '../finance-meta';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let selectedPresetId = $state<HypotheticalPresetId>('full_fix');
	let levers = $state<HypotheticalLevers>({
		...(HYPOTHETICAL_PRESETS.find((p) => p.id === 'full_fix')?.levers ??
			HYPOTHETICAL_PRESETS[0].levers)
	});
	let scenarioName = $state('Custom Turnaround Lab');

	// Opening-hours cost assumptions
	let staffPerHour = $state(2.2);
	let loadedHourlyWage = $state(14.5);
	let hourlyPowerCost = $state(4.2);

	function selectPreset(id: HypotheticalPresetId): void {
		const found = HYPOTHETICAL_PRESETS.find((p) => p.id === id);
		if (!found) return;
		selectedPresetId = id;
		levers = { ...found.levers };
	}

	const customRows = $derived(projectHypothetical(data.baseMonths, levers));

	// Multi-scenario comparison series
	const scenarioSummaries = $derived(
		HYPOTHETICAL_PRESETS.map((p) => {
			const rows = projectHypothetical(data.baseMonths, p.levers);
			const endCash = rows.length > 0 ? rows[rows.length - 1].closingBalance : 0;
			const totalOpProfit = rows.reduce((s, r) => s + r.operatingCashProfit, 0);
			const totalRev = rows.reduce((s, r) => s + r.revenue, 0);
			return {
				...p,
				rows,
				endCash,
				totalOpProfit,
				totalRev
			};
		})
	);

	const baseEndingCash = $derived(scenarioSummaries.find((s) => s.id === 'base')?.endCash ?? 0);
	const customEndingCash = $derived(
		customRows.length > 0 ? customRows[customRows.length - 1].closingBalance : 0
	);
	const customOpProfit = $derived(customRows.reduce((s, r) => s + r.operatingCashProfit, 0));
	const customRevenue = $derived(customRows.reduce((s, r) => s + r.revenue, 0));
	const customMinCash = $derived(
		customRows.reduce((m, r) => Math.min(m, r.closingBalance), customRows[0]?.closingBalance ?? 0)
	);
	const liveLabSignal = $derived([
		evaluateCashRunwaySignal({
			periodKey: new Date().toISOString().slice(0, 7),
			closingBalance: data.baseMonths[0]?.openingBalance ?? 0,
			lowestForecastTrough: customRows.length > 0 ? customMinCash : null,
			thresholds: data.andon.thresholds
		})
	]);

	const trajectoryLabels = $derived(customRows.map((r) => formatMonthShort(r.month)));
	const trajectorySeries = $derived.by(() => {
		const base = scenarioSummaries.find((s) => s.id === 'base');
		const fix = scenarioSummaries.find((s) => s.id === 'full_fix');
		const stress = scenarioSummaries.find((s) => s.id === 'full_stress');
		return [
			{
				name: 'Active Lab Scenario',
				values: customRows.map((r) => r.closingBalance),
				color: '#2E6F56',
				kind: 'line' as const
			},
			{
				name: 'Base Run-Rate',
				values: (base?.rows ?? []).map((r) => r.closingBalance),
				color: '#23372F',
				kind: 'line' as const
			},
			{
				name: 'Full Turnaround',
				values: (fix?.rows ?? []).map((r) => r.closingBalance),
				color: '#225E8A',
				kind: 'line' as const
			},
			{
				name: 'Full Stress Test',
				values: (stress?.rows ?? []).map((r) => r.closingBalance),
				color: '#C0322B',
				kind: 'line' as const
			}
		];
	});

	// 7am–8pm Hour-by-Hour Profitability Analyzer
	const hourlyContribution = $derived(
		data.hourlyProfile.map((band) => {
			const netSales = round2(band.avgDailySales / 1.2);
			const grossMargin = round2(netSales * (levers.foodGpPct / 100));
			const directLabour = round2(staffPerHour * loadedHourlyWage);
			const directCost = round2(directLabour + hourlyPowerCost);
			const hourlyNet = round2(grossMargin - directCost);
			const weeklyNet = round2(hourlyNet * 7);
			return {
				...band,
				netSales,
				grossMargin,
				directCost,
				hourlyNet,
				weeklyNet
			};
		})
	);

	interface ScheduleOption {
		name: string;
		hoursLabel: string;
		startIdx: number;
		endIdx: number;
	}

	const SCHEDULES: readonly ScheduleOption[] = [
		{ name: 'Current Full Day', hoursLabel: '07:00 – 20:00 (13h)', startIdx: 7, endIdx: 19 },
		{ name: 'Core Café Day', hoursLabel: '08:00 – 17:00 (9h)', startIdx: 8, endIdx: 16 },
		{ name: 'Early Commuter + Daytime', hoursLabel: '07:00 – 16:00 (9h)', startIdx: 7, endIdx: 15 },
		{ name: 'Peak Focus', hoursLabel: '08:00 – 16:00 (8h)', startIdx: 8, endIdx: 15 }
	];

	const scheduleComparisons = $derived(
		SCHEDULES.map((s) => {
			const bands = hourlyContribution.filter(
				(b) => b.hourIndex >= s.startIdx && b.hourIndex <= s.endIdx
			);
			const dailySales = round2(bands.reduce((acc, b) => acc + b.avgDailySales, 0));
			const weeklyContrib = round2(bands.reduce((acc, b) => acc + b.weeklyNet, 0));
			const annualContrib = round2(weeklyContrib * 52);
			return { ...s, dailySales, weeklyContrib, annualContrib };
		})
	);

	function exportHypotheticalCsv(): void {
		const rows = customRows.map((r) => ({
			Month: r.month,
			Revenue: r.revenue.toFixed(2),
			COGS: r.cogs.toFixed(2),
			Payroll: r.payroll.toFixed(2),
			Rent: r.rent.toFixed(2),
			Utilities: r.utilities.toFixed(2),
			DebtService: r.debtService.toFixed(2),
			OperatingProfit: r.operatingCashProfit.toFixed(2),
			ClosingBalance: r.closingBalance.toFixed(2)
		}));
		downloadFile(
			toCsv(rows),
			`STB_Hypothetical_${selectedPresetId}_${new Date().toISOString().slice(0, 10)}.csv`
		);
	}
</script>

<svelte:head>
	<title>Hypothetical Scenario Lab — Spill The Beans</title>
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

	<!-- 7 Named Presets -->
	<section class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
		<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<FlaskConical class="size-4 text-sage-accent" />
				<h2 class="text-sm font-bold text-ink-primary">7 Named Turnaround &amp; Stress Presets</h2>
			</div>
			<button
				type="button"
				onclick={exportHypotheticalCsv}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3 py-1.5 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Scenario CSV
			</button>
		</div>

		<div class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
			{#each scenarioSummaries as preset (preset.id)}
				{#if selectedPresetId === preset.id}
					<button
						type="button"
						onclick={() => selectPreset(preset.id)}
						class="rounded-xl border border-pine-dark bg-pine-dark p-3 text-left text-white shadow-sm transition-all"
					>
						<div class="text-xs font-bold">{preset.name}</div>
						<div class="mt-1 text-sm font-bold text-mint-light tabular-nums">
							{formatGBP(preset.endCash, { compact: true })}
						</div>
						<div class="mt-0.5 line-clamp-2 text-[10px] text-mint-soft">
							{preset.tagline}
						</div>
					</button>
				{:else}
					<button
						type="button"
						onclick={() => selectPreset(preset.id)}
						class="rounded-xl border border-border-sage bg-white p-3 text-left text-ink-primary transition-all hover:border-border-strong hover:bg-surface-subtle"
					>
						<div class="text-xs font-bold">{preset.name}</div>
						<div
							class={`mt-1 text-sm font-bold tabular-nums ${
								preset.endCash >= 0 ? 'text-status-pass' : 'text-status-danger'
							}`}
						>
							{formatGBP(preset.endCash, { compact: true })}
						</div>
						<div class="mt-0.5 line-clamp-2 text-[10px] text-ink-muted">
							{preset.tagline}
						</div>
					</button>
				{/if}
			{/each}
		</div>
	</section>

	<!-- Live Scenario Runway ANDON -->
	<AndonPageStrip signals={liveLabSignal} canResolve={false} title="Scenario Cash Runway" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Lab 12M Revenue',
				value: formatGBP(customRevenue),
				subtext: `Covers ${formatPct(levers.revenueDeltaPct, 1, true)} · Pricing ${formatPct(levers.pricingDeltaPct, 1, true)}`
			},
			{
				label: 'Lab Operating Profit',
				value: formatGBP(customOpProfit, { signed: true }),
				subtext: `Target Food GP ${formatPct(levers.foodGpPct)} · Labour ${formatPct(levers.labourDeltaPct, 1, true)}`
			},
			{
				label: 'Lab Closing Cash (Nov 27)',
				value: formatGBP(customEndingCash),
				subtext: `vs Base (${formatGBP(baseEndingCash)}): ${formatGBP(customEndingCash - baseEndingCash, { signed: true })}`
			},
			{
				label: 'Best Opening Schedule',
				value: scheduleComparisons.reduce((best, s) =>
					s.annualContrib > best.annualContrib ? s : best
				).name,
				subtext: `Based on ${data.weeksWithHourly} historical WDB hourly weeks`
			}
		]}
	/>

	<!-- Multi-Lever Sliders + Multi-Scenario Trajectory Chart -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-5">
			<div class="mb-4 flex items-center justify-between gap-2">
				<h2 class="text-sm font-bold text-ink-primary">Interactive Scenario Levers</h2>
				<form
					method="POST"
					action="?/saveHypothetical"
					use:enhance
					class="flex items-center gap-1.5"
				>
					<input
						name="name"
						bind:value={scenarioName}
						class="w-36 rounded-lg border border-border-mid px-2 py-1 text-xs"
					/>
					<input type="hidden" name="configJson" value={JSON.stringify(levers)} />
					<button
						type="submit"
						class="inline-flex items-center gap-1 rounded-lg bg-sage-accent px-2.5 py-1 text-xs font-semibold text-white hover:bg-sage-hover"
					>
						<Save class="size-3" />
						Save
					</button>
				</form>
			</div>

			<div class="space-y-3.5 text-xs">
				<label class="block space-y-1">
					<div class="flex justify-between font-semibold">
						<span>Volume / Footfall Change</span>
						<span class="text-sage-accent tabular-nums">
							{formatPct(levers.revenueDeltaPct, 1, true)}
						</span>
					</div>
					<input
						type="range"
						min="-20"
						max="25"
						step="1"
						bind:value={levers.revenueDeltaPct}
						class="w-full accent-[#2E6F56]"
					/>
				</label>

				<label class="block space-y-1">
					<div class="flex justify-between font-semibold">
						<span>Menu Pricing Change</span>
						<span class="text-sage-accent tabular-nums">
							{formatPct(levers.pricingDeltaPct, 1, true)}
						</span>
					</div>
					<input
						type="range"
						min="-10"
						max="15"
						step="0.5"
						bind:value={levers.pricingDeltaPct}
						class="w-full accent-[#2E6F56]"
					/>
				</label>

				<label class="block space-y-1">
					<div class="flex justify-between font-semibold">
						<span>Food &amp; Drink GP%</span>
						<span class="text-pine-dark tabular-nums">{formatPct(levers.foodGpPct)}</span>
					</div>
					<input
						type="range"
						min="62"
						max="82"
						step="0.5"
						bind:value={levers.foodGpPct}
						class="w-full accent-[#17231E]"
					/>
				</label>

				<label class="block space-y-1">
					<div class="flex justify-between font-semibold">
						<span>Rota / Labour Cost Delta</span>
						<span class="text-status-info tabular-nums">
							{formatPct(levers.labourDeltaPct, 1, true)}
						</span>
					</div>
					<input
						type="range"
						min="-20"
						max="15"
						step="1"
						bind:value={levers.labourDeltaPct}
						class="w-full accent-[#225E8A]"
					/>
				</label>

				<div class="grid grid-cols-2 gap-2.5 pt-1">
					<label class="space-y-1">
						<span class="font-semibold text-ink-muted">Quarterly Rent (£)</span>
						<input
							type="number"
							step="250"
							bind:value={levers.quarterlyRent}
							class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 font-semibold tabular-nums"
						/>
					</label>
					<label class="space-y-1">
						<span class="font-semibold text-ink-muted">Utilities (£/mo)</span>
						<input
							type="number"
							step="50"
							bind:value={levers.utilitiesMonthly}
							class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 font-semibold tabular-nums"
						/>
					</label>
					<label class="space-y-1">
						<span class="font-semibold text-ink-muted">Debt Service (£/mo)</span>
						<input
							type="number"
							step="100"
							bind:value={levers.debtMonthly}
							class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 font-semibold tabular-nums"
						/>
					</label>
					<label class="space-y-1">
						<span class="font-semibold text-ink-muted">Director Draw (£/mo)</span>
						<input
							type="number"
							step="100"
							bind:value={levers.directorDrawMonthly}
							class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 font-semibold tabular-nums"
						/>
					</label>
				</div>
			</div>
		</section>

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-7">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						Multi-Scenario Closing Cash Trajectory
					</h2>
					<p class="text-xs text-ink-muted">
						Comparing Active Lab vs Base, Full Turnaround &amp; Full Stress
					</p>
				</div>
			</div>
			<SimpleSvgChart
				type="line"
				labels={trajectoryLabels}
				series={trajectorySeries}
				height={310}
				valueFormat="gbp"
			/>
		</section>
	</div>

	<!-- 7am–8pm Opening-Hours Profitability Analyzer -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					7am–8pm Hour-by-Hour Profitability &amp; Opening-Hours Schedule Comparison
				</h2>
				<p class="text-xs text-ink-muted">
					Hourly gross margin (net of VAT at {formatPct(levers.foodGpPct)} GP) minus direct staffing &amp;
					power overhead
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-3 text-xs">
				<label class="flex items-center gap-1.5 font-semibold text-ink-muted">
					<span>Staff/hr:</span>
					<input
						type="number"
						step="0.2"
						min="1"
						max="6"
						bind:value={staffPerHour}
						class="w-16 rounded-lg border border-border-mid bg-cell-editable px-2 py-1 text-right font-semibold tabular-nums"
					/>
				</label>
				<label class="flex items-center gap-1.5 font-semibold text-ink-muted">
					<span>Loaded Wage (£/hr):</span>
					<input
						type="number"
						step="0.5"
						min="10"
						max="25"
						bind:value={loadedHourlyWage}
						class="w-16 rounded-lg border border-border-mid bg-cell-editable px-2 py-1 text-right font-semibold tabular-nums"
					/>
				</label>
				<label class="flex items-center gap-1.5 font-semibold text-ink-muted">
					<span>Power (£/hr):</span>
					<input
						type="number"
						step="0.5"
						min="0"
						max="20"
						bind:value={hourlyPowerCost}
						class="w-16 rounded-lg border border-border-mid bg-cell-editable px-2 py-1 text-right font-semibold tabular-nums"
					/>
				</label>
			</div>
		</div>

		<!-- 4 Schedule Comparison Cards -->
		<div class="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			{#each scheduleComparisons as sched (sched.name)}
				<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-bold text-pine-dark">{sched.name}</span>
						<StatusPill
							tone={sched.weeklyContrib >= 0 ? 'pass' : 'critical'}
							label={formatGBP(sched.weeklyContrib, { decimals: 0, signed: true }) + '/wk'}
						/>
					</div>
					<p class="mt-1 text-[11px] text-ink-muted">{sched.hoursLabel}</p>
					<div class="mt-2 flex items-baseline justify-between text-xs">
						<span class="text-ink-muted">
							Daily sales: {formatGBP(sched.dailySales, { decimals: 0 })}
						</span>
						<span class="font-bold text-ink-primary tabular-nums">
							{formatGBP(sched.annualContrib, { compact: true })}/yr
						</span>
					</div>
				</div>
			{/each}
		</div>

		<SimpleSvgChart
			type="bar"
			labels={hourlyContribution.map((h) => h.slot.replace(':00', ''))}
			series={[
				{
					name: 'Hourly Net Contribution (£/day)',
					values: hourlyContribution.map((h) => h.hourlyNet),
					color: '#2E6F56'
				}
			]}
			height={230}
			valueFormat="gbp"
		/>
	</section>
</div>
