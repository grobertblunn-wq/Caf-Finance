<script lang="ts">
	import { enhance } from '$app/forms';
	import { Clock, Plus, Search, Settings2, Trash2, Users, X } from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import { Textarea } from '#lib/components/ui/textarea';
	import {
		DEFAULT_TASK_QUICK_NOTES,
		SKILL_GRADES,
		type AssignmentTargetType,
		type InspectionMode,
		type SkillGrade,
		type SkillGradeMeta
	} from '#lib/domain/tasks';
	import type {
		BranchStaffMember,
		CheckTemplateRow,
		ShiftPatternRow,
		StaffTaskSkillRow,
		TaskAssignmentRow
	} from '#lib/server/stores/checks.store';
	import SkillsMatrixPanel from './SkillsMatrixPanel.svelte';

	interface Props {
		currentUserId: string;
		branchName: string;
		canScopeAllBranches: boolean;
		templates: CheckTemplateRow[];
		shiftPatterns: ShiftPatternRow[];
		assignments: TaskAssignmentRow[];
		branchStaff: BranchStaffMember[];
		mySkills: StaffTaskSkillRow[];
		skillsMatrix: StaffTaskSkillRow[];
		gradeTable?: Record<SkillGrade, SkillGradeMeta>;
		onOpenCreateTemplate: () => void;
		onOpenTutorial: (template: CheckTemplateRow) => void;
	}

	let {
		currentUserId,
		branchName,
		canScopeAllBranches,
		templates,
		shiftPatterns,
		assignments,
		branchStaff,
		mySkills,
		skillsMatrix,
		gradeTable = SKILL_GRADES,
		onOpenCreateTemplate,
		onOpenTutorial
	}: Props = $props();

	let section = $state<'templates' | 'assignments' | 'patterns' | 'team_skills' | 'grades'>(
		'templates'
	);
	let assignTargetType = $state<AssignmentTargetType>('shift_pattern');

	// Edit template inspection criteria dialog
	let editOpen = $state(false);
	let editingTemplate = $state<CheckTemplateRow | null>(null);
	let editInspectionMode = $state<InspectionMode>('adaptive');
	let editInspectionPointsRaw = $state('');
	let editQuickNotesRaw = $state('');
	let editTutorialSteps = $state<Array<{ title: string; body: string; tip: string }>>([]);

	const serializedTutorialSteps = $derived(
		editTutorialSteps
			.filter((s) => s.title.trim() || s.body.trim())
			.map((s) => `${s.title.trim()} | ${s.body.trim()}${s.tip.trim() ? ` | ${s.tip.trim()}` : ''}`)
			.join('\n')
	);

	const templateMap = $derived(new Map(templates.map((t) => [t.id, t])));
	const patternMap = $derived(new Map(shiftPatterns.map((p) => [p.id, p])));
	const staffMap = $derived(new Map(branchStaff.map((s) => [s.id, s])));
	const activeTemplates = $derived(templates.filter((t) => t.active));
	const activePatterns = $derived(shiftPatterns.filter((p) => p.active));

	// Task list search & filters
	let taskSearch = $state('');
	let filterFrequency = $state<'all' | 'per_shift' | 'daily' | 'weekly' | 'monthly'>('all');
	let filterCategory = $state<string>('all');
	let filterStatus = $state<'all' | 'active' | 'archived'>('all');

	const templateCategories = $derived(
		Array.from(new Set(templates.map((t) => t.category).filter(Boolean))).sort((a, b) =>
			a.localeCompare(b)
		)
	);

	const filteredTemplates = $derived(
		templates.filter((tpl) => {
			if (filterFrequency !== 'all' && tpl.frequency !== filterFrequency) return false;
			if (filterCategory !== 'all' && tpl.category !== filterCategory) return false;
			if (filterStatus === 'active' && !tpl.active) return false;
			if (filterStatus === 'archived' && tpl.active) return false;
			const q = taskSearch.trim().toLowerCase();
			if (q) {
				const haystack = `${tpl.title} ${tpl.category} ${tpl.frequency}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		})
	);

	const hasActiveTaskFilters = $derived(
		Boolean(taskSearch.trim()) ||
			filterFrequency !== 'all' ||
			filterCategory !== 'all' ||
			filterStatus !== 'all'
	);

	function resetTaskFilters(): void {
		taskSearch = '';
		filterFrequency = 'all';
		filterCategory = 'all';
		filterStatus = 'all';
	}

	const ROLE_OPTIONS = ['Manager', 'Supervisor', 'Keyholder', 'Barista', 'Server', 'Kitchen', 'Cleaner'];

	function openEditTemplate(tpl: CheckTemplateRow): void {
		editingTemplate = tpl;
		editInspectionMode = (tpl.inspectionMode as InspectionMode) ?? 'adaptive';
		editInspectionPointsRaw = (tpl.inspectionPoints ?? []).map((p) => p.label).join('\n');
		editQuickNotesRaw =
			(tpl.quickNotes ?? []).length > 0
				? (tpl.quickNotes ?? []).join('\n')
				: DEFAULT_TASK_QUICK_NOTES.join('\n');
		editTutorialSteps = (tpl.tutorialSteps ?? []).map((s) => ({
			title: s.title,
			body: s.body,
			tip: s.tip ?? ''
		}));
		editOpen = true;
	}

	function addTutorialStep(): void {
		editTutorialSteps = [...editTutorialSteps, { title: '', body: '', tip: '' }];
	}

	function removeTutorialStep(index: number): void {
		editTutorialSteps = editTutorialSteps.filter((_, i) => i !== index);
	}

	function describeAssignment(a: TaskAssignmentRow): string {
		const pat = a.shiftPatternId ? patternMap.get(a.shiftPatternId) : undefined;
		const person = a.assignedUserId ? staffMap.get(a.assignedUserId) : undefined;
		switch (a.targetType) {
			case 'individual':
				return `Individual: ${person?.displayName ?? 'Staff'}`;
			case 'shift_role':
				return `${pat?.name ?? 'Shift'} · Role: ${a.roleLabel}`;
			case 'role':
				return `Role: ${a.roleLabel} (any shift)`;
			default:
				return `Shift: ${pat ? `${pat.name} (${pat.startTime}–${pat.endTime})` : 'Any'}`;
		}
	}
</script>

<div class="space-y-4">
	<!-- Sub-navigation pills -->
	<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-sage bg-white p-2.5 shadow-xs">
		<div class="flex flex-wrap gap-1.5">
			<button
				type="button"
				onclick={() => (section = 'templates')}
				class="min-h-10 rounded-xl px-3.5 py-2 text-xs font-semibold transition {section === 'templates'
					? 'bg-pine-dark text-white'
					: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
			>
				Tasks ({templates.length})
			</button>
			<button
				type="button"
				onclick={() => (section = 'assignments')}
				class="min-h-10 rounded-xl px-3.5 py-2 text-xs font-semibold transition {section === 'assignments'
					? 'bg-pine-dark text-white'
					: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
			>
				Assignments ({assignments.length})
			</button>
			<button
				type="button"
				onclick={() => (section = 'patterns')}
				class="min-h-10 rounded-xl px-3.5 py-2 text-xs font-semibold transition {section === 'patterns'
					? 'bg-pine-dark text-white'
					: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
			>
				Shifts ({shiftPatterns.length})
			</button>
			<button
				type="button"
				onclick={() => (section = 'team_skills')}
				class="min-h-10 rounded-xl px-3.5 py-2 text-xs font-semibold transition {section === 'team_skills'
					? 'bg-pine-dark text-white'
					: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
			>
				Team Skills
			</button>
			<button
				type="button"
				onclick={() => (section = 'grades')}
				class="min-h-10 rounded-xl px-3.5 py-2 text-xs font-semibold transition {section === 'grades'
					? 'bg-pine-dark text-white'
					: 'bg-surface-subtle text-ink-muted hover:text-ink-primary'}"
			>
				Inspection Schedule
			</button>
		</div>

		<Button
			type="button"
			size="sm"
			onclick={onOpenCreateTemplate}
			class="h-10 rounded-xl bg-sage-accent px-4 text-xs font-semibold text-white hover:bg-sage-hover"
		>
			<Plus class="mr-1.5 size-4" />
			New Task
		</Button>
	</div>

	{#if section === 'assignments'}
		<!-- ASSIGN TASKS TO SHIFT PATTERN / ROLE / INDIVIDUAL -->
		<div class="grid gap-4 lg:grid-cols-5">
			<form
				method="POST"
				action="?/createAssignment"
				use:enhance
				class="space-y-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs lg:col-span-2"
			>
				<h3 class="flex items-center gap-2 text-sm font-bold text-ink-primary">
					<Users class="size-4 text-sage-accent" />
					Assign Task to Shift, Role, or Person
				</h3>

				<div class="space-y-1.5">
					<Label for="asg-template" class="text-xs">Task</Label>
					<select
						id="asg-template"
						name="templateId"
						required
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						{#each activeTemplates as tpl (tpl.id)}
							<option value={tpl.id}>{tpl.title}</option>
						{/each}
					</select>
				</div>

				<div class="space-y-1.5">
					<Label for="asg-target" class="text-xs">Assign To</Label>
					<select
						id="asg-target"
						name="targetType"
						bind:value={assignTargetType}
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="shift_pattern">Shift (e.g. Open / Close)</option>
						<option value="shift_role">Shift + Role</option>
						<option value="role">Role (Any Shift)</option>
						<option value="individual">Specific Team Member</option>
					</select>
				</div>

				{#if assignTargetType === 'shift_pattern' || assignTargetType === 'shift_role'}
					<div class="space-y-1.5">
						<Label for="asg-pattern" class="text-xs">Shift</Label>
						<select
							id="asg-pattern"
							name="shiftPatternId"
							class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
						>
							{#each activePatterns as pat (pat.id)}
								<option value={pat.id}>{pat.name} ({pat.startTime}–{pat.endTime})</option>
							{/each}
						</select>
					</div>
				{/if}

				{#if assignTargetType === 'role' || assignTargetType === 'shift_role'}
					<div class="space-y-1.5">
						<Label for="asg-role" class="text-xs">Staff Role</Label>
						<select
							id="asg-role"
							name="roleLabel"
							class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
						>
							{#each ROLE_OPTIONS as r (r)}
								<option value={r}>{r}</option>
							{/each}
						</select>
					</div>
				{/if}

				{#if assignTargetType === 'individual'}
					<div class="space-y-1.5">
						<Label for="asg-user" class="text-xs">Team Member</Label>
						<select
							id="asg-user"
							name="assignedUserId"
							class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
						>
							{#each branchStaff as member (member.id)}
								<option value={member.id}>
									{member.displayName} ({member.jobTitle || member.role})
								</option>
							{/each}
						</select>
					</div>
				{/if}

				<Button
					type="submit"
					class="h-10 w-full rounded-xl bg-sage-accent text-xs font-semibold text-white hover:bg-sage-hover"
				>
					Add Assignment
				</Button>
			</form>

			<div class="space-y-2.5 lg:col-span-3">
				{#each assignments as asg (asg.id)}
					{@const tpl = templateMap.get(asg.templateId)}
					<div class="flex items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs">
						<div class="min-w-0 flex-1">
							<div class="flex items-center gap-2">
								<p class="truncate text-sm font-bold text-ink-primary">
									{tpl?.title ?? 'Task'}
								</p>
								<StatusPill
									tone={asg.active ? 'pass' : 'neutral'}
									label={asg.active ? 'Active' : 'Paused'}
								/>
							</div>
							<p class="mt-0.5 text-xs text-ink-muted">{describeAssignment(asg)}</p>
						</div>

						<div class="flex shrink-0 items-center gap-1.5">
							<form method="POST" action="?/toggleAssignment" use:enhance>
								<input type="hidden" name="assignmentId" value={asg.id} />
								<input type="hidden" name="active" value={String(!asg.active)} />
								<Button type="submit" variant="outline" size="sm" class="h-8 text-[11px]">
									{asg.active ? 'Pause' : 'Resume'}
								</Button>
							</form>
							<form method="POST" action="?/deleteAssignment" use:enhance>
								<input type="hidden" name="assignmentId" value={asg.id} />
								<Button
									type="submit"
									variant="outline"
									size="sm"
									class="h-8 border-status-danger/40 text-[11px] text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
								>
									<Trash2 class="size-3.5" />
								</Button>
							</form>
						</div>
					</div>
				{:else}
					<div class="rounded-2xl border border-dashed border-border-mid bg-white p-6 text-center text-xs text-ink-muted">
						No task assignments created yet for {branchName}. Assign tasks to Open, Mid, Close, roles, or individuals on the left.
					</div>
				{/each}
			</div>
		</div>
	{:else if section === 'patterns'}
		<!-- SHIFT PATTERNS -->
		<div class="grid gap-4 lg:grid-cols-5">
			<form
				method="POST"
				action="?/createShiftPattern"
				use:enhance
				class="space-y-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs lg:col-span-2"
			>
				<h3 class="flex items-center gap-2 text-sm font-bold text-ink-primary">
					<Clock class="size-4 text-sage-accent" />
					Add Shift
				</h3>

				<div class="grid grid-cols-3 gap-2">
					<div class="space-y-1">
						<Label for="sp-code" class="text-xs">Code</Label>
						<Input id="sp-code" name="code" required placeholder="WKND" class="uppercase" />
					</div>
					<div class="col-span-2 space-y-1">
						<Label for="sp-name" class="text-xs">Name</Label>
						<Input id="sp-name" name="name" required placeholder="Weekend Brunch" />
					</div>
				</div>

				<div class="grid grid-cols-2 gap-2">
					<div class="space-y-1">
						<Label for="sp-start" class="text-xs">Start Time</Label>
						<Input id="sp-start" name="startTime" type="time" value="08:00" />
					</div>
					<div class="space-y-1">
						<Label for="sp-end" class="text-xs">End Time</Label>
						<Input id="sp-end" name="endTime" type="time" value="14:00" />
					</div>
				</div>

				<div class="space-y-1">
					<Label for="sp-scope" class="text-xs">Scope</Label>
					<select
						id="sp-scope"
						name="scope"
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="branch">{branchName} Only</option>
						{#if canScopeAllBranches}
							<option value="all">All Branches</option>
						{/if}
					</select>
				</div>

				<Button
					type="submit"
					class="h-10 w-full rounded-xl bg-sage-accent text-xs font-semibold text-white hover:bg-sage-hover"
				>
					Create Shift
				</Button>
			</form>

			<div class="space-y-2.5 lg:col-span-3">
				{#each shiftPatterns as pat (pat.id)}
					<div class="flex items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs">
						<div>
							<div class="flex items-center gap-2">
								<span class="rounded-md bg-pine-dark px-2 py-0.5 text-[10px] font-bold text-mint-soft">
									{pat.code}
								</span>
								<p class="text-sm font-bold text-ink-primary">{pat.name}</p>
								<StatusPill
									tone={pat.active ? 'pass' : 'neutral'}
									label={pat.active ? 'Active' : 'Paused'}
								/>
							</div>
							<p class="mt-0.5 text-xs text-ink-muted">
								{pat.startTime} – {pat.endTime} · {pat.branchId ? branchName : 'All Branches'}
							</p>
						</div>

						<div class="flex items-center gap-1.5">
							<form method="POST" action="?/toggleShiftPattern" use:enhance>
								<input type="hidden" name="patternId" value={pat.id} />
								<input type="hidden" name="active" value={String(!pat.active)} />
								<Button type="submit" variant="outline" size="sm" class="h-8 text-[11px]">
									{pat.active ? 'Pause' : 'Enable'}
								</Button>
							</form>
							<form method="POST" action="?/deleteShiftPattern" use:enhance>
								<input type="hidden" name="patternId" value={pat.id} />
								<Button
									type="submit"
									variant="outline"
									size="sm"
									class="h-8 border-status-danger/40 text-[11px] text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
								>
									<Trash2 class="size-3.5" />
								</Button>
							</form>
						</div>
					</div>
				{/each}
			</div>
		</div>
	{:else if section === 'templates'}
		<!-- TASKS & INSPECTION CRITERIA -->
		<div class="space-y-3">
			<!-- Search & Filter Bar -->
			<div class="flex flex-col gap-2.5 rounded-2xl border border-border-sage bg-white p-3 shadow-xs sm:flex-row sm:flex-wrap sm:items-center">
				<div class="relative min-w-0 flex-1 sm:min-w-52">
					<Search class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light" />
					<input
						type="search"
						bind:value={taskSearch}
						placeholder="Search tasks by title, category, or frequency..."
						class="h-9 w-full rounded-xl border border-border-sage bg-surface-subtle pr-3 pl-8.5 text-xs text-ink-primary placeholder:text-ink-light focus:border-sage-accent focus:bg-white focus:outline-none"
					/>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<select
						bind:value={filterFrequency}
						aria-label="Filter by frequency"
						class="h-9 rounded-xl border border-border-sage bg-surface-subtle px-3 text-xs font-medium text-ink-primary focus:border-sage-accent focus:bg-white focus:outline-none"
					>
						<option value="all">All frequencies</option>
						<option value="per_shift">Per shift</option>
						<option value="daily">Daily</option>
						<option value="weekly">Weekly</option>
						<option value="monthly">Monthly</option>
					</select>

					<select
						bind:value={filterCategory}
						aria-label="Filter by category"
						class="h-9 rounded-xl border border-border-sage bg-surface-subtle px-3 text-xs font-medium text-ink-primary focus:border-sage-accent focus:bg-white focus:outline-none"
					>
						<option value="all">All categories</option>
						{#each templateCategories as cat (cat)}
							<option value={cat}>{cat}</option>
						{/each}
					</select>

					<select
						bind:value={filterStatus}
						aria-label="Filter by status"
						class="h-9 rounded-xl border border-border-sage bg-surface-subtle px-3 text-xs font-medium text-ink-primary focus:border-sage-accent focus:bg-white focus:outline-none"
					>
						<option value="all">All statuses</option>
						<option value="active">Active only</option>
						<option value="archived">Archived only</option>
					</select>

					{#if hasActiveTaskFilters}
						<button
							type="button"
							onclick={resetTaskFilters}
							class="inline-flex h-9 items-center gap-1 rounded-xl border border-border-sage bg-white px-2.5 text-xs font-semibold text-ink-muted transition hover:bg-surface-subtle hover:text-ink-primary"
						>
							<X class="size-3.5" />
							Clear
						</button>
					{/if}
				</div>
			</div>

			{#if hasActiveTaskFilters}
				<p class="px-1 text-xs text-ink-muted">
					Showing <strong class="text-ink-primary">{filteredTemplates.length}</strong> of {templates.length} tasks
				</p>
			{/if}

			{#if filteredTemplates.length === 0}
				<div class="rounded-2xl border border-dashed border-border-sage bg-white p-8 text-center">
					<p class="text-sm font-semibold text-ink-primary">No tasks match your filters</p>
					<p class="mt-1 text-xs text-ink-muted">
						Try clearing your search or switching frequency/category filters.
					</p>
					{#if hasActiveTaskFilters}
						<Button
							type="button"
							variant="outline"
							size="sm"
							onclick={resetTaskFilters}
							class="mt-3 h-8 text-xs"
						>
							Reset filters
						</Button>
					{/if}
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each filteredTemplates as tpl (tpl.id)}
				<div class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
					<div class="space-y-1">
						<div class="flex flex-wrap items-center gap-2">
							<h3 class="text-sm font-bold text-ink-primary">{tpl.title}</h3>
							<StatusPill tone={tpl.active ? 'pass' : 'neutral'} label={tpl.active ? 'Active' : 'Archived'} />
							<StatusPill
								tone={tpl.inspectionMode === 'always' ? 'caution' : tpl.inspectionMode === 'none' ? 'neutral' : 'info'}
								label={tpl.inspectionMode === 'always' ? 'Every time' : tpl.inspectionMode === 'none' ? 'No check' : 'By skill'}
							/>
						</div>
						<p class="text-xs text-ink-muted">
							{tpl.category} · {tpl.frequency} · {(tpl.inspectionPoints ?? []).length} check points · {tpl.branchId ? branchName : 'All Branches'}
						</p>
					</div>

					<div class="flex flex-wrap items-center gap-1.5">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onclick={() => openEditTemplate(tpl)}
							class="h-8 border-sage-accent/45 text-[11px] text-ink-primary hover:bg-surface-tint"
						>
							<Settings2 class="mr-1 size-3.5" />
							Edit Checks &amp; Guide
						</Button>
						<form method="POST" action="?/toggleTemplate" use:enhance>
							<input type="hidden" name="templateId" value={tpl.id} />
							<input type="hidden" name="active" value={String(!tpl.active)} />
							<Button type="submit" variant="outline" size="sm" class="h-8 text-[11px]">
								{tpl.active ? 'Archive' : 'Activate'}
							</Button>
						</form>
						<form method="POST" action="?/deleteTemplate" use:enhance>
							<input type="hidden" name="templateId" value={tpl.id} />
							<Button
								type="submit"
								variant="outline"
								size="sm"
								class="h-8 border-status-danger/40 text-[11px] text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
							>
								<Trash2 class="size-3.5" />
							</Button>
						</form>
					</div>
				</div>
					{/each}
				</div>
			{/if}
		</div>
	{:else if section === 'team_skills'}
		<SkillsMatrixPanel
			{currentUserId}
			canManage={true}
			{templates}
			{mySkills}
			{skillsMatrix}
			{branchStaff}
			{gradeTable}
			{onOpenTutorial}
		/>
	{:else}
		<!-- CONFIGURABLE SKILL GRADE INTERVALS -->
		<form
			method="POST"
			action="?/saveGradeConfig"
			use:enhance
			class="space-y-4 rounded-2xl border border-border-sage bg-white p-5 shadow-xs"
		>
			<h3 class="text-sm font-bold text-ink-primary">
				How Often Each Skill Level Is Inspected
			</h3>

			<div class="grid gap-3 sm:grid-cols-2">
				{#each [0, 1, 2, 3] as const as g (g)}
					{@const meta = gradeTable[g]}
					<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-4">
						<div class="flex items-center justify-between gap-2">
							<p class="text-xs font-bold text-pine-dark">{meta.shortLabel}</p>
							{#if g === 3}
								<StatusPill tone="pass" label="Can inspect others" />
							{/if}
						</div>

						<div class="grid grid-cols-2 gap-3">
							<div class="space-y-1">
								<Label for="cadence-{g}" class="text-[11px]">Inspect every (times)</Label>
								<Input
									id="cadence-{g}"
									name="cadence_{g}"
									type="number"
									min="1"
									max="30"
									value={meta.cadence}
									class="h-10 bg-white"
								/>
							</div>

							<div class="space-y-1">
								{#if g < 3}
									<Label for="promote-{g}" class="text-[11px]">Passes to level up</Label>
									<Input
										id="promote-{g}"
										name="promote_{g}"
										type="number"
										min="1"
										max="20"
										value={meta.cleanToPromote ?? 3}
										class="h-10 bg-white"
									/>
								{:else}
									<Label class="text-[11px]">Level</Label>
									<div class="flex h-10 items-center rounded-lg border border-border-sage bg-white/70 px-3 text-[11px] font-medium text-ink-muted">
										Top level
									</div>
								{/if}
							</div>
						</div>
					</div>
				{/each}
			</div>

			<div class="flex flex-wrap items-center justify-end gap-2 border-t border-border-sage pt-3">
				<Button
					type="submit"
					name="reset"
					value="true"
					variant="outline"
					class="h-10 rounded-xl text-xs"
				>
					Reset
				</Button>
				<Button
					type="submit"
					class="h-10 rounded-xl bg-sage-accent px-5 text-xs font-semibold text-white hover:bg-sage-hover"
				>
					Save Schedule
				</Button>
			</div>
		</form>
	{/if}
</div>

<!-- EDIT TASK CHECKS & GUIDE -->
<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">
				{editingTemplate?.title}
			</Dialog.Title>
		</Dialog.Header>

		{#if editingTemplate}
			<form
				method="POST"
				action="?/updateTemplate"
				use:enhance={() => {
					return async ({ update }) => {
						await update();
						editOpen = false;
					};
				}}
				class="space-y-4"
			>
				<input type="hidden" name="templateId" value={editingTemplate.id} />

				<div class="space-y-1.5">
					<Label for="edit-mode" class="text-xs">How often to inspect</Label>
					<select
						id="edit-mode"
						name="inspectionMode"
						bind:value={editInspectionMode}
						class="h-10 w-full rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
					>
						<option value="adaptive">Based on staff skill</option>
						<option value="always">Every time</option>
						<option value="none">No inspection</option>
					</select>
				</div>

				<div class="space-y-1.5">
					<Label for="edit-pts" class="text-xs">What the inspector checks (one per line)</Label>
					<Textarea
						id="edit-pts"
						name="inspectionPointsRaw"
						bind:value={editInspectionPointsRaw}
						rows={4}
						placeholder="Door seals wiped & mould-free&#10;Shelves sanitised and dry&#10;All items dated & covered"
					/>
				</div>

				<div class="space-y-1.5">
					<Label for="edit-notes" class="text-xs">Quick-tap notes for staff (one per line)</Label>
					<Textarea
						id="edit-notes"
						name="quickNotesRaw"
						bind:value={editQuickNotesRaw}
						rows={3}
					/>
				</div>

				<div class="space-y-2">
					<div class="flex items-center justify-between gap-2">
						<Label class="text-xs">Step-by-step guide (optional)</Label>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onclick={addTutorialStep}
							class="h-7 rounded-lg px-2.5 text-[11px]"
						>
							<Plus class="mr-1 size-3" />
							Add Step
						</Button>
					</div>
					<input type="hidden" name="tutorialStepsRaw" value={serializedTutorialSteps} />
					{#if editTutorialSteps.length === 0}
						<p class="rounded-xl border border-dashed border-border-mid bg-surface-subtle px-3 py-2.5 text-xs text-ink-muted">
							No custom steps yet. Click Add Step to build a guide.
						</p>
					{:else}
						<div class="space-y-2">
							{#each editTutorialSteps as step, idx (idx)}
								<div class="space-y-2 rounded-xl border border-border-sage bg-surface-subtle p-3">
									<div class="flex items-center justify-between gap-2">
										<span class="text-[11px] font-bold text-pine-dark">Step {idx + 1}</span>
										<button
											type="button"
											onclick={() => removeTutorialStep(idx)}
											aria-label={`Remove step ${idx + 1}`}
											class="text-ink-muted transition hover:text-status-danger"
										>
											<X class="size-3.5" />
										</button>
									</div>
									<Input
										bind:value={step.title}
										placeholder="Step title (e.g. Clear & empty shelf-by-shelf)"
										class="h-9 bg-white text-xs"
									/>
									<Input
										bind:value={step.body}
										placeholder="What to do (e.g. Move dairy into backup chiller first)"
										class="h-9 bg-white text-xs"
									/>
									<Input
										bind:value={step.tip}
										placeholder="Tip (optional, e.g. Never leave stock at room temp)"
										class="h-9 bg-white text-xs"
									/>
								</div>
							{/each}
						</div>
					{/if}
				</div>

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (editOpen = false)}>Cancel</Button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Criteria
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
