<script lang="ts">
	import { Package, Percent, Plus, Save, Truck } from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { round2, sumDayNumbers, type WdbComputedTotals } from '$lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type SupplierGroup } from '$lib/domain/types';
	import { formatGBP, formatPct } from '$lib/format';
	import { WDB_DAYS, type EditableGoodsRow } from './wdb-constants';

	interface Props {
		dayDates: Record<DayKey, string>;
		goodsRows: EditableGoodsRow[];
		computed: WdbComputedTotals;
		canEdit: boolean;
		saving: boolean;
		onUpdateDelivery: (rowId: string, day: DayKey, value: number) => void;
		onUpdateStockField: (
			rowId: string,
			field: 'openingStock' | 'stockTransfer' | 'closingStock',
			value: number
		) => void;
		onUpdateSupplierName: (rowId: string, name: string) => void;
		onAddSupplierRow: (group: SupplierGroup, name: string) => void;
		onSaveGoods: () => void;
	}

	let {
		dayDates,
		goodsRows,
		computed,
		canEdit,
		saving,
		onUpdateDelivery,
		onUpdateStockField,
		onUpdateSupplierName,
		onAddSupplierRow,
		onSaveGoods
	}: Props = $props();

	let newFoodSupplier = $state('');
	let newNonFoodSupplier = $state('');

	function parseInput(event: Event): number {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	const foodRows = $derived(goodsRows.filter((r) => r.supplierGroup === 'food'));
	const nonFoodRows = $derived(goodsRows.filter((r) => r.supplierGroup === 'nonfood'));

	function summarizeGroup(rows: readonly EditableGoodsRow[]) {
		const dailyTotals: Record<DayKey, number> = {
			Mon: 0,
			Tue: 0,
			Wed: 0,
			Thu: 0,
			Fri: 0,
			Sat: 0,
			Sun: 0
		};
		let opening = 0;
		let deliveries = 0;
		let transfers = 0;
		let closing = 0;

		for (const r of rows) {
			opening += r.openingStock;
			transfers += r.stockTransfer;
			closing += r.closingStock;
			const rowDel = sumDayNumbers(r.deliveries);
			deliveries += rowDel;
			for (const d of DAY_KEYS) {
				dailyTotals[d] = round2(dailyTotals[d] + (r.deliveries[d] ?? 0));
			}
		}

		return {
			dailyTotals,
			opening: round2(opening),
			deliveries: round2(deliveries),
			transfers: round2(transfers),
			closing: round2(closing)
		};
	}

	const foodTotals = $derived(summarizeGroup(foodRows));
	const nonFoodTotals = $derived(summarizeGroup(nonFoodRows));

	const gpTone = $derived<'pass' | 'caution' | 'critical' | 'default'>(
		computed.netSales <= 0
			? 'default'
			: computed.foodGpPct >= 70
				? 'pass'
				: computed.foodGpPct >= 62
					? 'caution'
					: 'critical'
	);

	function handleAddSupplier(group: SupplierGroup) {
		const name = (group === 'food' ? newFoodSupplier : newNonFoodSupplier).trim();
		if (!name) return;
		onAddSupplierRow(group, name);
		if (group === 'food') newFoodSupplier = '';
		else newNonFoodSupplier = '';
	}
</script>

<div class="space-y-5">
	<!-- True Food & Drink GP% Executive Strip -->
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="True Food & Drink GP%"
			value={formatPct(computed.foodGpPct, 1)}
			subtext={`Target ≥ 70.0% · GP ${formatGBP(computed.foodGpAmount)} on Net ${formatGBP(computed.netSales)}`}
			tone={gpTone}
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
			label="Food Usage (COGS)"
			value={formatGBP(computed.foodUsage)}
			subtext={`Open ${formatGBP(foodTotals.opening)} + Purch ${formatGBP(computed.foodPurchases)} + Trf ${formatGBP(foodTotals.transfers)} − Close ${formatGBP(foodTotals.closing)}`}
			tone="dark"
			icon={Truck}
		/>

		<KpiCard
			label="Food Purchases Total"
			value={formatGBP(computed.foodPurchases)}
			subtext={`Suppliers ${formatGBP(foodTotals.deliveries)} + Petty Cash Food ${formatGBP(computed.pettyCashFood)}`}
			tone="default"
			icon={Package}
		/>

		<KpiCard
			label="Non-Food & Total Purchases %"
			value={formatPct(computed.totalPurchasesPct, 1)}
			subtext={`Non-Food Usage ${formatGBP(computed.nonFoodUsage)} (${formatPct(computed.nonFoodUsagePct, 1)} of Net)`}
			tone="info"
		/>
	</div>

	<!-- Save Bar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-surface-subtle px-5 py-3.5"
	>
		<div>
			<h2 class="text-sm font-bold text-ink-primary">
				Goods Received &amp; Weekly Stock Valuation
			</h2>
			<p class="text-xs text-ink-muted">
				Formula: Food Usage = Opening + (Deliveries + Food Petty Cash) + Transfers − Closing. True
				GP% = (Net Sales − Food Usage) ÷ Net Sales.
			</p>
		</div>
		{#if canEdit}
			<Button
				type="button"
				size="sm"
				disabled={saving}
				onclick={onSaveGoods}
				class="no-print bg-sage-accent text-white hover:bg-sage-hover"
			>
				<Save class="size-4" />
				{saving ? 'Saving…' : 'Save Goods & Stock'}
			</Button>
		{/if}
	</div>

	<!-- Food & Drink Suppliers Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-3 border-b border-border-sage bg-surface-banner px-5 py-3"
		>
			<div>
				<h3 class="text-sm font-bold text-pine-dark">
					Food &amp; Drink Suppliers ({foodRows.length})
				</h3>
				<p class="text-xs text-sage-muted">
					Supplier Deliveries: {formatGBP(foodTotals.deliveries)} + Food Petty Cash: {formatGBP(
						computed.pettyCashFood
					)} = {formatGBP(computed.foodPurchases)}
				</p>
			</div>

			{#if canEdit}
				<div class="no-print flex items-center gap-2">
					<input
						type="text"
						placeholder="Add food supplier…"
						bind:value={newFoodSupplier}
						onkeydown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								handleAddSupplier('food');
							}
						}}
						class="h-8 w-44 rounded-md border border-border-mid bg-white px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onclick={() => handleAddSupplier('food')}
						class="h-8 border-border-strong bg-white text-xs text-pine-dark hover:bg-surface-tint"
					>
						<Plus class="size-3.5" /> Add Row
					</Button>
				</div>
			{/if}
		</div>

		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[1040px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="w-44 px-3 py-2.5 text-left font-semibold">Supplier</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Opening £</th>
						{#each WDB_DAYS as day (day.key)}
							<th class="px-1.5 py-2.5 text-right font-semibold">
								<div>{day.key}</div>
								<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
							</th>
						{/each}
						<th class="w-24 bg-pine-mid px-2.5 py-2.5 text-right font-semibold">Deliveries</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Transfers £</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Closing £</th>
						<th class="w-24 bg-pine-dark px-2.5 py-2.5 text-right font-bold">Usage £</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					{#each foodRows as row (row.id)}
						{@const delTotal = sumDayNumbers(row.deliveries)}
						{@const usage = round2(
							row.openingStock + delTotal + row.stockTransfer - row.closingStock
						)}
						<tr>
							<td class="p-1.5">
								{#if canEdit && !row.persisted && row.supplier.startsWith('Other ')}
									<input
										type="text"
										value={row.supplier}
										oninput={(e) =>
											onUpdateSupplierName(row.id, (e.currentTarget as HTMLInputElement).value)}
										class="w-full rounded-sm border border-border-mid bg-white px-2 py-1 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
									/>
								{:else}
									<span class="px-1.5 font-medium text-ink-primary">{row.supplier}</span>
								{/if}
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.openingStock}
									oninput={(e) => onUpdateStockField(row.id, 'openingStock', parseInput(e))}
									aria-label={`${row.supplier} opening stock`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							{#each DAY_KEYS as d (d)}
								<td class="p-1">
									<input
										type="number"
										step="0.01"
										disabled={!canEdit}
										value={row.deliveries[d]}
										oninput={(e) => onUpdateDelivery(row.id, d, parseInput(e))}
										aria-label={`${row.supplier} ${d}`}
										class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
									/>
								</td>
							{/each}
							<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
								{formatGBP(delTotal)}
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.stockTransfer}
									oninput={(e) => onUpdateStockField(row.id, 'stockTransfer', parseInput(e))}
									aria-label={`${row.supplier} transfers`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.closingStock}
									oninput={(e) => onUpdateStockField(row.id, 'closingStock', parseInput(e))}
									aria-label={`${row.supplier} closing stock`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
								{formatGBP(usage)}
							</td>
						</tr>
					{/each}

					<!-- Petty Cash Food Auto Row -->
					<tr class="bg-surface-subtle/80 text-ink-muted">
						<td class="px-3 py-2 font-semibold text-sage-accent">
							+ Petty Cash (Food Stock = Yes)
						</td>
						<td class="px-2 py-2 text-right">—</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-1.5 py-2 text-right">—</td>
						{/each}
						<td class="px-2.5 py-2 text-right font-semibold text-sage-accent tabular-nums">
							{formatGBP(computed.pettyCashFood)}
						</td>
						<td class="px-2 py-2 text-right">—</td>
						<td class="px-2 py-2 text-right">—</td>
						<td class="px-2.5 py-2 text-right font-semibold text-sage-accent tabular-nums">
							{formatGBP(computed.pettyCashFood)}
						</td>
					</tr>

					<!-- Total Food Row -->
					<tr class="bg-surface-tint font-bold text-pine-dark">
						<td class="px-3 py-2.5">Total Food &amp; Drink</td>
						<td class="px-2 py-2.5 text-right tabular-nums">{formatGBP(foodTotals.opening)}</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-1.5 py-2.5 text-right tabular-nums">
								{formatGBP(foodTotals.dailyTotals[d])}
							</td>
						{/each}
						<td class="px-2.5 py-2.5 text-right tabular-nums">
							{formatGBP(computed.foodPurchases)}
						</td>
						<td class="px-2 py-2.5 text-right tabular-nums">{formatGBP(foodTotals.transfers)}</td>
						<td class="px-2 py-2.5 text-right tabular-nums">{formatGBP(foodTotals.closing)}</td>
						<td class="bg-pine-dark px-2.5 py-2.5 text-right text-white tabular-nums">
							{formatGBP(computed.foodUsage)}
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>

	<!-- Non-Food Suppliers Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-3 border-b border-border-sage bg-surface-subtle px-5 py-3"
		>
			<div>
				<h3 class="text-sm font-bold text-ink-primary">
					Non-Food, Packaging &amp; Cleaning Suppliers ({nonFoodRows.length})
				</h3>
				<p class="text-xs text-ink-muted">
					Supplier Deliveries: {formatGBP(nonFoodTotals.deliveries)} + Non-Food Petty Cash: {formatGBP(
						computed.pettyCashNonFood
					)} = {formatGBP(computed.nonFoodPurchases)}
				</p>
			</div>

			{#if canEdit}
				<div class="no-print flex items-center gap-2">
					<input
						type="text"
						placeholder="Add non-food supplier…"
						bind:value={newNonFoodSupplier}
						onkeydown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								handleAddSupplier('nonfood');
							}
						}}
						class="h-8 w-44 rounded-md border border-border-mid bg-white px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onclick={() => handleAddSupplier('nonfood')}
						class="h-8 border-border-strong bg-white text-xs text-pine-dark hover:bg-surface-tint"
					>
						<Plus class="size-3.5" /> Add Row
					</Button>
				</div>
			{/if}
		</div>

		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[1040px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="w-44 px-3 py-2.5 text-left font-semibold">Supplier</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Opening £</th>
						{#each WDB_DAYS as day (day.key)}
							<th class="px-1.5 py-2.5 text-right font-semibold">{day.key}</th>
						{/each}
						<th class="w-24 bg-pine-mid px-2.5 py-2.5 text-right font-semibold">Deliveries</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Transfers £</th>
						<th class="w-24 px-2 py-2.5 text-right font-semibold">Closing £</th>
						<th class="w-24 bg-pine-dark px-2.5 py-2.5 text-right font-bold">Usage £</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					{#each nonFoodRows as row (row.id)}
						{@const delTotal = sumDayNumbers(row.deliveries)}
						{@const usage = round2(
							row.openingStock + delTotal + row.stockTransfer - row.closingStock
						)}
						<tr>
							<td class="p-1.5">
								{#if canEdit && !row.persisted && row.supplier.startsWith('Other ')}
									<input
										type="text"
										value={row.supplier}
										oninput={(e) =>
											onUpdateSupplierName(row.id, (e.currentTarget as HTMLInputElement).value)}
										class="w-full rounded-sm border border-border-mid bg-white px-2 py-1 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
									/>
								{:else}
									<span class="px-1.5 font-medium text-ink-primary">{row.supplier}</span>
								{/if}
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.openingStock}
									oninput={(e) => onUpdateStockField(row.id, 'openingStock', parseInput(e))}
									aria-label={`${row.supplier} opening stock`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							{#each DAY_KEYS as d (d)}
								<td class="p-1">
									<input
										type="number"
										step="0.01"
										disabled={!canEdit}
										value={row.deliveries[d]}
										oninput={(e) => onUpdateDelivery(row.id, d, parseInput(e))}
										aria-label={`${row.supplier} ${d}`}
										class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
									/>
								</td>
							{/each}
							<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
								{formatGBP(delTotal)}
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.stockTransfer}
									oninput={(e) => onUpdateStockField(row.id, 'stockTransfer', parseInput(e))}
									aria-label={`${row.supplier} transfers`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={row.closingStock}
									oninput={(e) => onUpdateStockField(row.id, 'closingStock', parseInput(e))}
									aria-label={`${row.supplier} closing stock`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
							<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
								{formatGBP(usage)}
							</td>
						</tr>
					{/each}

					<tr class="bg-surface-subtle/80 text-ink-muted">
						<td class="px-3 py-2 font-semibold text-status-info">
							+ Petty Cash (Food Stock = No)
						</td>
						<td class="px-2 py-2 text-right">—</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-1.5 py-2 text-right">—</td>
						{/each}
						<td class="px-2.5 py-2 text-right font-semibold text-status-info tabular-nums">
							{formatGBP(computed.pettyCashNonFood)}
						</td>
						<td class="px-2 py-2 text-right">—</td>
						<td class="px-2 py-2 text-right">—</td>
						<td class="px-2.5 py-2 text-right font-semibold text-status-info tabular-nums">
							{formatGBP(computed.pettyCashNonFood)}
						</td>
					</tr>

					<tr class="bg-surface-tint font-bold text-pine-dark">
						<td class="px-3 py-2.5">Total Non-Food</td>
						<td class="px-2 py-2.5 text-right tabular-nums">{formatGBP(nonFoodTotals.opening)}</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-1.5 py-2.5 text-right tabular-nums">
								{formatGBP(nonFoodTotals.dailyTotals[d])}
							</td>
						{/each}
						<td class="px-2.5 py-2.5 text-right tabular-nums">
							{formatGBP(computed.nonFoodPurchases)}
						</td>
						<td class="px-2 py-2.5 text-right tabular-nums">
							{formatGBP(nonFoodTotals.transfers)}
						</td>
						<td class="px-2 py-2.5 text-right tabular-nums">{formatGBP(nonFoodTotals.closing)}</td>
						<td class="bg-pine-dark px-2.5 py-2.5 text-right text-white tabular-nums">
							{formatGBP(computed.nonFoodUsage)}
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>
</div>
