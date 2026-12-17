<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Calendar, ChevronLeft, ChevronRight } from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import {
		formatMonthLong,
		formatMonthShort,
		formatQuarterLabel,
		formatTaxYearLabel,
		getLatestFullMonth,
		listAvailableQuarters,
		listAvailableTaxYears,
		type FinancePeriodMode,
		type FinancePeriodSelection,
		type ResolvedFinancePeriod
	} from '#lib/domain/finance-periods';

	interface Props {
		availableMonths: readonly string[];
		partialMonths?: readonly string[];
		resolved: ResolvedFinancePeriod;
		onSelect: (next: FinancePeriodSelection) => void;
		actions?: Snippet;
	}

	let {
		availableMonths,
		partialMonths = [],
		resolved,
		onSelect,
		actions
	}: Props = $props();

	const sortedDesc = $derived([...new Set(availableMonths)].sort((a, b) => b.localeCompare(a)));
	const sortedAsc = $derived([...new Set(availableMonths)].sort((a, b) => a.localeCompare(b)));
	const quarters = $derived(listAvailableQuarters(sortedAsc));
	const taxYears = $derived(listAvailableTaxYears(sortedAsc));
	const partialSet = $derived(new Set(partialMonths));

	const modes: readonly { id: FinancePeriodMode; label: string }[] = [
		{ id: 'month', label: 'Month' },
		{ id: 'quarter', label: 'Quarter' },
		{ id: 'taxYear', label: 'Tax Year' },
		{ id: 'ttm', label: '12M Full' },
		{ id: 'all', label: 'All' },
		{ id: 'range', label: 'Range' }
	];

	function switchMode(mode: FinancePeriodMode): void {
		if (mode === 'month') {
			const fallback =
				resolved.selection.month ??
				getLatestFullMonth(sortedAsc, partialMonths) ??
				sortedDesc[0];
			onSelect({ mode: 'month', month: fallback });
		} else if (mode === 'quarter') {
			onSelect({ mode: 'quarter', quarter: resolved.selection.quarter ?? quarters[0] });
		} else if (mode === 'taxYear') {
			onSelect({ mode: 'taxYear', taxYear: resolved.selection.taxYear ?? taxYears[0] });
		} else if (mode === 'range') {
			const from = resolved.selection.fromMonth ?? resolved.months[0] ?? sortedAsc[0];
			const to =
				resolved.selection.toMonth ??
				resolved.months[resolved.months.length - 1] ??
				sortedDesc[0];
			onSelect({ mode: 'range', fromMonth: from, toMonth: to });
		} else {
			onSelect({ mode });
		}
	}
</script>

<div
	class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
