<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertTriangle,
		Award,
		CheckCircle2,
		ChevronDown,
		HelpCircle,
		ShieldCheck,
		Sparkles,
		UserCheck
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
	} from '#lib/server/db';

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
	let pointResults = $state<Record<string, boolean>>({});
	let selectedPresets = $state<string[]>([]);
	let notes = $state('');
	let chosenVerdict = $state<InspectionVerdict>('clean');
	let showSpotCheck = $state(false);

	const templateMap = $derived(new Map(templates.map((t) => [t.id, t])));
	const inspectableSet = $derived(new Set(inspectableTemplateIds));

	const skillLookup = $derived.by(() => {
		const map = new Map<string, StaffTaskSkillRow>();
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
		const pts = getPoints(completion);
		const init: Record<string, boolean> = {};
		for (const pt of pts) {
			init[pt.id] = true;
		}
		pointResults = init;
		selectedPresets = [];
		notes = '';
		chosenVerdict = completion.status === 'pass' ? 'clean' : 'notes_minor';
	}

	function togglePoint(ptId: string): void {
		pointResults = { ...pointResults, [ptId]: !pointResults[ptId] };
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
				return 'New / Grade 0 · Every turn';
			case 'periodic_audit':
				return 'Scheduled skip-lot audit';
			case 'mandatory_task':
				return 'Mandatory HACCP check';
			case 'refresher_audit':
				return '60d+ Refresher audit';
			case 'rework_resubmission':
				return 'Rework resubmission';
			case 'non_pass_escalation':
				return 'Non-pass escalation';
			default:
				return 'Spot inspection';
		}
	}

	function outcomePreview(completion: CheckCompletionRow, verdict: InspectionVerdict): string {
		const isSelf = completion.completedByUserId === currentUserId;
		if (isSelf) {
			return verdict === 'rework_required'
				? 'Self-inspection: reopens task for rework'
				: 'Self-inspection logged (does not advance grade)';
		}
		if (!completion.completedByUserId) return 'Logs verified outcome';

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
			return `Promotes ${completion.completedByName} to Grade ${outcome.nextGrade} (${gradeTable[outcome.nextGrade].label})!`;
		}
		if (outcome.demoted) {
			return `Steps ${completion.completedByName} down to Grade ${outcome.nextGrade} & reopens task`;
		}
		if (verdict === 'rework_required') {
			return `Resets clean streak & reopens task for ${completion.completedByName}`;
		}
		if (verdict === 'notes_minor') {
			return 'Passes task; resets clean streak for coaching';
		}
		const target = gradeTable[grade].cleanToPromote;
		return target
			? `Clean streak ${outcome.nextConsecutiveClean}/${target} toward Grade ${Math.min(3, grade + 1)}`
			: 'Maintains Grade 3 Proficient status';
	}
</script>

<div class="space-y-4">
	{#if awaitingCompletions.length === 0}
		<div class="rounded-2xl border border-border-sage bg-white p-6 text-center shadow-xs">
			<div class="mx-auto flex size-12 items-center justify-center rounded-2xl bg-status-pass-soft text-status-pass">
				<ShieldCheck class="size-6" />
			</div>
			<h3 class="mt-3 text-base font-bold text-ink-primary">Inspection Queue Clear</h3>
			<p class="mt-1 text-xs text-ink-muted">
				No tasks currently require your inspection. Adaptive skip-lot rules keep proven Grade 1–3 staff moving without extra friction.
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
								<span class="inline-flex items-center gap-1 rounded-full bg-surface-tint px-2 py-0.5 text-[11px] font-semibold text-sage-accent">
									<Award class="size-3" />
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
							<span class="rounded-lg bg-surface-tint px-2.5 py-1.5 text-xs font-semibold text-sage-accent">
								{isOpen ? 'Close' : 'Inspect'}
							</span>
							<ChevronDown class="size-4 text-ink-muted transition-transform {isOpen ? 'rotate-180' : ''}" />
						</div>
					</button>

					{#if isOpen}
						<form
							method="POST"
							action="?/inspectCompletion"
							use:enhance
							class="space-y-4 border-t border-border-sage bg-surface-subtle p-4"
						>
							<input type="hidden" name="completionId" value={item.id} />
							<input type="hidden" name="verdict" value={chosenVerdict} />
							<input type="hidden" name="pointResultsJson" value={JSON.stringify(pointResults)} />
							<input type="hidden" name="selectedPresetsJson" value={JSON.stringify(selectedPresets)} />

							<div class="flex items-center justify-between gap-2">
								{#if isSelf}
									<div class="flex items-center gap-1.5 rounded-xl border border-status-warn/30 bg-status-warn-soft px-3 py-2 text-xs font-medium text-status-warn">
										<UserCheck class="size-4 shrink-0" />
										<span>Self-inspection (solo shift) — logged normally, won’t raise skill grade.</span>
									</div>
								{:else}
									<p class="text-xs font-semibold text-ink-muted">
										Verify physical standard & pick verdict
									</p>
								{/if}

								{#if tpl}
									<button
										type="button"
										onclick={() => onOpenTutorial(tpl)}
										class="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1.5 text-[11px] font-semibold text-sage-accent hover:bg-surface-tint"
									>
										<HelpCircle class="size-3.5" />
										Guide
									</button>
								{/if}
							</div>

							<!-- Inspection Points -->
							{#if points.length > 0}
								<div class="space-y-2">
									<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
										Inspection Points ({points.filter((p) => pointResults[p.id] !== false).length}/{points.length} passed)
									</p>
									<div class="grid gap-2">
										{#each points as pt (pt.id)}
											{@const passed = pointResults[pt.id] !== false}
											<button
												type="button"
												onclick={() => togglePoint(pt.id)}
												class="flex min-h-11 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition {passed
													? 'border-status-pass/35 bg-white text-ink-primary'
													: 'border-status-danger/40 bg-status-danger-soft text-status-danger'}"
											>
												<span>{pt.label}</span>
												<span class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold {passed
													? 'bg-status-pass-soft text-status-pass'
													: 'bg-white text-status-danger'}">
													{passed ? 'PASS' : 'FAIL'}
												</span>
											</button>
										{/each}
									</div>
								</div>
							{/if}

							<!-- Pre-canned inspection feedback chips -->
							<div class="space-y-2">
								<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
									Quick Feedback (1-tap)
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
										? 'border-status-warn bg-status-warn text-white shadow-xs'
										: 'border-border-mid bg-white text-ink-primary hover:bg-status-warn-soft'}"
								>
									<Sparkles class="size-4" />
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
									{outcomePreview(item, chosenVerdict)}
								</p>
								<Button
									type="submit"
									class="h-11 rounded-xl bg-pine-dark px-5 text-xs font-bold text-white hover:bg-pine-mid"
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
						Ad-Hoc Spot Check ({spotCheckCandidates.length} skip-lot exempt tasks)
					</p>
					<p class="text-[11px] text-ink-muted">
						Tasks completed by Grade 1–3 staff without a scheduled audit can still be spot-checked anytime.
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
								<Button type="submit" size="sm" variant="outline" class="h-8 border-sage-accent/40 text-[11px] text-sage-accent">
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
