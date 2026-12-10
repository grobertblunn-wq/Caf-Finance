<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { CalendarDays, Clock, Download, Landmark, Umbrella, Users, X } from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import SimpleSvgChart from '$lib/components/SimpleSvgChart.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { formatGBP, formatNumber, formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selectedTaxYear = $state('all');
	let excludeDuplicates = $state(true);
	let selectedEmployee = $state<string | null>(null);

	const filteredRuns = $derived(
		data.runs.filter((r) => {
			if (selectedTaxYear !== 'all' && r.taxYear !== selectedTaxYear) return false;
			if (excludeDuplicates && r.status !== 'VERIFIED') return false;
			return true;
		})
	);

	const runsAsc = $derived([...filteredRuns].sort((a, b) => a.payDate.localeCompare(b.payDate)));

	const totals = $derived.by(() => {
		const employerCost = filteredRuns.reduce((s, r) => s + r.totalEmployerCost, 0);
		const netPay = filteredRuns.reduce((s, r) => s + r.netPay, 0);
		const hmrc = filteredRuns.reduce((s, r) => s + r.hmrcLiability, 0);
		const hours = filteredRuns.reduce((s, r) => s + r.workedHours, 0);
		const holidayLiability = data.holidayBalances.reduce((s, h) => s + h.estLiability, 0);
		return { employerCost, netPay, hmrc, hours, holidayLiability };
	});

	const chartLabels = $derived(runsAsc.map((r) => r.payDate.slice(5)));
	const chartSeries = $derived([
		{
			name: 'Net Pay Disbursed',
			values: runsAsc.map((r) => r.netPay),
			color: '#2E6F56',
			kind: 'bar' as const
		},
		{
			name: 'HMRC + Employer NI/Pen',
			values: runsAsc.map((r) => Math.max(0, r.totalEmployerCost - r.netPay)),
			color: '#23372F',
			kind: 'bar' as const
		},
		{
			name: 'Total Employer Cost',
			values: runsAsc.map((r) => r.totalEmployerCost),
			color: '#B86E08',
			kind: 'line' as const
		}
	]);

	// Unique employee directory summary from filtered lines
	const employeeSummary = $derived.by(() => {
		const map = new SvelteMap<
			string,
			{
				name: string;
				role: string;
				runs: number;
				hours: number;
				gross: number;
				net: number;
				employerCost: number;
			}
		>();
		for (const l of data.staffLines) {
			if (selectedTaxYear !== 'all' && l.taxYear !== selectedTaxYear) continue;
			if (excludeDuplicates && l.runStatus !== 'VERIFIED') continue;
			const cur = map.get(l.employeeName) ?? {
				name: l.employeeName,
				role: l.role,
				runs: 0,
				hours: 0,
				gross: 0,
				net: 0,
				employerCost: 0
			};
			cur.runs += 1;
			cur.hours += l.workedHours;
			cur.gross += l.grossPay;
			cur.net += l.netPay;
			cur.employerCost += l.totalEmployerCost;
			cur.role = l.role;
			map.set(l.employeeName, cur);
		}
		return [...map.values()].sort((a, b) => b.employerCost - a.employerCost);
	});

	const employeeTimeline = $derived.by(() => {
		if (!selectedEmployee) return [];
		return data.staffLines
			.filter(
				(l) =>
					l.employeeName === selectedEmployee && (!excludeDuplicates || l.runStatus === 'VERIFIED')
			)
			.sort((a, b) => b.payDate.localeCompare(a.payDate));
	});

	function statusTone(status: string): 'pass' | 'caution' | 'critical' {
		if (status === 'VERIFIED') return 'pass';
		if (status === 'SUPERSEDED_DRAFT') return 'caution';
		return 'critical';
	}
</script>

