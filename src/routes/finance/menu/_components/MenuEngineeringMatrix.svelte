<script lang="ts">
	import { formatGBP, formatPct } from '#lib/format';

	export type MatrixQuadrant = 'stars' | 'cash_cows' | 'margin_squeeze' | 'watchlist';

	export interface MatrixPoint {
		id: string;
		item: string;
		variant: string;
		category: string;
		primarySupplier: string;
		simPrice: number;
		netPrice: number;
		simCost: number;
		gpAmount: number;
		gpPct: number;
		suggestedPriceIncVat: number;
		quadrant: MatrixQuadrant;
	}

	interface Props {
		points: readonly MatrixPoint[];
		targetGpPct: number;
		pricePivot: number;
		activeQuadrant?: MatrixQuadrant | 'all';
		onSelectQuadrant?: (q: MatrixQuadrant | 'all') => void;
		onSelectItem?: (id: string) => void;
	}

	let {
		points,
		targetGpPct,
		pricePivot,
		activeQuadrant = 'all',
		onSelectQuadrant,
		onSelectItem
	}: Props = $props();

	let hoveredId = $state<string | null>(null);

	const CATEGORY_COLORS = [
		'#2E6F56',
		'#225E8A',
		'#B86E08',
		'#4A9477',
		'#6E56CF',
		'#C0322B',
		'#17231E',
		'#0D9488',
		'#D97706',
		'#475569',
		'#BE185D',
		'#3F6212'
	] as const;

	const categoryColorMap = $derived.by(() => {
		const cats = [...new Set(points.map((p) => p.category))].sort();
		const map = new Map<string, string>();
		cats.forEach((c, idx) => {
			map.set(c, CATEGORY_COLORS[idx % CATEGORY_COLORS.length]);
		});
		return map;
	});

	// SVG geometry
	const width = 560;
	const height = 290;
	const pad = { top: 22, right: 20, bottom: 40, left: 46 };
	const plotW = width - pad.left - pad.right;
	const plotH = height - pad.top - pad.bottom;

	const xDomain = $derived.by(() => {
		if (points.length === 0) return { min: 0, max: 10 };
		const maxNet = Math.max(...points.map((p) => p.netPrice), pricePivot * 1.4, 4);
		return { min: 0, max: Math.ceil(maxNet * 1.08) };
	});

	const yDomain = $derived.by(() => {
		if (points.length === 0) return { min: 50, max: 95 };
		const minGp = Math.min(...points.map((p) => p.gpPct), targetGpPct - 15);
		const maxGp = Math.max(...points.map((p) => p.gpPct), targetGpPct + 12);
		return {
			min: Math.max(0, Math.floor((minGp - 5) / 5) * 5),
			max: Math.min(100, Math.ceil((maxGp + 5) / 5) * 5)
		};
	});

	function xScale(v: number): number {
		const span = Math.max(0.01, xDomain.max - xDomain.min);
		return pad.left + ((v - xDomain.min) / span) * plotW;
	}

	function yScale(v: number): number {
		const span = Math.max(1, yDomain.max - yDomain.min);
		return pad.top + plotH - ((v - yDomain.min) / span) * plotH;
	}

	const pivotX = $derived(xScale(Math.min(Math.max(pricePivot, xDomain.min), xDomain.max)));
	const pivotY = $derived(yScale(Math.min(Math.max(targetGpPct, yDomain.min), yDomain.max)));

	const xTicks = $derived.by(() => {
		const step = xDomain.max <= 8 ? 2 : xDomain.max <= 16 ? 2 : 5;
		const ticks: number[] = [];
		for (let v = 0; v <= xDomain.max; v += step) ticks.push(v);
		return ticks;
	});

	const yTicks = $derived.by(() => {
		const span = yDomain.max - yDomain.min;
		const step = span <= 30 ? 5 : 10;
		const ticks: number[] = [];
		for (let v = yDomain.min; v <= yDomain.max; v += step) ticks.push(v);
		return ticks;
	});

	const counts = $derived.by(() => {
		const c = { stars: 0, cash_cows: 0, margin_squeeze: 0, watchlist: 0 };
		for (const p of points) c[p.quadrant] += 1;
		return c;
	});

	const hoveredPoint = $derived(
		hoveredId ? (points.find((p) => p.id === hoveredId) ?? null) : null
	);

	function dotRadius(gpAmount: number): number {
		return Math.max(4, Math.min(8, 3.8 + gpAmount * 0.45));
	}

	function toggleQuadrant(q: MatrixQuadrant): void {
		if (!onSelectQuadrant) return;
		onSelectQuadrant(activeQuadrant === q ? 'all' : q);
	}
</script>

