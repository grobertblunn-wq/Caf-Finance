<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertTriangle,
		CalendarClock,
		CreditCard,
		Download,
		Pencil,
		Percent,
		Plus,
		Trash2,
		Wallet,
		X
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import SimpleSvgChart from '$lib/components/SimpleSvgChart.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { simulateDebtPayoff } from '$lib/domain/calculations';
	import { formatGBP, formatPct } from '$lib/format';
	import type { CompanyDebtView } from './+page.server';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let strategy = $state<'avalanche' | 'snowball' | 'priority'>('avalanche');
	let extraMonthlyBudget = $state(0);

	// Add / Edit Creditor panel state
	let showEditor = $state(false);
	let editId = $state('');
	let editCreditor = $state('');
	let editCategory = $state('Business Loan');
	let editPriority = $state('High');
	let editStatus = $state('Active');
	let editBalance = $state('0.00');
	let editPayment = $state('0.00');
	let editApr = $state('0.00');
	let editInclude = $state(true);
	let editNotes = $state('');

	function openCreate(): void {
		editId = '';
		editCreditor = '';
		editCategory = 'Business Loan';
		editPriority = 'High';
		editStatus = 'Active';
		editBalance = '5000.00';
		editPayment = '250.00';
		editApr = '8.50';
		editInclude = true;
		editNotes = '';
		showEditor = true;
	}

	function openEdit(d: CompanyDebtView): void {
		editId = d.id;
		editCreditor = d.creditor;
		editCategory = d.category;
		editPriority = d.priority;
		editStatus = d.status;
		editBalance = d.balance.toFixed(2);
		editPayment = d.monthlyPayment.toFixed(2);
		editApr = d.apr.toFixed(2);
		editInclude = d.includeInForecast;
		editNotes = d.notes;
		showEditor = true;
	}

	const kpis = $derived.by(() => {
		const totalDebt = data.debts.reduce((s, d) => s + d.balance, 0);
		const included = data.debts.filter((d) => d.includeInForecast);
		const monthlyMin = included.reduce((s, d) => s + d.monthlyPayment, 0);
		const weightedApr =
			totalDebt > 0 ? data.debts.reduce((s, d) => s + d.balance * d.apr, 0) / totalDebt : 0;
		return { totalDebt, monthlyMin, weightedApr, activeCount: included.length };
	});

	const sim = $derived(simulateDebtPayoff(data.debts, extraMonthlyBudget, strategy, 60));

	const chartLabels = $derived(sim.trajectory.map((pt) => `M${pt.month}`));
	const chartSeries = $derived([
		{
			name: 'Remaining Balance',
			values: sim.trajectory.map((pt) => pt.totalBalance),
			color: '#17231E',
			kind: 'line' as const
		},
		{
			name: 'Cumulative Principal Paid',
			values: sim.trajectory.map((pt) => pt.totalPrincipalPaid),
			color: '#2E6F56',
			kind: 'line' as const
		},
		{
			name: 'Cumulative Interest',
			values: sim.trajectory.map((pt) => pt.totalInterestPaid),
			color: '#C0322B',
			kind: 'line' as const
		}
	]);

	function priorityTone(p: string): 'critical' | 'caution' | 'info' | 'neutral' {
		const low = p.toLowerCase();
		if (low === 'critical') return 'critical';
		if (low === 'high') return 'caution';
		if (low === 'medium') return 'info';
		return 'neutral';
	}
</script>

