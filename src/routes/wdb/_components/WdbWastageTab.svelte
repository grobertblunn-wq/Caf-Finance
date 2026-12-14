<script lang="ts">
	import { enhance } from '$app/forms';
	import { Plus, Trash2 } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import { Button } from '#lib/components/ui/button';
	import { evaluateWastageSignal, type AndonThresholds } from '#lib/domain/andon';
	import { round2, type WdbComputedTotals } from '#lib/domain/calculations';
	import type { DayKey } from '#lib/domain/types';
	import { formatGBP, formatNumber, formatPct } from '#lib/format';
	import {
		WASTAGE_CATEGORIES,
		WASTAGE_REASONS,
		WDB_DAYS,
		type SerializedWastageItem
	} from './wdb-constants';

	interface Props {
		branchId: string;
		weekEnding: string;
		items: readonly SerializedWastageItem[];
		computed: WdbComputedTotals;
		thresholds: AndonThresholds;
		canEdit: boolean;
		canResolve: boolean;
	}

	let { branchId, weekEnding, items, computed, thresholds, canEdit, canResolve }: Props = $props();

	let newDay = $state<DayKey>('Mon');
	let newProduct = $state('');
	let newCategory = $state('Bakery & Cakes');
	let newReason = $state('End of Day / Unsold');
	let newQty = $state(1);
	let newUnitCost = $state('');
	let newSalesValue = $state('');
	let submitting = $state(false);

	const computedOpsCost = $derived.by(() => {
		const uc = Number.parseFloat(newUnitCost);
		const q = Number.isFinite(newQty) && newQty > 0 ? newQty : 1;
		return Number.isFinite(uc) && uc >= 0 ? round2(uc * q) : 0;
	});

	const effectiveSalesValue = $derived.by(() => {
		const sv = Number.parseFloat(newSalesValue);
		return Number.isFinite(sv) && sv >= 0 ? round2(sv) : computedOpsCost;
	});

	const totalUnitsWasted = $derived(items.reduce((sum, w) => sum + w.qty, 0));
	const wastagePctOfSales = $derived(
		computed.grossSales > 0 ? (computed.wastageSalesVal / computed.grossSales) * 100 : 0
	);
	const wastageSignal = $derived([
		evaluateWastageSignal({
			branchId,
			periodKey: weekEnding,
			grossSales: computed.grossSales,
			wastageSalesVal: computed.wastageSalesVal,
			thresholds
		})
	]);
</script>

