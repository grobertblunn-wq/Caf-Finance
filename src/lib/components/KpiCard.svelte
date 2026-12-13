<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { cn } from '#lib/utils';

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

	const cardToneClasses: Record<Exclude<KpiTone, 'dark'>, string> = {
		default: 'border-border-sage bg-white text-ink-primary',
		pass: 'border-status-pass/35 bg-white text-ink-primary',
		caution: 'border-status-warn/45 bg-white text-ink-primary',
		critical: 'border-status-danger/45 bg-white text-ink-primary',
		info: 'border-status-info/35 bg-white text-ink-primary'
	};

	const iconToneClasses: Record<Exclude<KpiTone, 'dark'>, string> = {
		default: 'border-border-sage bg-surface-tint text-ink-primary',
		pass: 'border-status-pass/40 bg-status-pass-soft text-pine-dark',
		caution: 'border-status-warn/45 bg-status-warn-soft text-ink-primary',
		critical: 'border-status-danger/45 bg-status-danger-soft text-ink-primary',
		info: 'border-status-info/40 bg-status-info-soft text-pine-dark'
	};

	const valueToneClasses: Record<Exclude<KpiTone, 'dark'>, string> = {
		default: 'text-ink-primary',
		pass: 'text-status-pass',
		caution: 'text-ink-primary',
		critical: 'text-status-danger',
		info: 'text-status-info'
	};

	const linkMotionClass =
		'block transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none';
</script>

{#if tone === 'dark'}
	<svelte:element
		this={href ? 'a' : 'div'}
		{href}
		class={cn(
			'rounded-2xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-5 text-white shadow-xs',
			href && linkMotionClass,
			className
		)}
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0 flex-1">
				<p class="text-xs font-semibold tracking-wider text-mint-soft uppercase">{label}</p>
				<p class="mt-2 text-2xl font-bold tracking-tight text-white tabular-nums">{value}</p>
			</div>
			{#if Icon}
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sage-bright/40 bg-pine-light text-mint-light"
				>
					<Icon class="size-5" />
				</div>
			{/if}
		</div>
		{#if subtext || badge}
			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				{#if subtext}
					<p class="text-xs text-mint-soft">{subtext}</p>
				{/if}
				{#if badge}
					{@render badge()}
				{/if}
			</div>
		{/if}
	</svelte:element>
{:else}
	<svelte:element
		this={href ? 'a' : 'div'}
		{href}
		class={cn(
			'rounded-2xl border p-5 shadow-xs',
			cardToneClasses[tone],
			href && linkMotionClass,
			className
		)}
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0 flex-1">
				<p class="text-xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
				<p class={cn('mt-2 text-2xl font-bold tracking-tight tabular-nums', valueToneClasses[tone])}>
					{value}
				</p>
			</div>
			{#if Icon}
				<div
					class={cn(
						'flex size-10 shrink-0 items-center justify-center rounded-xl border',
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
					<p class="text-xs text-ink-muted">{subtext}</p>
				{/if}
				{#if badge}
					{@render badge()}
				{/if}
			</div>
		{/if}
	</svelte:element>
{/if}
