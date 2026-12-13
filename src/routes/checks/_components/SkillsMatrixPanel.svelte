<script lang="ts">
	import { enhance } from '$app/forms';
	import { Award, CheckCircle2, HelpCircle, ShieldCheck, SlidersHorizontal } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import {
		clampSkillGrade,
		SKILL_GRADES,
		type SkillGrade,
		type SkillGradeMeta
	} from '#lib/domain/tasks';
	import type { CheckTemplateRow, StaffTaskSkillRow } from '#lib/server/db';
	import type { BranchStaffMember } from '#lib/server/stores/checks.store';

	interface Props {
		currentUserId: string;
		canManage: boolean;
		templates: CheckTemplateRow[];
		mySkills: StaffTaskSkillRow[];
		skillsMatrix: StaffTaskSkillRow[];
		branchStaff: BranchStaffMember[];
		gradeTable?: Record<SkillGrade, SkillGradeMeta>;
		onOpenTutorial: (template: CheckTemplateRow) => void;
	}

	let {
		currentUserId,
		canManage,
		templates,
		mySkills,
		skillsMatrix,
		branchStaff,
		gradeTable = SKILL_GRADES,
		onOpenTutorial
	}: Props = $props();

	let viewMode = $state<'mine' | 'team'>('mine');
	let overrideOpen = $state(false);
	let overrideStaff = $state<BranchStaffMember | null>(null);
	let overrideTemplate = $state<CheckTemplateRow | null>(null);
	let overrideGrade = $state<SkillGrade>(0);
	let overrideNote = $state('');

	const activeTemplates = $derived(templates.filter((t) => t.active));

	const mySkillMap = $derived.by(() => {
		const m = new Map<string, StaffTaskSkillRow>();
		for (const s of mySkills) m.set(s.templateId, s);
		return m;
	});

	const matrixMap = $derived.by(() => {
		const m = new Map<string, StaffTaskSkillRow>();
		for (const s of skillsMatrix) m.set(`${s.userId}:${s.templateId}`, s);
		return m;
	});

	function gradeBadgeClass(grade: SkillGrade): string {
		switch (grade) {
			case 3:
				return 'border-pine-light bg-pine-dark text-mint-soft';
			case 2:
				return 'border-status-pass/40 bg-status-pass-soft text-status-pass';
			case 1:
				return 'border-status-info/35 bg-status-info-soft text-status-info';
			default:
				return 'border-border-mid bg-surface-subtle text-ink-muted';
		}
	}

	function openOverride(staff: BranchStaffMember, tpl: CheckTemplateRow): void {
		const existing = matrixMap.get(`${staff.id}:${tpl.id}`);
		overrideStaff = staff;
		overrideTemplate = tpl;
		overrideGrade = clampSkillGrade(existing?.grade ?? 0);
		overrideNote = existing?.manualOverrideNote ?? '';
		overrideOpen = true;
	}
</script>

