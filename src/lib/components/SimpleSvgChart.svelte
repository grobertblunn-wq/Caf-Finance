<script lang="ts">
	import { formatGBP, formatNumber, formatPct } from '$lib/format';
	import { cn } from '$lib/utils';

	export type ChartType = 'bar' | 'grouped-bar' | 'line' | 'combo' | 'horizontal-bar';
	export type ChartValueFormat = 'gbp' | 'pct' | 'number';

	export interface ChartSeries {
		name: string;
		values: readonly number[];
		color?: string;
		kind?: 'bar' | 'line';
		yAxis?: 'left' | 'right';
	}

	interface Props {
		type?: ChartType;
		labels: readonly string[];
		series: readonly ChartSeries[];
		height?: number;
		valueFormat?: ChartValueFormat;
		secondaryFormat?: ChartValueFormat;
		formatValue?: (v: number) => string;
		formatSecondary?: (v: number) => string;
		showLegend?: boolean;
		emptyMessage?: string;
		class?: string;
	}

	const BRAND_COLORS = ['#2E6F56', '#17231E', '#4A9477', '#225E8A', '#B86E08', '#C0322B'] as const;

	let {
		type = 'bar',
		labels,
		series,
		height = 260,
		valueFormat = 'gbp',
		secondaryFormat = 'pct',
		formatValue,
		formatSecondary,
		showLegend = true,
		emptyMessage = 'No data available for this chart.',
		class: className = ''
	}: Props = $props();

	let hoveredIndex = $state<number | null>(null);

	function fmtPrimary(v: number): string {
		if (formatValue) return formatValue(v);
		if (valueFormat === 'gbp') return formatGBP(v, { compact: true });
		if (valueFormat === 'pct') return formatPct(v, 1);
		return formatNumber(v, 0);
	}

	function fmtPrimaryDetailed(v: number): string {
		if (formatValue) return formatValue(v);
		if (valueFormat === 'gbp') return formatGBP(v);
		if (valueFormat === 'pct') return formatPct(v, 1);
		return formatNumber(v, 1);
	}

	function fmtSecondary(v: number): string {
		if (formatSecondary) return formatSecondary(v);
		if (secondaryFormat === 'gbp') return formatGBP(v, { compact: true });
		if (secondaryFormat === 'pct') return formatPct(v, 1);
		return formatNumber(v, 0);
	}

	function seriesColor(s: ChartSeries, idx: number): string {
		return s.color ?? BRAND_COLORS[idx % BRAND_COLORS.length];
	}

	const hasData = $derived(labels.length > 0 && series.length > 0);
	const isHorizontal = $derived(type === 'horizontal-bar');

	const normalizedSeries = $derived(
		series.map((s, idx) => ({
			...s,
			color: seriesColor(s, idx),
			resolvedKind:
				s.kind ??
				(type === 'line' ? 'line' : type === 'combo' && idx === series.length - 1 ? 'line' : 'bar'),
			resolvedAxis: s.yAxis ?? 'left'
		}))
	);

	const hasRightAxis = $derived(normalizedSeries.some((s) => s.resolvedAxis === 'right'));

	const leftDomain = $derived.by(() => {
		const vals = normalizedSeries
			.filter((s) => s.resolvedAxis === 'left')
			.flatMap((s) => s.values)
			.filter((v) => Number.isFinite(v));
		if (vals.length === 0) return { min: 0, max: 10 };
		const minVal = Math.min(0, ...vals);
		const maxVal = Math.max(0, ...vals);
		if (minVal === maxVal) return { min: 0, max: maxVal === 0 ? 10 : maxVal * 1.15 };
		const pad = (maxVal - minVal) * 0.1;
		return {
			min: minVal < 0 ? minVal - pad : 0,
			max: maxVal + pad
		};
	});

	const rightDomain = $derived.by(() => {
		const vals = normalizedSeries
			.filter((s) => s.resolvedAxis === 'right')
			.flatMap((s) => s.values)
			.filter((v) => Number.isFinite(v));
		if (vals.length === 0) return { min: 0, max: 100 };
		const minVal = Math.min(0, ...vals);
		const maxVal = Math.max(0, ...vals);
		if (minVal === maxVal) return { min: 0, max: maxVal === 0 ? 100 : maxVal * 1.15 };
		const pad = (maxVal - minVal) * 0.12;
		return {
			min: minVal < 0 ? minVal - pad : 0,
			max: maxVal + pad
		};
	});

	// Vertical chart geometry
	const vbWidth = 760;
	const vbHeight = $derived(Math.max(180, height));
	const padTop = 18;
	const padBottom = 38;
	const padLeft = 64;
	const padRight = $derived(hasRightAxis ? 58 : 20);
	const plotWidth = $derived(vbWidth - padLeft - padRight);
	const plotHeight = $derived(vbHeight - padTop - padBottom);

	function scaleY(val: number, axis: 'left' | 'right'): number {
		const dom = axis === 'right' ? rightDomain : leftDomain;
		const span = dom.max - dom.min || 1;
		const ratio = (val - dom.min) / span;
		return padTop + plotHeight - ratio * plotHeight;
	}

	const zeroY = $derived(scaleY(0, 'left'));

	const yTicks = $derived.by(() => {
		const count = 4;
		const step = (leftDomain.max - leftDomain.min) / count;
		return Array.from({ length: count + 1 }, (_, i) => leftDomain.min + step * i);
	});

	const rightTicks = $derived.by(() => {
		if (!hasRightAxis) return [];
		const count = 4;
		const step = (rightDomain.max - rightDomain.min) / count;
		return Array.from({ length: count + 1 }, (_, i) => rightDomain.min + step * i);
	});

	const barSeries = $derived(normalizedSeries.filter((s) => s.resolvedKind === 'bar'));
	const lineSeries = $derived(normalizedSeries.filter((s) => s.resolvedKind === 'line'));

	const labelStride = $derived(Math.max(1, Math.ceil(labels.length / 10)));

	// Horizontal bar geometry
	const hMaxVal = $derived.by(() => {
		const vals = normalizedSeries.flatMap((s) => s.values).map((v) => Math.abs(v));
		return Math.max(1, ...vals);
	});
