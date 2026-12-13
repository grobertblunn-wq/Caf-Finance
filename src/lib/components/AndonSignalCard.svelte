<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		AlertTriangle,
		ArrowRight,
		CheckCircle2,
		Clock,
		RotateCcw,
		ShieldAlert
	} from '@lucide/svelte';
	import type { AndonResolutionStatus, AndonSignal } from '#lib/domain/andon';
	import { formatUKDate } from '#lib/format';
	import { cn } from '#lib/utils';
	import StatusPill from './StatusPill.svelte';

	interface Props {
		signal: AndonSignal;
		canResolve?: boolean;
		compact?: boolean;
	}

	let { signal, canResolve = false, compact = false }: Props = $props();

	let showAckForm = $state(false);
	let actionTaken = $state('');
	let ackStatus = $state<AndonResolutionStatus>('acknowledged');
	let snoozeDays = $state(7);
	let submitting = $state(false);
	let errorMsg = $state('');

	const isCurrentTarget = $derived.by(() => {
		const [rawPath, rawQuery] = signal.actionHref.split('?');
		const targetPath = (rawPath || '/').replace(/\/+$/, '') || '/';
		const currentPath = (page.url.pathname || '/').replace(/\/+$/, '') || '/';
		if (targetPath !== currentPath) return false;
		if (!rawQuery) return true;
		const params = new URLSearchParams(rawQuery);
		for (const [key, val] of params.entries()) {
			if (page.url.searchParams.get(key) !== val) return false;
		}
		return true;
	});

	const showActionLink = $derived(!isCurrentTarget);
	const showAckButton = $derived(
		canResolve && signal.canAcknowledge && signal.effectiveSeverity !== 'ok'
	);

	const isCritical = $derived(signal.effectiveSeverity === 'critical');
	const isCaution = $derived(signal.effectiveSeverity === 'caution');
	const isAcknowledged = $derived(signal.effectiveSeverity === 'ok' && signal.resolution !== null);
	const isEscalated = $derived(
		signal.resolution !== null &&
			signal.resolution.severityAtLog === 'caution' &&
			signal.severity === 'critical'
	);

	const pillMeta = $derived.by(() => {
		if (isCritical) return { tone: 'critical' as const, label: 'URGENT' };
		if (isCaution) return { tone: 'caution' as const, label: 'ACTION NEEDED' };
		if (isAcknowledged) {
			if (signal.resolution?.status === 'snoozed') {
				return { tone: 'info' as const, label: 'SNOOZED' };
			}
			if (signal.resolution?.status === 'resolved') {
				return { tone: 'pass' as const, label: 'ACTION LOGGED' };
			}
			return { tone: 'info' as const, label: 'ACKNOWLEDGED' };
		}
		return { tone: 'pass' as const, label: 'IN CONTROL' };
	});

	const borderClass = $derived(
		isCritical
			? 'border-status-danger/35 border-l-4 border-l-status-danger bg-white'
			: isCaution
				? 'border-status-warn/35 border-l-4 border-l-status-warn bg-white'
				: isAcknowledged
					? 'border-border-sage border-l-4 border-l-sage-accent bg-surface-subtle/60'
					: 'border-border-sage border-l-4 border-l-status-pass bg-white'
	);

	async function submitResolution(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		if (submitting) return;
		const cleaned = actionTaken.trim();
		if (cleaned.length < 3) {
			errorMsg = 'Describe the action taken or reason (at least 3 characters).';
			return;
		}
		if (signal.severity === 'ok') return;

		submitting = true;
		errorMsg = '';
		try {
			const res = await fetch('/api/andon/resolve', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					signalId: signal.id,
					branchId: signal.branchId,
					periodKey: signal.periodKey,
					status: ackStatus,
					severityAtLog: signal.severity,
					actionTaken: cleaned,
					snoozeDays: ackStatus === 'snoozed' ? snoozeDays : undefined
				})
			});
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as { message?: string };
				errorMsg = body.message ?? 'Could not save action log.';
				return;
			}
			showAckForm = false;
			actionTaken = '';
			await invalidateAll();
		} finally {
			submitting = false;
		}
	}

	async function reopenSignal(): Promise<void> {
		if (submitting || !signal.resolution) return;
		submitting = true;
		errorMsg = '';
		try {
			const res = await fetch('/api/andon/resolve', {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ id: signal.resolution.id })
			});
			if (res.ok) {
				await invalidateAll();
			}
		} finally {
			submitting = false;
		}
	}
