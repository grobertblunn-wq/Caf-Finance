<script lang="ts">
	import {
		AlertTriangle,
		ArrowRight,
		Sparkles,
		Star,
		TrendingUp,
		Truck
	} from '@lucide/svelte';
	import { formatGBP, formatPct } from '#lib/format';
	import type { MatrixPoint, MatrixQuadrant } from './MenuEngineeringMatrix.svelte';

	interface Props {
		points: readonly MatrixPoint[];
		targetGpPct: number;
		priceDeltaPct: number;
		costInflationPct: number;
		baseBelowTargetCount: number;
		baseAvgCashMargin: number;
		simAvgCashMargin: number;
		onFilterQuadrant: (q: MatrixQuadrant) => void;
		onFilterCategory: (cat: string) => void;
		onFilterSupplier: (supplier: string) => void;
		onEditItem: (id: string) => void;
	}

	let {
		points,
		targetGpPct,
		priceDeltaPct,
		costInflationPct,
		baseBelowTargetCount,
		baseAvgCashMargin,
		simAvgCashMargin,
		onFilterQuadrant,
		onFilterCategory,
		onFilterSupplier,
		onEditItem
	}: Props = $props();

	const marginSqueeze = $derived(
		points
			.filter((p) => p.quadrant === 'margin_squeeze')
			.sort((a, b) => a.gpPct - b.gpPct)
	);

	const watchlist = $derived(
		points
			.filter((p) => p.quadrant === 'watchlist')
			.sort((a, b) => a.gpPct - b.gpPct)
	);

	const topStars = $derived(
		points
			.filter((p) => p.quadrant === 'stars')
			.sort((a, b) => b.gpAmount - a.gpAmount)
			.slice(0, 3)
	);

	const topCashCows = $derived(
		points
			.filter((p) => p.quadrant === 'cash_cows')
			.sort((a, b) => b.gpPct - a.gpPct)
			.slice(0, 3)
	);

	const weakestCategory = $derived.by(() => {
		const map = new Map<string, { sum: number; count: number; below: number }>();
		for (const p of points) {
			const cur = map.get(p.category) ?? { sum: 0, count: 0, below: 0 };
			cur.sum += p.gpPct;
			cur.count += 1;
			if (p.gpPct < targetGpPct) cur.below += 1;
			map.set(p.category, cur);
		}
		const ranked = [...map.entries()]
			.map(([category, v]) => ({
				category,
				avgGp: v.sum / v.count,
				count: v.count,
				below: v.below
			}))
			.sort((a, b) => a.avgGp - b.avgGp);
		return ranked[0] ?? null;
	});

	const topRiskSupplier = $derived.by(() => {
		const map = new Map<string, { total: number; below: number; avgGpSum: number }>();
		for (const p of points) {
			const sup = p.primarySupplier.trim();
			if (!sup) continue;
			const cur = map.get(sup) ?? { total: 0, below: 0, avgGpSum: 0 };
			cur.total += 1;
			cur.avgGpSum += p.gpPct;
			if (p.gpPct < targetGpPct) cur.below += 1;
			map.set(sup, cur);
		}
		const ranked = [...map.entries()]
			.filter(([, v]) => v.below > 0)
			.map(([supplier, v]) => ({
				supplier,
				total: v.total,
				below: v.below,
				avgGp: v.avgGpSum / v.total
			}))
			.sort((a, b) => b.below - a.below || a.avgGp - b.avgGp);
		return ranked[0] ?? null;
	});

	const simActive = $derived(priceDeltaPct !== 0 || costInflationPct !== 0);
	const currentBelowTarget = $derived(marginSqueeze.length + watchlist.length);
	const rescuedCount = $derived(baseBelowTargetCount - currentBelowTarget);
	const cashMarginDelta = $derived(simAvgCashMargin - baseAvgCashMargin);
</script>

