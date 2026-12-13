<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		AlertTriangle,
		Award,
		CheckCircle2,
		ChevronDown,
		ClipboardCheck,
		ClipboardList,
		HelpCircle,
		Plus,
		RotateCcw,
		ShieldCheck,
		Thermometer,
		UserCheck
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
	import {
		clampSkillGrade,
		DEFAULT_TASK_QUICK_NOTES,
		evaluateInspectionRequirement,
		normalizeInspectionMode,
		shouldShowTutorial,
		type ResolvedTaskObligation
	} from '#lib/domain/tasks';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';
	import InspectionQueuePanel from './_components/InspectionQueuePanel.svelte';
	import SkillsMatrixPanel from './_components/SkillsMatrixPanel.svelte';
	import TaskManagePanel from './_components/TaskManagePanel.svelte';
	import TaskTutorialModal from './_components/TaskTutorialModal.svelte';

	let { data, form }: PageProps = $props();

	type CheckTemplate = PageProps['data']['templates'][number];
	type CheckCompletion = PageProps['data']['recentCompletions'][number];

	let activeTab = $state<'today' | 'inspect' | 'skills' | 'history' | 'manage'>('today');
	let shiftFilter = $state<string>('all');

	// Inline expandable task card state
	let expandedId = $state<string | null>(null);
	let reworkCompletionId = $state<string | null>(null);
	let logIssueMode = $state(false);
	let logShiftSlot = $state<'ANY' | 'AM' | 'PM'>('ANY');
	let logShiftPatternId = $state<string>('');
	let logStatus = $state<'pass' | 'caution' | 'fail'>('pass');
	let logNumericValue = $state('');
	let logChecklistState = $state<Record<string, boolean>>({});
	let logNotes = $state('');
	let logCorrectiveAction = $state('');

	// Create template modal state
	let createOpen = $state(false);
	let newCheckType = $state<'pass_fail' | 'numeric' | 'checklist'>('pass_fail');

	// Animated Tutorial modal state
	let tutorialOpen = $state(false);
	let tutorialMode = $state<'task' | 'inspection'>('task');
	let tutorialTemplate = $state<CheckTemplate | null>(null);
	let tutorialIsRefresher = $state(false);

	$effect(() => {
		if (form?.success) {
			expandedId = null;
			reworkCompletionId = null;
			logIssueMode = false;
			createOpen = false;
		}
	});

	// If user loses inspect/manage visibility, keep activeTab safe
	$effect(() => {
		if (activeTab === 'inspect' && !data.canInspectAny) activeTab = 'today';
		if (activeTab === 'manage' && !data.permissions.canManageTemplates) activeTab = 'today';
	});

	const branchName = $derived(data.branch?.name ?? data.branchId);
	const checksSignals = $derived(
		data.andon.signals.filter(
			(s) => s.id === 'shift_checks' || s.id === 'cold_storage_temps'
		)
	);
	const activeTemplates = $derived(data.templates.filter((t) => t.active));
	const activePatterns = $derived(data.shiftPatterns.filter((p) => p.active));
	const templateById = $derived(new Map(data.templates.map((t) => [t.id, t])));
	const expandedTemplate = $derived(activeTemplates.find((t) => t.id === expandedId) ?? null);

	const mySkillByTemplate = $derived.by(() => {
		const map = new SvelteMap<string, PageProps['data']['mySkills'][number]>();
		for (const s of data.mySkills) map.set(s.templateId, s);
		return map;
	});

	const obligationsByTemplate = $derived.by(() => {
		const map = new SvelteMap<string, ResolvedTaskObligation[]>();
		for (const ob of data.resolvedObligations) {
			const list = map.get(ob.templateId) ?? [];
			list.push(ob);
			map.set(ob.templateId, list);
		}
		return map;
	});

	const orphanedObligations = $derived(data.resolvedObligations.filter((o) => o.isOrphaned));

	const filteredTemplates = $derived.by(() => {
		if (shiftFilter === 'all') return activeTemplates;
		if (shiftFilter === 'mine') {
			const userRoleLower = (data.currentUserJobTitle || data.currentUserRole).toLowerCase();
			return activeTemplates.filter((tpl) => {
				const obs = obligationsByTemplate.get(tpl.id) ?? [];
				if (obs.length === 0) return true;
				return obs.some(
					(o) =>
						o.assignedUserId === data.currentUserId ||
						(o.roleLabel && userRoleLower.includes(o.roleLabel.toLowerCase())) ||
						o.targetType === 'shift_pattern'
				);
			});
		}
		return activeTemplates.filter((tpl) => {
			const obs = obligationsByTemplate.get(tpl.id) ?? [];
			return obs.some((o) => o.shiftPatternId === shiftFilter);
		});
	});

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

	function openTutorial(template: CheckTemplate, mode: 'task' | 'inspection'): void {
		const skill = mySkillByTemplate.get(template.id);
		const lastAction = mode === 'inspection' ? skill?.lastInspectedAt : skill?.lastCompletedAt;
		tutorialIsRefresher = Boolean(lastAction);
		tutorialMode = mode;
		tutorialTemplate = template;
		tutorialOpen = true;
	}

	async function recordTutorialSeen(templateId: string, mode: 'task' | 'inspection'): Promise<void> {
		try {
			const fd = new FormData();
			fd.set('templateId', templateId);
			fd.set('mode', mode);
			await fetch('?/markTutorialSeen', { method: 'POST', body: fd });
		} catch {
			// Best-effort non-blocking
		}
	}

	function toggleCard(template: CheckTemplate, reworkTarget?: CheckCompletion): void {
		if (expandedId === template.id && !reworkTarget) {
			expandedId = null;
			reworkCompletionId = null;
			logIssueMode = false;
			return;
		}
		expandedId = template.id;
		reworkCompletionId = reworkTarget?.id ?? null;
		logIssueMode = false;
		logShiftSlot = template.frequency === 'per_shift' ? 'AM' : 'ANY';
		const firstObs = (obligationsByTemplate.get(template.id) ?? [])[0];
		logShiftPatternId =
			reworkTarget?.shiftPatternId ??
			(shiftFilter !== 'all' && shiftFilter !== 'mine' ? shiftFilter : (firstObs?.shiftPatternId ?? ''));
		logStatus = 'pass';
		logNumericValue = '';
		const checks: Record<string, boolean> = {};
		for (const item of template.checklistItems ?? []) {
			checks[item] = false;
		}
		logChecklistState = checks;
		logNotes = '';
		logCorrectiveAction = '';

		// Auto-launch brief animated tutorial if user hasn't done this task or it's >30 days stale
		if (data.permissions.canLog) {
			const skill = mySkillByTemplate.get(template.id);
			const show = shouldShowTutorial({
				mode: 'task',
				lastCompletedAt: skill?.lastCompletedAt ?? null,
				lastTutorialSeenAt: skill?.lastTutorialSeenAt ?? null
			});
			if (show) {
				openTutorial(template, 'task');
			}
		}
	}

	function appendQuickNote(note: string): void {
		const current = logNotes.trim();
		if (!current) {
			logNotes = note;
		} else if (!current.includes(note)) {
			logNotes = `${current}; ${note}`;
		}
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
		if (t === 'numeric') return 'Numeric';
		if (t === 'checklist') return 'Checklist';
		return 'Pass / Fail';
	}

	function statusTone(status: string): 'pass' | 'caution' | 'critical' {
		if (status === 'pass') return 'pass';
		if (status === 'caution') return 'caution';
		return 'critical';
	}

	function quickNotesFor(tpl: CheckTemplate): readonly string[] {
		return tpl.quickNotes && tpl.quickNotes.length > 0 ? tpl.quickNotes : DEFAULT_TASK_QUICK_NOTES;
	}

	function formatObligationBadge(ob: ResolvedTaskObligation): string {
		if (ob.targetType === 'individual') {
			return ob.assignedStaffName ? `Assigned: ${ob.assignedStaffName}` : 'Individual';
		}
		if (ob.targetType === 'shift_role') {
			return `${ob.shiftPatternCode ?? 'Shift'} · ${ob.roleLabel}`;
		}
		if (ob.targetType === 'role') {
			return `Role: ${ob.roleLabel}`;
		}
		return ob.shiftPatternName ?? ob.shiftPatternCode ?? 'Shift';
	}
