<script lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		AlertTriangle,
		ArrowLeft,
		ArrowRight,
		Award,
		Camera,
		CheckCircle2,
		ChevronDown,
		ClipboardCheck,
		Download,
		HelpCircle,
		History,
		Printer,
		RotateCcw,
		SlidersHorizontal,
		UserCheck
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import { Textarea } from '#lib/components/ui/textarea';
	import { evaluateTempStatus } from '#lib/domain/calculations';
	import {
		clampSkillGrade,
		classifyQuickNote,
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
	type ViewMode = 'tasks' | 'inspect' | 'setup' | 'my_skills' | 'history';

	let viewMode = $state<ViewMode>('tasks');
	let shiftFilter = $state<string>('all');

	// Inline expandable task card state
	let expandedId = $state<string | null>(null);
	let reworkCompletionId = $state<string | null>(null);
	let logIssueMode = $state(false);
	let logShiftSlot = $state<'ANY' | 'AM' | 'PM'>('ANY');
	let logShiftPatternId = $state<string>('');
	let logStatus = $state<'pass' | 'caution' | 'fail'>('pass');
	let logNumericValue = $state('');
	let logColdTemps = $state<Record<string, string>>({});
	let logChecklistState = $state<Record<string, boolean>>({});
	let logNotes = $state('');
	let logCorrectiveAction = $state('');
	let historyTaskFilter = $state('');

	// Create template modal state
	let createOpen = $state(false);
	let newCheckType = $state<'pass_fail' | 'numeric' | 'checklist' | 'cold_storage'>('pass_fail');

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

	$effect(() => {
		if (viewMode === 'inspect' && !data.canInspectAny) viewMode = 'tasks';
		if (viewMode === 'setup' && !data.permissions.canManageTemplates) viewMode = 'tasks';
	});

	const branchName = $derived(data.branch?.name ?? data.branchId);
	const activeTemplates = $derived(data.templates.filter((t) => t.active));
	const activePatterns = $derived(data.shiftPatterns.filter((p) => p.active));
	const templateById = $derived(new Map(data.templates.map((t) => [t.id, t])));
	const expandedTemplate = $derived(activeTemplates.find((t) => t.id === expandedId) ?? null);
	const showPrimarySwitcher = $derived(data.canInspectAny || data.permissions.canManageTemplates);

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
		if (!expandedTemplate) return false;
		if (expandedTemplate.checkType === 'cold_storage') {
			return coldStorageHasIssue || logIssueMode;
		}
		if (!expandedTemplate.requiresCorrectiveAction) return false;
		if (expandedTemplate.checkType === 'numeric') return numericOutOfRange;
		if (expandedTemplate.checkType === 'checklist') return logIssueMode;
		return logStatus !== 'pass' || logIssueMode;
	});

	const coldStorageHasIssue = $derived.by(() => {
		if (!expandedTemplate || expandedTemplate.checkType !== 'cold_storage') return false;
		for (const unit of data.coldUnits) {
			const raw = (logColdTemps[unit.id] ?? '').trim();
			if (!raw) continue;
			const val = Number(raw);
			if (!Number.isFinite(val)) continue;
			const st = evaluateTempStatus(
				{
					type: unit.type,
					targetMax: Number(unit.targetMax),
					criticalLimit: Number(unit.criticalLimit)
				},
				val
			);
			if (st !== 'pass') return true;
		}
		return false;
	});

	interface TaskLoaderAction {
		title: string;
		description: string;
		ctaLabel: string;
		href: string;
		secondaryLabel?: string;
		secondaryHref?: string;
	}

	function getTaskLoaderAction(tpl: CheckTemplate): TaskLoaderAction | null {
		const t = tpl.title.toLowerCase();
		if (
			data.permissions.canWdb &&
			t.includes('closing') &&
			(t.includes('lock-up') || t.includes('lockup') || t.includes('till') || t.includes('sanitise'))
		) {
			return {
				title: 'End-of-Day Till Z-Read & Receipts',
				description:
					"Scan the till Z-read receipt to auto-fill today's closing figures, or snap any petty cash receipts.",
				ctaLabel: 'Scan Z-Read Receipt',
				href: `/wdb?tab=close&date=${data.checkDate}&scan=1`,
				secondaryLabel: 'Receipts & Invoices',
				secondaryHref: '/import?tab=daily'
			};
		}
		if (
			data.permissions.canWdb &&
			(t.includes('invoice') || t.includes('petty cash') || t.includes('trading'))
		) {
			return {
				title: 'Receipts & Supplier Invoices',
				description:
					'Snap photos or upload PDFs of petty cash receipts and supplier delivery notes to extract figures automatically.',
				ctaLabel: 'Open Receipt & Invoice Scanner',
				href: '/import?tab=daily'
			};
		}
		if (t.includes('bank statement') || (t.includes('bank') && t.includes('reconcil'))) {
			return {
				title: 'Multi-Format Bank Statement Importer',
				description:
					'Upload RBS, Starling, TSB, or generic UK bank exports (CSV, OFX, QIF, or PDF) for automatic classification and 0p reconciliation.',
				ctaLabel: 'Import Bank Statement',
				href: '/import?tab=bank'
			};
		}
		if (t.includes('payroll')) {
			return {
				title: 'Payroll Summary Scanner',
				description:
					'Upload your monthly BrightPay, Sage, or Xero payroll summary PDF to extract gross pay, employer NI, pension, and staff lines.',
				ctaLabel: 'Scan Payroll Summary',
				href: '/import?tab=payroll'
			};
		}
		if (t.includes('menu') && (t.includes('cost') || t.includes('margin') || t.includes('price'))) {
			return {
				title: 'Bulk Menu & Costings Importer',
				description:
					'Paste updated supplier prices from Excel/Google Sheets or upload a CSV to bulk-update menu margins.',
				ctaLabel: 'Bulk Update Menu Costings',
				href: '/import?tab=menu'
			};
		}
		return null;
	}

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
		if (template.checkType === 'cold_storage') {
			const slot: 'AM' | 'PM' = template.title.toLowerCase().includes('pm') ? 'PM' : 'AM';
			logShiftSlot = slot;
			const prefill: Record<string, string> = {};
			for (const unit of data.coldUnits) {
				const existing = data.todayTempReadings.find(
					(r) => r.unitId === unit.id && r.shift === slot
				);
				prefill[unit.id] = existing ? String(existing.tempC) : '';
			}
			logColdTemps = prefill;
		} else {
			logShiftSlot = template.frequency === 'per_shift' ? 'AM' : 'ANY';
			logColdTemps = {};
		}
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

	function triggerQuickIssue(issueText: string, severity: 'caution' | 'fail'): void {
		logIssueMode = true;
		logStatus = severity;
		const current = logCorrectiveAction.trim();
		if (!current) {
			logCorrectiveAction = issueText;
		} else if (!current.includes(issueText)) {
			logCorrectiveAction = `${current}; ${issueText}`;
		}
	}

	function splitQuickChips(tpl: CheckTemplate): {
		notes: string[];
		issues: Array<{ label: string; severity: 'caution' | 'fail' }>;
	} {
		const all = quickNotesFor(tpl);
		const notes: string[] = [];
		const issues: Array<{ label: string; severity: 'caution' | 'fail' }> = [];
		for (const item of all) {
			const kind = classifyQuickNote(item);
			if (kind === 'note') notes.push(item);
			else issues.push({ label: item, severity: kind });
		}
		return { notes, issues };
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
			return ob.assignedStaffName ? `For ${ob.assignedStaffName}` : 'Individual';
		}
		if (ob.targetType === 'shift_role') {
			return `${ob.shiftPatternCode ?? 'Shift'} · ${ob.roleLabel}`;
		}
		if (ob.targetType === 'role') {
			return ob.roleLabel;
		}
		return ob.shiftPatternName ?? ob.shiftPatternCode ?? 'Shift';
	}