>
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex flex-wrap items-center gap-2.5">
			<span class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-ink-muted uppercase">
				<Calendar class="size-3.5 text-sage-accent" />
				Period
			</span>

			<div class="inline-flex flex-wrap rounded-xl border border-border-sage bg-surface-subtle p-1">
				{#each modes as m (m.id)}
					<button
						type="button"
						onclick={() => switchMode(m.id)}
						class={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
							resolved.selection.mode === m.id
								? 'bg-pine-dark text-white shadow-xs'
								: 'text-ink-muted hover:text-ink-primary'
						}`}
					>
						{m.label}
					</button>
				{/each}
			</div>

			{#if resolved.selection.mode === 'month'}
				<div class="inline-flex items-center gap-1">
					<button
						type="button"
						disabled={!resolved.prevMonth}
						onclick={() =>
							resolved.prevMonth && onSelect({ mode: 'month', month: resolved.prevMonth })}
						title={resolved.prevMonth ? `Previous: ${formatMonthLong(resolved.prevMonth)}` : 'No earlier month'}
						class="inline-flex size-8 items-center justify-center rounded-xl border border-border-mid bg-white text-ink-primary transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
					>
						<ChevronLeft class="size-4" />
					</button>

					<select
						aria-label="Select historic month"
						value={resolved.months[0] ?? ''}
						onchange={(e) =>
							onSelect({ mode: 'month', month: (e.currentTarget as HTMLSelectElement).value })}
						class="rounded-xl border border-border-strong bg-surface-tint/60 px-3 py-1.5 text-xs font-bold text-pine-dark focus:border-sage-accent focus:outline-none"
					>
						{#each sortedDesc as m (m)}
							<option value={m}>
								{formatMonthLong(m)}{partialSet.has(m) ? ' (Partial)' : ''}
							</option>
						{/each}
					</select>

					<button
						type="button"
						disabled={!resolved.nextMonth}
						onclick={() =>
							resolved.nextMonth && onSelect({ mode: 'month', month: resolved.nextMonth })}
						title={resolved.nextMonth ? `Next: ${formatMonthLong(resolved.nextMonth)}` : 'No later month'}
						class="inline-flex size-8 items-center justify-center rounded-xl border border-border-mid bg-white text-ink-primary transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-40"
					>
						<ChevronRight class="size-4" />
					</button>
				</div>
			{:else if resolved.selection.mode === 'quarter'}
				<select
					aria-label="Select quarter"
					value={resolved.selection.quarter ?? quarters[0] ?? ''}
					onchange={(e) =>
						onSelect({
							mode: 'quarter',
							quarter: (e.currentTarget as HTMLSelectElement).value
						})}
					class="rounded-xl border border-border-strong bg-surface-tint/60 px-3 py-1.5 text-xs font-bold text-pine-dark focus:border-sage-accent focus:outline-none"
				>
					{#each quarters as q (q)}
						<option value={q}>{formatQuarterLabel(q)}</option>
					{/each}
				</select>
			{:else if resolved.selection.mode === 'taxYear'}
				<select
					aria-label="Select UK tax year"
					value={resolved.selection.taxYear ?? taxYears[0] ?? ''}
					onchange={(e) =>
						onSelect({
							mode: 'taxYear',
							taxYear: (e.currentTarget as HTMLSelectElement).value
						})}
					class="rounded-xl border border-border-strong bg-surface-tint/60 px-3 py-1.5 text-xs font-bold text-pine-dark focus:border-sage-accent focus:outline-none"
				>
					{#each taxYears as ty (ty)}
						<option value={ty}>{formatTaxYearLabel(ty)}</option>
					{/each}
				</select>
			{:else if resolved.selection.mode === 'range'}
				<div class="inline-flex flex-wrap items-center gap-1.5">
					<select
						aria-label="From month"
						value={resolved.months[0] ?? sortedAsc[0] ?? ''}
						onchange={(e) =>
							onSelect({
								mode: 'range',
								fromMonth: (e.currentTarget as HTMLSelectElement).value,
								toMonth: resolved.months[resolved.months.length - 1] ?? sortedDesc[0]
							})}
						class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each sortedAsc as m (m)}
							<option value={m}>{formatMonthShort(m)}</option>
						{/each}
					</select>
					<span class="text-xs font-medium text-ink-muted">to</span>
					<select
						aria-label="To month"
						value={resolved.months[resolved.months.length - 1] ?? sortedDesc[0] ?? ''}
						onchange={(e) =>
							onSelect({
								mode: 'range',
								fromMonth: resolved.months[0] ?? sortedAsc[0],
								toMonth: (e.currentTarget as HTMLSelectElement).value
							})}
						class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary focus:border-sage-accent focus:outline-none"
					>
						{#each sortedAsc as m (m)}
							<option value={m}>{formatMonthShort(m)}</option>
						{/each}
					</select>
				</div>
			{/if}
		</div>

		{#if actions}
			<div class="flex flex-wrap items-center gap-2">
				{@render actions()}
			</div>
		{/if}
	</div>

	<!-- Active Period Summary Strip -->
	<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border-sage/70 pt-2.5 text-xs">
		<div class="flex flex-wrap items-center gap-2">
			<span class="font-bold text-pine-dark">{resolved.label}</span>
			<span class="text-ink-muted">
				· {resolved.months.length} {resolved.months.length === 1 ? 'month' : 'months'}
			</span>
			{#if resolved.includesPartial}
				<StatusPill tone="caution" label="Includes partial month data" />
			{:else if resolved.selection.mode === 'ttm'}
				<StatusPill tone="pass" label="Complete months only" />
			{/if}
			{#if resolved.selection.mode === 'month' && resolved.comparisonMonth}
				<span class="text-ink-muted">
					· Comparing vs <strong class="text-ink-primary">{formatMonthShort(resolved.comparisonMonth)}</strong>
				</span>
			{/if}
		</div>

		{#if resolved.selection.mode !== 'month' && sortedDesc.length > 0}
			<div class="flex items-center gap-1.5">
				<span class="text-[11px] text-ink-muted">Jump to month:</span>
				<select
					aria-label="Quick jump to historic month"
					value=""
					onchange={(e) => {
						const val = (e.currentTarget as HTMLSelectElement).value;
						if (val) onSelect({ mode: 'month', month: val });
					}}
					class="rounded-lg border border-border-mid bg-surface-subtle px-2 py-1 text-[11px] font-semibold text-pine-dark hover:border-sage-accent focus:outline-none"
				>
					<option value="">Pick any month…</option>
					{#each sortedDesc as m (m)}
						<option value={m}>
							{formatMonthLong(m)}{partialSet.has(m) ? ' (Partial)' : ''}
						</option>
					{/each}
				</select>
			</div>
		{/if}
	</div>
</div>
