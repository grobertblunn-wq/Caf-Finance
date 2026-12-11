<script lang="ts">
	import { enhance } from '$app/forms';
	import { Plus, Trash2 } from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import { Button } from '#lib/components/ui/button';
	import { evaluateRefundsSignal, type AndonThresholds } from '#lib/domain/andon';
	import type { WdbComputedTotals } from '#lib/domain/calculations';
	import type { DayKey } from '#lib/domain/types';
	import { formatGBP, formatPct } from '#lib/format';
	import { REFUND_REASONS, WDB_DAYS, type SerializedRefundItem } from './wdb-constants';

	interface Props {
		branchId: string;
		weekEnding: string;
		defaultAuthoriser: string;
		items: readonly SerializedRefundItem[];
		computed: WdbComputedTotals;
		thresholds: AndonThresholds;
		canEdit: boolean;
		canResolve: boolean;
	}

	let {
		branchId,
		weekEnding,
		defaultAuthoriser,
		items,
		computed,
		thresholds,
		canEdit,
		canResolve
	}: Props = $props();

	let newDay = $state<DayKey>('Mon');
	let newPaymentAndRef = $state('Card');
	let newProduct = $state('');
	let newReason = $state('Wrong Item Made');
	let newAuthorisedBy = $state('');
	let newValue = $state('');
	let submitting = $state(false);

	$effect(() => {
		if (!newAuthorisedBy && defaultAuthoriser) {
			newAuthorisedBy = defaultAuthoriser;
		}
	});

	const refundPctOfSales = $derived(
		computed.grossSales > 0 ? (computed.refundValue / computed.grossSales) * 100 : 0
	);
	const avgRefund = $derived(
		computed.refundCount > 0 ? computed.refundValue / computed.refundCount : 0
	);
	const refundSignal = $derived([
		evaluateRefundsSignal({
			branchId,
			periodKey: weekEnding,
			grossSales: computed.grossSales,
			refundValue: computed.refundValue,
			refundCount: computed.refundCount,
			thresholds
		})
	]);
</script>

<div class="space-y-5">
	<!-- Refund ANDON -->
	<AndonPageStrip signals={refundSignal} {canResolve} title="Refunds Rate Control" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Total Refunds Value',
				value: formatGBP(computed.refundValue),
				subtext: `${computed.refundCount} refund${computed.refundCount === 1 ? '' : 's'} authorised`
			},
			{
				label: 'Refund Count',
				value: String(computed.refundCount),
				subtext: 'Tracked across Mon–Sun'
			},
			{
				label: 'Average Refund',
				value: computed.refundCount > 0 ? formatGBP(avgRefund) : '—',
				subtext: 'Mean value per refund'
			},
			{
				label: 'Refunds % of Gross Sales',
				value: formatPct(refundPctOfSales, 2),
				subtext: `Target ≤ ${thresholds.refundCautionPct}% of gross sales`
			}
		]}
	/>

	<!-- Add Refund Form -->
	{#if canEdit}
		<form
			method="POST"
			action="?/addRefund"
			use:enhance={() => {
				submitting = true;
				return async ({ result, update }) => {
					submitting = false;
					if (result.type === 'success') {
						newProduct = '';
						newValue = '';
					}
					await update();
				};
			}}
			class="no-print rounded-2xl border border-border-sage bg-white p-5 shadow-xs"
		>
			<input type="hidden" name="weekEnding" value={weekEnding} />

			<div class="mb-3 flex items-center gap-2">
				<Plus class="size-4 text-sage-accent" />
				<h3 class="text-sm font-bold text-ink-primary">Log Customer Refund</h3>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
				<div class="lg:col-span-2">
					<label for="ref-day" class="mb-1 block text-xs font-semibold text-ink-muted">Day</label>
					<select
						id="ref-day"
						name="dayKey"
						bind:value={newDay}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each WDB_DAYS as day (day.key)}
							<option value={day.key}>{day.full}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-2">
					<label for="ref-method" class="mb-1 block text-xs font-semibold text-ink-muted">
						Method / Receipt Ref
					</label>
					<input
						id="ref-method"
						name="receiptRef"
						type="text"
						placeholder="e.g. Card #1042 or Cash"
						bind:value={newPaymentAndRef}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="ref-prod" class="mb-1 block text-xs font-semibold text-ink-muted">
						Item / Detail *
					</label>
					<input
						id="ref-prod"
						name="product"
						type="text"
						required
						placeholder="e.g. Flat White + Roll"
						bind:value={newProduct}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="ref-reason" class="mb-1 block text-xs font-semibold text-ink-muted">
						Reason *
					</label>
					<select
						id="ref-reason"
						name="reason"
						bind:value={newReason}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each REFUND_REASONS as reason (reason)}
							<option value={reason}>{reason}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-2">
					<label for="ref-auth" class="mb-1 block text-xs font-semibold text-ink-muted">
						Authorised By
					</label>
					<input
						id="ref-auth"
						name="authorisedBy"
						type="text"
						placeholder="Manager / Keyholder"
						bind:value={newAuthorisedBy}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="ref-val" class="mb-1 block text-xs font-semibold text-ink-muted">
						Amount (£) *
					</label>
					<div class="flex gap-2">
						<input
							id="ref-val"
							name="value"
							type="number"
							step="0.01"
							min="0.01"
							required
							placeholder="0.00"
							bind:value={newValue}
							class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-right text-xs font-semibold tabular-nums focus:border-sage-accent focus:outline-none"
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

	<!-- Refund Log Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<h3 class="text-sm font-bold text-ink-primary">Refund Breakdown Register</h3>
			<span class="text-xs font-semibold text-ink-muted">
				Total: {formatGBP(computed.refundValue)}
			</span>
		</div>

		{#if items.length === 0}
			<div class="px-6 py-12 text-center text-sm text-ink-muted">
				No customer refunds recorded for this week.
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="print-eho-table w-full min-w-[740px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="px-3.5 py-2.5 text-left font-semibold">Day</th>
							<th class="px-3 py-2.5 text-left font-semibold">Method / Receipt Ref</th>
							<th class="px-3 py-2.5 text-left font-semibold">Item / Detail</th>
							<th class="px-3 py-2.5 text-left font-semibold">Reason</th>
							<th class="px-3 py-2.5 text-left font-semibold">Authorised By</th>
							<th class="px-3.5 py-2.5 text-right font-semibold">Amount (£)</th>
							{#if canEdit}
								<th class="no-print px-3 py-2.5 text-right font-semibold">Delete</th>
							{/if}
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each items as item (item.id)}
							<tr class="hover:bg-surface-subtle/60">
								<td class="px-3.5 py-2.5 font-semibold text-ink-primary">{item.dayKey}</td>
								<td class="px-3 py-2.5 text-ink-muted">{item.receiptRef || '—'}</td>
								<td class="px-3 py-2.5 font-medium text-ink-primary">{item.product}</td>
								<td class="px-3 py-2.5 text-ink-muted">{item.reason}</td>
								<td class="px-3 py-2.5 text-ink-muted">{item.authorisedBy || '—'}</td>
								<td class="px-3.5 py-2.5 text-right font-semibold text-status-danger tabular-nums">
									{formatGBP(item.value)}
								</td>
								{#if canEdit}
									<td class="no-print px-3 py-2.5 text-right">
										<form method="POST" action="?/deleteRefund" use:enhance>
											<input type="hidden" name="id" value={item.id} />
											<button
												type="submit"
												class="rounded-md p-1.5 text-ink-muted hover:bg-status-danger-soft hover:text-status-danger"
												title="Remove refund entry"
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