<div class="space-y-3">
	<!-- Interactive Quadrant Filter Chips -->
	<div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
		<button
			type="button"
			onclick={() => toggleQuadrant('stars')}
			class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-colors {activeQuadrant ===
			'stars'
				? 'border-status-pass bg-status-pass text-white'
				: 'border-status-pass/35 bg-status-pass-soft text-status-pass hover:bg-status-pass/15'}"
		>
			<span>★ Stars</span>
			<span class="tabular-nums opacity-85">({counts.stars})</span>
		</button>
		<button
			type="button"
			onclick={() => toggleQuadrant('cash_cows')}
			class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-colors {activeQuadrant ===
			'cash_cows'
				? 'border-sage-accent bg-sage-accent text-white'
				: 'border-border-strong bg-surface-tint text-sage-accent hover:bg-surface-banner'}"
		>
			<span>● Cash Cows</span>
			<span class="tabular-nums opacity-85">({counts.cash_cows})</span>
		</button>
		<button
			type="button"
			onclick={() => toggleQuadrant('margin_squeeze')}
			class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-colors {activeQuadrant ===
			'margin_squeeze'
				? 'border-status-danger bg-status-danger text-white'
				: 'border-status-danger/35 bg-status-danger-soft text-status-danger hover:bg-status-danger/15'}"
		>
			<span>▲ Margin Squeeze</span>
			<span class="tabular-nums opacity-85">({counts.margin_squeeze})</span>
		</button>
		<button
			type="button"
			onclick={() => toggleQuadrant('watchlist')}
			class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 transition-colors {activeQuadrant ===
			'watchlist'
				? 'border-status-warn bg-status-warn text-white'
				: 'border-status-warn/35 bg-status-warn-soft text-status-warn hover:bg-status-warn/15'}"
		>
			<span>◆ Low-Margin Watchlist</span>
			<span class="tabular-nums opacity-85">({counts.watchlist})</span>
		</button>
		{#if activeQuadrant !== 'all' && onSelectQuadrant}
			<button
				type="button"
				onclick={() => onSelectQuadrant('all')}
				class="rounded-full border border-border-sage px-2 py-0.5 text-ink-muted hover:bg-surface-subtle"
			>
				Show all
			</button>
		{/if}
	</div>

	{#if points.length === 0}
		<div
			class="flex h-64 items-center justify-center rounded-xl border border-dashed border-border-sage bg-surface-subtle text-xs text-ink-muted"
		>
			No menu items to plot.
		</div>
	{:else}
		<div class="relative">
			<svg
				viewBox="0 0 {width} {height}"
				class="h-auto w-full select-none"
				role="img"
				aria-label="Menu Engineering Matrix scatter plot comparing Net Selling Price against Gross Margin percentage"
			>
				<!-- Quadrant Tints -->
				<!-- Top-Left: Cash Cows -->
				<rect
					x={pad.left}
					y={pad.top}
					width={Math.max(0, pivotX - pad.left)}
					height={Math.max(0, pivotY - pad.top)}
					fill="#EAF2EE"
					fill-opacity={activeQuadrant === 'all' || activeQuadrant === 'cash_cows' ? 0.55 : 0.15}
				/>
				<!-- Top-Right: Stars -->
				<rect
					x={pivotX}
					y={pad.top}
					width={Math.max(0, pad.left + plotW - pivotX)}
					height={Math.max(0, pivotY - pad.top)}
					fill="#E6F5EE"
					fill-opacity={activeQuadrant === 'all' || activeQuadrant === 'stars' ? 0.7 : 0.15}
				/>
				<!-- Bottom-Left: Watchlist -->
				<rect
					x={pad.left}
					y={pivotY}
					width={Math.max(0, pivotX - pad.left)}
					height={Math.max(0, pad.top + plotH - pivotY)}
					fill="#FEF4E2"
					fill-opacity={activeQuadrant === 'all' || activeQuadrant === 'watchlist' ? 0.55 : 0.15}
				/>
				<!-- Bottom-Right: Margin Squeeze -->
				<rect
					x={pivotX}
					y={pivotY}
					width={Math.max(0, pad.left + plotW - pivotX)}
					height={Math.max(0, pad.top + plotH - pivotY)}
					fill="#FCEBEC"
					fill-opacity={activeQuadrant === 'all' || activeQuadrant === 'margin_squeeze'
						? 0.7
						: 0.15}
				/>

				<!-- Grid Lines -->
				{#each yTicks as tick (tick)}
					{@const y = yScale(tick)}
					<line
						x1={pad.left}
						y1={y}
						x2={pad.left + plotW}
						y2={y}
						stroke="#D5E2DC"
						stroke-width="1"
						stroke-dasharray="2 3"
					/>
					<text
						x={pad.left - 7}
						y={y + 3.5}
						text-anchor="end"
						class="fill-ink-light text-[9.5px] tabular-nums"
					>
						{tick}%
					</text>
				{/each}

				{#each xTicks as tick (tick)}
					{@const x = xScale(tick)}
					<line
						x1={x}
						y1={pad.top}
						x2={x}
						y2={pad.top + plotH}
						stroke="#D5E2DC"
						stroke-width="1"
						stroke-dasharray="2 3"
					/>
					<text
						x={x}
						y={pad.top + plotH + 14}
						text-anchor="middle"
						class="fill-ink-light text-[9.5px] tabular-nums"
					>
						£{tick}
					</text>
				{/each}

				<!-- Plot Border -->
				<rect
					x={pad.left}
					y={pad.top}
					width={plotW}
					height={plotH}
					fill="none"
					stroke="#BACDC4"
					stroke-width="1"
				/>

				<!-- Target GP% Horizontal Divider -->
				<line
					x1={pad.left}
					y1={pivotY}
					x2={pad.left + plotW}
					y2={pivotY}
					stroke="#C0322B"
					stroke-width="1.25"
					stroke-dasharray="4 3"
				/>

				<!-- Median/Avg Net Price Vertical Divider -->
				<line
					x1={pivotX}
					y1={pad.top}
					x2={pivotX}
					y2={pad.top + plotH}
					stroke="#4C6158"
					stroke-width="1.25"
					stroke-dasharray="4 3"
				/>

				<!-- Quadrant Labels -->
				<text
					x={pad.left + 8}
					y={pad.top + 13}
					class="fill-sage-accent text-[9.5px] font-bold tracking-wide"
				>
					CASH COWS (High GP, Everyday)
				</text>
				<text
					x={pad.left + plotW - 8}
					y={pad.top + 13}
					text-anchor="end"
					class="fill-status-pass text-[9.5px] font-bold tracking-wide"
				>
					★ STARS (High Price + High GP)
				</text>
				<text
					x={pad.left + 8}
					y={pad.top + plotH - 7}
					class="fill-status-warn text-[9.5px] font-bold tracking-wide"
				>
					WATCHLIST (Low GP, Everyday)
				</text>
				<text
					x={pad.left + plotW - 8}
					y={pad.top + plotH - 7}
					text-anchor="end"
					class="fill-status-danger text-[9.5px] font-bold tracking-wide"
				>
					▲ MARGIN SQUEEZE (Review Price/Portion)
				</text>

				<!-- Axis Titles -->
				<text
					x={pad.left + plotW / 2}
					y={height - 6}
					text-anchor="middle"
					class="fill-ink-muted text-[10px] font-semibold"
				>
					Net Selling Price (ex-VAT £) · Median {formatGBP(pricePivot)}
				</text>

				<!-- Data Points -->
				{#each points as pt (pt.id)}
					{@const cx = xScale(pt.netPrice)}
					{@const cy = yScale(pt.gpPct)}
					{@const r = dotRadius(pt.gpAmount)}
					{@const dimmed = activeQuadrant !== 'all' && pt.quadrant !== activeQuadrant}
					{@const isHovered = hoveredId === pt.id}
					{@const fill = categoryColorMap.get(pt.category) ?? '#2E6F56'}
					<g
						class="cursor-pointer"
						role="button"
						tabindex="0"
						aria-label={`${pt.item}: Net ${formatGBP(pt.netPrice)}, GP ${formatPct(pt.gpPct)}`}
						onmouseenter={() => (hoveredId = pt.id)}
						onmouseleave={() => {
							if (hoveredId === pt.id) hoveredId = null;
						}}
						onfocus={() => (hoveredId = pt.id)}
						onblur={() => {
							if (hoveredId === pt.id) hoveredId = null;
						}}
						onclick={() => onSelectItem?.(pt.id)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								onSelectItem?.(pt.id);
							}
						}}
					>
						<circle
							{cx}
							{cy}
							r={isHovered ? r + 2 : r}
							{fill}
							fill-opacity={dimmed ? 0.18 : isHovered ? 1 : 0.85}
							stroke={isHovered ? '#17231E' : '#FFFFFF'}
							stroke-width={isHovered ? 2 : 1.25}
						/>
					</g>
				{/each}
			</svg>

			<!-- Hover Detail Bar -->
			{#if hoveredPoint}
				<div
					class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-strong bg-surface-subtle px-3 py-2 text-xs"
				>
					<div class="min-w-0">
						<span class="font-bold text-ink-primary">{hoveredPoint.item}</span>
						{#if hoveredPoint.variant}
							<span class="text-ink-muted"> ({hoveredPoint.variant})</span>
						{/if}
						<span class="ml-1.5 text-[11px] text-ink-muted">· {hoveredPoint.category}</span>
					</div>
					<div class="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
						<span>Price: <strong>{formatGBP(hoveredPoint.simPrice)}</strong></span>
						<span>Net: <strong>{formatGBP(hoveredPoint.netPrice)}</strong></span>
						<span>Cost: <strong>{formatGBP(hoveredPoint.simCost)}</strong></span>
						<span class="text-status-pass">
							Profit: <strong>{formatGBP(hoveredPoint.gpAmount)}</strong>
						</span>
						<span
							class="font-bold {hoveredPoint.gpPct >= targetGpPct
								? 'text-status-pass'
								: 'text-status-danger'}"
						>
							GP: {formatPct(hoveredPoint.gpPct)}
						</span>
						{#if hoveredPoint.gpPct < targetGpPct}
							<span class="text-status-info">
								Suggest: <strong>{formatGBP(hoveredPoint.suggestedPriceIncVat)}</strong>
							</span>
						{/if}
					</div>
				</div>
			{:else}
				<p class="mt-2 text-[11px] text-ink-light">
					Hover any dot for recipe economics · Click a dot to edit its price/cost, or click a
					quadrant chip above to filter the table.
				</p>
			{/if}
		</div>
	{/if}
</div>
