<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { invalidateAll } from '$app/navigation';
	import { AlertTriangle, Bell, CheckCircle2, MapPin, X } from '@lucide/svelte';
	import { formatUKDate } from '#lib/format';
	import type { TaskIssueRow } from '#lib/server/stores/checks.store';

	interface Props {
		open: boolean;
		issues: readonly TaskIssueRow[];
		branchNamesById: ReadonlyMap<string, string>;
		onClose: () => void;
	}

	let { open = $bindable(), issues, branchNamesById, onClose }: Props = $props();

	let busyId = $state<string | null>(null);
	let noteById = $state<Record<string, string>>({});
	let errorMsg = $state('');

	async function updateIssue(issueId: string, status: 'acknowledged' | 'resolved'): Promise<void> {
		busyId = issueId;
		errorMsg = '';
		try {
			const res = await fetch('/api/issues', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					issueId,
					status,
					resolutionNote: noteById[issueId] ?? ''
				})
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				errorMsg = err?.message ?? 'Could not update issue';
				return;
			}
			await invalidateAll();
		} catch {
			errorMsg = 'Network error updating issue';
		} finally {
			busyId = null;
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-50 flex justify-end bg-pine-dark/60 backdrop-blur-xs"
		role="dialog"
		aria-modal="true"
		aria-label="Reported Issues"
		transition:fade={{ duration: 160 }}
	>
		<button
			type="button"
			class="flex-1 cursor-default"
			aria-label="Close issues drawer"
			onclick={onClose}
		></button>

		<div
			class="flex h-full w-full max-w-md flex-col bg-canvas shadow-2xl"
			transition:fly={{ x: 320, duration: 220, easing: cubicOut }}
		>
			<div class="flex items-center justify-between border-b border-pine-light bg-pine-dark px-5 py-4 text-white">
				<div class="flex items-center gap-2.5">
					<Bell class="size-5 text-mint-soft" />
					<div>
						<h2 class="text-base font-bold text-white">Reported Issues</h2>
						<p class="text-[11px] text-mint-soft">
							{issues.length} open across your branches
						</p>
					</div>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close"
					class="flex size-8 items-center justify-center rounded-lg text-mint-soft hover:text-white"
				>
					<X class="size-4" />
				</button>
			</div>

			{#if errorMsg}
				<div class="mx-4 mt-3 rounded-xl border border-status-danger/50 bg-status-danger-soft px-3 py-2 text-xs font-medium text-ink-primary">
					{errorMsg}
				</div>
			{/if}

			<div class="flex-1 space-y-3 overflow-y-auto p-4">
				{#if issues.length === 0}
					<div class="rounded-2xl border border-border-sage bg-white p-8 text-center">
						<div class="mx-auto flex size-11 items-center justify-center rounded-2xl border border-status-pass/35 bg-status-pass-soft text-pine-dark">
							<CheckCircle2 class="size-5" />
						</div>
						<p class="mt-3 text-sm font-bold text-ink-primary">No open issues</p>
						<p class="mt-1 text-xs text-ink-muted">
							Any problem reported by staff stays here until you resolve it.
						</p>
					</div>
				{:else}
					{#each issues as issue (issue.id)}
						{@const isUrgent = issue.severity === 'fail'}
						{@const isAck = issue.status === 'acknowledged'}
						{@const branchLabel = branchNamesById.get(issue.branchId) ?? issue.branchId}

						<article class="space-y-3 rounded-2xl border bg-white p-4 shadow-xs {isUrgent ? 'border-status-danger/40' : 'border-border-sage'}">
							<div class="flex items-start justify-between gap-2">
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold text-ink-primary uppercase {isUrgent
											? 'border-status-danger/55 bg-status-danger-soft'
											: 'border-status-warn/55 bg-status-warn-soft'}">
											<AlertTriangle class="size-3 {isUrgent ? 'text-status-danger' : 'text-status-warn'}" />
											{isUrgent ? 'Urgent' : 'Issue'}
										</span>
										<span class="inline-flex items-center gap-1 rounded-md border border-border-sage bg-surface-tint px-2 py-0.5 text-[10px] font-semibold text-ink-primary">
											<MapPin class="size-2.5 text-sage-accent" />
											{branchLabel}
										</span>
										{#if isAck}
											<span class="rounded-md bg-status-info-soft px-2 py-0.5 text-[10px] font-semibold text-status-info">
												In progress
											</span>
										{/if}
									</div>
									<h3 class="mt-1.5 text-sm font-bold text-ink-primary">{issue.title}</h3>
									<p class="text-[11px] text-ink-muted">
										Reported by {issue.reportedByName} · {formatUKDate(issue.reportedAt.toISOString().slice(0, 10))}
									</p>
								</div>
							</div>

							{#if issue.summary}
								<p class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2 text-xs text-ink-primary">
									{issue.summary}
								</p>
							{/if}

							<input
								type="text"
								bind:value={noteById[issue.id]}
								placeholder="Resolution note (optional)..."
								class="h-9 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs text-ink-primary"
							/>

							<div class="flex items-center justify-end gap-2">
								{#if !isAck}
									<button
										type="button"
										disabled={busyId === issue.id}
										onclick={() => updateIssue(issue.id, 'acknowledged')}
										class="h-9 rounded-xl border border-border-mid bg-white px-3 text-xs font-semibold text-ink-primary transition hover:bg-surface-subtle disabled:opacity-50"
									>
										Acknowledge
									</button>
								{/if}
								<button
									type="button"
									disabled={busyId === issue.id}
									onclick={() => updateIssue(issue.id, 'resolved')}
									class="h-9 rounded-xl bg-sage-accent px-3.5 text-xs font-semibold text-white transition hover:bg-sage-hover disabled:opacity-50"
								>
									Mark Resolved
								</button>
							</div>
						</article>
					{/each}
				{/if}
			</div>
		</div>
	</div>
{/if}
