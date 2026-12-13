<script lang="ts">
	import { CheckCircle2, ChevronDown } from '@lucide/svelte';
	import type { AndonSignal } from '#lib/domain/andon';
	import AndonSignalCard from './AndonSignalCard.svelte';
	import StatusPill from './StatusPill.svelte';

	interface Props {
		signals: readonly AndonSignal[];
		canResolve?: boolean;
		title?: string;
	}

	let { signals, canResolve = false, title = 'Active Alerts' }: Props = $props();

	const active = $derived(
		[...signals]
			.filter((s) => s.effectiveSeverity !== 'ok')
			.sort((a, b) => {
				if (a.effectiveSeverity === b.effectiveSeverity) return 0;
				return a.effectiveSeverity === 'critical' ? -1 : 1;
			})
	);

	const acknowledged = $derived(
		signals.filter((s) => s.effectiveSeverity === 'ok' && s.resolution !== null)
	);
	const ok = $derived(signals.filter((s) => s.effectiveSeverity === 'ok' && s.resolution === null));
</script>

{#if signals.length > 0}
	{#if active.length > 0}
		<section class="space-y-3" aria-label={title}>
			{#each active as signal (signal.id)}
				<AndonSignalCard {signal} {canResolve} compact />
			{/each}

			{#if acknowledged.length > 0 || ok.length > 0}
				<details
					class="rounded-xl border border-border-sage bg-surface-subtle/80 px-4 py-2 text-xs text-ink-muted"
				>
					<summary class="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold">
						<span class="inline-flex items-center gap-2">
							<CheckCircle2 class="size-3.5 text-sage-accent" />
							<span>
								{ok.length} in control{acknowledged.length > 0
									? ` · ${acknowledged.length} acknowledged`
									: ''}
							</span>
						</span>
						<ChevronDown class="size-3.5" />
					</summary>
					<div class="mt-3 space-y-2.5">
						{#each acknowledged as sig (sig.id)}
							<AndonSignalCard signal={sig} {canResolve} compact />
						{/each}
						{#each ok as sig (sig.id)}
							<AndonSignalCard signal={sig} {canResolve} compact />
						{/each}
					</div>
				</details>
			{/if}
		</section>
	{:else}
		<details
			class="rounded-2xl border border-border-sage bg-surface-tint/60 px-4 py-2.5 text-xs text-pine-dark"
		>
			<summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
				<span class="inline-flex items-center gap-2 font-semibold">
					<CheckCircle2 class="size-4 text-status-pass" />
					<span>
						{title}: All {signals.length} control{signals.length === 1 ? '' : 's'} in range
					</span>
					{#if acknowledged.length > 0}
						<StatusPill tone="info" label={`${acknowledged.length} acknowledged`} />
					{/if}
				</span>
				<span class="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-primary">
					<span>View thresholds</span>
					<ChevronDown class="size-3.5 text-sage-accent" />
				</span>
			</summary>
			<div class="mt-3 space-y-2.5">
				{#each acknowledged as sig (sig.id)}
					<AndonSignalCard signal={sig} {canResolve} compact />
				{/each}
				{#each ok as sig (sig.id)}
					<AndonSignalCard signal={sig} {canResolve} compact />
				{/each}
			</div>
		</details>
	{/if}
{/if}
