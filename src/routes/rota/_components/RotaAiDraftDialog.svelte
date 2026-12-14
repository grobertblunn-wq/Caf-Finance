<script lang="ts">
	import {
		AlertCircle,
		AlertTriangle,
		CheckCircle2,
		Info,
		Loader2,
		Sparkles
	} from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import { sumDayNumbers } from '#lib/domain/calculations';
	import type { RotaDraftResponse } from '#lib/domain/rota-ai';
	import { DAY_KEYS, type DayNumberMap } from '#lib/domain/types';
	import { formatNumber, formatUKDate } from '#lib/format';
	import { classifyShiftTone, type EditableRotaRow } from './rota-helpers';

	interface Props {
		open: boolean;
		branchName: string;
		weekEnding: string;
		currentRows: readonly EditableRotaRow[];
		dailySalesForecast: DayNumberMap;
		onApply: (draft: RotaDraftResponse) => void;
	}

	let {
		open = $bindable(false),
		branchName,
		weekEnding,
		currentRows,
		dailySalesForecast,
		onApply
	}: Props = $props();

	let extraNotes = $state('');
	let preserveLockedCodes = $state(true);
	let loading = $state(false);
	let errorMessage = $state('');
	let draft = $state<RotaDraftResponse | null>(null);

	async function handleGenerate() {
		loading = true;
		errorMessage = '';
		try {
			const res = await fetch('/api/rota/draft', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					weekEnding,
					problemStatement: extraNotes,
					preserveLockedCodes,
					lockedEntries: currentRows.map((r) => ({
						staffUserId: r.staffUserId,
						staffName: r.staffName,
						roleLabel: r.roleLabel,
						contractHrs: r.contractHrs,
						shifts: r.shifts
					})),
					dailySalesForecast
				})
			});

			const payload = (await res.json()) as {
				ok?: boolean;
				draft?: RotaDraftResponse;
				error?: string;
			};

			if (!res.ok || !payload.ok || !payload.draft) {
				errorMessage = payload.error ?? 'Failed to generate AI rota draft.';
				return;
			}

			draft = payload.draft;
		} catch {
			errorMessage = 'Network error while contacting Gemini. Please try again.';
		} finally {
			loading = false;
		}
	}

	function handleApplyDraft() {
		if (!draft) return;
		onApply(draft);
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2 text-pine-dark">
				<Sparkles class="size-5 text-sage-accent" />
				<span>Auto-Draft Rota with Gemini</span>
			</Dialog.Title>
			<Dialog.Description>
				Generates a draft rota for <strong>{branchName}</strong> (W/E {formatUKDate(weekEnding)})
				automatically using your live data — you can review and tweak it before saving.
			</Dialog.Description>
		</Dialog.Header>

		<div class="space-y-4">
			<!-- Auto-fed Context Banner + Optional Notes -->
			<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-4">
				<div class="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-pine-dark">
					<span class="font-semibold text-sage-muted uppercase">Auto-loaded:</span>
					<span class="rounded-full border border-border-sage bg-white px-2.5 py-0.5">
						Team contracts &amp; keyholders
					</span>
					<span class="rounded-full border border-border-sage bg-white px-2.5 py-0.5">
						Unavailable days
					</span>
					<span class="rounded-full border border-border-sage bg-white px-2.5 py-0.5">
						Branch shift patterns
					</span>
					<span class="rounded-full border border-border-sage bg-white px-2.5 py-0.5">
						Recent WDB sales &amp; labour history
					</span>
				</div>

				<div class="flex flex-col gap-3 sm:flex-row sm:items-end">
					<div class="flex-1 space-y-1">
						<Label for="ai-rota-notes" class="text-xs text-ink-muted">
							Any extra notes for this week? <span class="opacity-75">(optional)</span>
						</Label>
						<Input
							id="ai-rota-notes"
							bind:value={extraNotes}
							placeholder="e.g. Bank holiday Monday, local event Saturday…"
							class="h-9 bg-white text-xs"
						/>
					</div>

					<Button
						type="button"
						disabled={loading}
						onclick={handleGenerate}
						class="h-9 bg-sage-accent text-white hover:bg-sage-hover"
					>
						{#if loading}
							<Loader2 class="size-4 animate-spin" />
							<span>Drafting…</span>
						{:else}
							<Sparkles class="size-4" />
							<span>{draft ? 'Regenerate Draft' : 'Generate Draft'}</span>
						{/if}
					</Button>
				</div>

				<label class="flex items-center gap-2 text-xs text-ink-muted">
					<input
						type="checkbox"
						bind:checked={preserveLockedCodes}
						class="accent-sage-accent"
					/>
					<span>Keep any Holiday (H), Sick (S) or Off (X) already entered on this week</span>
				</label>
			</div>

			{#if errorMessage}
				<div
					class="flex items-center gap-2 rounded-xl border border-status-danger/50 bg-status-danger-soft px-3.5 py-2.5 text-xs font-medium text-ink-primary"
					role="alert"
				>
					<AlertCircle class="size-4 shrink-0 text-status-danger" />
					<span>{errorMessage}</span>
				</div>
			{/if}

			{#if draft}
				<!-- Summary & Rationale -->
				<div class="space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex items-center gap-2">
							<CheckCircle2 class="size-4 text-status-pass" />
							<span class="text-sm font-bold text-pine-dark">
								Draft Ready · {draft.entries.length} staff ·
								{formatNumber(draft.summary.totalForecastHrs, 1)}h total
							</span>
						</div>
						<span class="text-[11px] text-ink-muted">Model: {draft.model}</span>
					</div>

					{#if draft.warnings.length > 0}
						<div class="space-y-1.5 rounded-xl border border-status-warn/50 bg-status-warn-soft p-3">
							<p class="text-xs font-bold text-ink-primary">
								Constraint &amp; Coverage Alerts ({draft.warnings.length})
							</p>
							<ul class="space-y-1 text-xs text-ink-primary">
								{#each draft.warnings as w, idx (idx)}
									<li class="flex items-start gap-1.5">
										{#if w.severity === 'critical'}
											<AlertCircle class="mt-0.5 size-3.5 shrink-0 text-status-danger" />
										{:else if w.severity === 'warning'}
											<AlertTriangle class="mt-0.5 size-3.5 shrink-0 text-status-warn" />
										{:else}
											<Info class="mt-0.5 size-3.5 shrink-0 text-status-info" />
										{/if}
										<span>
											{#if w.staffName}<strong>{w.staffName}</strong>{/if}
											{#if w.day} ({w.day}){/if}{#if w.staffName || w.day}: {/if}
											{w.message}
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if draft.summary.rationale.length > 0}
						<div class="rounded-xl border border-border-sage bg-surface-tint p-3">
							<p class="mb-1 text-xs font-bold text-pine-dark">How Gemini built this rota</p>
							<ul class="list-disc space-y-0.5 pl-4 text-xs text-ink-primary">
								{#each draft.summary.rationale as point, idx (idx)}
									<li>{point}</li>
								{/each}
							</ul>
						</div>
					{/if}

					<!-- Draft Preview Table -->
					<div class="overflow-x-auto rounded-xl border border-border-sage bg-white">
						<table class="w-full border-collapse text-left text-xs">
							<thead>
								<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
									<th class="px-3 py-2">Staff</th>
									<th class="px-2 py-2 text-right">Min</th>
									{#each DAY_KEYS as day (day)}
										<th class="px-2 py-2 text-center">{day}</th>
									{/each}
									<th class="px-3 py-2 text-right">Total</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage">
								{#each draft.entries as row (row.staffName)}
									{@const rowTotal = sumDayNumbers(row.forecastHrs)}
									{@const belowContract = row.contractHrs > 0 && rowTotal < row.contractHrs}
									<tr class="hover:bg-surface-subtle/60">
										<td class="px-3 py-2">
											<div class="font-semibold text-ink-primary">{row.staffName}</div>
											<div class="text-[11px] text-ink-muted">{row.roleLabel}</div>
										</td>
										<td class="px-2 py-2 text-right text-ink-muted">
											{row.contractHrs > 0 ? `${row.contractHrs}h` : '—'}
										</td>
										{#each DAY_KEYS as day (day)}
											{@const shiftText = row.shifts[day]}
											{@const tone = classifyShiftTone(shiftText)}
											<td class="px-1.5 py-2 text-center">
												<span
													class="inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium {tone.badgeClass}"
												>
													{shiftText || '—'}
												</span>
											</td>
										{/each}
										<td
											class="px-3 py-2 text-right font-bold {belowContract
												? 'text-status-warn'
												: 'text-pine-dark'}"
										>
											{formatNumber(rowTotal, 1)}h
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}
		</div>

		<Dialog.Footer>
			<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
			{#if draft}
				<Button
					type="button"
					onclick={handleApplyDraft}
					class="bg-pine-dark text-white hover:bg-pine-mid"
				>
					Load into Editor (Unsaved)
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
