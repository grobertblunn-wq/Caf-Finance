<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	export type StatusTone = 'pass' | 'caution' | 'critical' | 'info' | 'neutral';

	interface Props {
		tone?: StatusTone;
		label?: string;
		size?: 'sm' | 'md';
		dot?: boolean;
		class?: string;
		children?: Snippet;
	}

	let {
		tone = 'neutral',
		label = '',
		size = 'sm',
		dot = false,
		class: className = '',
		children
	}: Props = $props();

	const toneClasses: Record<StatusTone, string> = {
		pass: 'border-status-pass/25 bg-status-pass-soft text-status-pass',
		caution: 'border-status-warn/25 bg-status-warn-soft text-status-warn',
		critical: 'border-status-danger/25 bg-status-danger-soft text-status-danger',
		info: 'border-status-info/25 bg-status-info-soft text-status-info',
		neutral: 'border-border-sage bg-surface-tint text-ink-muted'
	};

	const dotClasses: Record<StatusTone, string> = {
		pass: 'bg-status-pass',
		caution: 'bg-status-warn',
		critical: 'bg-status-danger',
		info: 'bg-status-info',
		neutral: 'bg-ink-light'
	};

	const sizeClasses = {
		sm: 'px-2.5 py-0.5 text-xs',
		md: 'px-3 py-1 text-xs'
	};
</script>

<span
	class={cn(
		'inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap',
		toneClasses[tone],
		sizeClasses[size],
		className
	)}
>
	{#if dot}
		<span class={cn('size-1.5 shrink-0 rounded-full', dotClasses[tone])} aria-hidden="true"></span>
	{/if}
	{#if children}
		{@render children()}
	{:else}
		{label}
	{/if}
</span>