<div class="space-y-5">
	<!-- Wastage ANDON -->
	<AndonPageStrip signals={wastageSignal} {canResolve} title="Wastage Alerts" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Wastage Retail Value',
				value: formatGBP(computed.wastageSalesVal),
				subtext: `${items.length} log entr${items.length === 1 ? 'y' : 'ies'} this week`
			},
			{
				label: 'Ingredient Cost',
				value: formatGBP(computed.wastageOpsCost),
				subtext: 'Estimated direct ingredient cost lost'
			},
			{
				label: 'Total Units Wasted',
				value: formatNumber(totalUnitsWasted),
				subtext: 'Combined item quantity'
			},
			{
				label: 'Wastage % of Gross Sales',
				value: formatPct(wastagePctOfSales, 2),
				subtext: `Target ≤ ${thresholds.wastageCautionPct}% of weekly sales`
			}
		]}
	/>

	<!-- Add Wastage Entry -->
	{#if canEdit}
		<form
			method="POST"
			action="?/addWastage"
			use:enhance={() => {
				submitting = true;
				return async ({ result, update }) => {
					submitting = false;
					if (result.type === 'success') {
						newProduct = '';
						newQty = 1;
						newUnitCost = '';
						newSalesValue = '';
					}
					await update();
				};
			}}
			class="no-print rounded-2xl border border-border-sage bg-white p-5 shadow-xs"
		>
			<input type="hidden" name="weekEnding" value={weekEnding} />
			<input type="hidden" name="opsCost" value={computedOpsCost} />
			<input type="hidden" name="salesValue" value={effectiveSalesValue} />

			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<Plus class="size-4 text-sage-accent" />
					<h3 class="text-sm font-bold text-ink-primary">Log Food / Drink Wastage</h3>
				</div>
				<span class="text-xs font-medium text-ink-muted">
					Auto Total Cost: <strong class="text-ink-primary">{formatGBP(computedOpsCost)}</strong>
				</span>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
				<div class="lg:col-span-1">
					<label for="waste-day" class="mb-1 block text-xs font-semibold text-ink-muted">Day</label>
					<select
						id="waste-day"
						name="dayKey"
						bind:value={newDay}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each WDB_DAYS as day (day.key)}
							<option value={day.key}>{day.key}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-3">
					<label for="waste-product" class="mb-1 block text-xs font-semibold text-ink-muted">
						Item / Product *
					</label>
					<input
						id="waste-product"
						name="product"
						type="text"
						required
						placeholder="e.g. Croissants, Sourdough Toastie"
						bind:value={newProduct}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="waste-cat" class="mb-1 block text-xs font-semibold text-ink-muted">
						Category
					</label>
					<select
						id="waste-cat"
						name="category"
						bind:value={newCategory}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each WASTAGE_CATEGORIES as cat (cat)}
							<option value={cat}>{cat}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-2">
					<label for="waste-reason" class="mb-1 block text-xs font-semibold text-ink-muted">
						Reason
					</label>
					<select
						id="waste-reason"
						name="reason"
						bind:value={newReason}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each WASTAGE_REASONS as reason (reason)}
							<option value={reason}>{reason}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-1">
					<label for="waste-qty" class="mb-1 block text-xs font-semibold text-ink-muted">Qty</label>
					<input
						id="waste-qty"
						name="qty"
						type="number"
						min="1"
						step="1"
						required
						bind:value={newQty}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2 text-right text-xs font-semibold tabular-nums focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-1">
					<label for="waste-cost" class="mb-1 block text-xs font-semibold text-ink-muted">
						Unit Cost (£)
					</label>
					<input
						id="waste-cost"
						type="number"
						step="0.01"
						min="0"
						placeholder="0.00"
						bind:value={newUnitCost}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="waste-retail" class="mb-1 block text-xs font-semibold text-ink-muted">
						Retail Value (£)
					</label>
					<div class="flex gap-1.5">
						<input
							id="waste-retail"
							type="number"
							step="0.01"
							min="0"
							placeholder="Optional"
							bind:value={newSalesValue}
							class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none"
						/>
						<Button
							type="submit"
							size="sm"
							disabled={submitting}
							class="h-9 shrink-0 bg-sage-accent text-white hover:bg-sage-hover"
						>
							Add
						</Button>
					</div>
				</div>
			</div>
		</form>
	{/if}

	<!-- Itemized Wastage Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<h3 class="text-sm font-bold text-ink-primary">Weekly Wastage Log</h3>
			<span class="text-xs font-semibold text-ink-muted">
				Retail {formatGBP(computed.wastageSalesVal)} · Cost {formatGBP(computed.wastageOpsCost)}
			</span>
		</div>

		{#if items.length === 0}
			<div class="px-6 py-12 text-center text-sm text-ink-muted">
				No food or drink wastage logged for this week.
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="print-eho-table w-full min-w-[740px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="px-3.5 py-2.5 text-left font-semibold">Day</th>
							<th class="px-3 py-2.5 text-left font-semibold">Item / Product</th>
							<th class="px-3 py-2.5 text-left font-semibold">Category</th>
							<th class="px-3 py-2.5 text-left font-semibold">Reason</th>
							<th class="px-3 py-2.5 text-right font-semibold">Qty</th>
							<th class="px-3 py-2.5 text-right font-semibold">Unit Cost</th>
							<th class="px-3 py-2.5 text-right font-semibold">Ingredient Cost</th>
							<th class="px-3.5 py-2.5 text-right font-semibold">Retail Value</th>
							{#if canEdit}
								<th class="no-print px-3 py-2.5 text-right font-semibold">Delete</th>
							{/if}
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each items as item (item.id)}
							{@const unitCost = item.qty > 0 ? item.opsCost / item.qty : item.opsCost}
							<tr class="hover:bg-surface-subtle/60">
								<td class="px-3.5 py-2.5 font-semibold text-ink-primary">{item.dayKey}</td>
								<td class="px-3 py-2.5 font-medium text-ink-primary">{item.product}</td>
								<td class="px-3 py-2.5 text-ink-muted">{item.category}</td>
								<td class="px-3 py-2.5 text-ink-muted">{item.reason}</td>
								<td class="px-3 py-2.5 text-right font-semibold tabular-nums">{item.qty}</td>
								<td class="px-3 py-2.5 text-right text-ink-muted tabular-nums">
									{formatGBP(unitCost)}
								</td>
								<td class="px-3 py-2.5 text-right font-medium text-ink-primary tabular-nums">
									{formatGBP(item.opsCost)}
								</td>
								<td class="px-3.5 py-2.5 text-right font-semibold text-status-danger tabular-nums">
									{formatGBP(item.salesValue)}
								</td>
								{#if canEdit}
									<td class="no-print px-3 py-2.5 text-right">
										<form method="POST" action="?/deleteWastage" use:enhance>
											<input type="hidden" name="id" value={item.id} />
											<button
												type="submit"
												class="rounded-md p-1.5 text-ink-muted hover:bg-status-danger hover:text-white"
												title="Remove wastage entry"
											>
												<Trash2 class="size-3.5" />
											</button>
										</form>
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>