<svelte:head>
	<title>Payroll &amp; Workforce — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	<!-- Controls Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-3">
			<label class="flex items-center gap-2 text-xs font-semibold text-ink-muted">
				<span>Tax Year:</span>
				<select
					bind:value={selectedTaxYear}
					class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
				>
					<option value="all">All Tax Years ({data.runs.length} runs)</option>
					{#each data.taxYears as ty (ty)}
						<option value={ty}>{ty}</option>
					{/each}
				</select>
			</label>

			<label class="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
				<input type="checkbox" bind:checked={excludeDuplicates} class="size-4 accent-[#2E6F56]" />
				<span>Exclude Duplicate &amp; Superseded Draft Runs</span>
			</label>

			<StatusPill tone="pass" label={`${filteredRuns.length} runs active`} />
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<a
				href="/api/export/payroll-runs"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3 py-1.5 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Payroll Runs CSV
			</a>
			<a
				href="/api/export/payroll-staff"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-sage bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-subtle"
			>
				<Download class="size-3.5" />
				Staff Lines CSV
			</a>
		</div>
	</div>

	<!-- 4 KPI Cards -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="Total Employer Payroll Cost"
			value={formatGBP(totals.employerCost)}
			subtext={`Across ${filteredRuns.length} fortnightly payroll runs`}
			tone="dark"
			icon={Users}
		/>
		<KpiCard
			label="Net Pay to Staff"
			value={formatGBP(totals.netPay)}
			subtext={`Total HMRC PAYE/NI liability: ${formatGBP(totals.hmrc)}`}
			tone="pass"
			icon={Landmark}
		/>
		<KpiCard
			label="Total Worked Hours"
			value={`${formatNumber(totals.hours, 1)} hrs`}
			subtext={totals.hours > 0
				? `Avg loaded rate: ${formatGBP(totals.employerCost / totals.hours)}/hr`
				: 'No worked hours'}
			tone="info"
			icon={Clock}
		/>
		<KpiCard
			label="Accrued Holiday Liability"
			value={formatGBP(totals.holidayLiability)}
			subtext={`${data.holidayBalances.length} staff accrued holiday balances`}
			tone="caution"
			icon={Umbrella}
		/>
	</div>

	<!-- Fortnightly Employer Payroll Cost Chart -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					Fortnightly Employer Payroll Cost Trend
				</h2>
				<p class="text-xs text-ink-muted">
					Net staff pay + HMRC/Employer NI &amp; pension across chronological pay dates
				</p>
			</div>
			<StatusPill tone="info" label={`${runsAsc.length} pay runs`} />
		</div>
		<SimpleSvgChart
			type="combo"
			labels={chartLabels}
			series={chartSeries}
			height={270}
			valueFormat="gbp"
		/>
	</section>

	<!-- Employee Payroll Timeline Inspector (Interactive Drawer Card) -->
	{#if selectedEmployee}
		<section class="rounded-2xl border-2 border-sage-accent bg-white p-5 shadow-md">
			<div
				class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-sage pb-3"
			>
				<div>
					<span class="text-[11px] font-semibold tracking-wider text-sage-accent uppercase">
						Employee Payroll Timeline Inspector
					</span>
					<h3 class="text-base font-bold text-pine-dark">
						{selectedEmployee} ({employeeTimeline.length} pay runs)
					</h3>
				</div>
				<button
					type="button"
					onclick={() => (selectedEmployee = null)}
					class="inline-flex items-center gap-1 rounded-xl border border-border-sage px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface-subtle"
				>
					<X class="size-3.5" />
					Close Inspector
				</button>
			</div>

			<div class="max-h-72 overflow-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="sticky top-0 bg-table-head text-white">
						<tr>
							<th class="px-3 py-2 font-semibold">Pay Date</th>
							<th class="px-3 py-2 font-semibold">Period</th>
							<th class="px-3 py-2 font-semibold">Role</th>
							<th class="px-3 py-2 text-right font-semibold">Worked Hrs</th>
							<th class="px-3 py-2 text-right font-semibold">Gross</th>
							<th class="px-3 py-2 text-right font-semibold">Tax</th>
							<th class="px-3 py-2 text-right font-semibold">EE NI</th>
							<th class="px-3 py-2 text-right font-semibold">Pension</th>
							<th class="px-3 py-2 text-right font-semibold">Net Pay</th>
							<th class="px-3 py-2 text-right font-semibold">Employer Cost</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each employeeTimeline as line (line.id)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-3 py-2 font-semibold">{formatUKDate(line.payDate)}</td>
								<td class="px-3 py-2 text-ink-muted">{line.period}</td>
								<td class="px-3 py-2 text-ink-muted">{line.role}</td>
								<td class="px-3 py-2 text-right tabular-nums">
									{formatNumber(line.workedHours, 2)}
								</td>
								<td class="px-3 py-2 text-right font-semibold tabular-nums">
									{formatGBP(line.grossPay)}
								</td>
								<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
									{formatGBP(line.incomeTax)}
								</td>
								<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
									{formatGBP(line.employeeNi)}
								</td>
								<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
									{formatGBP(line.employeePension + line.employerPension)}
								</td>
								<td class="px-3 py-2 text-right font-bold text-status-pass tabular-nums">
									{formatGBP(line.netPay)}
								</td>
								<td class="px-3 py-2 text-right font-bold text-pine-dark tabular-nums">
									{formatGBP(line.totalEmployerCost)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}

	<!-- Employee Roster Summary + Accrued Holiday Liability Side-by-Side -->
	<div class="grid gap-5 lg:grid-cols-2">
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="border-b border-border-sage px-5 py-3.5">
				<h3 class="text-sm font-bold text-ink-primary">
					Staff Payroll Summary (Click Employee for Run-by-Run Timeline)
				</h3>
			</div>
			<div class="max-h-80 overflow-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="sticky top-0 bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Employee</th>
							<th class="px-4 py-2.5 font-semibold">Role</th>
							<th class="px-4 py-2.5 text-right font-semibold">Runs</th>
							<th class="px-4 py-2.5 text-right font-semibold">Hours</th>
							<th class="px-4 py-2.5 text-right font-semibold">Total Cost</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each employeeSummary as emp (emp.name)}
							<tr
								class={`cursor-pointer hover:bg-surface-tint/60 ${
									selectedEmployee === emp.name ? 'bg-surface-tint' : ''
								}`}
								onclick={() => (selectedEmployee = emp.name)}
							>
								<td class="px-4 py-2 font-bold text-sage-accent underline-offset-2 hover:underline">
									{emp.name}
								</td>
								<td class="px-4 py-2 text-ink-muted">{emp.role}</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">{emp.runs}</td>
								<td class="px-4 py-2 text-right tabular-nums">{formatNumber(emp.hours, 1)}</td>
								<td class="px-4 py-2 text-right font-bold text-ink-primary tabular-nums">
									{formatGBP(emp.employerCost)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="flex items-center justify-between border-b border-border-sage px-5 py-3.5">
				<h3 class="text-sm font-bold text-ink-primary">
					Staff Accrued Holiday Pay Liability ({data.holidayBalances.length} Staff)
				</h3>
				<StatusPill tone="caution" label={formatGBP(totals.holidayLiability)} />
			</div>
			<div class="max-h-80 overflow-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="sticky top-0 bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">Employee</th>
							<th class="px-4 py-2.5 text-right font-semibold">Accrued</th>
							<th class="px-4 py-2.5 text-right font-semibold">Taken</th>
							<th class="px-4 py-2.5 text-right font-semibold">Balance Hrs</th>
							<th class="px-4 py-2.5 text-right font-semibold">Rate</th>
							<th class="px-4 py-2.5 text-right font-semibold">Liability</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each data.holidayBalances as h (h.id)}
							<tr
								class="cursor-pointer hover:bg-surface-subtle"
								onclick={() => (selectedEmployee = h.employeeName)}
							>
								<td class="px-4 py-2 font-semibold text-sage-accent hover:underline">
									{h.employeeName}
								</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">
									{formatNumber(h.holAccruedHrs, 1)}
								</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">
									{formatNumber(h.holTakenHrs, 1)}
								</td>
								<td class="px-4 py-2 text-right font-semibold tabular-nums">
									{formatNumber(h.holBalanceHrs, 1)}
								</td>
								<td class="px-4 py-2 text-right text-ink-muted tabular-nums">
									{formatGBP(h.latestRate)}
								</td>
								<td class="px-4 py-2 text-right font-bold text-status-warn tabular-nums">
									{formatGBP(h.estLiability)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	</div>

	<!-- Payroll Runs Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="flex items-center justify-between border-b border-border-sage px-5 py-4">
			<div class="flex items-center gap-2">
				<CalendarDays class="size-4 text-sage-accent" />
				<h2 class="text-base font-bold text-ink-primary">
					Fortnightly Payroll Runs ({filteredRuns.length})
				</h2>
			</div>
		</div>
		<div class="max-h-[420px] overflow-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="sticky top-0 bg-table-head text-white">
					<tr>
						<th class="px-3.5 py-2.5 font-semibold">Pay Date</th>
						<th class="px-3.5 py-2.5 font-semibold">Tax Year</th>
						<th class="px-3.5 py-2.5 font-semibold">Period</th>
						<th class="px-3.5 py-2.5 font-semibold">Status</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Staff</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Worked Hrs</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Gross Pay</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Net Pay</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">HMRC Liab</th>
						<th class="px-3.5 py-2.5 text-right font-semibold">Employer Cost</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each filteredRuns as r (r.id)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-3.5 py-2 font-semibold">{formatUKDate(r.payDate)}</td>
							<td class="px-3.5 py-2 text-ink-muted">{r.taxYear}</td>
							<td class="px-3.5 py-2 font-medium text-ink-primary">{r.period}</td>
							<td class="px-3.5 py-2">
								<StatusPill tone={statusTone(r.status)} label={r.status} />
							</td>
							<td class="px-3.5 py-2 text-right tabular-nums">{r.staffCount}</td>
							<td class="px-3.5 py-2 text-right tabular-nums">{formatNumber(r.workedHours, 1)}</td>
							<td class="px-3.5 py-2 text-right tabular-nums">{formatGBP(r.grossPay)}</td>
							<td class="px-3.5 py-2 text-right font-semibold text-status-pass tabular-nums">
								{formatGBP(r.netPay)}
							</td>
							<td class="px-3.5 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(r.hmrcLiability)}
							</td>
							<td class="px-3.5 py-2 text-right font-bold text-pine-dark tabular-nums">
								{formatGBP(r.totalEmployerCost)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>
