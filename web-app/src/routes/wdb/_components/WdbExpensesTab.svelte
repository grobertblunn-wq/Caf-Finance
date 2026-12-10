<script lang="ts">
	import { enhance } from '$app/forms';
	import { AlertTriangle, Check, Pencil, Plus, Receipt, Trash2, X } from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import type { WdbComputedTotals } from '$lib/domain/calculations';
	import type { DayKey } from '$lib/domain/types';
	import { formatGBP } from '$lib/format';
	import { PETTY_CASH_CATEGORIES, WDB_DAYS, type SerializedPettyCashItem } from './wdb-constants';

	interface Props {
		weekEnding: string;
		items: readonly SerializedPettyCashItem[];
		computed: WdbComputedTotals;
		canEdit: boolean;
	}

	let { weekEnding, items, computed, canEdit }: Props = $props();

	// Add form local state
	let newDay = $state<DayKey>('Mon');
	let newReceiptNo = $state('');
	let newDescription = $state('');
	let newCategory = $state('Milk & Dairy');
	let newFoodStock = $state<'' | 'Yes' | 'No'>('Yes');
	let newCost = $state('');
	let submitting = $state(false);

	// Inline edit state
	let editingId = $state<string | null>(null);
	let editDay = $state<DayKey>('Mon');
	let editReceiptNo = $state('');
	let editDescription = $state('');
	let editCategory = $state('');
	let editFoodStock = $state<'' | 'Yes' | 'No'>('');
	let editCost = $state('');

	function startEdit(item: SerializedPettyCashItem) {
		editingId = item.id;
		editDay = item.dayKey;
		editReceiptNo = item.receiptNo;
		editDescription = item.description;
		editCategory = item.category;
		editFoodStock = item.foodStock;
		editCost = String(item.cost);
	}

	function cancelEdit() {
		editingId = null;
	}
</script>

