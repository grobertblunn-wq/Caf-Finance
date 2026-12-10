<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	export type KpiTone = 'default' | 'pass' | 'caution' | 'critical' | 'info' | 'dark';

	interface Props {
		label: string;
		value: string;
		subtext?: string;
		tone?: KpiTone;
		href?: string;
		icon?: Component<{ class?: string }>;
		badge?: Snippet;
		class?: string;
	}

	let {
		label,
		value,
		subtext = '',
		tone = 'default',
		href,
		icon: Icon,
		badge,
		class: className = ''
	}: Props = $props();

	const cardToneClasses: Record<KpiTone, string> = {
		default: 'border-border-sage bg-white text-ink-primary',
		pass: 'border-status-pass/30 bg-white text-ink-primary',
		caution: 'border-status-warn/35 bg-white text-ink-primary',
		critical: 'border-status-danger/35 bg-white text-ink-primary',
		info: 'border-status-info/30 bg-white text-ink-primary',
		dark: 'border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light text-white'
	};

	const iconToneClasses: Record<KpiTone, string> = {
		default: 'bg-surface-tint text-sage-accent',
		pass: 'bg-status-pass-soft text-status-pass',
		caution: 'bg-status-warn-soft text-status-warn',
		critical: 'bg-status-danger-soft text-status-danger',
		info: 'bg-status-info-soft text-status-info',
		dark: 'bg-white/10 text-mint-light'
	};

	const valueToneClasses: Record<KpiTone, string> = {
		default: 'text-ink-primary',
		pass: 'text-status-pass',
		caution: 'text-status-warn',
		critical: 'text-status-danger',
		info: 'text-status-info',
		dark: 'text-white'
	};
</script>

{#snippet inner()}
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0 flex-1">
			<p
				class={cn(
					'text-xs font-semibold tracking-wider uppercase',
					tone === 'dark' ? 'text-mint-soft' : 'text-ink-muted'
				)}
			>
				{label}
			</p>
			<p class={cn('mt-2 text-2xl font-bold tracking-tight tabular-nums', valueToneClasses[tone])}>
				{value}
			</p>
		</div>
		{#if Icon}
			<div
				class={cn(
					'flex size-10 shrink-0 items-center justify-center rounded-xl',
					iconToneClasses[tone]
				)}
			>
				<Icon class="size-5" />
			</div>
		{/if}
	</div>

	{#if subtext || badge}
		<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
			{#if subtext}
				<p class={cn('text-xs', tone === 'dark' ? 'text-mint-soft/90' : 'text-ink-muted')}>
					{subtext}
				</p>
			{/if}
			{#if badge}
				{@render badge()}
			{/if}
		</div>
	{/if}
{/snippet}

{#if href}
	<a
		{href}
		class={cn(
			'block rounded-2xl border p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none',
			cardToneClasses[tone],
			className
		)}
	>
		{@render inner()}
	</a>
{:else}
	<div class={cn('rounded-2xl border p-5 shadow-xs', cardToneClasses[tone], className)}>
		{@render inner()}
	</div>
{/if}
