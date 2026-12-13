<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import {
		AlertTriangle,
		Award,
		Check,
		CheckCircle2,
		ChevronDown,
		HelpCircle,
		ShieldCheck,
		Sparkles,
		UserCheck,
		X
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { Textarea } from '#lib/components/ui/textarea';
	import {
		applyInspectionOutcomeToSkill,
		clampSkillGrade,
		DEFAULT_INSPECTION_PRESETS,
		SKILL_GRADES,
		type InspectionPointDef,
		type InspectionVerdict,
		type SkillGrade,
		type SkillGradeMeta
	} from '#lib/domain/tasks';
	import { formatUKDate } from '#lib/format';
	import type {
		CheckCompletionRow,
		CheckTemplateRow,
		StaffTaskSkillRow
	} from '#lib/server/stores/checks.store';

	interface Props {
		currentUserId: string;
		awaitingCompletions: CheckCompletionRow[];
		recentCompletions: CheckCompletionRow[];
		templates: CheckTemplateRow[];
		skillsMatrix: StaffTaskSkillRow[];
		inspectableTemplateIds: string[];
		gradeTable?: Record<SkillGrade, SkillGradeMeta>;
		onOpenTutorial: (template: CheckTemplateRow) => void;
	}

	let {
		currentUserId,
		awaitingCompletions,
		recentCompletions,
		templates,
		skillsMatrix,
		inspectableTemplateIds,
		gradeTable = SKILL_GRADES,
		onOpenTutorial
	}: Props = $props();

	let activeId = $state<string | null>(null);
	let pointResults = $state<Record<string, 'pass' | 'fail'>>({});
	let selectedPresets = $state<string[]>([]);
	let notes = $state('');
	let chosenVerdict = $state<InspectionVerdict>('clean');
	let showSpotCheck = $state(false);

	const templateMap = $derived(new Map(templates.map((t) => [t.id, t])));
	const inspectableSet = $derived(new Set(inspectableTemplateIds));

	const skillLookup = $derived.by(() => {
		const map = new SvelteMap<string, StaffTaskSkillRow>();
		for (const s of skillsMatrix) {
			map.set(`${s.userId}:${s.templateId}`, s);
		}
		return map;
	});

	const spotCheckCandidates = $derived(
		recentCompletions.filter(
			(c) =>
				c.workflowStatus === 'completed' &&
				!c.verifiedAt &&
				inspectableSet.has(c.templateId)
		)
	);

	function getPoints(completion: CheckCompletionRow): InspectionPointDef[] {
		if (completion.criteriaSnapshot && completion.criteriaSnapshot.length > 0) {
			return completion.criteriaSnapshot;
		}
		const tpl = templateMap.get(completion.templateId);
		return tpl?.inspectionPoints ?? [];
	}

	function openInspection(completion: CheckCompletionRow): void {
		if (activeId === completion.id) {
			activeId = null;
			return;
		}
		activeId = completion.id;
		pointResults = {};
		selectedPresets = [];
		notes = '';
		chosenVerdict = completion.status === 'pass' ? 'clean' : 'notes_minor';
	}

	function setPoint(ptId: string, state: 'pass' | 'fail'): void {
		pointResults = { ...pointResults, [ptId]: state };
		if (state === 'fail' && chosenVerdict === 'clean') {
			chosenVerdict = 'rework_required';
		}
	}

	function serializePointResults(pts: InspectionPointDef[]): string {
		const out: Record<string, boolean> = {};
		for (const pt of pts) {
			out[pt.id] = pointResults[pt.id] === 'pass';
		}
		return JSON.stringify(out);
	}

	function togglePreset(preset: string): void {
		if (selectedPresets.includes(preset)) {
			selectedPresets = selectedPresets.filter((p) => p !== preset);
		} else {
			selectedPresets = [...selectedPresets, preset];
		}
	}

	function reasonBadge(reason: string): string {
		switch (reason) {
			case 'trainee_100pct':
				return 'New on this task';
			case 'periodic_audit':
				return 'Spot check';
			case 'mandatory_task':
				return 'Every time';
			case 'refresher_audit':
				return 'Refresher check';
			case 'rework_resubmission':
				return 'Redone';
			case 'non_pass_escalation':
				return 'Issue reported';
			default:
				return 'Spot check';
		}
	}

	function outcomePreview(completion: CheckCompletionRow, verdict: InspectionVerdict): string {
		const isSelf = completion.completedByUserId === currentUserId;
		if (isSelf) {
			return verdict === 'rework_required'
				? 'Reopens task to redo'
				: 'Checking your own task (won’t change your level)';
		}
		if (!completion.completedByUserId) return 'Saves inspection';

		const skill = skillLookup.get(`${completion.completedByUserId}:${completion.templateId}`);
		const grade = clampSkillGrade(skill?.grade ?? 0);
		const streak = skill?.consecutiveClean ?? 0;
		const outcome = applyInspectionOutcomeToSkill({
			currentGrade: grade,
			currentConsecutiveClean: streak,
			verdict,
			isSelfInspection: false,
			gradeTable
		});
		if (outcome.promoted) {
			return `Moves ${completion.completedByName} up to ${gradeTable[outcome.nextGrade].shortLabel}!`;
		}
		if (outcome.demoted) {
			return `Moves ${completion.completedByName} down to ${gradeTable[outcome.nextGrade].shortLabel} & reopens task`;
		}
		if (verdict === 'rework_required') {
			return `Reopens task for ${completion.completedByName}`;
		}
		if (verdict === 'notes_minor') {
			return 'Signed off with note';
		}
		const target = gradeTable[grade].cleanToPromote;
		return target
			? `${outcome.nextConsecutiveClean}/${target} clean passes toward Grade ${Math.min(3, grade + 1)}`
			: 'Trusted level';
	}
</script>

<div class="space-y-4">
	{#if awaitingCompletions.length === 0}
		<div class="rounded-2xl border border-border-sage bg-white p-6 text-center shadow-xs">
			<div class="mx-auto flex size-12 items-center justify-center rounded-2xl border border-status-pass/40 bg-status-pass-soft text-pine-dark">
				<ShieldCheck class="size-6" />
			</div>
			<h3 class="mt-3 text-base font-bold text-ink-primary">All caught up</h3>
			<p class="mt-1 text-xs text-ink-muted">
				Nothing waiting to be inspected.
			</p>
		</div>
	{:else}
		<div class="space-y-3">
			{#each awaitingCompletions as item (item.id)}
				{@const tpl = templateMap.get(item.templateId)}
				{@const points = getPoints(item)}
				{@const isSelf = item.completedByUserId === currentUserId}
				{@const skill = item.completedByUserId ? skillLookup.get(`${item.completedByUserId}:${item.templateId}`) : undefined}
				{@const grade = clampSkillGrade(skill?.grade ?? 0)}
				{@const isOpen = activeId === item.id}

				<article class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs transition {isOpen ? 'ring-2 ring-sage-accent/30' : ''}">
					<button
						type="button"
						onclick={() => openInspection(item)}
						class="flex w-full items-start justify-between gap-3 p-4 text-left"
					>
						<div class="min-w-0 flex-1 space-y-1.5">
							<div class="flex flex-wrap items-center gap-1.5">
								<span class="rounded-md bg-pine-dark px-2 py-0.5 text-[10px] font-bold tracking-wider text-mint-soft uppercase">
									{reasonBadge(item.inspectionReason)}
								</span>
								<StatusPill
									tone={item.status === 'pass' ? 'pass' : item.status === 'caution' ? 'caution' : 'critical'}
									label={item.status.toUpperCase()}
								/>
								{#if item.reworkCount > 0}
									<StatusPill tone="caution" label={`Rework #${item.reworkCount}`} />
								{/if}
							</div>

							<h3 class="text-sm font-bold text-ink-primary">{tpl?.title ?? 'Task'}</h3>

							<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
								<span class="font-medium text-ink-primary">Done by {item.completedByName}</span>
								<span>· {formatUKDate(item.checkDate)}</span>
								<span class="inline-flex items-center gap-1 rounded-full border border-border-sage bg-surface-tint px-2 py-0.5 text-[11px] font-semibold text-ink-primary">
									<Award class="size-3 text-sage-accent" />
									{gradeTable[grade].shortLabel}
								</span>
							</div>

							{#if item.notes || item.correctiveAction}
								<p class="line-clamp-2 rounded-lg bg-surface-subtle px-2.5 py-1.5 text-xs text-ink-muted">
									{item.correctiveAction ? `Action: ${item.correctiveAction}` : item.notes}
								</p>
							{/if}
						</div>

						<div class="flex shrink-0 items-center gap-1.5 pt-1">
							<span class="rounded-lg border border-border-sage bg-surface-tint px-2.5 py-1.5 text-xs font-semibold text-ink-primary">
								{isOpen ? 'Close' : 'Inspect'}
							</span>
							<ChevronDown class="size-4 text-ink-muted transition-transform {isOpen ? 'rotate-180' : ''}" />
						</div>
					</button>

					{#if isOpen}
						{@const allPointsChecked = points.length === 0 || points.every((p) => pointResults[p.id] === 'pass' || pointResults[p.id] === 'fail')}
						<form
							method="POST"
							action="?/inspectCompletion"
							use:enhance
							class="space-y-4 border-t border-border-sage bg-surface-subtle p-4"
						>
							<input type="hidden" name="completionId" value={item.id} />
							<input type="hidden" name="verdict" value={chosenVerdict} />
							<input type="hidden" name="pointResultsJson" value={serializePointResults(points)} />
							<input type="hidden" name="selectedPresetsJson" value={JSON.stringify(selectedPresets)} />

							<div class="flex items-center justify-between gap-2">
								{#if isSelf}
									<div class="flex items-center gap-1.5 rounded-xl border border-status-warn/50 bg-status-warn-soft px-3 py-2 text-xs font-medium text-ink-primary">
										<UserCheck class="size-4 shrink-0 text-status-warn" />
										<span>Checking your own task (won’t change your level).</span>
									</div>
								{:else}
									<span></span>
								{/if}

								{#if tpl}
									<button
										type="button"
										onclick={() => onOpenTutorial(tpl)}
										class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1.5 text-[11px] font-semibold text-ink-primary hover:bg-surface-tint"
									>
										<HelpCircle class="size-3.5 text-sage-accent" />
										Guide
									</button>
								{/if}
							</div>

							<!-- Inspection Points (explicit tick or cross — no auto-pass) -->
							{#if points.length > 0}
								{@const checkedCount = points.filter((p) => pointResults[p.id] === 'pass' || pointResults[p.id] === 'fail').length}
								<div class="space-y-2">
									<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
										Inspection Points ({checkedCount}/{points.length} checked)
									</p>
									<div class="grid gap-2">
										{#each points as pt (pt.id)}
											{@const state = pointResults[pt.id]}
											<div
												class="flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-xs font-medium transition {state === 'pass'
													? 'border-status-pass/45 bg-white text-ink-primary'
													: state === 'fail'
														? 'border-status-danger/55 bg-status-danger-soft text-ink-primary'
														: 'border-border-sage bg-white text-ink-primary'}"
											>
												<span class="min-w-0 flex-1">{pt.label}</span>
												<div class="flex shrink-0 items-center gap-1.5">
													<button
														type="button"
														onclick={() => setPoint(pt.id, 'pass')}
														aria-label={`Pass: ${pt.label}`}
														aria-pressed={state === 'pass'}
														class="flex size-9 items-center justify-center rounded-lg border transition {state === 'pass'
															? 'border-status-pass bg-status-pass text-white shadow-xs'
															: 'border-border-mid bg-surface-subtle text-ink-muted hover:border-status-pass hover:bg-status-pass hover:text-white'}"
													>
														<Check class="size-4" />
													</button>
													<button
														type="button"
														onclick={() => setPoint(pt.id, 'fail')}
														aria-label={`Fail: ${pt.label}`}
														aria-pressed={state === 'fail'}
														class="flex size-9 items-center justify-center rounded-lg border transition {state === 'fail'
															? 'border-status-danger bg-status-danger text-white shadow-xs'
															: 'border-border-mid bg-surface-subtle text-ink-muted hover:border-status-danger hover:bg-status-danger hover:text-white'}"
													>
														<X class="size-4" />
													</button>
												</div>
											</div>
										{/each}
									</div>
								</div>
							{/if}

							<!-- Pre-canned inspection feedback chips -->
							<div class="space-y-2">
								<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
									Quick notes
								</p>
								<div class="flex flex-wrap gap-1.5">
									{#each DEFAULT_INSPECTION_PRESETS as preset (preset)}
										{@const active = selectedPresets.includes(preset)}
										<button
											type="button"
											onclick={() => togglePreset(preset)}
											class="min-h-9 rounded-full border px-3 py-1 text-xs font-medium transition {active
												? 'border-sage-accent bg-sage-accent text-white'
												: 'border-border-mid bg-white text-ink-primary hover:bg-surface-tint'}"
										>
											{preset}
										</button>
									{/each}
								</div>
							</div>

							<!-- Optional extra notes -->
							<Textarea
								name="notes"
								bind:value={notes}
								rows={2}
								placeholder="Optional coaching note or rework instruction..."
								class="bg-white text-sm"
							/>

							<!-- 3 Large Touch-Friendly Verdict Buttons -->
							<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
								<button
									type="button"
									onclick={() => (chosenVerdict = 'clean')}
									class="flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition {chosenVerdict === 'clean'
										? 'border-status-pass bg-status-pass text-white shadow-xs'
										: 'border-border-mid bg-white text-ink-primary hover:bg-status-pass-soft'}"
								>
									<CheckCircle2 class="size-4" />
									Clean Pass
								</button>
								<button
									type="button"
									onclick={() => (chosenVerdict = 'notes_minor')}
									class="flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition {chosenVerdict === 'notes_minor'
										? 'border-status-warn bg-status-warn-soft text-ink-primary shadow-xs ring-2 ring-status-warn/50'
										: 'border-border-mid bg-white text-ink-primary hover:bg-status-warn-soft'}"
								>
									<Sparkles class="size-4 text-status-warn" />
									Pass w/ Notes
								</button>
								<button
									type="button"
									onclick={() => (chosenVerdict = 'rework_required')}
									class="flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition {chosenVerdict === 'rework_required'
										? 'border-status-danger bg-status-danger text-white shadow-xs'
										: 'border-border-mid bg-white text-ink-primary hover:bg-status-danger-soft'}"
								>
									<AlertTriangle class="size-4" />
									Needs Rework
								</button>
							</div>

							<div class="flex flex-col gap-2 rounded-xl border border-border-sage bg-white px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
								<p class="text-xs font-medium text-ink-muted">
									{allPointsChecked
										? outcomePreview(item, chosenVerdict)
										: 'Check all points above before submitting'}
								</p>
								<Button
									type="submit"
									disabled={!allPointsChecked}
									class="h-11 rounded-xl bg-pine-dark px-5 text-xs font-bold text-white hover:bg-pine-mid disabled:opacity-50"
								>
									Submit Inspection
								</Button>
							</div>
						</form>
					{/if}
				</article>
			{/each}
		</div>
	{/if}

	<!-- Optional Spot-Check Section for Skip-Lot Exempt Completions -->
	{#if spotCheckCandidates.length > 0}
		<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
			<button
				type="button"
				onclick={() => (showSpotCheck = !showSpotCheck)}
				class="flex w-full items-center justify-between text-left"
			>
				<div>
					<p class="text-xs font-bold text-ink-primary">
						Spot-check completed tasks ({spotCheckCandidates.length})
					</p>
				</div>
				<ChevronDown class="size-4 text-ink-muted transition-transform {showSpotCheck ? 'rotate-180' : ''}" />
			</button>

			{#if showSpotCheck}
				<div class="mt-3 space-y-2 border-t border-border-sage pt-3">
					{#each spotCheckCandidates.slice(0, 8) as c (c.id)}
						{@const tpl = templateMap.get(c.templateId)}
						<div class="flex items-center justify-between gap-2 rounded-xl border border-border-sage bg-surface-subtle px-3 py-2 text-xs">
							<div>
								<p class="font-semibold text-ink-primary">{tpl?.title ?? 'Task'}</p>
								<p class="text-[11px] text-ink-muted">
									{c.completedByName} · {formatUKDate(c.checkDate)}
								</p>
							</div>
							<form method="POST" action="?/inspectCompletion" use:enhance class="flex items-center gap-1.5">
								<input type="hidden" name="completionId" value={c.id} />
								<input type="hidden" name="verdict" value="clean" />
								<input type="hidden" name="pointResultsJson" value={'{}'} />
								<input
									type="hidden"
									name="selectedPresetsJson"
									value={JSON.stringify(['Spotless — great standard'])}
								/>
								<input type="hidden" name="notes" value="Ad-hoc spot check" />
								<Button type="submit" size="sm" variant="outline" class="h-8 border-sage-accent/45 text-[11px] text-ink-primary hover:bg-surface-tint">
									Spot-Check Clean
								</Button>
							</form>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
