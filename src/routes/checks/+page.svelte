<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		CheckCircle2,
		ChevronDown,
		ClipboardCheck,
		ClipboardList,
		Plus,
		ShieldCheck,
		Thermometer,
		Trash2
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import * as Tabs from '#lib/components/ui/tabs';
	import { Textarea } from '#lib/components/ui/textarea';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type CheckTemplate = PageProps['data']['templates'][number];
	type CheckCompletion = PageProps['data']['recentCompletions'][number];

	let activeTab = $state<'today' | 'history' | 'templates'>('today');

	// Inline expandable check card state
	let expandedId = $state<string | null>(null);
	let logIssueMode = $state(false);
	let logShiftSlot = $state<'ANY' | 'AM' | 'PM'>('ANY');
	let logStatus = $state<'pass' | 'caution' | 'fail'>('pass');
	let logNumericValue = $state('');
	let logChecklistState = $state<Record<string, boolean>>({});
	let logNotes = $state('');
	let logCorrectiveAction = $state('');

	// Create template modal state
	let createOpen = $state(false);
	let newCheckType = $state<'pass_fail' | 'numeric' | 'checklist'>('pass_fail');

	$effect(() => {
		if (form?.success) {
			expandedId = null;
			logIssueMode = false;
			createOpen = false;
		}
	});

	const branchName = $derived(data.branch?.name ?? data.branchId);
	const checksSignals = $derived(
		data.andon.signals.filter(
			(s) => s.id === 'shift_checks' || s.id === 'cold_storage_temps'
		)
	);
	const activeTemplates = $derived(data.templates.filter((t) => t.active));
	const templateById = $derived(new Map(data.templates.map((t) => [t.id, t])));
	const expandedTemplate = $derived(activeTemplates.find((t) => t.id === expandedId) ?? null);

	const completionsByTemplate = $derived.by(() => {
		const map = new SvelteMap<string, CheckCompletion[]>();
		for (const c of data.completionsForDate) {
			const list = map.get(c.templateId) ?? [];
			list.push(c);
			map.set(c.templateId, list);
		}
		return map;
	});

	const checklistCheckedCount = $derived.by(() => {
		if (!expandedTemplate || expandedTemplate.checkType !== 'checklist') return 0;
		const items = expandedTemplate.checklistItems ?? [];
		return items.filter((item) => logChecklistState[item] === true).length;
	});

	const checklistAllChecked = $derived.by(() => {
		if (!expandedTemplate || expandedTemplate.checkType !== 'checklist') return true;
		const items = expandedTemplate.checklistItems ?? [];
		return items.length === 0 || checklistCheckedCount === items.length;
	});

	const checklistPreviewStatus = $derived.by(() => {
		if (!expandedTemplate || expandedTemplate.checkType !== 'checklist') return logStatus;
		return checklistAllChecked ? 'pass' : logStatus === 'fail' ? 'fail' : 'caution';
	});

	const numericOutOfRange = $derived.by(() => {
		if (!expandedTemplate || expandedTemplate.checkType !== 'numeric') return false;
		const val = Number(logNumericValue);
		if (logNumericValue.trim() === '' || !Number.isFinite(val)) return false;
		const min = expandedTemplate.targetMin !== null ? Number(expandedTemplate.targetMin) : null;
		const max = expandedTemplate.targetMax !== null ? Number(expandedTemplate.targetMax) : null;
		return (min !== null && val < min) || (max !== null && val > max);
	});

	const needsCorrectiveAction = $derived.by(() => {
		if (!expandedTemplate || !expandedTemplate.requiresCorrectiveAction) return false;
		if (expandedTemplate.checkType === 'numeric') return numericOutOfRange;
		if (expandedTemplate.checkType === 'checklist') return logIssueMode && !checklistAllChecked;
		return logStatus !== 'pass';
	});

	function toggleCard(template: CheckTemplate): void {
		if (expandedId === template.id) {
			expandedId = null;
			logIssueMode = false;
			return;
		}
		expandedId = template.id;
		logIssueMode = false;
		logShiftSlot = template.frequency === 'per_shift' ? 'AM' : 'ANY';
		logStatus = 'pass';
		logNumericValue = '';
		const checks: Record<string, boolean> = {};
		for (const item of template.checklistItems ?? []) {
			checks[item] = false;
		}
		logChecklistState = checks;
		logNotes = '';
		logCorrectiveAction = '';
	}

	function setAllChecklistItems(template: CheckTemplate, checked: boolean): void {
		const checks: Record<string, boolean> = {};
		for (const item of template.checklistItems ?? []) {
			checks[item] = checked;
		}
		logChecklistState = checks;
		if (checked) {
			logIssueMode = false;
			logStatus = 'pass';
		}
	}

	function freqLabel(freq: string): string {
		if (freq === 'per_shift') return 'Per Shift';
		if (freq === 'daily') return 'Daily';
		if (freq === 'weekly') return 'Weekly';
		if (freq === 'monthly') return 'Monthly';
		return freq;
	}

	function typeLabel(t: string): string {
		if (t === 'numeric') return 'Numeric Threshold';
		if (t === 'checklist') return 'Checklist';
		return 'Pass / Fail';
	}

	function statusTone(status: string): 'pass' | 'caution' | 'critical' {
		if (status === 'pass') return 'pass';
		if (status === 'caution') return 'caution';
		return 'critical';
	}