</script>

<article class={cn('rounded-2xl border p-4 shadow-xs transition-all', borderClass, compact && 'p-3.5')}>
	<div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
		<div class="min-w-0 flex-1 space-y-2">
			<!-- Header row -->
			<div class="flex flex-wrap items-center gap-2">
				<span
					class={cn(
						'inline-flex size-6 shrink-0 items-center justify-center rounded-lg border',
						isCritical
							? 'border-status-danger/45 bg-status-danger-soft text-ink-primary'
							: isCaution
								? 'border-status-warn/50 bg-status-warn-soft text-ink-primary'
								: isAcknowledged
									? 'border-border-sage bg-surface-tint text-ink-primary'
									: 'border-status-pass/40 bg-status-pass-soft text-ink-primary'
					)}
				>
					{#if isCritical}
						<ShieldAlert class="size-3.5 text-status-danger" />
					{:else if isCaution}
						<AlertTriangle class="size-3.5 text-status-warn" />
					{:else if isAcknowledged}
						<Clock class="size-3.5 text-sage-accent" />
					{:else}
						<CheckCircle2 class="size-3.5 text-status-pass" />
					{/if}
				</span>

				<h3 class="text-sm font-bold text-ink-primary">{signal.title}</h3>
				<StatusPill tone={pillMeta.tone} dot label={pillMeta.label} />
				<span
					class="rounded-full border border-border-sage bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold tracking-wide text-ink-muted uppercase"
				>
					{signal.ownerRole}
				</span>
				{#if signal.scope === 'company'}
					<span class="text-[11px] font-medium text-ink-muted">Company-wide</span>
				{/if}
			</div>

			<!-- Readout + Target -->
			<div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
				<span
					class={cn(
						'text-lg font-bold tracking-tight tabular-nums',
						isCritical
							? 'text-status-danger'
							: isCaution
								? 'text-status-warn'
								: 'text-ink-primary'
					)}
				>
					{signal.metricValue}
				</span>
				<span class="text-xs text-ink-muted">Target: {signal.thresholdLabel}</span>
			</div>

			<!-- Trigger explanation -->
			<p class="text-xs leading-relaxed text-ink-primary">{signal.triggerSummary}</p>

			<!-- Action Plan (surfaced whenever signal is active or escalated) -->
			{#if signal.effectiveSeverity !== 'ok'}
				<div
					class={cn(
						'rounded-xl border px-3 py-2 text-xs',
						isCritical
							? 'border-status-danger/25 bg-status-danger-soft/60 text-ink-primary'
							: 'border-status-warn/25 bg-status-warn-soft/60 text-ink-primary'
					)}
				>
					<span class="font-bold text-pine-dark">Next Step: </span>
					<span>{signal.actionPlan}</span>
				</div>
			{/if}

			<!-- Existing resolution receipt -->
			{#if signal.resolution}
				<div
					class={cn(
						'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs',
						isEscalated
							? 'border-status-danger/45 bg-status-danger-soft/60 text-ink-primary'
							: 'border-border-sage bg-surface-tint/70 text-ink-muted'
					)}
				>
					<div>
						{#if isEscalated}
							<span class="font-bold">Escalated to Critical since log: </span>
						{:else}
							<span class="font-semibold text-pine-dark">
								{signal.resolution.loggedByName}:
							</span>
						{/if}
						<span>“{signal.resolution.actionTaken}”</span>
						{#if signal.resolution.status === 'snoozed' && signal.resolution.snoozeUntil}
							<span class="ml-1 text-[11px] text-ink-muted">
								(until {formatUKDate(signal.resolution.snoozeUntil)})
							</span>
						{/if}
					</div>
					{#if canResolve}
						<button
							type="button"
							disabled={submitting}
							onclick={reopenSignal}
							class="inline-flex items-center gap-1 rounded-lg border border-border-sage bg-white px-2 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink-primary"
						>
							<RotateCcw class="size-3" />
							<span>Reopen</span>
						</button>
					{/if}
				</div>
			{/if}
		</div>

		<!-- Action Buttons -->
		{#if showActionLink || showAckButton}
			<div class="flex shrink-0 flex-wrap items-center gap-2 lg:flex-col lg:items-end">
				{#if showActionLink}
					<a
						href={signal.actionHref}
						class={cn(
							'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors',
							isCritical
								? 'bg-status-danger text-white hover:bg-status-danger/90'
								: isCaution
									? 'bg-pine-dark text-white hover:bg-pine-mid'
									: 'border border-border-sage bg-surface-subtle text-ink-primary hover:bg-surface-tint'
						)}
					>
						<span>{signal.actionLabel}</span>
						<ArrowRight class="size-3.5" />
					</a>
				{/if}

				{#if showAckButton}
					<button
						type="button"
						onclick={() => {
							showAckForm = !showAckForm;
							errorMsg = '';
						}}
						class="inline-flex items-center gap-1 rounded-xl border border-border-strong bg-white px-3 py-1.5 text-xs font-semibold text-pine-dark transition-colors hover:bg-surface-tint"
					>
						<span>{showAckForm ? 'Cancel' : 'Log Action / Snooze'}</span>
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<!-- Inline Closed-Loop Resolution Form -->
	{#if showAckForm && canResolve && signal.canAcknowledge}
		<form
			onsubmit={submitResolution}
			class="mt-3 space-y-2.5 rounded-xl border border-border-strong bg-surface-subtle p-3"
		>
			<div class="grid gap-2.5 sm:grid-cols-12">
				<div class="sm:col-span-7">
					<label class="mb-1 block text-[11px] font-semibold text-ink-muted" for={`ack-${signal.id}`}>
						Action Taken / Reason
					</label>
					<input
						id={`ack-${signal.id}`}
						type="text"
						required
						minlength="3"
						maxlength="400"
						bind:value={actionTaken}
						placeholder="e.g. Requested 2 supplier quotes, reviewing Friday..."
						class="w-full rounded-lg border border-border-mid bg-white px-3 py-1.5 text-xs text-ink-primary"
					/>
				</div>
				<div class="sm:col-span-3">
					<label
						class="mb-1 block text-[11px] font-semibold text-ink-muted"
						for={`ack-status-${signal.id}`}
					>
						Status
					</label>
					<select
						id={`ack-status-${signal.id}`}
						bind:value={ackStatus}
						class="w-full rounded-lg border border-border-mid bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary"
					>
						<option value="acknowledged">Acknowledged</option>
						<option value="resolved">Action Completed</option>
						<option value="snoozed">Snooze (Days)</option>
					</select>
				</div>
				{#if ackStatus === 'snoozed'}
					<div class="sm:col-span-2">
						<label
							class="mb-1 block text-[11px] font-semibold text-ink-muted"
							for={`ack-days-${signal.id}`}
						>
							Days
						</label>
						<input
							id={`ack-days-${signal.id}`}
							type="number"
							min="1"
							max="30"
							bind:value={snoozeDays}
							class="w-full rounded-lg border border-border-mid bg-white px-2.5 py-1.5 text-xs tabular-nums"
						/>
					</div>
				{:else}
					<div class="flex items-end sm:col-span-2">
						<button
							type="submit"
							disabled={submitting}
							class="w-full rounded-lg bg-sage-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-sage-hover disabled:opacity-60"
						>
							{submitting ? 'Saving...' : 'Save Log'}
						</button>
					</div>
				{/if}
			</div>
			{#if ackStatus === 'snoozed'}
				<div class="flex justify-end">
					<button
						type="submit"
						disabled={submitting}
						class="rounded-lg bg-sage-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-sage-hover disabled:opacity-60"
					>
						{submitting ? 'Saving...' : `Snooze ${snoozeDays}d`}
					</button>
				</div>
			{/if}
			{#if errorMsg}
				<p class="rounded-lg border border-status-danger/45 bg-status-danger-soft px-2.5 py-1.5 text-xs font-semibold text-ink-primary">
					{errorMsg}
				</p>
			{/if}
		</form>
	{/if}
</article>