</script>

<svelte:head>
	<title>Checks &amp; Tasks ({branchName}) — {data.org.orgName}</title>
</svelte:head>

<div class="space-y-5 pb-20 lg:pb-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-5 text-white shadow-md sm:p-6"
	>
		<div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
			<div>
				<p class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
					Shift Tasks &amp; Quality Matrix · {branchName}
				</p>
				<h1 class="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
					Checks, Tasks &amp; Inspections
				</h1>
				<p class="mt-1 text-xs text-mint-soft/90 sm:text-sm">
					Shift-assigned checklists with adaptive skip-lot inspections and team skill grades.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<input
					type="date"
					aria-label="Check date"
					value={data.checkDate}
					onchange={(e) => {
						const d = (e.currentTarget as HTMLInputElement).value;
						if (d) goto(`/checks?date=${encodeURIComponent(d)}`);
					}}
					class="h-10 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white"
				/>

				{#if data.permissions.canFridge}
					<a
						href="/fridge"
						class="inline-flex h-10 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
					>
						<Thermometer class="size-3.5" />
						<span>Cold Storage</span>
					</a>
				{/if}

				{#if data.permissions.canManageTemplates}
					<Button
						type="button"
						onclick={() => (createOpen = true)}
						class="h-10 bg-sage-accent text-xs text-white hover:bg-sage-hover"
					>
						<Plus class="size-3.5" />
						<span>Add Task</span>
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

	<!-- Context Stat Strip -->
	<ContextStatBar
		items={[
			{
				label: `Completed (${formatUKDate(data.checkDate)})`,
				value: `${data.summary.completedTodayCount} / ${data.summary.totalActiveTemplates}`,
				subtext: 'Active tasks today'
			},
			{
				label: 'Awaiting Inspection',
				value: String(data.summary.awaitingInspectionCount),
				subtext: data.canInspectAny ? 'Queued for sign-off' : 'Adaptive quality checks'
			},
			{
				label: 'Rework Required',
				value: String(data.summary.reworkCount),
				subtext: data.summary.reworkCount > 0 ? 'Needs immediate redo' : 'Zero rework open'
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

	<!-- Role & Grade-Adaptive Navigation Tabs -->
	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List class="flex h-auto flex-wrap gap-1 p-1">
			<Tabs.Trigger value="today" class="min-h-10">
				<ClipboardCheck class="size-3.5" />
				<span>Tasks ({activeTemplates.length})</span>
			</Tabs.Trigger>

			{#if data.canInspectAny}
				<Tabs.Trigger value="inspect" class="min-h-10">
					<UserCheck class="size-3.5" />
					<span>Inspect ({data.awaitingInspectionCompletions.length})</span>
				</Tabs.Trigger>
			{/if}

			<Tabs.Trigger value="skills" class="min-h-10">
				<Award class="size-3.5" />
				<span>Skills</span>
			</Tabs.Trigger>

			<Tabs.Trigger value="history" class="min-h-10">
				<ShieldCheck class="size-3.5" />
				<span>History ({data.recentCompletions.length})</span>
			</Tabs.Trigger>

			{#if data.permissions.canManageTemplates}
				<Tabs.Trigger value="manage" class="min-h-10">
					<ClipboardList class="size-3.5" />
					<span>Manage</span>
				</Tabs.Trigger>
			{/if}
		</Tabs.List>

		<!-- TAB 1: TODAY'S TASKS -->
		<Tabs.Content value="today" class="space-y-4">
			<!-- Rework Required Alert Banner -->
			{#if data.reworkCompletions.length > 0}
				<div class="rounded-2xl border border-status-danger/40 bg-status-danger-soft p-4 shadow-xs">
					<div class="flex items-start gap-2.5">
						<AlertTriangle class="mt-0.5 size-5 shrink-0 text-status-danger" />
						<div class="min-w-0 flex-1 space-y-2">
							<div>
								<h2 class="text-sm font-bold text-status-danger">
									{data.reworkCompletions.length} Task{data.reworkCompletions.length === 1 ? '' : 's'} Sent Back for Rework
								</h2>
								<p class="text-xs text-ink-primary">
									Review the inspector’s notes, complete the fix, and tap Resubmit.
								</p>
							</div>
							<div class="space-y-2">
								{#each data.reworkCompletions as rw (rw.id)}
									{@const rwTpl = templateById.get(rw.templateId)}
									{@const latestInsp = (data.inspectionsByCompletion[rw.id] ?? [])[0]}
									<div class="flex flex-col gap-2 rounded-xl border border-status-danger/25 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
										<div class="text-xs">
											<p class="font-bold text-ink-primary">
												{rwTpl?.title ?? 'Task'} · <span class="text-ink-muted">{rw.completedByName}</span>
											</p>
											{#if latestInsp}
												<p class="mt-0.5 text-status-danger">
													Inspector ({latestInsp.inspectorName}):
													{[...latestInsp.selectedPresets, latestInsp.notes].filter(Boolean).join(' · ') || 'Rework required'}
												</p>
											{/if}
										</div>
										{#if rwTpl && data.permissions.canLog}
											<Button
												type="button"
												size="sm"
												onclick={() => toggleCard(rwTpl, rw)}
												class="h-10 shrink-0 rounded-xl bg-status-danger px-4 text-xs font-bold text-white hover:bg-status-danger/90"
											>
												<RotateCcw class="mr-1.5 size-3.5" />
												Fix &amp; Resubmit
											</Button>
										{/if}
									</div>
								{/each}
							</div>
						</div>
					</div>
				</div>
			{/if}

			<!-- Manager Orphaned Rota Assignment Alert -->
			{#if data.permissions.canManageTemplates && orphanedObligations.length > 0}
				<div class="rounded-2xl border border-status-warn/40 bg-status-warn-soft px-4 py-3 text-xs text-status-warn">
					<p class="font-bold">
						{orphanedObligations.length} individual assignment{orphanedObligations.length === 1 ? ' is' : 's are'} orphaned on today’s rota:
					</p>
					<p class="mt-0.5 text-ink-primary">
						{orphanedObligations.map((o) => `${templateById.get(o.templateId)?.title ?? 'Task'} (${o.orphanReason})`).join(' · ')}
					</p>
				</div>
			{/if}

			<!-- Sticky Mobile Shift-Pattern Filter Bar -->
			<div class="sticky top-2 z-20 flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border-sage bg-white/95 p-2 shadow-xs backdrop-blur-xs">
				<button
					type="button"
					onclick={() => (shiftFilter = 'all')}
					class="min-h-9 shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition {shiftFilter === 'all'
						? 'bg-pine-dark text-white'
						: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
				>
					All Tasks ({activeTemplates.length})
				</button>
				<button
					type="button"
					onclick={() => (shiftFilter = 'mine')}
					class="min-h-9 shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition {shiftFilter === 'mine'
						? 'bg-pine-dark text-white'
						: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
				>
					My Shift / Role
				</button>
				{#each activePatterns as pat (pat.id)}
					<button
						type="button"
						onclick={() => (shiftFilter = pat.id)}
						class="min-h-9 shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition {shiftFilter === pat.id
							? 'bg-pine-dark text-white'
							: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
					>
						{pat.name}
					</button>
				{/each}
			</div>

			{#if filteredTemplates.length === 0}
				<div class="rounded-2xl border border-border-sage bg-white p-8 text-center text-sm text-ink-muted">
					No tasks matched this shift filter for {branchName}.
				</div>
			{:else}
				<div class="grid items-start gap-4 md:grid-cols-2">
					{#each filteredTemplates as tpl (tpl.id)}
						{@const logsToday = completionsByTemplate.get(tpl.id) ?? []}
						{@const latest = logsToday[0] ?? null}
						{@const isExpanded = expandedId === tpl.id}
						{@const obs = obligationsByTemplate.get(tpl.id) ?? []}
						{@const mySkill = mySkillByTemplate.get(tpl.id)}
						{@const myGrade = clampSkillGrade(mySkill?.grade ?? 0)}
						{@const myEval = evaluateInspectionRequirement({
							inspectionMode: normalizeInspectionMode(tpl.inspectionMode),
							skill: {
								grade: myGrade,
								turnsSinceInspection: mySkill?.turnsSinceInspection ?? 0,
								lastCompletedAt: mySkill?.lastCompletedAt ?? null
							},
							gradeTable: data.gradeTable
						})}
						<article
							class="overflow-hidden rounded-2xl border bg-white shadow-xs transition-colors {isExpanded
								? 'border-sage-accent ring-1 ring-sage-accent/20'
								: 'border-border-sage'}"
						>
							<div class="p-4 sm:p-5">
								<div class="flex items-start justify-between gap-2">
									<button
										type="button"
										onclick={() => toggleCard(tpl)}
										aria-expanded={isExpanded}
										class="min-w-0 flex-1 text-left"
									>
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="rounded-md bg-surface-tint px-2 py-0.5 text-[11px] font-semibold text-sage-accent">
												{tpl.category}
											</span>
											<span class="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
												{freqLabel(tpl.frequency)} · {typeLabel(tpl.checkType)}
											</span>
											{#each obs.slice(0, 2) as ob (ob.assignmentId)}
												<span class="rounded-md bg-pine-dark/90 px-2 py-0.5 text-[10px] font-semibold text-mint-soft">
													{formatObligationBadge(ob)}
												</span>
											{/each}
										</div>
										<h2 class="mt-2 text-base font-bold text-ink-primary">{tpl.title}</h2>
									</button>

									<div class="flex shrink-0 items-center gap-1.5">
										<button
											type="button"
											onclick={() => openTutorial(tpl, 'task')}
											aria-label={`Open guide for ${tpl.title}`}
											class="flex size-9 items-center justify-center rounded-xl border border-border-sage bg-surface-subtle text-sage-accent transition hover:bg-surface-tint"
										>
											<HelpCircle class="size-4" />
										</button>
										{#if latest}
											<StatusPill
												tone={latest.workflowStatus === 'rework_required'
													? 'critical'
													: statusTone(latest.status)}
												label={latest.workflowStatus === 'rework_required'
													? 'REWORK'
													: latest.status.toUpperCase()}
											/>
										{:else}
											<StatusPill tone="neutral" label="Due" />
										{/if}
									</div>
								</div>

								<!-- Skill & inspection hint strip -->
								<div class="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
									<span class="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-0.5 font-semibold text-ink-primary">
										<Award class="size-3 text-sage-accent" />
										{data.gradeTable[myGrade].shortLabel}
									</span>
									<span>
										{myEval.required
											? 'This run will be inspected'
											: 'Skip-lot exempt on this turn'}
									</span>
									{#if (tpl.inspectionPoints ?? []).length > 0}
										<span>· {tpl.inspectionPoints.length} inspection pts</span>
									{/if}
								</div>

								{#if latest}
									<div class="mt-3 rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
										<p class="font-medium text-ink-primary">
											Logged by <span class="font-semibold">{latest.completedByName}</span>
											{#if latest.numericValue !== null}
												— <span class="font-bold">{latest.numericValue}{tpl.unitLabel}</span>
											{/if}
										</p>
										{#if latest.workflowStatus === 'rework_required'}
											<p class="mt-0.5 font-semibold text-status-danger">
												Rework required — tap below to fix &amp; resubmit
											</p>
										{:else if latest.workflowStatus === 'awaiting_inspection'}
											<p class="mt-0.5 text-status-warn">
												Awaiting inspection sign-off
											</p>
										{:else if latest.verifiedByName}
											<p class="mt-0.5 text-status-pass">
												Inspected &amp; signed off by {latest.verifiedByName}
											</p>
										{:else}
											<p class="mt-0.5 text-status-pass">
												Completed (skip-lot exempt)
											</p>
										{/if}
									</div>
								{/if}

								<button
									type="button"
									onclick={() => toggleCard(tpl)}
									class="mt-3 flex min-h-10 w-full items-center justify-between rounded-xl bg-surface-tint/70 px-3.5 py-2 text-xs font-semibold text-sage-accent transition hover:bg-surface-tint"
								>
									<span>
										{#if isExpanded}
											Hide task form
										{:else if data.permissions.canLog}
											{latest ? 'Tap to log another run' : 'Tap to complete task'}
										{:else}
											Tap to view task details
										{/if}
									</span>
									<ChevronDown class="size-4 transition-transform duration-200 {isExpanded ? 'rotate-180' : ''}" />
								</button>
							</div>

							{#if isExpanded}
								<div class="border-t border-border-sage bg-surface-subtle/50 p-4 sm:p-5">
									{#if !data.permissions.canLog}
										<p class="text-xs text-ink-muted">Read-only view of task criteria.</p>
									{:else}
										<form method="POST" action="?/logCheck" use:enhance class="space-y-4">
											<input type="hidden" name="templateId" value={tpl.id} />
											<input type="hidden" name="checkDate" value={data.checkDate} />
											<input type="hidden" name="shiftPatternId" value={logShiftPatternId} />
											{#if reworkCompletionId}
												<input type="hidden" name="reworkOfCompletionId" value={reworkCompletionId} />
												<div class="rounded-xl border border-status-danger/30 bg-status-danger-soft px-3 py-2 text-xs font-semibold text-status-danger">
													Resubmitting rework — will route straight back to the inspection queue.
												</div>
											{/if}
											<input
												type="hidden"
												name="checklistResultsJson"
												value={JSON.stringify(logChecklistState)}
											/>

											{#if tpl.frequency === 'per_shift'}
												<div class="grid grid-cols-2 gap-2">
													<button
														type="button"
														onclick={() => (logShiftSlot = 'AM')}
														class="min-h-11 rounded-xl border text-xs font-bold transition {logShiftSlot === 'AM'
															? 'border-pine-dark bg-pine-dark text-white'
															: 'border-border-mid bg-white text-ink-primary'}"
													>
														AM Shift
													</button>
													<button
														type="button"
														onclick={() => (logShiftSlot = 'PM')}
														class="min-h-11 rounded-xl border text-xs font-bold transition {logShiftSlot === 'PM'
															? 'border-pine-dark bg-pine-dark text-white'
															: 'border-border-mid bg-white text-ink-primary'}"
													>
														PM Shift
													</button>
												</div>
												<input type="hidden" name="shiftSlot" value={logShiftSlot} />
											{:else}
												<input type="hidden" name="shiftSlot" value="ANY" />
											{/if}

											{#if tpl.checkType === 'numeric'}
												<div class="space-y-1.5">
													<Label for="log-numeric-{tpl.id}">
														Reading ({tpl.unitLabel || 'value'}) — Target {tpl.targetMin ?? '—'} to {tpl.targetMax ?? '—'}
													</Label>
													<Input
														id="log-numeric-{tpl.id}"
														name="numericValue"
														type="number"
														step="0.1"
														required
														bind:value={logNumericValue}
														class="h-11 bg-white text-base"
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
															Steps ({checklistCheckedCount} / {tpl.checklistItems.length})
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
															<label class="flex min-h-10 cursor-pointer items-center gap-3 rounded-xl border border-border-sage/60 px-3 py-2 text-xs transition hover:bg-surface-subtle">
																<input
																	type="checkbox"
																	bind:checked={logChecklistState[item]}
																	class="size-5 accent-sage-accent"
																/>
																<span class={logChecklistState[item] ? 'font-semibold text-ink-primary' : 'text-ink-muted'}>
																	{item}
																</span>
															</label>
														{/each}
													</div>
												</div>

												{#if !checklistAllChecked && !logIssueMode}
													<div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-sage bg-white px-3.5 py-2.5 text-xs">
														<span class="text-ink-muted">Tick all steps to pass, or report an issue.</span>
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
												{:else if !checklistAllChecked && logIssueMode}
													<div class="space-y-2 rounded-xl border border-status-warn/30 bg-status-warn-soft/50 p-3">
														<div class="flex items-center justify-between">
															<span class="text-xs font-bold text-pine-dark">Issue Severity</span>
															<button
																type="button"
																onclick={() => {
																	logIssueMode = false;
																	logStatus = 'pass';
																	logCorrectiveAction = '';
																}}
																class="text-xs text-ink-muted"
															>
																Cancel
															</button>
														</div>
														<select
															bind:value={logStatus}
															class="h-10 w-full rounded-xl border border-border-mid bg-white px-3 text-xs"
														>
															<option value="caution">Caution — Minor issue</option>
															<option value="fail">Fail — Action required</option>
														</select>
													</div>
												{/if}
												<input type="hidden" name="status" value={checklistPreviewStatus} />
											{:else}
												<div class="grid grid-cols-3 gap-2">
													<button
														type="button"
														onclick={() => (logStatus = 'pass')}
														class="min-h-11 rounded-xl border text-xs font-bold transition {logStatus === 'pass'
															? 'border-status-pass bg-status-pass text-white'
															: 'border-border-mid bg-white text-ink-primary'}"
													>
														Pass
													</button>
													<button
														type="button"
														onclick={() => (logStatus = 'caution')}
														class="min-h-11 rounded-xl border text-xs font-bold transition {logStatus === 'caution'
															? 'border-status-warn bg-status-warn text-white'
															: 'border-border-mid bg-white text-ink-primary'}"
													>
														Caution
													</button>
													<button
														type="button"
														onclick={() => (logStatus = 'fail')}
														class="min-h-11 rounded-xl border text-xs font-bold transition {logStatus === 'fail'
															? 'border-status-danger bg-status-danger text-white'
															: 'border-border-mid bg-white text-ink-primary'}"
													>
														Fail
													</button>
												</div>
												<input type="hidden" name="status" value={logStatus} />
											{/if}

											<!-- Pre-canned Quick Notes (1-tap mobile friction reducer) -->
											<div class="space-y-2">
												<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
													Quick Notes (tap to add)
												</p>
												<div class="flex flex-wrap gap-1.5">
													{#each quickNotesFor(tpl) as qn (qn)}
														<button
															type="button"
															onclick={() => appendQuickNote(qn)}
															class="min-h-9 rounded-full border border-border-mid bg-white px-3 py-1 text-xs font-medium text-ink-primary transition hover:border-sage-accent hover:bg-surface-tint"
														>
															+ {qn}
														</button>
													{/each}
												</div>
												<Input
													id="log-notes-{tpl.id}"
													name="notes"
													bind:value={logNotes}
													placeholder="Optional note..."
													class="h-10 bg-white"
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
												<Button
													type="button"
													variant="outline"
													onclick={() => toggleCard(tpl)}
													class="h-11 rounded-xl px-4"
												>
													Collapse
												</Button>
												<Button
													type="submit"
													disabled={tpl.checkType === 'checklist' && !checklistAllChecked && !logIssueMode}
													class="h-11 rounded-xl bg-sage-accent px-5 text-xs font-bold text-white hover:bg-sage-hover disabled:opacity-50"
												>
													{reworkCompletionId
														? 'Resubmit Rework'
														: logIssueMode && !checklistAllChecked
															? 'Log with Issue'
															: latest
																? 'Log Another Run'
																: 'Complete Task'}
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

		<!-- TAB 2: INSPECTION QUEUE (ONLY SHOWN TO MANAGERS OR GRADE 3 INSPECTORS) -->
		{#if data.canInspectAny}
			<Tabs.Content value="inspect">
				<InspectionQueuePanel
					currentUserId={data.currentUserId}
					awaitingCompletions={data.awaitingInspectionCompletions}
					recentCompletions={data.recentCompletions}
					templates={data.templates}
					skillsMatrix={data.skillsMatrix}
					inspectableTemplateIds={data.inspectableTemplateIds}
					gradeTable={data.gradeTable}
					onOpenTutorial={(tpl) => openTutorial(tpl, 'inspection')}
				/>
			</Tabs.Content>
		{/if}

		<!-- TAB 3: SKILLS MATRIX -->
		<Tabs.Content value="skills">
			<SkillsMatrixPanel
				currentUserId={data.currentUserId}
				canManage={data.permissions.canManageTemplates}
				templates={data.templates}
				mySkills={data.mySkills}
				skillsMatrix={data.skillsMatrix}
				branchStaff={data.branchStaff}
				gradeTable={data.gradeTable}
				onOpenTutorial={(tpl) => openTutorial(tpl, 'task')}
			/>
		</Tabs.Content>

		<!-- TAB 4: AUDIT HISTORY -->
		<Tabs.Content value="history">
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
								<th class="px-4 py-3">Date / Shift</th>
								<th class="px-4 py-3">Task</th>
								<th class="px-4 py-3">Outcome</th>
								<th class="px-4 py-3">Completed By</th>
								<th class="px-4 py-3">Notes / Inspection</th>
								<th class="px-4 py-3 text-right">Workflow</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each data.recentCompletions as row (row.id)}
								{@const tpl = templateById.get(row.templateId)}
								{@const rowInspections = data.inspectionsByCompletion[row.id] ?? []}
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
										{#if rowInspections[0]}
											<p class="mt-0.5 text-[11px] text-pine-mid">
												Inspected by {rowInspections[0].inspectorName} ({rowInspections[0].verdict})
											</p>
										{/if}
									</td>
									<td class="px-4 py-3 text-right">
										{#if row.workflowStatus === 'rework_required'}
											<StatusPill tone="critical" label="Rework Required" />
										{:else if row.workflowStatus === 'awaiting_inspection'}
											<StatusPill tone="caution" label="Awaiting Inspection" />
										{:else if row.verifiedAt}
											<StatusPill tone="pass" label={`Inspected · ${row.verifiedByName ?? ''}`} />
										{:else}
											<StatusPill tone="pass" label="Completed (Skip-Lot)" />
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

		<!-- TAB 5: MANAGE SHIFT PATTERNS, ASSIGNMENTS & TEMPLATES -->
		{#if data.permissions.canManageTemplates}
			<Tabs.Content value="manage">
				<TaskManagePanel
					{branchName}
					canScopeAllBranches={data.canScopeAllBranches}
					templates={data.templates}
					shiftPatterns={data.shiftPatterns}
					assignments={data.assignments}
					branchStaff={data.branchStaff}
					gradeTable={data.gradeTable}
					onOpenCreateTemplate={() => (createOpen = true)}
				/>
			</Tabs.Content>
		{/if}
	</Tabs.Root>
</div>

<!-- ANIMATED TUTORIAL MODAL -->
{#if tutorialTemplate}
	<TaskTutorialModal
		bind:open={tutorialOpen}
		mode={tutorialMode}
		templateId={tutorialTemplate.id}
		templateTitle={tutorialTemplate.title}
		isRefresher={tutorialIsRefresher}
		customSteps={tutorialTemplate.tutorialSteps ?? []}
		inspectionPoints={tutorialTemplate.inspectionPoints ?? []}
		onClose={() => (tutorialOpen = false)}
		onSeen={recordTutorialSeen}
	/>
{/if}

<!-- MODAL: CREATE TASK TEMPLATE -->
<Dialog.Root bind:open={createOpen}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">Add Task / Check Template</Dialog.Title>
			<Dialog.Description>
				Define a task, its inspection cadence, and the physical inspection points verified by managers or Grade 3 staff.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/createTemplate" use:enhance class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="tpl-title">Task Title</Label>
					<Input
						id="tpl-title"
						name="title"
						required
						placeholder="e.g. Clean Prep Fridge"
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
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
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
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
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
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="branch">{branchName} Only</option>
						{#if data.canScopeAllBranches}
							<option value="all">All Branches</option>
						{/if}
					</select>
				</div>
			</div>

			<div class="space-y-1.5">
				<Label for="tpl-imode">Inspection Mode</Label>
				<select
					id="tpl-imode"
					name="inspectionMode"
					class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
				>
					<option value="adaptive" selected>Adaptive (Skills Matrix Skip-Lot: 1:1 → 1:2 → 1:3 → 1:5)</option>
					<option value="always">Always Inspect (Mandatory every time)</option>
					<option value="none">No Routine Inspection</option>
				</select>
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
					<Label for="tpl-items">Checklist Steps (one per line)</Label>
					<Textarea
						id="tpl-items"
						name="checklistRaw"
						rows={3}
						placeholder="Remove food safely&#10;Sanitise shelves & gaskets&#10;Restock & check dates"
					/>
				</div>
			{/if}

			<div class="space-y-1.5">
				<Label for="tpl-points">Inspection Points (what inspector checks, one per line)</Label>
				<Textarea
					id="tpl-points"
					name="inspectionPointsRaw"
					rows={3}
					placeholder="Door gaskets clean & mould-free&#10;Shelves dry with zero spills&#10;All items covered and date-labelled"
				/>
			</div>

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
					Create Task
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
