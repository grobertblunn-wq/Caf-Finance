<script lang="ts">
	import { ChevronDown, ChevronRight, Save } from '@lucide/svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { sumDayNumbers, type WdbComputedTotals } from '$lib/domain/calculations';
	import {
		DAY_KEYS,
		type DayKey,
		type WdbCategorySales,
		type WdbDailyFigures
	} from '$lib/domain/types';
	import { formatGBP, formatNumber } from '$lib/format';
	import { WDB_CATEGORIES, WDB_DAYS } from './wdb-constants';

	interface Props {
		dayDates: Record<DayKey, string>;
		dailyFigures: WdbDailyFigures;
		categorySales: WdbCategorySales;
		computed: WdbComputedTotals;
		canEdit: boolean;
		saving: boolean;
		onUpdateDailyField: (field: keyof WdbDailyFigures, day: DayKey, value: number) => void;
		onUpdateCategory: (catId: string, day: DayKey, value: number) => void;
		onSaveWbd: () => void;
	}

	let {
		dayDates,
		dailyFigures,
		categorySales,
		computed,
		canEdit,
		saving,
		onUpdateDailyField,
		onUpdateCategory,
		onSaveWbd
	}: Props = $props();

	let showCategories = $state(false);
	let showOtherTill = $state(false);

	function parseInput(event: Event): number {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	const categoryTotalsByDay = $derived.by(() => {
		const totals: Record<DayKey, number> = {
			Mon: 0,
			Tue: 0,
			Wed: 0,
			Thu: 0,
			Fri: 0,
			Sat: 0,
			Sun: 0
		};
		for (const row of Object.values(categorySales)) {
			for (const d of DAY_KEYS) {
				totals[d] += row[d] ?? 0;
			}
		}
		return totals;
	});

	const totalCategorySum = $derived(sumDayNumbers(categoryTotalsByDay));
	const totalCategoryCheck = $derived(sumDayNumbers(computed.daily.categoryCheck));

	const otherTillRows: ReadonlyArray<{
		field: keyof WdbDailyFigures;
		label: string;
		isMoney: boolean;
	}> = [
		{ field: 'complimentaryDrinks', label: 'Complimentary / Loyalty Drinks (Qty)', isMoney: false },
		{ field: 'noSalesCount', label: 'No Sales / Drawer Opens (Qty)', isMoney: false },
		{ field: 'staffDrinksCount', label: 'Staff Drinks / Meals (Qty)', isMoney: false },
		{ field: 'disc10Count', label: '10% Discount Count', isMoney: false },
		{ field: 'disc10Value', label: '10% Discount Value (£)', isMoney: true },
		{ field: 'disc20Count', label: '20% Discount Count', isMoney: false },
		{ field: 'disc20Value', label: '20% Discount Value (£)', isMoney: true },
		{ field: 'disc25Count', label: '25% Discount Count', isMoney: false },
		{ field: 'disc25Value', label: '25% Discount Value (£)', isMoney: true }
	];
</script>

<div class="space-y-5">
	<!-- Main Sales & Cash Reconciliation Matrix -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-3 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<div>
				<h2 class="text-sm font-bold text-ink-primary">
					Main Sales &amp; Daily Cash Reconciliation
				</h2>
				<p class="text-xs text-ink-muted">
					Blue-tinted cells are editable. UK 20% VAT (Sales VAT ÷ 6), Net Sales &amp; Cash Variance
					update live.
				</p>
			</div>
			{#if canEdit}
				<Button
					type="button"
					size="sm"
					disabled={saving}
					onclick={onSaveWbd}
					class="no-print bg-sage-accent text-white hover:bg-sage-hover"
				>
					<Save class="size-4" />
					{saving ? 'Saving…' : 'Save WBD Sheet'}
				</Button>
			{/if}
		</div>

		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[820px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="w-56 px-3.5 py-2.5 text-left font-semibold">Line Item</th>
						{#each WDB_DAYS as day (day.key)}
							<th class="px-2 py-2.5 text-right font-semibold">
								<div>{day.key}</div>
								<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
							</th>
						{/each}
						<th class="w-28 bg-pine-dark px-3.5 py-2.5 text-right font-bold">Total</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					<!-- Section Banner: Sales -->
					<tr class="bg-surface-banner">
						<td
							colspan={9}
							class="px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-pine-dark uppercase"
						>
							Till Sales Breakdown
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Sales (Standard 20% VAT)</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.salesVat[d]}
									oninput={(e) => onUpdateDailyField('salesVat', d, parseInput(e))}
									aria-label={`VAT sales ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(sumDayNumbers(dailyFigures.salesVat))}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Sales (Zero-Rated / Non-VAT)</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.salesNonVat[d]}
									oninput={(e) => onUpdateDailyField('salesNonVat', d, parseInput(e))}
									aria-label={`Non-VAT sales ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(sumDayNumbers(dailyFigures.salesNonVat))}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Gift Vouchers Sold</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.voucherSales[d]}
									oninput={(e) => onUpdateDailyField('voucherSales', d, parseInput(e))}
									aria-label={`Voucher sales ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(sumDayNumbers(dailyFigures.voucherSales))}
						</td>
					</tr>

					<tr class="bg-surface-tint font-bold">
						<td class="px-3.5 py-2 text-pine-dark">Gross Sales (Auto)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-pine-dark tabular-nums">
								{formatGBP(computed.daily.grossSales[d])}
							</td>
						{/each}
						<td class="bg-pine-dark px-3.5 py-2 text-right text-white tabular-nums">
							{formatGBP(computed.grossSales)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 text-ink-muted">UK 20% VAT (Sales VAT ÷ 6)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.vatAmount[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.vatAmount)}
						</td>
					</tr>

					<tr class="bg-surface-subtle">
						<td class="px-3.5 py-2 font-semibold text-ink-primary">
							Net Sales (Excl. VAT &amp; Vouchers)
						</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right font-semibold text-ink-primary tabular-nums">
								{formatGBP(computed.daily.netSales[d])}
							</td>
						{/each}
						<td
							class="bg-surface-tint px-3.5 py-2 text-right font-bold text-pine-dark tabular-nums"
						>
							{formatGBP(computed.netSales)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Discounts Given (Till)</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.discountsTill[d]}
									oninput={(e) => onUpdateDailyField('discountsTill', d, parseInput(e))}
									aria-label={`Till discounts ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(sumDayNumbers(dailyFigures.discountsTill))}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Sales Less Discounts</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.salesLessDiscounts[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.salesLessDiscounts)}
						</td>
					</tr>

					<!-- Section Banner: Cash Recon -->
					<tr class="bg-surface-banner">
						<td
							colspan={9}
							class="px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-pine-dark uppercase"
						>
							Cash &amp; Banking Reconciliation
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Card Takings (PDQ)</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.cardTakings[d]}
									oninput={(e) => onUpdateDailyField('cardTakings', d, parseInput(e))}
									aria-label={`Card takings ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.cardTakings)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Vouchers Redeemed</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.vouchersRedeemed[d]}
									oninput={(e) => onUpdateDailyField('vouchersRedeemed', d, parseInput(e))}
									aria-label={`Vouchers redeemed ${d}`}
									class="w-full rounded-md border border-border-mid bg-cell-editable px-2 py-1.5 text-right text-xs font-medium text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(sumDayNumbers(dailyFigures.vouchersRedeemed))}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 text-ink-muted">Petty Cash Paid Out (Auto from Expenses)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.pettyCash[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.pettyCash)}
						</td>
					</tr>

					<tr class="bg-surface-subtle">
						<td class="px-3.5 py-2 font-semibold text-ink-primary">Expected Cash to Bank (Auto)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right font-semibold text-ink-primary tabular-nums">
								{formatGBP(computed.daily.cashToBank[d])}
							</td>
						{/each}
						<td class="bg-surface-tint px-3.5 py-2 text-right font-bold tabular-nums">
							{formatGBP(computed.cashToBank)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-semibold text-ink-primary">Actual Cash Banked</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={dailyFigures.actualCashBanked[d]}
									oninput={(e) => onUpdateDailyField('actualCashBanked', d, parseInput(e))}
									aria-label={`Actual cash banked ${d}`}
									class="w-full rounded-md border border-border-strong bg-cell-editable px-2 py-1.5 text-right text-xs font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-bold tabular-nums">
							{formatGBP(computed.actualCashBanked)}
						</td>
					</tr>

					<tr class="bg-surface-tint font-bold">
						<td class="px-3.5 py-2.5 text-pine-dark">Cash Variance (Actual − Expected)</td>
						{#each DAY_KEYS as d (d)}
							{@const v = computed.daily.cashVariance[d]}
							<td
								class="px-2 py-2.5 text-right tabular-nums {Math.abs(v) < 0.01
									? 'text-status-pass'
									: v > 0
										? 'text-status-warn'
										: 'text-status-danger'}"
							>
								{formatGBP(v, { signed: true })}
							</td>
						{/each}
						<td
							class="px-3.5 py-2.5 text-right tabular-nums {Math.abs(computed.cashVariance) < 0.01
								? 'bg-status-pass-soft text-status-pass'
								: computed.cashVariance > 0
									? 'bg-status-warn-soft text-status-warn'
									: 'bg-status-danger-soft text-status-danger'}"
						>
							{formatGBP(computed.cashVariance, { signed: true })}
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>

	<!-- Collapsible 21 Sales Categories Grid -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<button
			type="button"
			onclick={() => {
				showCategories = !showCategories;
			}}
			class="flex w-full items-center justify-between gap-3 bg-surface-subtle px-5 py-3.5 text-left transition hover:bg-surface-tint"
		>
			<div class="flex items-center gap-2.5">
				{#if showCategories}
					<ChevronDown class="size-4 text-sage-accent" />
				{:else}
					<ChevronRight class="size-4 text-sage-accent" />
				{/if}
				<div>
					<h3 class="text-sm font-bold text-ink-primary">
						21 Sales Categories Breakdown (Z-Read Cross-Check)
					</h3>
					<p class="text-xs text-ink-muted">
						Category Sum: {formatGBP(totalCategorySum)} · Delta vs Gross Sales:
						{formatGBP(totalCategoryCheck, { signed: true })}
					</p>
				</div>
			</div>
			<StatusPill
				tone={Math.abs(totalCategoryCheck) < 0.01
					? 'pass'
					: totalCategorySum === 0
						? 'neutral'
						: 'caution'}
				label={Math.abs(totalCategoryCheck) < 0.01
					? 'MATCHED £0.00'
					: totalCategorySum === 0
						? 'Not Entered'
						: `Δ ${formatGBP(totalCategoryCheck, { signed: true })}`}
			/>
		</button>

		{#if showCategories}
			<div class="overflow-x-auto border-t border-border-sage">
				<table class="w-full min-w-[820px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="w-60 px-3.5 py-2 text-left font-semibold">Category (21)</th>
							{#each WDB_DAYS as day (day.key)}
								<th class="px-2 py-2 text-right font-semibold">{day.key}</th>
							{/each}
							<th class="w-28 bg-pine-dark px-3.5 py-2 text-right font-bold">Total</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each WDB_CATEGORIES as cat (cat.id)}
							{@const row = categorySales[cat.id]}
							<tr>
								<td class="px-3.5 py-1.5 text-ink-primary">
									<span
										class="mr-1.5 inline-block rounded-sm bg-surface-tint px-1.5 py-0.5 text-[10px] font-semibold text-sage-muted"
									>
										{cat.group}
									</span>
									{cat.label}
								</td>
								{#each DAY_KEYS as d (d)}
									<td class="p-1">
										<input
											type="number"
											step="0.01"
											disabled={!canEdit}
											value={row?.[d] ?? 0}
											oninput={(e) => onUpdateCategory(cat.id, d, parseInput(e))}
											aria-label={`${cat.label} ${d}`}
											class="w-full rounded-sm border border-border-mid bg-cell-editable px-2 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
										/>
									</td>
								{/each}
								<td class="bg-surface-subtle px-3.5 py-1.5 text-right font-semibold tabular-nums">
									{formatGBP(sumDayNumbers(row))}
								</td>
							</tr>
						{/each}
						<tr class="bg-surface-subtle font-bold">
							<td class="px-3.5 py-2 text-ink-primary">Category Sum</td>
							{#each DAY_KEYS as d (d)}
								<td class="px-2 py-2 text-right tabular-nums">
									{formatGBP(categoryTotalsByDay[d])}
								</td>
							{/each}
							<td class="bg-surface-tint px-3.5 py-2 text-right tabular-nums">
								{formatGBP(totalCategorySum)}
							</td>
						</tr>
						<tr class="bg-surface-tint font-bold">
							<td class="px-3.5 py-2 text-pine-dark">Category Check (Sum − Gross Sales)</td>
							{#each DAY_KEYS as d (d)}
								{@const delta = computed.daily.categoryCheck[d]}
								<td
									class="px-2 py-2 text-right tabular-nums {Math.abs(delta) < 0.01
										? 'text-status-pass'
										: 'text-status-warn'}"
								>
									{formatGBP(delta, { signed: true })}
								</td>
							{/each}
							<td
								class="px-3.5 py-2 text-right tabular-nums {Math.abs(totalCategoryCheck) < 0.01
									? 'bg-status-pass-soft text-status-pass'
									: 'bg-status-warn-soft text-status-warn'}"
							>
								{formatGBP(totalCategoryCheck, { signed: true })}
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		{/if}
	</div>

	<!-- Collapsible Other Till Info -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<button
			type="button"
			onclick={() => {
				showOtherTill = !showOtherTill;
			}}
			class="flex w-full items-center justify-between gap-3 bg-surface-subtle px-5 py-3.5 text-left transition hover:bg-surface-tint"
		>
			<div class="flex items-center gap-2.5">
				{#if showOtherTill}
					<ChevronDown class="size-4 text-sage-accent" />
				{:else}
					<ChevronRight class="size-4 text-sage-accent" />
				{/if}
				<div>
					<h3 class="text-sm font-bold text-ink-primary">
						Other Till Info (Discounts, No-Sales, Staff &amp; Complimentary Drinks)
					</h3>
					<p class="text-xs text-ink-muted">
						No-Sales: {formatNumber(sumDayNumbers(dailyFigures.noSalesCount))} · Staff Drinks: {formatNumber(
							sumDayNumbers(dailyFigures.staffDrinksCount)
						)} · Comp Drinks: {formatNumber(sumDayNumbers(dailyFigures.complimentaryDrinks))}
					</p>
				</div>
			</div>
			<span class="text-xs font-semibold text-sage-accent">
				{showOtherTill ? 'Hide' : 'Expand'}
			</span>
		</button>

		{#if showOtherTill}
			<div class="overflow-x-auto border-t border-border-sage">
				<table class="w-full min-w-[820px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="w-60 px-3.5 py-2 text-left font-semibold">Till Control Metric</th>
							{#each WDB_DAYS as day (day.key)}
								<th class="px-2 py-2 text-right font-semibold">{day.key}</th>
							{/each}
							<th class="w-28 bg-pine-dark px-3.5 py-2 text-right font-bold">Total</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each otherTillRows as rowDef (rowDef.field)}
							{@const row = dailyFigures[rowDef.field]}
							<tr>
								<td class="px-3.5 py-1.5 font-medium text-ink-primary">{rowDef.label}</td>
								{#each DAY_KEYS as d (d)}
									<td class="p-1">
										<input
											type="number"
											step={rowDef.isMoney ? '0.01' : '1'}
											disabled={!canEdit}
											value={row[d]}
											oninput={(e) => onUpdateDailyField(rowDef.field, d, parseInput(e))}
											aria-label={`${rowDef.label} ${d}`}
											class="w-full rounded-sm border border-border-mid bg-cell-editable px-2 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
										/>
									</td>
								{/each}
								<td class="bg-surface-subtle px-3.5 py-1.5 text-right font-semibold tabular-nums">
									{rowDef.isMoney
										? formatGBP(sumDayNumbers(row))
										: formatNumber(sumDayNumbers(row))}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>
