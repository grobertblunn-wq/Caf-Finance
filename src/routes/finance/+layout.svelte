<script lang="ts">
	import { Landmark, ShieldCheck } from '@lucide/svelte';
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
		class="no-print overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light text-white shadow-md"
	>
		<div class="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between">
			<div class="flex items-start gap-3">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sage-bright/40 bg-pine-dark/70 text-mint-light"
				>
					<Landmark class="size-5" />
				</div>
				<div class="min-w-0">
					<div class="flex flex-wrap items-center gap-2">
						<span class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
							{data.org.orgName} · Business &amp; Finance Suite
						</span>
						<span
							class="inline-flex items-center gap-1 rounded-full border border-sage-bright/40 bg-sage-accent/25 px-2.5 py-0.5 text-[11px] font-semibold text-mint-light"
						>
							<ShieldCheck class="size-3" />
							{visibleTabs.length} of 12 modules authorised
						</span>
					</div>
					<h1 class="mt-0.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
						{activeTab ? `${activeTab.num}. ${activeTab.label}` : 'Business & Finance Dashboard'}
					</h1>
					{#if activeTab}
						<p class="mt-0.5 text-xs text-mint-soft/85">{activeTab.subtitle}</p>
					{/if}
				</div>
			</div>

			<div class="flex shrink-0 items-center gap-2 text-xs text-mint-soft">
				<span class="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-medium">
					{data.org.currencyCode} · Double-Entry Ledger
				</span>
			</div>
		</div>

		<!-- Scrollable Grouped Finance Sub-Navigation Strip -->
		<nav
			aria-label="Finance dashboard sections"
			class="flex items-center gap-1.5 overflow-x-auto border-t border-white/10 bg-pine-dark/55 px-4 py-2.5"
		>
			{#each visibleTabs as tab, i (tab.key)}
				{@const isActive =
					page.url.pathname === tab.href || page.url.pathname.startsWith(`${tab.href}/`)}
				{@const prevGroup = i > 0 ? visibleTabs[i - 1].group : tab.group}
				{#if i > 0 && tab.group !== prevGroup}
					<span class="mx-1 h-4 w-px shrink-0 bg-white/15" aria-hidden="true"></span>
				{/if}
				<a
					href={tab.href}
					aria-current={isActive ? 'page' : undefined}
					title={tab.group === 'accounting' ? 'Accounting & Cash' : tab.group === 'planning' ? 'Planning & Scenarios' : 'Operational Analytics'}
					class={cn(
						'shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors',
						isActive
							? 'bg-sage-accent text-white shadow-xs ring-1 ring-mint-mid/50'
							: 'text-mint-soft/85 hover:bg-white/10 hover:text-white'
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