</script>

<div class={cn('w-full', className)}>
	{#if !hasData}
		<div
			class="flex h-44 items-center justify-center rounded-xl border border-dashed border-border-sage bg-surface-subtle text-sm text-ink-muted"
		>
			{emptyMessage}
		</div>
	{:else if isHorizontal}
		<div class="space-y-2.5">
			{#each labels as label, idx (`${label}-${idx}`)}
				{@const val = normalizedSeries[0]?.values[idx] ?? 0}
				{@const pct = Math.min(100, Math.max(2, (Math.abs(val) / hMaxVal) * 100))}
				<div class="space-y-1">
					<div class="flex items-center justify-between gap-2 text-xs">
						<span class="truncate font-medium text-ink-primary">{label}</span>
						<span class="shrink-0 font-semibold text-ink-primary tabular-nums">
							{fmtPrimaryDetailed(val)}
						</span>
					</div>
					<div class="h-2.5 w-full overflow-hidden rounded-full bg-surface-tint">
						<div
							class="h-full rounded-full transition-all duration-300"
							style={`width: ${pct}%; background-color: ${val < 0 ? '#C0322B' : (normalizedSeries[0]?.color ?? '#2E6F56')};`}
						></div>
					</div>
				</div>
			{/each}
		</div>
	{:else}
		{#if showLegend && normalizedSeries.length > 0}
			<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
				<div class="flex flex-wrap items-center gap-3">
					{#each normalizedSeries as s (s.name)}
						<div class="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
							<span
								class={cn(
									'inline-block shrink-0',
									s.resolvedKind === 'line' ? 'h-0.5 w-3.5 rounded-full' : 'size-2.5 rounded-xs'
								)}
								style={`background-color: ${s.color};`}
							></span>
							<span>{s.name}</span>
						</div>
					{/each}
				</div>

				{#if hoveredIndex !== null && labels[hoveredIndex] !== undefined}
					<div
						class="flex flex-wrap items-center gap-2 rounded-lg border border-border-sage bg-surface-subtle px-2.5 py-1 text-xs"
					>
						<span class="font-semibold text-ink-primary">{labels[hoveredIndex]}:</span>
						{#each normalizedSeries as s (s.name)}
							{@const v = s.values[hoveredIndex] ?? 0}
							<span class="font-medium tabular-nums" style={`color: ${s.color};`}>
								{s.name}
								{s.resolvedAxis === 'right' ? fmtSecondary(v) : fmtPrimaryDetailed(v)}
							</span>
						{/each}
					</div>
				{/if}
			</div>
		{/if}

		<div class="relative w-full overflow-x-auto">
			<svg
				viewBox={`0 0 ${vbWidth} ${vbHeight}`}
				class="h-auto w-full min-w-[420px] select-none"
				role="img"
				aria-label="Financial and operational chart"
				onmouseleave={() => {
					hoveredIndex = null;
				}}
			>
				<!-- Horizontal grid lines + left Y ticks -->
				{#each yTicks as tick (tick)}
					{@const y = scaleY(tick, 'left')}
					<line
						x1={padLeft}
						y1={y}
						x2={vbWidth - padRight}
						y2={y}
						stroke="#D5E2DC"
						stroke-dasharray={tick === 0 ? undefined : '3 3'}
						stroke-width={tick === 0 ? 1.2 : 0.8}
					/>
					<text
						x={padLeft - 8}
						y={y + 4}
						text-anchor="end"
						fill="#4C6158"
						font-size="10.5"
						font-family="system-ui, sans-serif"
					>
						{fmtPrimary(tick)}
					</text>
				{/each}

				<!-- Optional right Y ticks -->
				{#if hasRightAxis}
					{#each rightTicks as tick (tick)}
						{@const y = scaleY(tick, 'right')}
						<text
							x={vbWidth - padRight + 8}
							y={y + 4}
							text-anchor="start"
							fill="#3E6B58"
							font-size="10.5"
							font-family="system-ui, sans-serif"
						>
							{fmtSecondary(tick)}
						</text>
					{/each}
				{/if}

				<!-- Hover column highlight + bars -->
				{#each labels as label, idx (`${label}-${idx}`)}
					{@const slotW = plotWidth / labels.length}
					{@const slotX = padLeft + idx * slotW}
					{@const isHovered = hoveredIndex === idx}

					{#if isHovered}
						<rect
							x={slotX}
							y={padTop}
							width={slotW}
							height={plotHeight}
							fill="#EAF2EE"
							opacity="0.65"
						/>
					{/if}

					{#if barSeries.length > 0}
						{@const groupPad = Math.max(4, slotW * 0.16)}
						{@const usableW = Math.max(6, slotW - groupPad * 2)}
						{@const gap = barSeries.length > 1 ? 3 : 0}
						{@const barW = Math.max(4, (usableW - gap * (barSeries.length - 1)) / barSeries.length)}
						{#each barSeries as bs, bIdx (bs.name)}
							{@const val = bs.values[idx] ?? 0}
							{@const yVal = scaleY(val, bs.resolvedAxis)}
							{@const yBase = scaleY(0, bs.resolvedAxis)}
							{@const rectY = Math.min(yVal, yBase)}
							{@const rectH = Math.max(1.5, Math.abs(yBase - yVal))}
							{@const rectX = slotX + groupPad + bIdx * (barW + gap)}
							<rect
								x={rectX}
								y={rectY}
								width={barW}
								height={rectH}
								rx="3"
								fill={val < 0 && barSeries.length === 1 ? '#C0322B' : bs.color}
								opacity={isHovered ? 1 : 0.9}
							/>
						{/each}
					{/if}

					<!-- X axis label -->
					{#if idx % labelStride === 0 || idx === labels.length - 1}
						<text
							x={slotX + slotW / 2}
							y={vbHeight - 12}
							text-anchor="middle"
							fill="#4C6158"
							font-size="10.5"
							font-family="system-ui, sans-serif"
						>
							{label.length > 10 ? `${label.slice(0, 9)}…` : label}
						</text>
					{/if}

					<!-- Transparent hover hit target -->
					<rect
						x={slotX}
						y={padTop}
						width={slotW}
						height={plotHeight + padBottom}
						fill="transparent"
						role="presentation"
						onmouseenter={() => {
							hoveredIndex = idx;
						}}
					/>
				{/each}

				<!-- Line series on top -->
				{#each lineSeries as ls (ls.name)}
					{@const slotW = plotWidth / labels.length}
					{@const points = labels
						.map((_, idx) => {
							const x = padLeft + idx * slotW + slotW / 2;
							const y = scaleY(ls.values[idx] ?? 0, ls.resolvedAxis);
							return `${x.toFixed(1)},${y.toFixed(1)}`;
						})
						.join(' ')}
					<polyline
						{points}
						fill="none"
						stroke={ls.color}
						stroke-width="2.5"
						stroke-linejoin="round"
						stroke-linecap="round"
					/>
					{#each labels as _, idx (`pt-${ls.name}-${idx}`)}
						{@const cx = padLeft + idx * slotW + slotW / 2}
						{@const cy = scaleY(ls.values[idx] ?? 0, ls.resolvedAxis)}
						<circle
							{cx}
							{cy}
							r={hoveredIndex === idx ? 4.5 : 3}
							fill="#FFFFFF"
							stroke={ls.color}
							stroke-width="2"
						/>
					{/each}
				{/each}

				<!-- Zero baseline accent -->
				<line
					x1={padLeft}
					y1={zeroY}
					x2={vbWidth - padRight}
					y2={zeroY}
					stroke="#BACDC4"
					stroke-width="1"
				/>
			</svg>
		</div>
	{/if}
</div>