<div class="space-y-4">
	{#if canManage}
		<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-sage bg-white p-3 shadow-xs">
			<div class="flex items-center gap-1.5 rounded-xl bg-surface-subtle p-1">
				<button
					type="button"
					onclick={() => (viewMode = 'mine')}
					class="min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition {viewMode === 'mine'
						? 'bg-pine-dark text-white shadow-xs'
						: 'text-ink-muted hover:text-ink-primary'}"
				>
					My Progression
				</button>
				<button
					type="button"
					onclick={() => (viewMode = 'team')}
					class="min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition {viewMode === 'team'
						? 'bg-pine-dark text-white shadow-xs'
						: 'text-ink-muted hover:text-ink-primary'}"
				>
					Team Skills Matrix ({branchStaff.length})
				</button>
			</div>
			<p class="text-[11px] text-ink-muted">
				3 clean inspections advance a grade · Grade 3 unlocks peer inspection
			</p>
		</div>
	{/if}

	{#if viewMode === 'mine' || !canManage}
		<!-- Personal Mobile Progression Cards -->
		<div class="grid gap-3 sm:grid-cols-2">
			{#each activeTemplates as tpl (tpl.id)}
				{@const row = mySkillMap.get(tpl.id)}
				{@const grade = clampSkillGrade(row?.grade ?? 0)}
				{@const meta = gradeTable[grade]}
				{@const streak = row?.consecutiveClean ?? 0}
				{@const target = meta.cleanToPromote}
				{@const pct = target ? Math.min(100, Math.round((streak / target) * 100)) : 100}

				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<div class="flex items-start justify-between gap-2">
						<div>
							<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								{tpl.category}
							</p>
							<h3 class="mt-0.5 text-sm font-bold text-ink-primary">{tpl.title}</h3>
						</div>
						<span class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold {gradeBadgeClass(grade)}">
							<Award class="size-3" />
							{meta.shortLabel}
						</span>
					</div>

					<p class="mt-2 text-xs text-ink-muted">{meta.cadenceLabel}</p>

					<!-- Progress bar toward next grade -->
					<div class="mt-3 space-y-1.5">
						<div class="flex items-center justify-between text-[11px]">
							{#if target !== null}
								<span class="font-medium text-ink-primary">
									{streak} / {target} clean inspections to Grade {grade + 1}
								</span>
							{:else}
								<span class="inline-flex items-center gap-1 font-semibold text-status-pass">
									<ShieldCheck class="size-3.5" />
									Max Grade · Authorised to inspect teammates
								</span>
							{/if}
							<span class="text-ink-light tabular-nums">
								{row?.totalCompletions ?? 0} runs
							</span>
						</div>
						<div class="h-2 w-full overflow-hidden rounded-full bg-surface-tint">
							<div
								class="h-full rounded-full bg-sage-accent transition-all duration-300"
								style="width: {pct}%"
							></div>
						</div>
					</div>

					<div class="mt-3 flex items-center justify-between border-t border-border-sage pt-2.5 text-[11px] text-ink-muted">
						<span>
							{#if row?.turnsSinceInspection}
								Turns since audit: {row.turnsSinceInspection}
							{:else}
								Ready for next turn
							{/if}
						</span>
						<button
							type="button"
							onclick={() => onOpenTutorial(tpl)}
							class="inline-flex items-center gap-1 font-semibold text-sage-accent hover:underline"
						>
							<HelpCircle class="size-3.5" />
							Task Guide
						</button>
					</div>
				</div>
			{/each}
		</div>
	{:else}
		<!-- Manager Team × Task Skills Matrix -->
		<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead>
						<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
							<th class="sticky left-0 z-10 bg-table-head px-4 py-3">Team Member</th>
							{#each activeTemplates as tpl (tpl.id)}
								<th class="min-w-36 px-3 py-3">{tpl.title}</th>
							{/each}
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each branchStaff as member (member.id)}
							<tr class="hover:bg-surface-subtle/60">
								<td class="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-ink-primary">
									<p>{member.displayName}</p>
									<p class="text-[10px] font-normal text-ink-muted">
										{member.jobTitle || member.role}
										{member.id === currentUserId ? ' (You)' : ''}
									</p>
								</td>
								{#each activeTemplates as tpl (tpl.id)}
									{@const cell = matrixMap.get(`${member.id}:${tpl.id}`)}
									{@const grade = clampSkillGrade(cell?.grade ?? 0)}
									{@const meta = gradeTable[grade]}
									<td class="px-3 py-2.5">
										<button
											type="button"
											onclick={() => openOverride(member, tpl)}
											class="flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition hover:border-sage-accent {gradeBadgeClass(grade)}"
										>
											<div>
												<p class="text-[11px] font-bold">G{grade} · {meta.label.split(' ')[0]}</p>
												<p class="text-[10px] opacity-80">
													{#if meta.cleanToPromote !== null}
														{cell?.consecutiveClean ?? 0}/{meta.cleanToPromote} clean
													{:else}
														Inspector
													{/if}
												</p>
											</div>
											<SlidersHorizontal class="size-3 opacity-70" />
										</button>
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}
</div>

<Dialog.Root bind:open={overrideOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">Adjust Skill Grade</Dialog.Title>
			<Dialog.Description>
				{#if overrideStaff && overrideTemplate}
					Set {overrideStaff.displayName}’s grade for <strong>{overrideTemplate.title}</strong>.
				{/if}
			</Dialog.Description>
		</Dialog.Header>

		{#if overrideStaff && overrideTemplate}
			<form
				method="POST"
				action="?/setSkillGrade"
				use:enhance={() => {
					return async ({ update }) => {
						await update();
						overrideOpen = false;
					};
				}}
				class="space-y-4"
			>
				<input type="hidden" name="userId" value={overrideStaff.id} />
				<input type="hidden" name="templateId" value={overrideTemplate.id} />
				<input type="hidden" name="grade" value={overrideGrade} />

				<div class="grid gap-2">
					{#each [0, 1, 2, 3] as const as g (g)}
						{@const meta = gradeTable[g]}
						<button
							type="button"
							onclick={() => (overrideGrade = g)}
							class="flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition {overrideGrade === g
								? 'border-sage-accent bg-surface-tint ring-1 ring-sage-accent'
								: 'border-border-sage bg-white hover:bg-surface-subtle'}"
						>
							<div>
								<p class="font-bold text-ink-primary">{meta.shortLabel}</p>
								<p class="text-[11px] text-ink-muted">{meta.cadenceLabel}</p>
							</div>
							{#if overrideGrade === g}
								<CheckCircle2 class="size-4 text-sage-accent" />
							{/if}
						</button>
					{/each}
				</div>

				<div class="space-y-1.5">
					<Label for="grade-note" class="text-xs">Reason / Note (audited)</Label>
					<Input
						id="grade-note"
						name="note"
						bind:value={overrideNote}
						placeholder="e.g. Experienced hire sign-off"
					/>
				</div>

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (overrideOpen = false)}>
						Cancel
					</Button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Grade
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