<div class="space-y-5">
	<!-- Warning Banner if Unclassified -->
	{#if computed.expensesMissingClassification > 0}
		<div
			class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-warn/35 bg-status-warn-soft px-4 py-3 text-status-warn"
		>
			<div class="flex items-center gap-2.5">
				<AlertTriangle class="size-5 shrink-0" />
				<div class="text-xs">
					<p class="font-bold">
						{computed.expensesMissingClassification} petty cash receipt{computed.expensesMissingClassification ===
						1
							? ''
							: 's'} missing Food Stock classification
					</p>
					<p>
						Tag each receipt as <strong>Food (Yes)</strong> or <strong>Non-Food (No)</strong> so purchases
						flow accurately into True Food GP%.
					</p>
				</div>
			</div>
		</div>
	{/if}

	<!-- Petty Cash KPI Strip -->
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<KpiCard
			label="Total Petty Cash"
			value={formatGBP(computed.pettyCash)}
			subtext={`${items.length} receipt${items.length === 1 ? '' : 's'} logged this week`}
			tone="dark"
			icon={Receipt}
		/>
		<KpiCard
			label="Food Stock (Yes)"
			value={formatGBP(computed.pettyCashFood)}
			subtext="Flows into Food Purchases & True Food GP%"
			tone="pass"
		/>
		<KpiCard
			label="Non-Food (No)"
			value={formatGBP(computed.pettyCashNonFood)}
			subtext="Flows into Non-Food Usage %"
			tone="info"
		/>
		<KpiCard
			label="Unclassified Receipts"
			value={String(computed.expensesMissingClassification)}
			subtext={computed.expensesMissingClassification > 0
				? 'Classify below to include in GP%'
				: 'All receipts tagged'}
			tone={computed.expensesMissingClassification > 0 ? 'caution' : 'pass'}
		/>
	</div>

	<!-- Add New Petty Cash Receipt -->
	{#if canEdit}
		<form
			method="POST"
			action="?/addPettyCash"
			use:enhance={() => {
				submitting = true;
				return async ({ result, update }) => {
					submitting = false;
					if (result.type === 'success') {
						newReceiptNo = '';
						newDescription = '';
						newCost = '';
					}
					await update();
				};
			}}
			class="no-print rounded-2xl border border-border-sage bg-white p-5 shadow-xs"
		>
			<input type="hidden" name="weekEnding" value={weekEnding} />
			<div class="mb-3 flex items-center gap-2">
				<Plus class="size-4 text-sage-accent" />
				<h3 class="text-sm font-bold text-ink-primary">Add Petty Cash Receipt</h3>
			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
				<div class="lg:col-span-2">
					<label for="pc-day" class="mb-1 block text-xs font-semibold text-ink-muted">Day</label>
					<select
						id="pc-day"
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
					<label for="pc-ref" class="mb-1 block text-xs font-semibold text-ink-muted">
						Receipt #
					</label>
					<input
						id="pc-ref"
						name="receiptNo"
						type="text"
						placeholder="e.g. PC-14"
						bind:value={newReceiptNo}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-3">
					<label for="pc-desc" class="mb-1 block text-xs font-semibold text-ink-muted">
						Description *
					</label>
					<input
						id="pc-desc"
						name="description"
						type="text"
						required
						placeholder="e.g. Emergency oat milk (Tesco)"
						bind:value={newDescription}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					/>
				</div>

				<div class="lg:col-span-2">
					<label for="pc-cat" class="mb-1 block text-xs font-semibold text-ink-muted">
						Category
					</label>
					<select
						id="pc-cat"
						name="category"
						bind:value={newCategory}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each PETTY_CASH_CATEGORIES as cat (cat)}
							<option value={cat}>{cat}</option>
						{/each}
					</select>
				</div>

				<div class="lg:col-span-1">
					<label for="pc-food" class="mb-1 block text-xs font-semibold text-ink-muted">
						Food Stock
					</label>
					<select
						id="pc-food"
						name="foodStock"
						bind:value={newFoodStock}
						class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2 text-xs font-semibold text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						<option value="Yes">Yes</option>
						<option value="No">No</option>
						<option value="">Unset</option>
					</select>
				</div>

				<div class="lg:col-span-2">
					<label for="pc-cost" class="mb-1 block text-xs font-semibold text-ink-muted">
						Cost (£) *
					</label>
					<div class="flex gap-2">
						<input
							id="pc-cost"
							name="cost"
							type="number"
							step="0.01"
							min="0.01"
							required
							placeholder="0.00"
							bind:value={newCost}
							class="h-9 w-full rounded-md border border-border-mid bg-cell-editable px-2.5 text-right text-xs font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:outline-none"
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

	<!-- Itemized Petty Cash Register -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<h3 class="text-sm font-bold text-ink-primary">Petty Cash Register (Mon–Sun)</h3>
			<span class="text-xs font-semibold text-ink-muted">
				Total: {formatGBP(computed.pettyCash)}
			</span>
		</div>

		{#if items.length === 0}
			<div class="px-6 py-12 text-center text-sm text-ink-muted">
				No petty cash receipts recorded for this week yet.
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="print-eho-table w-full min-w-[780px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="px-3.5 py-2.5 text-left font-semibold">Day</th>
							<th class="px-3 py-2.5 text-left font-semibold">Receipt #</th>
							<th class="px-3 py-2.5 text-left font-semibold">Description</th>
							<th class="px-3 py-2.5 text-left font-semibold">Category</th>
							<th class="px-3 py-2.5 text-center font-semibold">Food Stock?</th>
							<th class="px-3.5 py-2.5 text-right font-semibold">Cost (£)</th>
							{#if canEdit}
								<th class="no-print px-3 py-2.5 text-right font-semibold">Actions</th>
							{/if}
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each items as item (item.id)}
							{#if editingId === item.id && canEdit}
								<tr class="bg-surface-tint/60">
									<td colspan={7} class="p-3">
										<form
											method="POST"
											action="?/updatePettyCash"
											use:enhance={() => {
												return async ({ result, update }) => {
													if (result.type === 'success') editingId = null;
													await update();
												};
											}}
											class="grid grid-cols-1 items-end gap-2 sm:grid-cols-12"
										>
											<input type="hidden" name="id" value={item.id} />
											<input type="hidden" name="weekEnding" value={weekEnding} />
											<input type="hidden" name="entryDate" value={item.entryDate ?? ''} />
											<div class="sm:col-span-2">
												<select
													name="dayKey"
													bind:value={editDay}
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-2 text-xs"
												>
													{#each WDB_DAYS as day (day.key)}
														<option value={day.key}>{day.key}</option>
													{/each}
												</select>
											</div>
											<div class="sm:col-span-1">
												<input
													name="receiptNo"
													type="text"
													bind:value={editReceiptNo}
													placeholder="Ref"
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-2 text-xs"
												/>
											</div>
											<div class="sm:col-span-3">
												<input
													name="description"
													type="text"
													required
													bind:value={editDescription}
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-2 text-xs"
												/>
											</div>
											<div class="sm:col-span-2">
												<input
													name="category"
													type="text"
													bind:value={editCategory}
													placeholder="Category"
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-2 text-xs"
												/>
											</div>
											<div class="sm:col-span-1">
												<select
													name="foodStock"
													bind:value={editFoodStock}
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-1.5 text-xs"
												>
													<option value="Yes">Yes</option>
													<option value="No">No</option>
													<option value="">Unset</option>
												</select>
											</div>
											<div class="sm:col-span-1">
												<input
													name="cost"
													type="number"
													step="0.01"
													min="0.01"
													required
													bind:value={editCost}
													class="h-8 w-full rounded-sm border border-border-mid bg-white px-2 text-right text-xs tabular-nums"
												/>
											</div>
											<div class="flex justify-end gap-1 sm:col-span-2">
												<Button
													type="submit"
													size="sm"
													class="h-8 bg-sage-accent px-2.5 text-white hover:bg-sage-hover"
												>
													<Check class="size-3.5" />
													Save
												</Button>
												<Button
													type="button"
													size="sm"
													variant="outline"
													onclick={cancelEdit}
													class="h-8 px-2"
												>
													<X class="size-3.5" />
												</Button>
											</div>
										</form>
									</td>
								</tr>
							{:else}
								<tr class="hover:bg-surface-subtle/60">
									<td class="px-3.5 py-2.5 font-semibold text-ink-primary">{item.dayKey}</td>
									<td class="px-3 py-2.5 text-ink-muted">{item.receiptNo || '—'}</td>
									<td class="px-3 py-2.5 font-medium text-ink-primary">{item.description}</td>
									<td class="px-3 py-2.5 text-ink-muted">{item.category || '—'}</td>
									<td class="px-3 py-2.5 text-center">
										{#if canEdit}
											<div class="no-print inline-flex items-center gap-1">
												{#each ['Yes', 'No', ''] as flag (flag)}
													{@const active = item.foodStock === flag}
													<form method="POST" action="?/updatePettyCash" use:enhance>
														<input type="hidden" name="id" value={item.id} />
														<input type="hidden" name="weekEnding" value={weekEnding} />
														<input type="hidden" name="dayKey" value={item.dayKey} />
														<input type="hidden" name="entryDate" value={item.entryDate ?? ''} />
														<input type="hidden" name="receiptNo" value={item.receiptNo} />
														<input type="hidden" name="description" value={item.description} />
														<input type="hidden" name="category" value={item.category} />
														<input type="hidden" name="foodStock" value={flag} />
														<input type="hidden" name="cost" value={item.cost} />
														<button
															type="submit"
															class="rounded-md border px-2 py-0.5 text-[11px] font-semibold transition {active
																? flag === 'Yes'
																	? 'border-status-pass bg-status-pass text-white'
																	: flag === 'No'
																		? 'border-status-info bg-status-info text-white'
																		: 'border-status-warn bg-status-warn text-white'
																: 'border-border-sage bg-white text-ink-muted hover:bg-surface-tint'}"
														>
															{flag === '' ? '?' : flag}
														</button>
													</form>
												{/each}
											</div>
											<span class="print-only">
												{item.foodStock || 'Unclassified'}
											</span>
										{:else}
											<StatusPill
												tone={item.foodStock === 'Yes'
													? 'pass'
													: item.foodStock === 'No'
														? 'info'
														: 'caution'}
												label={item.foodStock || 'Unclassified'}
											/>
										{/if}
									</td>
									<td class="px-3.5 py-2.5 text-right font-semibold text-ink-primary tabular-nums">
										{formatGBP(item.cost)}
									</td>
									{#if canEdit}
										<td class="no-print px-3 py-2.5 text-right">
											<div class="inline-flex items-center gap-1">
												<button
													type="button"
													onclick={() => startEdit(item)}
													class="rounded-md p-1.5 text-ink-muted hover:bg-surface-tint hover:text-ink-primary"
													title="Edit receipt"
												>
													<Pencil class="size-3.5" />
												</button>
												<form method="POST" action="?/deletePettyCash" use:enhance>
													<input type="hidden" name="id" value={item.id} />
													<button
														type="submit"
														class="rounded-md p-1.5 text-ink-muted hover:bg-status-danger-soft hover:text-status-danger"
														title="Delete receipt"
													>
														<Trash2 class="size-3.5" />
													</button>
												</form>
											</div>
										</td>
									{/if}
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>