</script>

<svelte:head>
	<title>Checks &amp; Tasks ({branchName}) — {data.org.orgName}</title>
</svelte:head>

<div class="space-y-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
			<div>
				<p class="text-xs font-semibold tracking-wider text-mint-soft uppercase">
					Traceable Recurring Operations · {branchName}
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-white">Checks &amp; Tasks</h1>
				<p class="mt-1 text-sm text-mint-soft/90">
					Track recurring operational, hygiene, and safety checks with timestamped completion,
					mandatory corrective actions, and manager verification.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2.5">
				<input
					type="date"
					aria-label="Check date"
					value={data.checkDate}
					onchange={(e) => {
						const d = (e.currentTarget as HTMLInputElement).value;
						if (d) goto(`/checks?date=${encodeURIComponent(d)}`);
					}}
					class="h-9 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white"
				/>

				{#if data.permissions.canFridge}
					<a
						href="/fridge"
						class="inline-flex h-9 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
					>
						<Thermometer class="size-3.5" />
						<span>Cold Storage Matrix</span>
					</a>
				{/if}

				{#if data.permissions.canManageTemplates}
					<Button
						type="button"
						onclick={() => (createOpen = true)}
						class="h-9 bg-sage-accent text-xs text-white hover:bg-sage-hover"
					>
						<Plus class="size-3.5" />
						<span>Add Check Template</span>
					</Button>
				{/if}
			</div>
		</div>
	</section>

	{#if form?.error}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-danger/30 bg-status-danger-soft p-4 text-sm text-status-danger"
			role="alert"
		>
			<AlertCircle class="mt-0.5 size-4 shrink-0" />
			<span>{form.error}</span>
		</div>
	{/if}

	{#if form?.success}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-pass/30 bg-status-pass-soft p-4 text-sm text-status-pass"
			role="status"
		>
			<CheckCircle2 class="mt-0.5 size-4 shrink-0" />
			<span>{form.success}</span>
		</div>
	{/if}

	<!-- Shift & Cold-Storage Controls -->
	<AndonPageStrip signals={checksSignals} canResolve={false} title="Shift & Cold-Storage Controls" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Active Check Templates',
				value: String(data.summary.totalActiveTemplates),
				subtext: `Scheduled for ${branchName}`
			},
			{
				label: `Completed (${formatUKDate(data.checkDate)})`,
				value: `${data.summary.completedTodayCount} / ${data.summary.totalActiveTemplates}`,
				subtext: 'Logged with user & timestamp'
			},
			{
				label: 'Pending Verification',
				value: String(data.summary.pendingVerificationCount),
				subtext: 'Recent logs awaiting manager sign-off'
			},
			data.fridgeSummary
				? {
						label: 'Cold Storage Today',
						value: `${data.fridgeSummary.amLogged + data.fridgeSummary.pmLogged} / ${data.fridgeSummary.totalUnits * 2}`,
						subtext: 'AM & PM temperature logs',
						href: '/fridge'
					}
				: {
						label: 'Attention Logged',
						value: String(data.summary.attentionCount),
						subtext: 'Caution or fail results today'
					}
		]}
	/>

	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List>
			<Tabs.Trigger value="today">
				<ClipboardCheck class="size-3.5" />
				<span>Checks Due ({activeTemplates.length})</span>
			</Tabs.Trigger>
			<Tabs.Trigger value="history">
				<ShieldCheck class="size-3.5" />
				<span>Audit History &amp; Sign-Off ({data.recentCompletions.length})</span>
			</Tabs.Trigger>
			{#if data.permissions.canManageTemplates}
				<Tabs.Trigger value="templates">
					<ClipboardList class="size-3.5" />
					<span>Manage Templates ({data.templates.length})</span>
				</Tabs.Trigger>
			{/if}
		</Tabs.List>

		<!-- TAB 1: TODAY'S CHECKS -->
		<Tabs.Content value="today">
			{#if activeTemplates.length === 0}
				<div class="rounded-2xl border border-border-sage bg-white p-8 text-center text-sm text-ink-muted">
					No active recurring check templates found for {branchName}.
				</div>
			{:else}
				<div class="grid items-start gap-4 md:grid-cols-2">
					{#each activeTemplates as tpl (tpl.id)}
						{@const logsToday = completionsByTemplate.get(tpl.id) ?? []}
						{@const latest = logsToday[0] ?? null}
						{@const isExpanded = expandedId === tpl.id}
						<article
							class="overflow-hidden rounded-2xl border bg-white shadow-xs transition-colors {isExpanded
								? 'border-sage-accent ring-1 ring-sage-accent/20'
								: 'border-border-sage'}"
						>
							<button
								type="button"
								onclick={() => toggleCard(tpl)}
								aria-expanded={isExpanded}
								class="w-full p-5 text-left transition-colors hover:bg-surface-subtle/60"
							>
								<div class="flex items-start justify-between gap-3">
									<div>
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="rounded-md bg-surface-tint px-2 py-0.5 text-[11px] font-semibold text-sage-accent">
												{tpl.category}
											</span>
											<span class="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
												{freqLabel(tpl.frequency)} · {typeLabel(tpl.checkType)}
											</span>
										</div>
										<h2 class="mt-2 text-base font-bold text-ink-primary">{tpl.title}</h2>
									</div>

									<div class="flex shrink-0 items-center gap-2">
										{#if latest}
											<StatusPill
												tone={statusTone(latest.status)}
												label={latest.status.toUpperCase()}
											/>
										{:else}
											<StatusPill tone="neutral" label="Pending" />
										{/if}
										<ChevronDown
											class="size-4 text-ink-muted transition-transform duration-200 {isExpanded
												? 'rotate-180 text-sage-accent'
												: ''}"
										/>
									</div>
								</div>

								{#if tpl.checkType === 'numeric'}
									<p class="mt-2 text-xs text-ink-muted">
										Target range:
										<span class="font-semibold text-ink-primary">
											{tpl.targetMin ?? '—'} to {tpl.targetMax ?? '—'} {tpl.unitLabel}
										</span>
									</p>
								{:else if tpl.checkType === 'checklist' && tpl.checklistItems.length > 0}
									<p class="mt-2 text-xs text-ink-muted">
										{tpl.checklistItems.length} verification item{tpl.checklistItems.length === 1 ? '' : 's'}
										{#if isExpanded && data.permissions.canLog}
											· <span class="font-semibold text-sage-accent">{checklistCheckedCount} checked</span>
										{/if}
									</p>
								{:else}
									<p class="mt-2 text-xs text-ink-muted">Inspection outcome check</p>
								{/if}

								{#if latest}
									<div class="mt-3 rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
										<p class="font-medium text-ink-primary">
											Logged by <span class="font-semibold">{latest.completedByName}</span>
											{#if latest.shiftSlot !== 'ANY'}
												({latest.shiftSlot})
											{/if}
											{#if latest.numericValue !== null}
												— <span class="font-bold">{latest.numericValue}{tpl.unitLabel}</span>
											{/if}
										</p>
										{#if latest.verifiedByName}
											<p class="mt-0.5 text-status-pass">
												Verified by {latest.verifiedByName}
											</p>
										{:else}
											<p class="mt-0.5 text-ink-light">Awaiting manager verification</p>
										{/if}
									</div>
								{/if}

								<p class="mt-3 text-xs font-semibold text-sage-accent">
									{#if isExpanded}
										Hide details
									{:else if data.permissions.canLog}
										{latest ? 'Expand to view & log another run' : 'Expand to view items & complete'}
									{:else}
										Expand to view check details
									{/if}
								</p>
							</button>

							{#if isExpanded}
								<div class="border-t border-border-sage bg-surface-subtle/40 p-5">
									{#if !data.permissions.canLog}
										{#if tpl.checkType === 'checklist' && tpl.checklistItems.length > 0}
											<div class="space-y-2 rounded-xl border border-border-sage bg-white p-3.5">
												<p class="text-xs font-semibold text-pine-dark">Verification Items</p>
												<ul class="space-y-1.5 text-xs text-ink-primary">
													{#each tpl.checklistItems as item (item)}
														<li class="flex items-start gap-2">
															<span class="mt-1 size-1.5 shrink-0 rounded-full bg-sage-accent"></span>
															<span>{item}</span>
														</li>
													{/each}
												</ul>
											</div>
										{:else if tpl.checkType === 'numeric'}
											<p class="text-xs text-ink-muted">
												Target range: <strong class="text-ink-primary">{tpl.targetMin ?? '—'} to {tpl.targetMax ?? '—'} {tpl.unitLabel}</strong>
											</p>
										{:else}
											<p class="text-xs text-ink-muted">
												Logged as Pass, Caution, or Fail{tpl.requiresCorrectiveAction ? ' with mandatory corrective action on issues' : ''}.
											</p>
										{/if}
									{:else}
										<form method="POST" action="?/logCheck" use:enhance class="space-y-4">
											<input type="hidden" name="templateId" value={tpl.id} />
											<input type="hidden" name="checkDate" value={data.checkDate} />
											<input
												type="hidden"
												name="checklistResultsJson"
												value={JSON.stringify(logChecklistState)}
											/>

											{#if tpl.frequency === 'per_shift'}
												<div class="space-y-1.5">
													<Label for="log-shift-{tpl.id}">Shift</Label>
													<select
														id="log-shift-{tpl.id}"
														name="shiftSlot"
														bind:value={logShiftSlot}
														class="h-9 w-full rounded-lg border border-border-mid bg-white px-3 text-sm"
													>
														<option value="AM">AM Shift</option>
														<option value="PM">PM Shift</option>
													</select>
												</div>
											{:else}
												<input type="hidden" name="shiftSlot" value="ANY" />
											{/if}

											{#if tpl.checkType === 'numeric'}
												<div class="space-y-1.5">
													<Label for="log-numeric-{tpl.id}">
														Reading ({tpl.unitLabel || 'value'}) — Target {tpl.targetMin ?? '—'} to
														{tpl.targetMax ?? '—'}
													</Label>
													<Input
														id="log-numeric-{tpl.id}"
														name="numericValue"
														type="number"
														step="0.1"
														required
														bind:value={logNumericValue}
														class="bg-white"
													/>
													{#if logNumericValue.trim() !== ''}
														<p class="text-xs font-medium {numericOutOfRange ? 'text-status-danger' : 'text-status-pass'}">
															{numericOutOfRange ? 'Outside target range' : 'Within target range'}
														</p>
													{/if}
													<input type="hidden" name="status" value={numericOutOfRange ? 'fail' : 'pass'} />
												</div>
											{:else if tpl.checkType === 'checklist'}
												<div class="space-y-2.5 rounded-xl border border-border-sage bg-white p-3.5">
													<div class="flex items-center justify-between gap-2">
														<p class="text-xs font-semibold text-pine-dark">
															Verification Items ({checklistCheckedCount} / {tpl.checklistItems.length})
														</p>
														{#if tpl.checklistItems.length > 0}
															<button
																type="button"
																onclick={() => setAllChecklistItems(tpl, !checklistAllChecked)}
																class="text-xs font-semibold text-sage-accent hover:text-sage-hover"
															>
																{checklistAllChecked ? 'Clear all' : 'Check all'}
															</button>
														{/if}
													</div>
													<div class="space-y-2">
														{#each tpl.checklistItems as item (item)}
															<label class="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 text-xs transition-colors hover:bg-surface-subtle {logChecklistState[item] ? 'text-ink-primary' : 'text-ink-muted'}">
																<input
																	type="checkbox"
																	bind:checked={logChecklistState[item]}
																	class="mt-0.5 size-4 accent-sage-accent"
																/>
																<span class={logChecklistState[item] ? 'font-medium text-ink-primary' : ''}>{item}</span>
															</label>
														{/each}
													</div>
												</div>

												{#if !checklistAllChecked}
													{#if !logIssueMode}
														<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-sage bg-white px-3.5 py-2.5 text-xs">
															<span class="text-ink-muted">Tick all items to pass, or report an issue if an item failed.</span>
															<button
																type="button"
																onclick={() => {
																	logIssueMode = true;
																	logStatus = 'caution';
																}}
																class="font-semibold text-status-warn hover:underline"
															>
																Report an issue
															</button>
														</div>
													{:else}
														<div class="space-y-3 rounded-xl border border-status-warn/30 bg-status-warn-soft/50 p-3.5">
															<div class="flex items-center justify-between gap-2">
																<Label for="log-checklist-status-{tpl.id}" class="text-xs font-semibold text-pine-dark">
																	Issue Outcome
																</Label>
																<button
																	type="button"
																	onclick={() => {
																		logIssueMode = false;
																		logStatus = 'pass';
																		logCorrectiveAction = '';
																	}}
																	class="text-xs font-medium text-ink-muted hover:text-ink-primary"
																>
																	Cancel issue report
																</button>
															</div>
															<select
																id="log-checklist-status-{tpl.id}"
																bind:value={logStatus}
																class="h-9 w-full rounded-lg border border-border-mid bg-white px-3 text-sm"
															>
																<option value="caution">Caution — Minor issue noted</option>
																<option value="fail">Fail — Action required</option>
															</select>
														</div>
													{/if}
												{/if}
												<input type="hidden" name="status" value={checklistPreviewStatus} />
											{:else}
												<div class="space-y-1.5">
													<Label for="log-status-{tpl.id}">Check Outcome</Label>
													<select
														id="log-status-{tpl.id}"
														name="status"
														bind:value={logStatus}
														class="h-9 w-full rounded-lg border border-border-mid bg-white px-3 text-sm"
													>
														<option value="pass">Pass — Compliant</option>
														<option value="caution">Caution — Minor issue noted</option>
														<option value="fail">Fail — Action required</option>
													</select>
												</div>
											{/if}

											<div class="space-y-1.5">
												<Label for="log-notes-{tpl.id}">Notes (optional)</Label>
												<Input
													id="log-notes-{tpl.id}"
													name="notes"
													bind:value={logNotes}
													placeholder="Observations..."
													class="bg-white"
												/>
											</div>

											{#if needsCorrectiveAction}
												<div class="space-y-1.5 rounded-xl border border-status-danger/30 bg-status-danger-soft p-3">
													<Label for="log-ca-{tpl.id}" class="text-xs font-semibold text-status-danger">
														Mandatory Corrective Action
													</Label>
													<Textarea
														id="log-ca-{tpl.id}"
														name="correctiveAction"
														required
														rows={3}
														bind:value={logCorrectiveAction}
														placeholder="Describe immediate corrective action taken..."
														class="bg-white"
													/>
												</div>
											{/if}

											<div class="flex items-center justify-end gap-2 border-t border-border-sage pt-3">
												<Button type="button" variant="outline" onclick={() => toggleCard(tpl)}>
													Collapse
												</Button>
												<Button
													type="submit"
													disabled={tpl.checkType === 'checklist' && !checklistAllChecked && !logIssueMode}
													class="bg-sage-accent text-white hover:bg-sage-hover disabled:opacity-50"
												>
													{logIssueMode && !checklistAllChecked
														? 'Log with Issue'
														: latest
															? 'Log Another Run'
															: 'Complete Check'}
												</Button>
											</div>
										</form>
									{/if}
								</div>
							{/if}
						</article>
					{/each}
				</div>
			{/if}
		</Tabs.Content>

		<!-- TAB 2: AUDIT HISTORY -->
		<Tabs.Content value="history">
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
								<th class="px-4 py-3">Date / Shift</th>
								<th class="px-4 py-3">Check</th>
								<th class="px-4 py-3">Outcome</th>
								<th class="px-4 py-3">Completed By</th>
								<th class="px-4 py-3">Notes / Corrective Action</th>
								<th class="px-4 py-3 text-right">Verification</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each data.recentCompletions as row (row.id)}
								{@const tpl = templateById.get(row.templateId)}
								<tr class="hover:bg-surface-subtle/60">
									<td class="px-4 py-3 whitespace-nowrap text-ink-primary tabular-nums">
										{formatUKDate(row.checkDate)}
										{#if row.shiftSlot !== 'ANY'}
											<span class="ml-1 text-[11px] font-semibold text-ink-muted">
												{row.shiftSlot}
											</span>
										{/if}
									</td>
									<td class="px-4 py-3 font-semibold text-ink-primary">
										{tpl?.title ?? 'Check'}
										{#if row.numericValue !== null}
											<span class="ml-1 font-mono text-sage-accent">
												({row.numericValue}{tpl?.unitLabel ?? ''})
											</span>
										{/if}
									</td>
									<td class="px-4 py-3">
										<StatusPill tone={statusTone(row.status)} label={row.status.toUpperCase()} />
									</td>
									<td class="px-4 py-3 text-ink-primary">
										<p class="font-medium">{row.completedByName}</p>
										<p class="text-[11px] text-ink-light">
											{row.completedAt.toISOString().slice(11, 16)}
										</p>
									</td>
									<td class="max-w-xs px-4 py-3">
										{#if row.correctiveAction}
											<p class="font-medium text-status-danger">Action: {row.correctiveAction}</p>
										{/if}
										{#if row.notes}
											<p class="text-ink-muted">{row.notes}</p>
										{/if}
										{#if !row.correctiveAction && !row.notes}
											<span class="text-ink-light">—</span>
										{/if}
									</td>
									<td class="px-4 py-3 text-right">
										{#if row.verifiedAt}
											<StatusPill tone="pass" label={`Verified · ${row.verifiedByName ?? ''}`} />
										{:else if data.permissions.canVerify}
											<form method="POST" action="?/verifyCompletion" use:enhance class="inline">
												<input type="hidden" name="completionId" value={row.id} />
												<Button
													type="submit"
													variant="outline"
													size="sm"
													class="h-7 border-sage-accent/40 text-[11px] text-sage-accent hover:bg-surface-tint"
												>
													Verify
												</Button>
											</form>
										{:else}
											<StatusPill tone="neutral" label="Pending" />
										{/if}
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="6" class="px-4 py-8 text-center text-ink-muted">
										No check completions logged yet for {branchName}.
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 3: MANAGE TEMPLATES -->
		{#if data.permissions.canManageTemplates}
			<Tabs.Content value="templates">
				<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
					<div class="overflow-x-auto">
						<table class="w-full border-collapse text-left text-xs">
							<thead>
								<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
									<th class="px-4 py-3">Title</th>
									<th class="px-4 py-3">Category</th>
									<th class="px-4 py-3">Frequency</th>
									<th class="px-4 py-3">Type</th>
									<th class="px-4 py-3">Branches</th>
									<th class="px-4 py-3">Status</th>
									<th class="px-4 py-3 text-right">Actions</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage">
								{#each data.templates as tpl (tpl.id)}
									<tr>
										<td class="px-4 py-3 font-semibold text-ink-primary">{tpl.title}</td>
										<td class="px-4 py-3 text-ink-muted">{tpl.category}</td>
										<td class="px-4 py-3 text-ink-primary">{freqLabel(tpl.frequency)}</td>
										<td class="px-4 py-3 text-ink-muted">{typeLabel(tpl.checkType)}</td>
										<td class="px-4 py-3">
											<StatusPill
												tone="neutral"
												label={tpl.branchId ? branchName : 'All Branches'}
											/>
										</td>
										<td class="px-4 py-3">
											<StatusPill
												tone={tpl.active ? 'pass' : 'neutral'}
												label={tpl.active ? 'Active' : 'Archived'}
											/>
										</td>
										<td class="px-4 py-3 text-right">
											<div class="inline-flex items-center gap-2">
												<form method="POST" action="?/toggleTemplate" use:enhance>
													<input type="hidden" name="templateId" value={tpl.id} />
													<input type="hidden" name="active" value={String(!tpl.active)} />
													<Button type="submit" variant="outline" size="sm" class="h-7 text-[11px]">
														{tpl.active ? 'Archive' : 'Activate'}
													</Button>
												</form>
												<form method="POST" action="?/deleteTemplate" use:enhance>
													<input type="hidden" name="templateId" value={tpl.id} />
													<Button
														type="submit"
														variant="outline"
														size="sm"
														class="h-7 border-status-danger/30 text-[11px] text-status-danger hover:bg-status-danger-soft"
													>
														<Trash2 class="size-3" />
													</Button>
												</form>
											</div>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			</Tabs.Content>
		{/if}
	</Tabs.Root>
</div>

<!-- MODAL: CREATE CHECK TEMPLATE -->
<Dialog.Root bind:open={createOpen}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">Add Recurring Check Template</Dialog.Title>
			<Dialog.Description>
				Define a repeatable operational or compliance job for staff to log and managers to verify.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/createTemplate" use:enhance class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="tpl-title">Check Title</Label>
					<Input
						id="tpl-title"
						name="title"
						required
						placeholder="e.g. Espresso Grinder Calibration"
					/>
				</div>
				<div class="space-y-1.5">
					<Label for="tpl-cat">Category</Label>
					<Input id="tpl-cat" name="category" required value="Food Safety" />
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-3">
				<div class="space-y-1.5">
					<Label for="tpl-freq">Frequency</Label>
					<select
						id="tpl-freq"
						name="frequency"
						class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="per_shift">Per Shift</option>
						<option value="daily" selected>Daily</option>
						<option value="weekly">Weekly</option>
						<option value="monthly">Monthly</option>
					</select>
				</div>
				<div class="space-y-1.5">
					<Label for="tpl-type">Input Type</Label>
					<select
						id="tpl-type"
						name="checkType"
						bind:value={newCheckType}
						class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="pass_fail">Pass / Fail</option>
						<option value="numeric">Numeric Threshold</option>
						<option value="checklist">Multi-Item Checklist</option>
					</select>
				</div>
				<div class="space-y-1.5">
					<Label for="tpl-scope">Applies To</Label>
					<select
						id="tpl-scope"
						name="scope"
						class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="branch">{branchName} Only</option>
						{#if data.canScopeAllBranches}
							<option value="all">All Branches</option>
						{/if}
					</select>
				</div>
			</div>

			{#if newCheckType === 'numeric'}
				<div class="grid gap-3 rounded-xl border border-border-sage bg-surface-subtle p-3 sm:grid-cols-3">
					<div class="space-y-1">
						<Label for="tpl-unit" class="text-xs">Unit</Label>
						<Input id="tpl-unit" name="unitLabel" placeholder="°C / ppm" class="bg-white" />
					</div>
					<div class="space-y-1">
						<Label for="tpl-min" class="text-xs">Target Min</Label>
						<Input id="tpl-min" name="targetMin" type="number" step="0.1" class="bg-white" />
					</div>
					<div class="space-y-1">
						<Label for="tpl-max" class="text-xs">Target Max</Label>
						<Input id="tpl-max" name="targetMax" type="number" step="0.1" class="bg-white" />
					</div>
				</div>
			{:else if newCheckType === 'checklist'}
				<div class="space-y-1.5">
					<Label for="tpl-items">Checklist Items (one per line)</Label>
					<Textarea
						id="tpl-items"
						name="checklistRaw"
						rows={4}
						placeholder="Check sanitiser concentration&#10;Verify handwash sink stocked"
					/>
				</div>
			{/if}

			<label class="flex items-center gap-2 text-xs font-medium text-ink-primary">
				<input
					type="checkbox"
					name="requiresCorrectiveAction"
					checked
					class="accent-sage-accent"
				/>
				<span>Require corrective action note when status is Caution or Fail</span>
			</label>

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (createOpen = false)}>Cancel</Button>
				<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
					Create Template
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