<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<div
				class="flex size-8 items-center justify-center rounded-xl bg-surface-tint text-sage-accent"
			>
				<Sparkles class="size-4" />
			</div>
			<div>
				<h2 class="text-sm font-bold text-ink-primary">Actionable Menu Take-aways</h2>
				<p class="text-xs text-ink-muted">
					Live recommendations generated from your Menu Engineering Matrix &amp; {targetGpPct}% GP
					target
				</p>
			</div>
		</div>

		{#if simActive}
			<div
				class="rounded-xl border border-border-strong bg-surface-tint px-3 py-1.5 text-xs font-semibold text-pine-dark"
			>
				What-if impact:
				<span class="tabular-nums">
					{cashMarginDelta >= 0 ? '+' : ''}{formatGBP(cashMarginDelta)}/item cash profit
				</span>
				{#if rescuedCount > 0}
					· <span class="text-status-pass">{rescuedCount} items rescued above {targetGpPct}%</span>
				{:else if rescuedCount < 0}
					· <span class="text-status-danger">{Math.abs(rescuedCount)} more items slip below {targetGpPct}%</span>
				{/if}
			</div>
		{/if}
	</div>

	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
		<!-- 1. Priority Repricing (Margin Squeeze) -->
		<div class="flex flex-col justify-between rounded-xl border border-status-danger/30 bg-status-danger-soft/45 p-4">
			<div class="space-y-2.5">
				<div class="flex items-center justify-between gap-2">
					<span class="inline-flex items-center gap-1.5 text-xs font-bold text-status-danger">
						<AlertTriangle class="size-3.5" />
						Reprice Margin Squeeze
					</span>
					<span class="rounded-full bg-status-danger/15 px-2 py-0.5 text-[11px] font-bold text-status-danger tabular-nums">
						{marginSqueeze.length}
					</span>
				</div>
				{#if marginSqueeze.length === 0}
					<p class="text-xs text-ink-muted">
						No high-ticket items are below {targetGpPct}% GP. Great margin discipline on mains &amp;
						signature dishes.
					</p>
				{:else}
					<p class="text-[11px] text-ink-muted">
						High-price items leaking margin. Reprice or trim portion cost first:
					</p>
					<ul class="space-y-1.5">
						{#each marginSqueeze.slice(0, 3) as item (item.id)}
							{@const uplift = Math.max(0, item.suggestedPriceIncVat - item.simPrice)}
							<li class="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px]">
								<button
									type="button"
									onclick={() => onEditItem(item.id)}
									class="truncate text-left font-semibold text-ink-primary hover:text-sage-accent hover:underline"
									title="Click to edit item"
								>
									{item.item}
								</button>
								<span class="shrink-0 font-semibold text-status-danger tabular-nums">
									{formatPct(item.gpPct)} → +{formatGBP(uplift)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			{#if marginSqueeze.length > 0}
				<button
					type="button"
					onclick={() => onFilterQuadrant('margin_squeeze')}
					class="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-status-danger hover:underline"
				>
					Filter all {marginSqueeze.length} Margin Squeeze items
					<ArrowRight class="size-3" />
				</button>
			{/if}
		</div>

		<!-- 2. Everyday Watchlist (Small Nudges) -->
		<div class="flex flex-col justify-between rounded-xl border border-status-warn/30 bg-status-warn-soft/50 p-4">
			<div class="space-y-2.5">
				<div class="flex items-center justify-between gap-2">
					<span class="inline-flex items-center gap-1.5 text-xs font-bold text-status-warn">
						<TrendingUp class="size-3.5" />
						Nudge Everyday Watchlist
					</span>
					<span class="rounded-full bg-status-warn/15 px-2 py-0.5 text-[11px] font-bold text-status-warn tabular-nums">
						{watchlist.length}
					</span>
				</div>
				{#if watchlist.length === 0}
					<p class="text-xs text-ink-muted">
						All everyday / counter items are hitting the {targetGpPct}% target.
					</p>
				{:else}
					<p class="text-[11px] text-ink-muted">
						Lower-priced items below target — small £0.20–£0.50 nudges or bundle swaps recover GP%:
					</p>
					<ul class="space-y-1.5">
						{#each watchlist.slice(0, 3) as item (item.id)}
							<li class="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px]">
								<button
									type="button"
									onclick={() => onEditItem(item.id)}
									class="truncate text-left font-semibold text-ink-primary hover:text-sage-accent hover:underline"
									title="Click to edit item"
								>
									{item.item}
								</button>
								<span class="shrink-0 font-semibold text-status-warn tabular-nums">
									{formatGBP(item.simPrice)} → {formatGBP(item.suggestedPriceIncVat)}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			{#if watchlist.length > 0}
				<button
					type="button"
					onclick={() => onFilterQuadrant('watchlist')}
					class="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-status-warn hover:underline"
				>
					Filter all {watchlist.length} Watchlist items
					<ArrowRight class="size-3" />
				</button>
			{/if}
		</div>

		<!-- 3. Promote Stars & Bundle Cash Cows -->
		<div class="flex flex-col justify-between rounded-xl border border-status-pass/30 bg-status-pass-soft/55 p-4">
			<div class="space-y-2.5">
				<div class="flex items-center justify-between gap-2">
					<span class="inline-flex items-center gap-1.5 text-xs font-bold text-status-pass">
						<Star class="size-3.5" />
						Promote Stars &amp; Cows
					</span>
					<span class="rounded-full bg-status-pass/15 px-2 py-0.5 text-[11px] font-bold text-status-pass tabular-nums">
						{topStars.length > 0 ? points.filter((p) => p.quadrant === 'stars').length : 0} ★
					</span>
				</div>
				{#if topStars.length === 0 && topCashCows.length === 0}
					<p class="text-xs text-ink-muted">No items currently above {targetGpPct}% GP.</p>
				{:else}
					<p class="text-[11px] text-ink-muted">
						Feature these top cash-profit Stars on chalkboards &amp; pair with high-GP Cash Cows:
					</p>
					<ul class="space-y-1.5">
						{#each topStars.slice(0, 2) as star (star.id)}
							<li class="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px]">
								<span class="truncate font-semibold text-ink-primary">★ {star.item}</span>
								<span class="shrink-0 font-semibold text-status-pass tabular-nums">
									+{formatGBP(star.gpAmount)} ({formatPct(star.gpPct)})
								</span>
							</li>
						{/each}
						{#if topCashCows[0]}
							<li class="flex items-center justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px]">
								<span class="truncate font-semibold text-ink-primary">● {topCashCows[0].item}</span>
								<span class="shrink-0 font-semibold text-sage-accent tabular-nums">
									{formatPct(topCashCows[0].gpPct)} GP
								</span>
							</li>
						{/if}
					</ul>
				{/if}
			</div>
			<button
				type="button"
				onclick={() => onFilterQuadrant('stars')}
				class="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-status-pass hover:underline"
			>
				View all Stars
				<ArrowRight class="size-3" />
			</button>
		</div>

		<!-- 4. Category & Supplier Leverage -->
		<div class="flex flex-col justify-between rounded-xl border border-border-strong bg-surface-subtle p-4">
			<div class="space-y-2.5">
				<div class="flex items-center justify-between gap-2">
					<span class="inline-flex items-center gap-1.5 text-xs font-bold text-pine-dark">
						<Truck class="size-3.5 text-sage-accent" />
						Category &amp; Supplier Focus
					</span>
				</div>
				<div class="space-y-2 text-[11px] text-ink-muted">
					{#if weakestCategory}
						<div class="rounded-lg bg-white px-2.5 py-2">
							<div class="font-semibold text-ink-primary">
								Lowest-margin section: {weakestCategory.category}
							</div>
							<div class="mt-0.5 tabular-nums">
								Avg <strong>{formatPct(weakestCategory.avgGp)}</strong> GP ({weakestCategory.below} of
								{weakestCategory.count} below target).
							</div>
							<button
								type="button"
								onclick={() => onFilterCategory(weakestCategory.category)}
								class="mt-1 inline-flex items-center gap-1 font-bold text-sage-accent hover:underline"
							>
								Inspect section <ArrowRight class="size-3" />
							</button>
						</div>
					{/if}
					{#if topRiskSupplier}
						<div class="rounded-lg bg-white px-2.5 py-2">
							<div class="font-semibold text-ink-primary">
								Renegotiate: {topRiskSupplier.supplier}
							</div>
							<div class="mt-0.5 tabular-nums">
								Linked to <strong>{topRiskSupplier.below}</strong> below-target items (avg
								{formatPct(topRiskSupplier.avgGp)} GP).
							</div>
							<button
								type="button"
								onclick={() => onFilterSupplier(topRiskSupplier.supplier)}
								class="mt-1 inline-flex items-center gap-1 font-bold text-sage-accent hover:underline"
							>
								Filter supplier items <ArrowRight class="size-3" />
							</button>
						</div>
					{:else}
						<p>No supplier is currently linked to below-target items.</p>
					{/if}
				</div>
			</div>
		</div>
	</div>
</section>