<svelte:head>
	<title>Debt &amp; Liabilities Tracker — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	{#if form?.success}
		<div
			class="rounded-xl border border-status-pass/30 bg-status-pass-soft px-4 py-3 text-xs font-semibold text-status-pass"
		>
			{form.success}
		</div>
	{/if}
	{#if form?.error}
		<div
			class="rounded-xl border border-status-danger/30 bg-status-danger-soft px-4 py-3 text-xs font-semibold text-status-danger"
		>
			{form.error}
		</div>
	{/if}

	<!-- Negative Amortization Warning -->
	{#if sim.negativeAmortizationCreditors.length > 0}
		<div
			class="flex items-start gap-3 rounded-2xl border border-status-danger/40 bg-status-danger-soft p-4 text-xs text-status-danger"
		>
			<AlertTriangle class="mt-0.5 size-4 shrink-0" />
			<div>
				<p class="font-bold">Negative Amortization Detected</p>
				<p class="mt-0.5">
					Minimum monthly payment does not cover accrued monthly interest for:
					<strong>{sim.negativeAmortizationCreditors.join(', ')}</strong>. Increase monthly payment
					or allocate extra repayment budget below.
				</p>
			</div>
		</div>
	{/if}

	<!-- 4 KPI Cards -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="Total Company Debt"
			value={formatGBP(kpis.totalDebt)}
			subtext={`${data.debts.length} creditors (${kpis.activeCount} included in simulator)`}
			tone="critical"
			icon={CreditCard}
		/>
		<KpiCard
			label="Weighted Avg APR"
			value={formatPct(kpis.weightedApr, 2)}
			subtext="Balance-weighted annual interest rate"
			tone={kpis.weightedApr > 12 ? 'caution' : 'info'}
			icon={Percent}
		/>
		<KpiCard
			label="Monthly Min Payments"
			value={formatGBP(kpis.monthlyMin)}
			subtext={extraMonthlyBudget > 0
				? `+ ${formatGBP(extraMonthlyBudget)} extra = ${formatGBP(kpis.monthlyMin + extraMonthlyBudget)}/mo`
				: 'Scheduled monthly debt service'}
			tone="default"
			icon={Wallet}
		/>
		<KpiCard
			label="Debt-Free Horizon"
			value={sim.monthsToPayoff !== null ? `${sim.monthsToPayoff} months` : '> 60 months'}
			subtext={`60m simulated interest: ${formatGBP(sim.totalInterest)}`}
			tone={sim.monthsToPayoff !== null && sim.monthsToPayoff <= 36 ? 'pass' : 'caution'}
			icon={CalendarClock}
		/>
	</div>

	<!-- 60-Month Payoff Simulator Controls + Chart -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-4">
			<h2 class="text-sm font-bold text-ink-primary">60-Month Payoff Simulator</h2>
			<p class="mt-0.5 text-xs text-ink-muted">
				Compare Avalanche (highest APR), Snowball (smallest balance) &amp; Priority ordering
			</p>

			<div class="mt-4 space-y-4">
				<div class="space-y-1.5">
					<span class="text-xs font-semibold text-ink-muted">Repayment Strategy</span>
					<div class="grid grid-cols-3 gap-1.5">
						{#each ['avalanche', 'snowball', 'priority'] as const as strat (strat)}
							<button
								type="button"
								onclick={() => (strategy = strat)}
								class={`rounded-xl border py-2 text-xs font-semibold capitalize transition-colors ${
									strategy === strat
										? 'border-pine-dark bg-pine-dark text-white'
										: 'border-border-sage bg-surface-subtle text-ink-primary hover:bg-surface-tint'
								}`}
							>
								{strat}
							</button>
						{/each}
					</div>
				</div>

				<label class="block space-y-1.5">
					<div class="flex justify-between text-xs font-semibold">
						<span class="text-ink-primary">Extra Monthly Budget</span>
						<span class="text-sage-accent tabular-nums">{formatGBP(extraMonthlyBudget)}/mo</span>
					</div>
					<input
						type="range"
						min="0"
						max="2500"
						step="50"
						bind:value={extraMonthlyBudget}
						class="w-full accent-[#2E6F56]"
					/>
				</label>

				<div class="rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
					<div class="flex justify-between">
						<span class="text-ink-muted">Total Monthly Budget:</span>
						<span class="font-bold text-pine-dark tabular-nums">
							{formatGBP(kpis.monthlyMin + extraMonthlyBudget)}
						</span>
					</div>
					<div class="mt-1 flex justify-between">
						<span class="text-ink-muted">60m Projected Interest:</span>
						<span class="font-bold text-status-danger tabular-nums">
							{formatGBP(sim.totalInterest)}
						</span>
					</div>
					<div class="mt-1 flex justify-between">
						<span class="text-ink-muted">
							Balance at Month {sim.trajectory[sim.trajectory.length - 1]?.month ?? 60}:
						</span>
						<span class="font-bold text-ink-primary tabular-nums">
							{formatGBP(sim.trajectory[sim.trajectory.length - 1]?.totalBalance ?? 0)}
						</span>
					</div>
				</div>
			</div>
		</section>

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-8">
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						60-Month Debt Payoff Trajectory ({strategy})
					</h2>
					<p class="text-xs text-ink-muted">
						Rollover payments cascade automatically as each debt clears
					</p>
				</div>
				<StatusPill
					tone={sim.monthsToPayoff !== null ? 'pass' : 'caution'}
					label={sim.monthsToPayoff !== null
						? `Cleared in ${sim.monthsToPayoff}m`
						: 'Extends past 60m'}
				/>
			</div>
			<SimpleSvgChart
				type="line"
				labels={chartLabels}
				series={chartSeries}
				height={270}
				valueFormat="gbp"
			/>
		</section>
	</div>

	<!-- Creditor Schedule Toolbar & Editor -->
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h2 class="text-base font-bold text-ink-primary">
			Company Creditors Schedule ({data.debts.length})
		</h2>
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				onclick={openCreate}
				class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-sage-hover"
			>
				<Plus class="size-3.5" />
				Add Creditor
			</button>
			<a
				href="/api/export/debt"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Debt CSV
			</a>
		</div>
	</div>

	{#if showEditor}
		<section class="rounded-2xl border-2 border-sage-accent bg-white p-5 shadow-md">
			<div class="mb-4 flex items-center justify-between">
				<h3 class="text-sm font-bold text-pine-dark">
					{editId ? `Edit Creditor: ${editCreditor}` : 'Add New Creditor'}
				</h3>
				<button
					type="button"
					onclick={() => (showEditor = false)}
					class="rounded-lg p-1 text-ink-muted hover:bg-surface-subtle"
					aria-label="Close editor"
				>
					<X class="size-4" />
				</button>
			</div>

			<form
				method="POST"
				action="?/upsertDebt"
				use:enhance={() => {
					return async ({ update, result }) => {
						await update();
						if (result.type === 'success') {
							showEditor = false;
						}
					};
				}}
				class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
			>
				<input type="hidden" name="id" value={editId} />
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Creditor Name *</span>
					<input
						name="creditor"
						required
						bind:value={editCreditor}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Category</span>
					<input
						name="category"
						bind:value={editCategory}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Priority</span>
					<select
						name="priority"
						bind:value={editPriority}
						class="w-full rounded-xl border border-border-mid bg-white px-3 py-2 text-xs"
					>
						<option value="Critical">Critical</option>
						<option value="High">High</option>
						<option value="Medium">Medium</option>
						<option value="Low">Low</option>
					</select>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Status</span>
					<input
						name="status"
						bind:value={editStatus}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Current Balance (£) *</span>
					<input
						name="balance"
						type="number"
						step="0.01"
						min="0"
						required
						bind:value={editBalance}
						class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-2 text-xs tabular-nums"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Monthly Payment (£) *</span>
					<input
						name="monthlyPayment"
						type="number"
						step="0.01"
						min="0"
						required
						bind:value={editPayment}
						class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-2 text-xs tabular-nums"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">APR (%) *</span>
					<input
						name="apr"
						type="number"
						step="0.01"
						min="0"
						required
						bind:value={editApr}
						class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-2 text-xs tabular-nums"
					/>
				</label>
				<label class="flex items-center gap-2 pt-5 text-xs font-semibold text-ink-primary">
					<input
						type="checkbox"
						name="includeInForecast"
						bind:checked={editInclude}
						class="size-4 accent-[#2E6F56]"
					/>
					<span>Include in Simulator &amp; Forecast</span>
				</label>
				<label class="space-y-1 text-xs sm:col-span-2 lg:col-span-4">
					<span class="font-semibold text-ink-muted">Notes</span>
					<input
						name="notes"
						bind:value={editNotes}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<div class="flex items-center gap-2 sm:col-span-2 lg:col-span-4">
					<button
						type="submit"
						class="rounded-xl bg-sage-accent px-4 py-2 text-xs font-semibold text-white hover:bg-sage-hover"
					>
						Save Creditor
					</button>
					<button
						type="button"
						onclick={() => (showEditor = false)}
						class="rounded-xl border border-border-sage px-4 py-2 text-xs font-semibold text-ink-muted"
					>
						Cancel
					</button>
				</div>
			</form>
		</section>
	{/if}

	<!-- Creditors Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-4 py-3 font-semibold">Creditor</th>
						<th class="px-4 py-3 font-semibold">Category</th>
						<th class="px-4 py-3 font-semibold">Priority</th>
						<th class="px-4 py-3 font-semibold">Status</th>
						<th class="px-4 py-3 text-right font-semibold">Balance</th>
						<th class="px-4 py-3 text-right font-semibold">Monthly Pmt</th>
						<th class="px-4 py-3 text-right font-semibold">APR</th>
						<th class="px-4 py-3 text-center font-semibold">In Forecast</th>
						<th class="px-4 py-3 text-right font-semibold">Actions</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each data.debts as d (d.id)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-4 py-3">
								<div class="font-bold text-ink-primary">{d.creditor}</div>
								{#if d.notes}
									<div class="mt-0.5 text-[11px] text-ink-muted">{d.notes}</div>
								{/if}
							</td>
							<td class="px-4 py-3 text-ink-muted">{d.category}</td>
							<td class="px-4 py-3">
								<StatusPill tone={priorityTone(d.priority)} label={d.priority} />
							</td>
							<td class="px-4 py-3 text-ink-muted">{d.status}</td>
							<td class="px-4 py-3 text-right font-bold text-ink-primary tabular-nums">
								{formatGBP(d.balance)}
							</td>
							<td class="px-4 py-3 text-right font-semibold tabular-nums">
								{formatGBP(d.monthlyPayment)}
							</td>
							<td class="px-4 py-3 text-right font-semibold tabular-nums">
								{formatPct(d.apr, 2)}
							</td>
							<td class="px-4 py-3 text-center">
								<StatusPill
									tone={d.includeInForecast ? 'pass' : 'neutral'}
									label={d.includeInForecast ? 'Yes' : 'Excluded'}
								/>
							</td>
							<td class="px-4 py-3 text-right">
								<div class="inline-flex items-center gap-1">
									<button
										type="button"
										onclick={() => openEdit(d)}
										class="rounded-lg p-1.5 text-sage-accent hover:bg-surface-tint"
										title="Edit creditor"
									>
										<Pencil class="size-3.5" />
									</button>
									<form method="POST" action="?/deleteDebt" use:enhance>
										<input type="hidden" name="id" value={d.id} />
										<button
											type="submit"
											class="rounded-lg p-1.5 text-status-danger hover:bg-status-danger-soft"
											title="Delete creditor"
										>
											<Trash2 class="size-3.5" />
										</button>
									</form>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
</div>
