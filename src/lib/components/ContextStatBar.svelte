<script lang="ts">
	import { cn } from '#lib/utils';

	export interface ContextStatItem {
		label: string;
		value: string;
		subtext?: string;
		href?: string;
	}

	interface Props {
		items: readonly ContextStatItem[];
		class?: string;
	}

	let { items, class: className = '' }: Props = $props();

	const gridColsClass = $derived.by(() => {
		if (items.length <= 1) return 'grid-cols-1';
		if (items.length === 2) return 'sm:grid-cols-2';
		if (items.length === 3) return 'sm:grid-cols-3';
		if (items.length === 4) return 'sm:grid-cols-2 xl:grid-cols-4';
		return 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5';
	});
</script>

{#if items.length > 0}
	<div
		class={cn(
			'overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs',
			className
		)}
	>
		<div class={cn('grid divide-y divide-border-sage/70 sm:divide-x sm:divide-y-0', gridColsClass)}>
			{#each items as item (item.label)}
				{#if item.href}
					<a
						href={item.href}
						class="block px-4 py-3.5 transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none focus-visible:ring-inset"
					>
						<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
							{item.label}
						</p>
						<p class="mt-1 text-lg font-bold tracking-tight text-ink-primary tabular-nums">
							{item.value}
						</p>
						{#if item.subtext}
							<p class="mt-0.5 text-[11px] text-ink-light">{item.subtext}</p>
						{/if}
					</a>
				{:else}
					<div class="px-4 py-3.5">
						<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
							{item.label}
						</p>
						<p class="mt-1 text-lg font-bold tracking-tight text-ink-primary tabular-nums">
							{item.value}
						</p>
						{#if item.subtext}
							<p class="mt-0.5 text-[11px] text-ink-light">{item.subtext}</p>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
	</div>
{/if}
