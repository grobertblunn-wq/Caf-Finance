<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import {
		Download,
		Pencil,
		Plus,
		Search,
		Trash2,
		X
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { evaluateMenuMarginsSignal } from '#lib/domain/andon';
	import { computeMenuMargins, round2 } from '#lib/domain/calculations';
	import { formatGBP, formatPct } from '#lib/format';
	import type { MenuItemView } from './+page.server';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let search = $state('');
	let selectedCategory = $state('all');
	let includeVat = $state(true);

	// Repricing & Cost Inflation Simulator sliders
	let priceDeltaPct = $state(0);
	let costInflationPct = $state(0);
	let targetGpPct = $state(75);
	let targetInitialized = $state(false);
	$effect(() => {
		if (!targetInitialized) {
			targetGpPct = data.andon.thresholds.menuTargetGpPct;
			targetInitialized = true;
		}
	});

	// Modal / Drawer editor state
	let showEditor = $state(false);
	let editId = $state('');
	let editCategory = $state('');
	let editItem = $state('');
	let editVariant = $state('');
	let editSupplier = $state('');
	let editDietary = $state('');
	let editAuditNote = $state('');
	let editPrice = $state('3.50');
	let editCost = $state('0.65');

	function openCreate(): void {
		editId = '';
		editCategory = data.categories[0] ?? 'Coffee & Espresso';
		editItem = '';
		editVariant = '';
		editSupplier = '';
		editDietary = '';
		editAuditNote = '';
		editPrice = '3.80';
		editCost = '0.70';
		showEditor = true;
	}

	function openEdit(row: MenuItemView): void {
		editId = row.id;
		editCategory = row.category;
		editItem = row.item;
		editVariant = row.variant;
		editSupplier = row.primarySupplier;
		editDietary = row.dietaryNotes;
		editAuditNote = row.priceAuditNote;
		editPrice = row.menuPriceIncVat.toFixed(2);
		editCost = row.estIngredientCost.toFixed(2);
		showEditor = true;
	}

	const computedItems = $derived(
		data.items.map((m) => {
			const simPrice = round2(m.menuPriceIncVat * (1 + priceDeltaPct / 100));
			const simCost = round2(m.estIngredientCost * (1 + costInflationPct / 100));
			const base = computeMenuMargins(
				m.menuPriceIncVat,
				m.estIngredientCost,
				includeVat,
				targetGpPct
			);
			const sim = computeMenuMargins(simPrice, simCost, includeVat, targetGpPct);
			return {
				...m,
				simPrice,
				simCost,
				base,
				sim
			};
		})
	);

	const filteredItems = $derived(
		computedItems.filter((m) => {
			if (selectedCategory !== 'all' && m.category !== selectedCategory) return false;
			if (search.trim()) {
				const q = search.trim().toLowerCase();
				const hay =
					`${m.item} ${m.variant} ${m.category} ${m.primarySupplier} ${m.dietaryNotes}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		})
	);

	const summary = $derived.by(() => {
		const list = filteredItems;
		const avgBaseGp =
			list.length > 0 ? list.reduce((s, i) => s + i.base.gpPct, 0) / list.length : 0;
		const avgSimGp = list.length > 0 ? list.reduce((s, i) => s + i.sim.gpPct, 0) / list.length : 0;
		const belowTarget = list.filter((i) => i.sim.gpPct < targetGpPct).length;
		const severeBleed = list.filter((i) => i.sim.gpPct < Math.max(0, targetGpPct - 15)).length;
		const avgCashMargin =
			list.length > 0 ? list.reduce((s, i) => s + i.sim.gpAmount, 0) / list.length : 0;
		return { avgBaseGp, avgSimGp, belowTarget, severeBleed, avgCashMargin };
	});

	const liveMenuSignal = $derived(
		priceDeltaPct === 0 &&
			costInflationPct === 0 &&
			targetGpPct === data.andon.thresholds.menuTargetGpPct &&
			selectedCategory === 'all' &&
			!search.trim()
			? data.andon.signals.filter((s) => s.id === 'menu_margins')
			: [
					evaluateMenuMarginsSignal({
						periodKey: new Date().toISOString().slice(0, 7),
						totalItems: filteredItems.length,
						belowTargetCount: summary.belowTarget,
						severeBleedCount: summary.severeBleed,
						avgGpPct: summary.avgSimGp,
						thresholds: { ...data.andon.thresholds, menuTargetGpPct: targetGpPct }
					})
				]
	);

	const categoryChart = $derived.by(() => {
		const map = new SvelteMap<string, { sum: number; count: number }>();
		for (const item of computedItems) {
			const cur = map.get(item.category) ?? { sum: 0, count: 0 };
			cur.sum += item.sim.gpPct;
			cur.count += 1;
			map.set(item.category, cur);
		}
		const entries = [...map.entries()]
			.map(([cat, v]) => ({ cat, gp: round2(v.sum / v.count) }))
			.sort((a, b) => b.gp - a.gp);
		return {
			labels: entries.map((e) => e.cat),
			values: entries.map((e) => e.gp)
		};
	});
</script>

<svelte:head>
	<title>Menu &amp; Margin Engine — Spill The Beans</title>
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

	<!-- ANDON Menu Margin Control -->
	<AndonPageStrip signals={liveMenuSignal} canResolve={data.andon.canResolve} title="Menu Margin Controls" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Menu Items Tracked',
				value: `${filteredItems.length} / ${data.items.length}`,
				subtext: `${data.categories.length} menu categories`
			},
			{
				label: 'Simulated Avg GP%',
				value: formatPct(summary.avgSimGp),
				subtext: `Base GP%: ${formatPct(summary.avgBaseGp)} (${includeVat ? 'Net of 20% VAT' : 'VAT-Free Basis'})`
			},
			{
				label: 'Avg Cash Margin / Item',
				value: formatGBP(summary.avgCashMargin),
				subtext: `Price Δ ${formatPct(priceDeltaPct, 1, true)} · Cost Δ ${formatPct(costInflationPct, 1, true)}`
			},
			{
				label: `Items Below ${targetGpPct}% Target`,
				value: String(summary.belowTarget),
				subtext: 'Use Suggested Inc-VAT column to reprice'
			}
		]}
	/>

	<!-- Simulator + Category GP% Chart -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-5">
			<div class="mb-4 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">
						Repricing &amp; Cost Inflation Simulator
					</h2>
					<p class="text-xs text-ink-muted">
						Live what-if impact across all {data.items.length} menu items
					</p>
				</div>
				<button
					type="button"
					onclick={() => {
						priceDeltaPct = 0;
						costInflationPct = 0;
						targetGpPct = data.andon.thresholds.menuTargetGpPct;
					}}
					class="rounded-lg border border-border-sage px-2.5 py-1 text-xs font-semibold text-ink-muted hover:bg-surface-subtle"
				>
					Reset
				</button>
			</div>

			<div class="space-y-4">
				<label class="block space-y-1.5">
					<div class="flex justify-between text-xs font-semibold">
						<span class="text-ink-primary">Menu Price Change</span>
						<span class="text-sage-accent tabular-nums">{formatPct(priceDeltaPct, 1, true)}</span>
					</div>
					<input
						type="range"
						min="-15"
						max="25"
						step="0.5"
						bind:value={priceDeltaPct}
						class="w-full accent-[#2E6F56]"
					/>
				</label>

				<label class="block space-y-1.5">
					<div class="flex justify-between text-xs font-semibold">
						<span class="text-ink-primary">Ingredient Cost Inflation</span>
						<span class="text-ink-primary tabular-nums underline decoration-status-warn decoration-2 underline-offset-2">
							{formatPct(costInflationPct, 1, true)}
						</span>
					</div>
					<input
						type="range"
						min="-10"
						max="30"
						step="0.5"
						bind:value={costInflationPct}
						class="w-full accent-[#B86E08]"
					/>
				</label>

				<label class="block space-y-1.5">
					<div class="flex justify-between text-xs font-semibold">
						<span class="text-ink-primary">Target GP% (Suggested Price)</span>
						<span class="text-pine-dark tabular-nums">{targetGpPct}%</span>
					</div>
					<input
						type="range"
						min="60"
						max="85"
						step="1"
						bind:value={targetGpPct}
						class="w-full accent-[#17231E]"
					/>
				</label>

				<label
					class="flex items-center gap-2.5 rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs font-semibold text-ink-primary"
				>
					<input type="checkbox" bind:checked={includeVat} class="size-4 accent-[#2E6F56]" />
					<span>Deduct UK 20% VAT (netPrice = incVat / 1.2)</span>
				</label>
			</div>
		</section>

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-7">
			<div class="mb-3 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">Simulated GP% by Menu Category</h2>
					<p class="text-xs text-ink-muted">Ranked highest to lowest margin</p>
				</div>
				<StatusPill tone="pass" label={`Target ${targetGpPct}%`} />
			</div>
			<SimpleSvgChart
				type="horizontal-bar"
				labels={categoryChart.labels}
				series={[{ name: 'Avg GP%', values: categoryChart.values, color: '#2E6F56' }]}
				valueFormat="pct"
			/>
		</section>
	</div>

	<!-- Filter & Action Toolbar -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-2.5">
			<div class="relative">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
				/>
				<input
					type="search"
					bind:value={search}
					placeholder="Search item, supplier, dietary..."
					class="w-60 rounded-xl border border-border-mid bg-white py-1.5 pr-3 pl-8 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
				/>
			</div>
			<select
				bind:value={selectedCategory}
				class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
			>
				<option value="all">All Categories ({data.categories.length})</option>
				{#each data.categories as c (c)}
					<option value={c}>{c}</option>
				{/each}
			</select>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				onclick={openCreate}
				class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-sage-hover"
			>
				<Plus class="size-3.5" />
				Add Menu Item
			</button>
			<a
				href="/api/export/menu"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Menu CSV
			</a>
		</div>
	</div>

	<!-- Inline Add / Edit Drawer Panel -->
	{#if showEditor}
		<section class="rounded-2xl border-2 border-sage-accent bg-white p-5 shadow-md">
			<div class="mb-4 flex items-center justify-between">
				<h3 class="text-sm font-bold text-pine-dark">
					{editId ? `Edit Menu Item: ${editItem}` : 'Add New Menu Item'}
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
				action="?/upsertItem"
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
					<span class="font-semibold text-ink-muted">Category *</span>
					<input
						name="category"
						required
						bind:value={editCategory}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Item Name *</span>
					<input
						name="item"
						required
						bind:value={editItem}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Size / Variant</span>
					<input
						name="variant"
						bind:value={editVariant}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Primary Supplier</span>
					<input
						name="primarySupplier"
						bind:value={editSupplier}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Menu Price Inc VAT (£) *</span>
					<input
						name="menuPriceIncVat"
						type="number"
						step="0.01"
						min="0"
						required
						bind:value={editPrice}
						class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-2 text-xs tabular-nums"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Est Ingredient Cost (£) *</span>
					<input
						name="estIngredientCost"
						type="number"
						step="0.01"
						min="0"
						required
						bind:value={editCost}
						class="w-full rounded-xl border border-border-mid bg-cell-editable px-3 py-2 text-xs tabular-nums"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Dietary Notes</span>
					<input
						name="dietaryNotes"
						bind:value={editDietary}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<label class="space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">Price Audit Note</span>
					<input
						name="priceAuditNote"
						bind:value={editAuditNote}
						class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
					/>
				</label>
				<div class="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
					<button
						type="submit"
						class="rounded-xl bg-sage-accent px-4 py-2 text-xs font-semibold text-white hover:bg-sage-hover"
					>
						Save Menu Item
					</button>
					<button
						type="button"
						onclick={() => (showEditor = false)}
						class="rounded-xl border border-border-sage px-4 py-2 text-xs font-semibold text-ink-muted hover:bg-surface-subtle"
					>
						Cancel
					</button>
				</div>
			</form>
		</section>
	{/if}

	<!-- Menu Margin Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="max-h-[560px] overflow-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="sticky top-0 bg-table-head text-white">
					<tr>
						<th class="px-3.5 py-3 font-semibold">Category</th>
						<th class="px-3.5 py-3 font-semibold">Item &amp; Variant</th>
						<th class="px-3.5 py-3 text-right font-semibold">Price (Inc)</th>
						<th class="px-3.5 py-3 text-right font-semibold">Net Price</th>
						<th class="px-3.5 py-3 text-right font-semibold">Est Cost</th>
						<th class="px-3.5 py-3 text-right font-semibold">Cash GP</th>
						<th class="px-3.5 py-3 text-right font-semibold">Sim GP%</th>
						<th class="px-3.5 py-3 text-right font-semibold">Suggest @{targetGpPct}%</th>
						<th class="px-3.5 py-3 font-semibold">Supplier</th>
						<th class="px-3.5 py-3 text-right font-semibold">Actions</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each filteredItems as row (row.id)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-3.5 py-2.5 text-ink-muted">{row.category}</td>
							<td class="px-3.5 py-2.5">
								<div class="font-semibold text-ink-primary">
									{row.item}
									{#if row.variant}
										<span class="font-normal text-ink-muted">({row.variant})</span>
									{/if}
								</div>
								{#if row.priceAuditNote}
									<div class="text-[11px] text-ink-muted">{row.priceAuditNote}</div>
								{/if}
							</td>
							<td class="px-3.5 py-2.5 text-right font-semibold tabular-nums">
								{formatGBP(row.simPrice)}
							</td>
							<td class="px-3.5 py-2.5 text-right text-ink-muted tabular-nums">
								{formatGBP(row.sim.netPrice)}
							</td>
							<td class="px-3.5 py-2.5 text-right tabular-nums">{formatGBP(row.simCost)}</td>
							<td class="px-3.5 py-2.5 text-right font-medium text-status-pass tabular-nums">
								{formatGBP(row.sim.gpAmount)}
							</td>
							<td class="px-3.5 py-2.5 text-right tabular-nums">
								<StatusPill
									tone={row.sim.gpPct >= targetGpPct
										? 'pass'
										: row.sim.gpPct >= 65
											? 'caution'
											: 'critical'}
									label={formatPct(row.sim.gpPct)}
								/>
							</td>
							<td class="px-3.5 py-2.5 text-right font-semibold text-status-info tabular-nums">
								{formatGBP(row.sim.suggestedPriceIncVat)}
							</td>
							<td class="px-3.5 py-2.5 text-ink-muted">{row.primarySupplier || '—'}</td>
							<td class="px-3.5 py-2.5 text-right">
								<div class="inline-flex items-center gap-1">
									<button
										type="button"
										onclick={() => openEdit(row)}
										class="rounded-lg p-1.5 text-ink-primary hover:bg-surface-tint"
										title="Edit item"
									>
										<Pencil class="size-3.5" />
									</button>
									<form method="POST" action="?/deleteItem" use:enhance>
										<input type="hidden" name="id" value={row.id} />
										<button
											type="submit"
											class="rounded-lg p-1.5 text-status-danger hover:bg-status-danger hover:text-white"
											title="Delete item"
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
