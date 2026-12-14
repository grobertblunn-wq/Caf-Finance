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
	import MenuActionableTakeaways from './_components/MenuActionableTakeaways.svelte';
	import MenuEngineeringMatrix, {
		type MatrixPoint,
		type MatrixQuadrant
	} from './_components/MenuEngineeringMatrix.svelte';
	import type { MenuItemView } from './+page.server';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let search = $state('');
	let selectedCategory = $state('all');
	let selectedQuadrant = $state<MatrixQuadrant | 'all'>('all');
	let sortBy = $state<'gp_asc' | 'gp_desc' | 'cash_desc' | 'price_desc' | 'category'>('gp_asc');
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

	function openEditById(id: string): void {
		const found = data.items.find((i) => i.id === id);
		if (found) openEdit(found);
	}

	function applyPreset(pricePct: number, costPct: number): void {
		priceDeltaPct = pricePct;
		costInflationPct = costPct;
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

	// Median net selling price used as vertical pivot in the Menu Engineering Matrix
	const netPricePivot = $derived.by(() => {
		if (computedItems.length === 0) return 5;
		const sorted = computedItems.map((i) => i.sim.netPrice).sort((a, b) => a - b);
		const mid = Math.floor(sorted.length / 2);
		return sorted.length % 2 === 0
			? round2((sorted[mid - 1] + sorted[mid]) / 2)
			: round2(sorted[mid]);
	});

	function classifyQuadrant(netPrice: number, gpPct: number): MatrixQuadrant {
		const highPrice = netPrice >= netPricePivot;
		const highGp = gpPct >= targetGpPct;
		if (highPrice && highGp) return 'stars';
		if (!highPrice && highGp) return 'cash_cows';
		if (highPrice && !highGp) return 'margin_squeeze';
		return 'watchlist';
	}

	const enrichedItems = $derived(
		computedItems.map((m) => ({
			...m,
			quadrant: classifyQuadrant(m.sim.netPrice, m.sim.gpPct)
		}))
	);

	const matrixPoints = $derived<MatrixPoint[]>(
		enrichedItems.map((m) => ({
			id: m.id,
			item: m.item,
			variant: m.variant,
			category: m.category,
			primarySupplier: m.primarySupplier,
			simPrice: m.simPrice,
			netPrice: m.sim.netPrice,
			simCost: m.simCost,
			gpAmount: m.sim.gpAmount,
			gpPct: m.sim.gpPct,
			suggestedPriceIncVat: m.sim.suggestedPriceIncVat,
			quadrant: m.quadrant
		}))
	);

	const filteredItems = $derived.by(() => {
		const list = enrichedItems.filter((m) => {
			if (selectedCategory !== 'all' && m.category !== selectedCategory) return false;
			if (selectedQuadrant !== 'all' && m.quadrant !== selectedQuadrant) return false;
			if (search.trim()) {
				const q = search.trim().toLowerCase();
				const hay =
					`${m.item} ${m.variant} ${m.category} ${m.primarySupplier} ${m.dietaryNotes}`.toLowerCase();
				if (!hay.includes(q)) return false;
			}
			return true;
		});

		return [...list].sort((a, b) => {
			if (sortBy === 'gp_asc') return a.sim.gpPct - b.sim.gpPct;
			if (sortBy === 'gp_desc') return b.sim.gpPct - a.sim.gpPct;
			if (sortBy === 'cash_desc') return b.sim.gpAmount - a.sim.gpAmount;
			if (sortBy === 'price_desc') return b.simPrice - a.simPrice;
			return a.category.localeCompare(b.category) || a.item.localeCompare(b.item);
		});
	});

	const summary = $derived.by(() => {
		const list = filteredItems;
		const avgBaseGp =
			list.length > 0 ? list.reduce((s, i) => s + i.base.gpPct, 0) / list.length : 0;
		const avgSimGp = list.length > 0 ? list.reduce((s, i) => s + i.sim.gpPct, 0) / list.length : 0;
		const belowTarget = list.filter((i) => i.sim.gpPct < targetGpPct).length;
		const severeBleed = list.filter((i) => i.sim.gpPct < Math.max(0, targetGpPct - 15)).length;
		const avgCashMargin =
			list.length > 0 ? list.reduce((s, i) => s + i.sim.gpAmount, 0) / list.length : 0;
		const topHero =
			list.length > 0
				? [...list].sort((a, b) => b.sim.gpAmount - a.sim.gpAmount)[0]
				: null;

		const allBaseBelowTarget = computedItems.filter((i) => i.base.gpPct < targetGpPct).length;
		const allBaseAvgCash =
			computedItems.length > 0
				? computedItems.reduce((s, i) => s + i.base.gpAmount, 0) / computedItems.length
				: 0;
		const allSimAvgCash =
			computedItems.length > 0
				? computedItems.reduce((s, i) => s + i.sim.gpAmount, 0) / computedItems.length
				: 0;

		return {
			avgBaseGp,
			avgSimGp,
			belowTarget,
			severeBleed,
			avgCashMargin,
			topHero,
			allBaseBelowTarget,
			allBaseAvgCash,
			allSimAvgCash
		};
	});

	const liveMenuSignal = $derived(
		priceDeltaPct === 0 &&
			costInflationPct === 0 &&
			targetGpPct === data.andon.thresholds.menuTargetGpPct &&
			selectedCategory === 'all' &&
			selectedQuadrant === 'all' &&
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

	const QUADRANT_BADGE: Record<MatrixQuadrant, { label: string; cls: string }> = {
		stars: {
			label: '★ Star',
			cls: 'bg-status-pass-soft text-status-pass border-status-pass/30'
		},
		cash_cows: {
			label: '● Cash Cow',
			cls: 'bg-surface-tint text-sage-accent border-border-strong'
		},
		margin_squeeze: {
			label: '▲ Squeeze',
			cls: 'bg-status-danger-soft text-status-danger border-status-danger/30'
		},
		watchlist: {
			label: '◆ Watchlist',
			cls: 'bg-status-warn-soft text-status-warn border-status-warn/30'
		}
	};
</script>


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

	<!-- Interactive Menu Repricing & Supplier Inflation Simulator -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
			<div>
				<h2 class="text-sm font-bold text-ink-primary">
					Interactive Menu Repricing &amp; Supplier Inflation Simulator
				</h2>
				<p class="text-xs text-ink-muted">
					Test menu price adjustments or wholesale ingredient inflation shocks across all {data.items
						.length} items
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					onclick={() => applyPreset(0, 0)}
					class="rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors {priceDeltaPct ===
						0 && costInflationPct === 0
						? 'border-pine-dark bg-pine-dark text-white'
						: 'border-border-sage bg-white text-ink-muted hover:bg-surface-subtle'}"
				>
					Current Menu
				</button>
				<button
					type="button"
					onclick={() => applyPreset(5, 0)}
					class="rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors {priceDeltaPct ===
						5 && costInflationPct === 0
						? 'border-pine-dark bg-pine-dark text-white'
						: 'border-border-sage bg-white text-ink-muted hover:bg-surface-subtle'}"
				>
					+5% Repricing
				</button>
				<button
					type="button"
					onclick={() => applyPreset(0, 10)}
					class="rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors {priceDeltaPct ===
						0 && costInflationPct === 10
						? 'border-pine-dark bg-pine-dark text-white'
						: 'border-border-sage bg-white text-ink-muted hover:bg-surface-subtle'}"
				>
					+10% Supplier Shock
				</button>
				<button
					type="button"
					onclick={() => applyPreset(10, 10)}
					class="rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors {priceDeltaPct ===
						10 && costInflationPct === 10
						? 'border-pine-dark bg-pine-dark text-white'
						: 'border-border-sage bg-white text-ink-muted hover:bg-surface-subtle'}"
				>
					Offset +10% Inflation
				</button>
			</div>
		</div>

		<div class="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
			<label class="block space-y-1.5">
				<div class="flex justify-between text-xs font-semibold">
					<span class="text-ink-primary">Menu Price Adjustment</span>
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
					<span class="text-ink-primary">Target Cafe GP% Benchmark</span>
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
				class="flex items-center gap-2.5 self-center rounded-xl border border-border-sage bg-surface-subtle px-3 py-2.5 text-xs font-semibold text-ink-primary"
			>
				<input type="checkbox" bind:checked={includeVat} class="size-4 accent-[#2E6F56]" />
				<span>Deduct 20% UK VAT (Dine-in / Hot)</span>
			</label>
		</div>
	</section>

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Menu Items Priced',
				value: `${filteredItems.length} / ${data.items.length}`,
				subtext: `${data.categories.length} menu categories`
			},
			{
				label: 'Avg Menu Gross Margin',
				value: formatPct(summary.avgSimGp),
				subtext: `Base GP%: ${formatPct(summary.avgBaseGp)} (${includeVat ? 'Net of 20% VAT' : 'VAT-Free Basis'})`
			},
			{
				label: 'Avg Cash Profit / Item',
				value: formatGBP(summary.avgCashMargin),
				subtext: `Price Δ ${formatPct(priceDeltaPct, 1, true)} · Cost Δ ${formatPct(costInflationPct, 1, true)}`
			},
			{
				label: 'Top Cash-Margin Hero',
				value: summary.topHero ? summary.topHero.item : '—',
				subtext: summary.topHero
					? `${formatGBP(summary.topHero.sim.gpAmount)} profit/item (${formatPct(summary.topHero.sim.gpPct)} GP)`
					: 'No items'
			},
			{
				label: `Below ${targetGpPct}% Target Watchlist`,
				value: String(summary.belowTarget),
				subtext: 'Use Suggested Inc-VAT column to reprice'
			}
		]}
	/>

	<!-- Category GP% vs Menu Engineering Matrix (2-column) -->
	<div class="grid gap-5 lg:grid-cols-2">
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-3 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">
						Category Gross Margin (GP%) vs. Target
					</h2>
					<p class="text-xs text-ink-muted">Average GP% per menu section after VAT &amp; ingredient cost</p>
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

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-3 flex items-center justify-between gap-2">
				<div>
					<h2 class="text-sm font-bold text-ink-primary">
						Menu Engineering Matrix (Net Price vs. Gross Margin %)
					</h2>
					<p class="text-xs text-ink-muted">
						Spots High-Value Stars (top-right), Everyday Cash Cows (top-left), and Margin Squeeze
						items (bottom-right)
					</p>
				</div>
			</div>
			<MenuEngineeringMatrix
				points={matrixPoints}
				{targetGpPct}
				pricePivot={netPricePivot}
				activeQuadrant={selectedQuadrant}
				onSelectQuadrant={(q) => (selectedQuadrant = q)}
				onSelectItem={openEditById}
			/>
		</section>
	</div>

	<!-- Actionable Take-aways derived from the Matrix -->
	<MenuActionableTakeaways
		points={matrixPoints}
		{targetGpPct}
		{priceDeltaPct}
		{costInflationPct}
		baseBelowTargetCount={summary.allBaseBelowTarget}
		baseAvgCashMargin={summary.allBaseAvgCash}
		simAvgCashMargin={summary.allSimAvgCash}
		onFilterQuadrant={(q) => {
			selectedQuadrant = q;
			selectedCategory = 'all';
			search = '';
		}}
		onFilterCategory={(cat) => {
			selectedCategory = cat;
			selectedQuadrant = 'all';
			search = '';
		}}
		onFilterSupplier={(sup) => {
			search = sup;
			selectedCategory = 'all';
			selectedQuadrant = 'all';
		}}
		onEditItem={openEditById}
	/>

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
			<select
				bind:value={selectedQuadrant}
				class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
			>
				<option value="all">All Matrix Quadrants</option>
				<option value="margin_squeeze">▲ Margin Squeeze</option>
				<option value="watchlist">◆ Low-Margin Watchlist</option>
				<option value="stars">★ Stars</option>
				<option value="cash_cows">● Cash Cows</option>
			</select>
			<select
				bind:value={sortBy}
				class="rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
			>
				<option value="gp_asc">Sort: Margin GP% (Low → High Watchlist)</option>
				<option value="gp_desc">Sort: Margin GP% (High → Low)</option>
				<option value="cash_desc">Sort: Cash Profit (High → Low)</option>
				<option value="price_desc">Sort: Menu Price (High → Low)</option>
				<option value="category">Sort: Category (A–Z)</option>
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
						<th class="px-3.5 py-3 font-semibold">Matrix</th>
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
						{@const qBadge = QUADRANT_BADGE[row.quadrant]}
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
							<td class="px-3.5 py-2.5">
								<span
									class="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap {qBadge.cls}"
								>
									{qBadge.label}
								</span>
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