</script>


<div class="mx-auto max-w-5xl space-y-4 pb-24 lg:pb-8">
	<!-- Calm Compact Top Bar -->
	<header class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-lg font-bold tracking-tight text-pine-dark sm:text-xl">Shift Tasks</h1>
			<p class="text-xs text-ink-muted">
				{branchName} ·
				<span class="font-semibold text-ink-primary">
					{data.summary.completedTodayCount} / {data.summary.totalActiveTemplates}
				</span>
				done today ({formatUKDate(data.checkDate)})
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
				class="h-9 rounded-xl border border-border-mid bg-surface-subtle px-2.5 text-xs font-semibold text-ink-primary"
			/>

			<button
				type="button"
				onclick={() => (viewMode = viewMode === 'my_skills' ? 'tasks' : 'my_skills')}
				class="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition {viewMode === 'my_skills'
					? 'border-pine-dark bg-pine-dark text-white'
					: 'border-border-mid bg-surface-subtle text-ink-primary hover:bg-surface-tint'}"
			>
				<Award class="size-3.5" />
				<span>My Skills</span>
			</button>

			<button
				type="button"
				onclick={() => (viewMode = viewMode === 'history' ? 'tasks' : 'history')}
				class="inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition {viewMode === 'history'
					? 'border-pine-dark bg-pine-dark text-white'
					: 'border-border-mid bg-surface-subtle text-ink-primary hover:bg-surface-tint'}"
			>
				<History class="size-3.5" />
				<span>History</span>
			</button>
		</div>
	</header>

	{#if form?.error}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-danger/50 bg-status-danger-soft p-3.5 text-xs font-medium text-ink-primary"
			role="alert"
		>
			<AlertCircle class="mt-0.5 size-4 shrink-0 text-status-danger" />
			<span>{form.error}</span>
		</div>
	{/if}

	{#if form?.success}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-pass/45 bg-status-pass-soft p-3.5 text-xs font-medium text-ink-primary"
			role="status"
		>
			<CheckCircle2 class="mt-0.5 size-4 shrink-0 text-status-pass" />
			<span>{form.success}</span>
		</div>
	{/if}

	<!-- Clear 3-Mode Primary Switcher (only shown if user can Inspect or Manage) -->
	{#if showPrimarySwitcher && (viewMode === 'tasks' || viewMode === 'inspect' || viewMode === 'setup')}
		<nav
			aria-label="Task workspace mode"
			class="grid gap-1.5 rounded-2xl border border-border-sage bg-surface-subtle p-1.5 {data.canInspectAny && data.permissions.canManageTemplates
				? 'grid-cols-3'
				: 'grid-cols-2'}"
		>
			<button
				type="button"
				onclick={() => (viewMode = 'tasks')}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {viewMode === 'tasks'
					? 'bg-pine-dark text-white shadow-xs'
					: 'text-ink-muted hover:text-ink-primary'}"
			>
				<ClipboardCheck class="size-4" />
				<span>Do Tasks</span>
			</button>

			{#if data.canInspectAny}
				<button
					type="button"
					onclick={() => (viewMode = 'inspect')}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {viewMode === 'inspect'
						? 'bg-pine-dark text-white shadow-xs'
						: 'text-ink-muted hover:text-ink-primary'}"
				>
					<UserCheck class="size-4" />
					<span>Inspect</span>
					{#if data.awaitingInspectionCompletions.length > 0}
						<span
							class="rounded-full px-1.5 py-0.5 text-[10px] font-bold {viewMode === 'inspect'
								? 'bg-mint-soft text-pine-dark'
								: 'border border-status-warn/50 bg-status-warn-soft text-ink-primary'}"
						>
							{data.awaitingInspectionCompletions.length}
						</span>
					{/if}
				</button>
			{/if}

			{#if data.permissions.canManageTemplates}
				<button
					type="button"
					onclick={() => (viewMode = 'setup')}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {viewMode === 'setup'
						? 'bg-pine-dark text-white shadow-xs'
						: 'text-ink-muted hover:text-ink-primary'}"
				>
					<SlidersHorizontal class="size-4" />
					<span>Manager Setup</span>
				</button>
			{/if}
		</nav>
	{/if}

	<!-- MODE 1: DO TASKS (WORKER EXECUTION) -->
	{#if viewMode === 'tasks'}
		{#if data.reworkCompletions.length > 0}
			<div class="rounded-2xl border border-status-danger/50 bg-status-danger-soft p-4">
				<div class="flex items-start gap-2.5">
					<AlertTriangle class="mt-0.5 size-5 shrink-0 text-status-danger" />
					<div class="min-w-0 flex-1 space-y-2">
						<p class="text-sm font-bold text-ink-primary">
							{data.reworkCompletions.length} task{data.reworkCompletions.length === 1 ? '' : 's'} sent back for rework
						</p>
						{#each data.reworkCompletions as rw (rw.id)}
							{@const rwTpl = templateById.get(rw.templateId)}
							{@const latestInsp = (data.inspectionsByCompletion[rw.id] ?? [])[0]}
							<div class="flex flex-col gap-2 rounded-xl border border-status-danger/35 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
								<div class="text-xs">
									<p class="font-bold text-ink-primary">
										{rwTpl?.title ?? 'Task'} · <span class="text-ink-muted">{rw.completedByName}</span>
									</p>
									{#if latestInsp}
										<p class="mt-0.5 font-medium text-ink-primary">
											{latestInsp.inspectorName}: {[...latestInsp.selectedPresets, latestInsp.notes].filter(Boolean).join(' · ') || 'Rework required'}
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
		{/if}

		<!-- Shift Pattern Filter Chips -->
		<div class="flex items-center gap-1.5 overflow-x-auto pb-1">
			<button
				type="button"
				onclick={() => (shiftFilter = 'all')}
				class="min-h-9 shrink-0 rounded-full border px-3.5 py-1 text-xs font-semibold transition {shiftFilter === 'all'
					? 'border-pine-dark bg-pine-dark text-white'
					: 'border-border-sage bg-white text-ink-muted hover:text-ink-primary'}"
			>
				All ({activeTemplates.length})
			</button>
			<button
				type="button"
				onclick={() => (shiftFilter = 'mine')}
				class="min-h-9 shrink-0 rounded-full border px-3.5 py-1 text-xs font-semibold transition {shiftFilter === 'mine'
					? 'border-pine-dark bg-pine-dark text-white'
					: 'border-border-sage bg-white text-ink-muted hover:text-ink-primary'}"
			>
				My Shift
			</button>
			{#each activePatterns as pat (pat.id)}
				<button
					type="button"
					onclick={() => (shiftFilter = pat.id)}
					class="min-h-9 shrink-0 rounded-full border px-3.5 py-1 text-xs font-semibold transition {shiftFilter === pat.id
						? 'border-pine-dark bg-pine-dark text-white'
						: 'border-border-sage bg-white text-ink-muted hover:text-ink-primary'}"
				>
					{pat.name}
				</button>
			{/each}
		</div>

		{#if filteredTemplates.length === 0}
			<div class="rounded-2xl border border-border-sage bg-white p-8 text-center text-sm text-ink-muted">
				No tasks scheduled for this shift filter.
			</div>
		{:else}
			<div class="space-y-3">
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
						class="overflow-hidden rounded-2xl border bg-white shadow-xs transition {isExpanded
							? 'border-sage-accent ring-2 ring-sage-accent/20'
							: 'border-border-sage'}"
					>
						<button
							type="button"
							onclick={() => toggleCard(tpl)}
							aria-expanded={isExpanded}
							class="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-surface-subtle/40"
						>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-1.5">
									{#each obs.slice(0, 2) as ob (ob.assignmentId)}
										<span class="rounded-md border border-border-sage bg-surface-tint px-2 py-0.5 text-[10px] font-bold text-ink-primary">
											{formatObligationBadge(ob)}
										</span>
									{/each}
									<span class="text-[11px] font-medium text-ink-muted">
										{data.gradeTable[myGrade].shortLabel}
										{#if myEval.required}
											· Will be inspected
										{/if}
									</span>
								</div>

								<h2 class="mt-1 text-base font-bold text-ink-primary">{tpl.title}</h2>

								{#if latest}
									<p class="mt-0.5 text-xs text-ink-muted">
										{latest.completedByName}
										{#if latest.workflowStatus === 'awaiting_inspection'}
											· <span class="font-medium text-ink-primary">Awaiting inspection</span>
										{:else if latest.workflowStatus === 'rework_required'}
											· <span class="font-semibold text-status-danger">Needs rework</span>
										{:else if latest.verifiedByName}
											· <span class="text-status-pass">Inspected by {latest.verifiedByName}</span>
										{:else}
											· <span class="text-status-pass">Done</span>
										{/if}
									</p>
								{/if}
							</div>

							<div class="flex shrink-0 items-center gap-2.5">
								{#if latest}
									<StatusPill
										tone={latest.workflowStatus === 'rework_required'
											? 'critical'
											: latest.workflowStatus === 'awaiting_inspection'
												? 'caution'
												: statusTone(latest.status)}
										label={latest.workflowStatus === 'rework_required'
											? 'Rework'
											: latest.workflowStatus === 'awaiting_inspection'
												? 'Inspect'
												: latest.status.toUpperCase()}
									/>
								{:else}
									<StatusPill tone="neutral" label="Due" />
								{/if}

								<ChevronDown
									class="size-4 text-ink-muted transition-transform duration-200 {isExpanded ? 'rotate-180 text-sage-accent' : ''}"
								/>
							</div>
						</button>

						{#if isExpanded}
							{@const chips = splitQuickChips(tpl)}
							<div class="border-t border-border-sage bg-surface-subtle/60 p-4">
								<div class="mb-3 flex items-center justify-end">
									<button
										type="button"
										onclick={() => openTutorial(tpl, 'task')}
										class="inline-flex items-center gap-1 text-xs font-semibold text-sage-accent hover:underline"
									>
										<HelpCircle class="size-3.5" />
										How to do this
									</button>
								</div>
								{#if getTaskLoaderAction(tpl)}
									{@const loaderAction = getTaskLoaderAction(tpl)!}
									<div class="mb-4 flex flex-col gap-3 rounded-xl border border-sage-accent/35 bg-surface-tint p-3.5 sm:flex-row sm:items-center sm:justify-between">
										<div class="flex items-start gap-2.5">
											<span class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-pine-dark text-mint-soft">
												<Camera class="size-4" />
											</span>
											<div class="min-w-0">
												<p class="text-xs font-bold text-pine-dark">{loaderAction.title}</p>
												<p class="mt-0.5 text-[11px] text-ink-muted">
													{loaderAction.description}
												</p>
											</div>
										</div>
										<div class="flex flex-wrap items-center gap-2">
											{#if loaderAction.secondaryHref && loaderAction.secondaryLabel}
												<a
													href={loaderAction.secondaryHref}
													class="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-sage-accent/40 bg-white px-3 py-2 text-xs font-semibold text-pine-dark transition hover:bg-surface-subtle"
												>
													<span>{loaderAction.secondaryLabel}</span>
												</a>
											{/if}
											<a
												href={loaderAction.href}
												class="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-bold text-white transition hover:bg-sage-hover"
											>
												<Camera class="size-3.5" />
												<span>{loaderAction.ctaLabel}</span>
												<ArrowRight class="size-3.5" />
											</a>
										</div>
									</div>
								{/if}
								{#if !data.permissions.canLog}
									<p class="text-xs text-ink-muted">Read-only view of task criteria.</p>
								{:else if tpl.checkType === 'cold_storage'}
									<form method="POST" action="?/logColdStorageTask" use:enhance class="space-y-4">
										<input type="hidden" name="templateId" value={tpl.id} />
										<input type="hidden" name="checkDate" value={data.checkDate} />
										<input type="hidden" name="shiftPatternId" value={logShiftPatternId} />
										<input type="hidden" name="shiftSlot" value={logShiftSlot} />
										{#if reworkCompletionId}
											<input type="hidden" name="reworkOfCompletionId" value={reworkCompletionId} />
										{/if}

										<div class="space-y-2">
											{#each data.coldUnits as unit (unit.id)}
												{@const rawVal = (logColdTemps[unit.id] ?? '').trim()}
												{@const numVal = rawVal !== '' ? Number(rawVal) : Number.NaN}
												{@const unitStatus = Number.isFinite(numVal)
													? evaluateTempStatus(
															{
																type: unit.type,
																targetMax: Number(unit.targetMax),
																criticalLimit: Number(unit.criticalLimit)
															},
															numVal
														)
													: null}
												<div class="flex items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-2.5 {unitStatus === 'critical'
													? 'border-status-danger/50'
													: unitStatus === 'caution'
														? 'border-status-warn/50'
														: 'border-border-sage'}">
													<div class="min-w-0 flex-1">
														<p class="text-xs font-bold text-ink-primary">
															{unit.code} · {unit.name}
														</p>
														<p class="text-[11px] text-ink-muted">
															Target {unit.targetMin} to {unit.targetMax}°C
															{#if unitStatus === 'critical'}
																· <span class="font-bold text-status-danger">Above limit</span>
															{:else if unitStatus === 'caution'}
																· <span class="font-bold text-ink-primary underline decoration-status-warn decoration-2 underline-offset-2">Warm</span>
															{:else if unitStatus === 'pass'}
																· <span class="font-semibold text-status-pass">OK</span>
															{/if}
														</p>
													</div>
													<div class="flex shrink-0 items-center gap-1.5">
														<Input
															name="unit_{unit.id}"
															type="number"
															step="0.1"
															placeholder="°C"
															bind:value={logColdTemps[unit.id]}
															class="h-10 w-24 bg-surface-subtle text-right font-mono text-sm"
														/>
														<span class="text-xs font-semibold text-ink-muted">°C</span>
													</div>
												</div>
											{:else}
												<p class="rounded-xl border border-border-sage bg-white p-3 text-xs text-ink-muted">
													No cold units configured for {branchName}.
												</p>
											{/each}
										</div>

										{#if chips.issues.length > 0}
											<div class="space-y-1.5">
												<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
													Report an Issue (1-tap)
												</p>
												<div class="flex flex-wrap gap-1.5">
													{#each chips.issues as iss (iss.label)}
														<button
															type="button"
															onclick={() => triggerQuickIssue(iss.label, iss.severity)}
															class="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold text-ink-primary transition {iss.severity === 'fail'
																? 'border-status-danger/55 bg-status-danger-soft hover:border-status-danger'
																: 'border-status-warn/60 bg-status-warn-soft hover:border-status-warn'}"
														>
															<span
																class="size-2 shrink-0 rounded-full {iss.severity === 'fail'
																	? 'bg-status-danger'
																	: 'bg-status-warn'}"
															></span>
															<span>{iss.label}</span>
														</button>
													{/each}
												</div>
											</div>
										{/if}

										{#if chips.notes.length > 0}
											<div class="space-y-1.5">
												<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
													Quick Notes
												</p>
												<div class="flex flex-wrap gap-1.5">
													{#each chips.notes as qn (qn)}
														<button
															type="button"
															onclick={() => appendQuickNote(qn)}
															class="min-h-9 rounded-full border border-border-mid bg-white px-3 py-1 text-xs font-medium text-ink-primary transition hover:border-sage-accent hover:bg-surface-tint"
														>
															+ {qn}
														</button>
													{/each}
												</div>
											</div>
										{/if}

										<Input
											name="notes"
											bind:value={logNotes}
											placeholder="Optional note..."
											class="h-10 bg-white"
										/>

										{#if needsCorrectiveAction}
											<div class="space-y-1.5 rounded-xl border border-status-danger/50 bg-status-danger-soft p-3">
												<Label for="log-ca-{tpl.id}" class="text-xs font-semibold text-ink-primary">
													Issue / Corrective Action (alerts manager)
												</Label>
												<Textarea
													id="log-ca-{tpl.id}"
													name="correctiveAction"
													required
													rows={2}
													bind:value={logCorrectiveAction}
													placeholder="Describe what happened and action taken..."
													class="bg-white"
												/>
											</div>
										{/if}

										<div class="flex items-center justify-end gap-2 pt-1">
											<Button type="button" variant="outline" onclick={() => toggleCard(tpl)} class="h-11 rounded-xl px-4">
												Cancel
											</Button>
											<Button type="submit" class="h-11 rounded-xl bg-sage-accent px-5 text-xs font-bold text-white hover:bg-sage-hover">
												Save {logShiftSlot} Temps
											</Button>
										</div>
									</form>
								{:else}
									<form method="POST" action="?/logCheck" use:enhance class="space-y-4">
										<input type="hidden" name="templateId" value={tpl.id} />
										<input type="hidden" name="checkDate" value={data.checkDate} />
										<input type="hidden" name="shiftPatternId" value={logShiftPatternId} />
										{#if reworkCompletionId}
											<input type="hidden" name="reworkOfCompletionId" value={reworkCompletionId} />
											<div class="rounded-xl border border-status-danger/50 bg-status-danger-soft px-3 py-2 text-xs font-semibold text-ink-primary">
												Resubmitting rework — routes straight back to inspection.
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
													<p class="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
														<span
															class="size-2 rounded-full {numericOutOfRange ? 'bg-status-danger' : 'bg-status-pass'}"
														></span>
														<span>{numericOutOfRange ? 'Outside target range' : 'Within target range'}</span>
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
														class="font-semibold text-ink-primary underline decoration-status-warn decoration-2 underline-offset-2 hover:text-pine-dark"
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
														? 'border-status-warn bg-status-warn-soft text-ink-primary ring-2 ring-status-warn/45'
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

										<!-- Pre-canned Issue Reports & Quick Notes -->
										{#if chips.issues.length > 0}
											<div class="space-y-1.5">
												<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
													Report an Issue (1-tap)
												</p>
												<div class="flex flex-wrap gap-1.5">
													{#each chips.issues as iss (iss.label)}
														<button
															type="button"
															onclick={() => triggerQuickIssue(iss.label, iss.severity)}
															class="inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold text-ink-primary transition {iss.severity === 'fail'
																? 'border-status-danger/55 bg-status-danger-soft hover:border-status-danger'
																: 'border-status-warn/60 bg-status-warn-soft hover:border-status-warn'}"
														>
															<span
																class="size-2 shrink-0 rounded-full {iss.severity === 'fail'
																	? 'bg-status-danger'
																	: 'bg-status-warn'}"
															></span>
															<span>{iss.label}</span>
														</button>
													{/each}
												</div>
											</div>
										{/if}

										<div class="space-y-2">
											<p class="text-[11px] font-semibold tracking-wider text-ink-muted uppercase">
												Quick Notes
											</p>
											<div class="flex flex-wrap gap-1.5">
												{#each chips.notes as qn (qn)}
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
											<div class="space-y-1.5 rounded-xl border border-status-danger/50 bg-status-danger-soft p-3">
												<Label for="log-ca-{tpl.id}" class="text-xs font-semibold text-ink-primary">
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

										<div class="flex items-center justify-end gap-2 pt-1">
											<Button
												type="button"
												variant="outline"
												onclick={() => toggleCard(tpl)}
												class="h-11 rounded-xl px-4"
											>
												Cancel
											</Button>
											<Button
												type="submit"
												disabled={tpl.checkType === 'checklist' && !checklistAllChecked && !logIssueMode}
												class="h-11 rounded-xl bg-sage-accent px-5 text-xs font-bold text-white hover:bg-sage-hover disabled:opacity-50"
											>
												{reworkCompletionId
													? 'Resubmit Rework'
													: logIssueMode || logStatus !== 'pass'
														? 'Submit & Report Issue'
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

	<!-- MODE 2: INSPECT QUEUE -->
	{:else if viewMode === 'inspect' && data.canInspectAny}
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

	<!-- MODE 3: MANAGER SETUP -->
	{:else if viewMode === 'setup' && data.permissions.canManageTemplates}
		{#if orphanedObligations.length > 0}
			<div class="rounded-2xl border border-status-warn/55 bg-status-warn-soft px-4 py-3 text-xs text-ink-primary">
				<p class="font-bold">
					Assigned person is off today:
				</p>
				<p class="mt-0.5 text-ink-primary">
					{orphanedObligations.map((o) => `${templateById.get(o.templateId)?.title ?? 'Task'} (${o.orphanReason})`).join(' · ')}
				</p>
			</div>
		{/if}

		<TaskManagePanel
			currentUserId={data.currentUserId}
			{branchName}
			canScopeAllBranches={data.canScopeAllBranches}
			templates={data.templates}
			shiftPatterns={data.shiftPatterns}
			assignments={data.assignments}
			branchStaff={data.branchStaff}
			mySkills={data.mySkills}
			skillsMatrix={data.skillsMatrix}
			gradeTable={data.gradeTable}
			onOpenCreateTemplate={() => (createOpen = true)}
			onOpenTutorial={(tpl) => openTutorial(tpl, 'task')}
		/>

	<!-- SUB-VIEW: MY SKILLS -->
	{:else if viewMode === 'my_skills'}
		<div class="flex items-center justify-between">
			<button
				type="button"
				onclick={() => (viewMode = 'tasks')}
				class="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-accent hover:underline"
			>
				<ArrowLeft class="size-3.5" />
				Back to Tasks
			</button>
		</div>

		<SkillsMatrixPanel
			currentUserId={data.currentUserId}
			canManage={false}
			templates={data.templates}
			mySkills={data.mySkills}
			skillsMatrix={data.skillsMatrix}
			branchStaff={data.branchStaff}
			gradeTable={data.gradeTable}
			onOpenTutorial={(tpl) => openTutorial(tpl, 'task')}
		/>

	<!-- SUB-VIEW: AUDIT HISTORY & AUTHORITY REPORTS -->
	{:else if viewMode === 'history'}
		<div class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
			<button
				type="button"
				onclick={() => (viewMode = 'tasks')}
				class="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-accent hover:underline"
			>
				<ArrowLeft class="size-3.5" />
				Back to Tasks
			</button>

			<div class="flex flex-wrap items-center gap-2">
				<select
					aria-label="Filter audit report by task"
					bind:value={historyTaskFilter}
					class="h-9 rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
				>
					<option value="">All Tasks</option>
					{#each data.templates as tpl (tpl.id)}
						<option value={tpl.id}>{tpl.title}</option>
					{/each}
				</select>

				<details class="relative">
					<summary
						class="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-xl border border-sage-accent/50 bg-white px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
					>
						<span>Export / Print ▾</span>
					</summary>
					<div class="absolute right-0 z-20 mt-2 w-48 space-y-1 rounded-xl border border-[#D5E2DC] bg-white p-1.5 shadow-lg">
						<a
							href={`/checks/print${historyTaskFilter ? `?templateId=${encodeURIComponent(historyTaskFilter)}` : ''}`}
							class="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#17221D] hover:bg-[#EAF2EE]"
						>
							<Printer class="size-3.5 text-[#2E6F56]" />
							<span>Print Audit Report</span>
						</a>
						<a
							href={`/api/export/checks?branch=${encodeURIComponent(data.branchId)}${historyTaskFilter ? `&templateId=${encodeURIComponent(historyTaskFilter)}` : ''}`}
							class="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#17221D] hover:bg-[#EAF2EE]"
						>
							<Download class="size-3.5 text-[#2E6F56]" />
							<span>Export CSV</span>
						</a>
					</div>
				</details>
			</div>
		</div>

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
						{#each data.recentCompletions.filter((r) => !historyTaskFilter || r.templateId === historyTaskFilter) as row (row.id)}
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
									<p class="text-[11px] text-ink-muted">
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
										<StatusPill tone="pass" label="Done" />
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
	{/if}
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
			<Dialog.Title class="text-pine-dark">New Task</Dialog.Title>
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
						<option value="cold_storage">Cold Storage Temps</option>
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
				<Label for="tpl-imode">How often to inspect</Label>
				<select
					id="tpl-imode"
					name="inspectionMode"
					class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
				>
					<option value="adaptive" selected>Based on staff skill</option>
					<option value="always">Every time</option>
					<option value="none">No inspection</option>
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
