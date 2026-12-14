<script lang="ts">
	import { Landmark } from '@lucide/svelte';
	import { page } from '$app/state';
	import { cn } from '#lib/utils';
	import { FINANCE_TABS } from './finance-meta';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const allowedSet = $derived(new Set(data.allowedFinanceTabs));
	const visibleTabs = $derived(FINANCE_TABS.filter((t) => allowedSet.has(t.key)));

	const activeTab = $derived(
		visibleTabs.find(
			(t) => page.url.pathname === t.href || page.url.pathname.startsWith(`${t.href}/`)
		) ?? visibleTabs[0]
	);
</script>

<div class="space-y-5">
	<!-- Deep Espresso-Pine Finance Suite Header + 12-Tab Strip -->
	<section
		class="no-print rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light text-white shadow-md"
	>
		<div class="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex items-center gap-3">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sage-bright/40 bg-pine-dark/70 text-mint-light"
				>
					<Landmark class="size-5" />
				</div>
				<div class="min-w-0">
					<span class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
						Finance
					</span>
					<h1 class="mt-0.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
						{activeTab ? activeTab.label : 'Finance'}
					</h1>
				</div>
			</div>
		</div>

		<!-- Finance Navigation -->
		<nav
			aria-label="Finance dashboard sections"
			class="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-b-3xl border-t border-white/10 bg-pine-dark/55 px-3 py-2"
		>
			{#each visibleTabs as tab, i (tab.key)}
				{@const isActive =
					page.url.pathname === tab.href || page.url.pathname.startsWith(`${tab.href}/`)}
				{#if i > 0}
					<span aria-hidden="true" class="shrink-0 text-[10px] text-white/20 select-none">|</span>
				{/if}
				<a
					href={tab.href}
					aria-current={isActive ? 'page' : undefined}
					title={tab.label}
					class={cn(
						'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors',
						isActive
							? 'bg-sage-accent text-white shadow-xs ring-1 ring-mint-mid/50'
							: 'text-mint-soft hover:bg-white/10 hover:text-white'
					)}
				>
					{tab.shortLabel}
				</a>
			{/each}
		</nav>
	</section>

	<!-- Active Finance Tab Content -->
	<div class="min-w-0">
		{@render children()}
	</div>
</div>
