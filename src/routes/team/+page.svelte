<script lang="ts">
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import {
		AlertCircle,
		Check,
		CheckCircle2,
		Crown,
		Download,
		KeyRound,
		Lock,
		Minus,
		Pencil,
		Search,
		Shield,
		ShieldCheck,
		Trash2,
		UserCheck,
		UserPlus,
		Users,
		UserX
	} from '@lucide/svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import * as Tabs from '#lib/components/ui/tabs';
	import {
		CONTRACT_TYPES,
		CONTRACT_TYPE_LABELS
	} from '#lib/domain/rota-ai';
	import { DAY_KEYS, type AppRole, type AuditSeverity, type BranchScope } from '#lib/domain/types';
	import { ROTA_ROLE_PRESETS } from '../rota/_components/rota-helpers';
	import { formatUKDate } from '#lib/format';
	import { canManageTargetUser } from '#lib/permissions';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type TeamUser = PageProps['data']['users'][number];

	let activeTab = $derived<'members' | 'audit' | 'matrix'>(data.initialTab);
	let searchQuery = $state('');
	let roleFilter = $state<'all' | AppRole>('all');
	let branchFilter = $state<'all' | BranchScope>('all');

	// Dialog states
	let createOpen = $state(false);
	let createRole = $state<AppRole>('staff');
	let createBranch = $derived<BranchScope>(
		data.user && data.user.branchAccess !== 'all' ? data.user.branchAccess : data.activeBranch
	);

	let editTarget = $state<TeamUser | null>(null);
	let editRole = $state<AppRole>('staff');
	let editBranch = $state<BranchScope>('');

	let resetTarget = $state<TeamUser | null>(null);
	let deleteTarget = $state<TeamUser | null>(null);

	$effect(() => {
		if (form?.success) {
			createOpen = false;
			editTarget = null;
			resetTarget = null;
			deleteTarget = null;
		}
	});

	const currentUser = $derived(data.user);
	const isAdmin = $derived(currentUser?.role === 'admin');

	const filteredUsers = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return data.users.filter((u) => {
			if (roleFilter !== 'all' && u.role !== roleFilter) return false;
			if (branchFilter !== 'all' && u.branchAccess !== branchFilter) return false;
			if (q) {
				const haystack = `${u.name} ${u.displayName} ${u.email} ${u.jobTitle}`.toLowerCase();
				if (!haystack.includes(q)) return false;
			}
			return true;
		});
	});

	const totalCount = $derived(data.users.length);
	const activeCount = $derived(data.users.filter((u) => u.active).length);
	const leadershipCount = $derived(
		data.users.filter((u) => u.role === 'admin' || u.role === 'manager').length
	);
	const staffCount = $derived(data.users.filter((u) => u.role === 'staff').length);

	const auditExportUrl = $derived.by(() => {
		const params = new SvelteURLSearchParams({ format: 'csv' });
		if (data.auditFilters.severity) params.set('severity', data.auditFilters.severity);
		if (data.auditFilters.branch) params.set('branch', data.auditFilters.branch);
		if (data.auditFilters.q) params.set('q', data.auditFilters.q);
		return `/api/export/audit-logs?${params.toString()}`;
	});

	const financePermOptions = [
		{ key: 'pnl', label: '1. P&L Overview' },
		{ key: 'wdbAnalytics', label: '2. Historical WDB Analytics' },
		{ key: 'menu', label: '3. Menu & Margin' },
		{ key: 'forecast', label: '4. 12-Month Forecast' },
		{ key: 'hypothetical', label: '5. Hypothetical Scenarios' },
		{ key: 'debt', label: '6. Debt & Liabilities' },
		{ key: 'drivers', label: '7. Key Cost Drivers' },
		{ key: 'payroll', label: '8. Payroll & Workforce' },
		{ key: 'suppliers', label: '9. Supplier Tracker' },
		{ key: 'ledger', label: '10. Bank Ledger' },
		{ key: 'bookkeeping', label: '11. Bookkeeping (Read)' },
		{ key: 'audit', label: '12. Statements & Audit' }
	] as const;

	interface MatrixRow {
		module: string;
		capability: string;
		admin: 'full' | 'scoped' | 'none';
		manager: 'full' | 'scoped' | 'none';
		staff: 'full' | 'scoped' | 'none';
		note?: string;
	}

	const permissionsMatrix: readonly MatrixRow[] = [
		{
			module: 'Fridge & Freezer',
			capability: 'Log AM/PM Temps & HACCP Corrective Actions',
			admin: 'full',
			manager: 'scoped',
			staff: 'scoped',
			note: 'Branch-scoped for Manager & Staff'
		},
		{
			module: 'Fridge & Freezer',
			capability: 'Weekly EHO Manager Verification & Unit Renaming',
			admin: 'full',
			manager: 'scoped',
			staff: 'none'
		},
		{
			module: 'H&S Manual',
			capability: 'Read 10-Section Handbook & Take Randomized Quizzes',
			admin: 'full',
			manager: 'full',
			staff: 'full'
		},
		{
			module: 'Staff Sign-Off',
			capability: 'Submit Induction Declaration',
			admin: 'full',
			manager: 'scoped',
			staff: 'scoped'
		},
		{
			module: 'Staff Sign-Off',
			capability: 'Verify Branch Induction Records',
			admin: 'full',
			manager: 'scoped',
			staff: 'none'
		},
		{
			module: 'Staff Rota',
			capability: 'View Weekly Schedule Board',
			admin: 'full',
			manager: 'scoped',
			staff: 'scoped',
			note: 'Read-only board for Staff'
		},
		{
			module: 'Staff Rota',
			capability: 'Edit Shifts, Forecast/Actual Hours & Copy Week',
			admin: 'full',
			manager: 'scoped',
			staff: 'none'
		},
		{
			module: 'Weekly Day Book',
			capability: 'Edit 7-Tab WDB, Cash Recon, Petty Cash & Stock GP%',
			admin: 'full',
			manager: 'scoped',
			staff: 'none'
		},
		{
			module: 'Business & Finance',
			capability: 'Tab 2: Historical Daily Ops & Rota Analytics',
			admin: 'full',
			manager: 'scoped',
			staff: 'none'
		},
		{
			module: 'Business & Finance',
			capability: 'Tabs 1, 3–12: P&L, Menu, Forecast, Debt, Payroll, Ledger',
			admin: 'full',
			manager: 'scoped',
			staff: 'none',
			note: 'Manager per-tab access only if granted by Admin'
		},
		{
			module: 'Bookkeeping & Audit',
			capability: 'Post Manual Journal Entries & Import RBS Bank CSV',
			admin: 'full',
			manager: 'none',
			staff: 'none',
			note: 'Strictly Owner / Admin only'
		},
		{
			module: 'Team & Roles',
			capability: 'Create, Edit & Deactivate Staff Accounts & Password Resets',
			admin: 'full',
			manager: 'none',
			staff: 'none',
			note: 'Reserved for Owner / Admin'
		},
		{
			module: 'Team & Roles',
			capability: 'Manage Managers / Admins, Delete Users & Security Audit Log',
			admin: 'full',
			manager: 'none',
			staff: 'none'
		}
	];

	function canManage(target: TeamUser): boolean {
		if (!currentUser) return false;
		return canManageTargetUser(currentUser, target);
	}

	function isLastActiveAdmin(target: TeamUser): boolean {
		return target.role === 'admin' && target.active && data.activeAdminCount <= 1;
	}

	function openEdit(user: TeamUser): void {
		editTarget = user;
		editRole = user.role;
		editBranch = user.branchAccess;
	}

	function roleBadgeTone(role: AppRole): 'info' | 'pass' | 'neutral' {
		if (role === 'admin') return 'info';
		if (role === 'manager') return 'pass';
		return 'neutral';
	}

	function roleDisplay(role: AppRole): string {
		if (role === 'admin') return 'Owner / Admin';
		if (role === 'manager') return 'Café Manager';
		return 'Staff';
	}

	function branchDisplay(scope: BranchScope): string {
		if (scope === 'all') return 'All Branches';
		return data.branches.find((b) => b.id === scope)?.name ?? scope;
	}

	function severityTone(sev: AuditSeverity): 'info' | 'caution' | 'critical' | 'pass' {
		if (sev === 'security') return 'critical';
		if (sev === 'warning') return 'caution';
		if (sev === 'admin') return 'pass';
		return 'info';
	}
</script>


<div class="space-y-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<p class="text-xs font-semibold tracking-wider text-mint-soft uppercase">
					Team &amp; Access Controls
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-white">Team &amp; Roles</h1>
				<p class="mt-1 text-sm text-mint-soft">
					{#if isAdmin}
						Full Owner / Admin control over all branch accounts, finance tab grants, and the
						security audit trail.
					{:else}
						Branch Manager access — create and manage Staff accounts within your assigned branch
						scope.
					{/if}
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2.5">
				<a
					href="/api/export/team?format=csv"
					class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
				>
					<Download class="size-3.5" />
					<span>Export Team CSV</span>
				</a>

				<Button
					type="button"
					onclick={() => {
						createRole = 'staff';
						createOpen = true;
					}}
					class="bg-sage-accent text-white hover:bg-sage-hover"
				>
					<UserPlus class="size-4" />
					<span>Add Team Member</span>
				</Button>
			</div>
		</div>
	</section>

	<!-- Flash Feedback Banner -->
	{#if form?.success}
		<div
			class="flex items-center gap-2.5 rounded-xl border border-status-pass/45 bg-status-pass-soft px-4 py-3 text-sm font-medium text-ink-primary"
			role="status"
		>
			<CheckCircle2 class="size-4 shrink-0 text-status-pass" />
			<span>{form.success}</span>
		</div>
	{/if}

	{#if form?.error}
		<div
			class="flex items-center gap-2.5 rounded-xl border border-status-danger/50 bg-status-danger-soft px-4 py-3 text-sm font-medium text-ink-primary"
			role="alert"
		>
			<AlertCircle class="size-4 shrink-0 text-status-danger" />
			<span>{form.error}</span>
		</div>
	{/if}

	<!-- 3-Tab Interface -->
	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List>
			<Tabs.Trigger value="members">
				<Users class="size-3.5" />
				Team &amp; Roles ({totalCount})
			</Tabs.Trigger>

			{#if data.canViewAudit}
				<Tabs.Trigger value="audit">
					<ShieldCheck class="size-3.5" />
					Access &amp; Activity Audit Log
				</Tabs.Trigger>
			{/if}

			<Tabs.Trigger value="matrix">
				<Shield class="size-3.5" />
				Live Permissions Matrix
			</Tabs.Trigger>
		</Tabs.List>

		<!-- TAB 1: TEAM & ROLES -->
		<Tabs.Content value="members" class="space-y-5">
			<!-- Position Hierarchy Summary Bar -->
			<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
				<p class="mb-3 text-xs font-semibold tracking-wider text-sage-muted uppercase">
					Role Hierarchy &amp; Access Rules
				</p>
				<div class="grid gap-3 md:grid-cols-3">
					<div
						class="flex items-start gap-3 rounded-xl border border-pine-light/20 bg-surface-tint p-3.5"
					>
						<div
							class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-pine-dark text-mint-light"
						>
							<Crown class="size-4" />
						</div>
						<div>
							<p class="text-sm font-bold text-pine-dark">1. Owner / Admin</p>
							<p class="mt-0.5 text-xs text-ink-primary">
								All branches, 12 Finance tabs, double-entry posting, security audit trail &amp; full
								account control.
							</p>
						</div>
					</div>

					<div
						class="flex items-start gap-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5"
					>
						<div
							class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sage-accent text-white"
						>
							<ShieldCheck class="size-4" />
						</div>
						<div>
							<p class="text-sm font-bold text-ink-primary">2. Café Manager</p>
							<p class="mt-0.5 text-xs text-ink-primary">
								Branch WDB, Rota editing, EHO verification, Sign-Off checks &amp; branch Staff
								account management.
							</p>
						</div>
					</div>

					<div
						class="flex items-start gap-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5"
					>
						<div
							class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-banner text-pine-dark"
						>
							<Users class="size-4" />
						</div>
						<div>
							<p class="text-sm font-bold text-ink-primary">3. Staff / Keyholder</p>
							<p class="mt-0.5 text-xs text-ink-primary">
								Daily Fridge AM/PM checks, HACCP actions, H&amp;S Manual quizzes, Sign-Off &amp;
								read-only Rota.
							</p>
						</div>
					</div>
				</div>
			</div>

			<!-- Quiet Context Strip -->
			<ContextStatBar
				items={[
					{
						label: 'Total Accounts',
						value: String(totalCount),
						subtext: 'Accounts you can manage'
					},
					{
						label: 'Active Users',
						value: String(activeCount),
						subtext: `${totalCount - activeCount} archived`
					},
					{
						label: 'Owners & Managers',
						value: String(leadershipCount),
						subtext: `${data.activeAdminCount} active admin${data.activeAdminCount === 1 ? '' : 's'}`
					},
					{
						label: 'Team Staff',
						value: String(staffCount),
						subtext: 'Front-of-house & kitchen'
					}
				]}
			/>

			<!-- Search & Filter Bar -->
			<div
				class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:flex-row sm:items-center"
			>
				<div class="relative flex-1">
					<Search
						class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light"
					/>
					<Input
						bind:value={searchQuery}
						placeholder="Search by name, email, or job title…"
						class="border-border-mid bg-surface-subtle pl-9"
					/>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<select
						bind:value={roleFilter}
						aria-label="Filter by role"
						class="h-9 rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium text-ink-primary"
					>
						<option value="all">All Roles</option>
						<option value="admin">Owner / Admin</option>
						<option value="manager">Café Manager</option>
						<option value="staff">Staff</option>
					</select>

					<select
						bind:value={branchFilter}
						aria-label="Filter by branch"
						class="h-9 rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium text-ink-primary"
					>
						<option value="all">All Branches</option>
						{#each data.branches as b (b.id)}
							<option value={b.id}>{b.name}</option>
						{/each}
					</select>
				</div>
			</div>

			<!-- Users Table -->
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-sm">
						<thead>
							<tr
								class="bg-table-head text-xs font-semibold tracking-wider text-mint-light uppercase"
							>
								<th class="px-4 py-3.5">Team Member</th>
								<th class="px-4 py-3.5">Role</th>
								<th class="px-4 py-3.5">Assigned Branch</th>
								<th class="px-4 py-3.5">Contract &amp; Rota</th>
								<th class="px-4 py-3.5">Status</th>
								<th class="px-4 py-3.5 text-right">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each filteredUsers as member (member.id)}
								{@const isSelf = currentUser?.id === member.id}
								{@const manageable = canManage(member)}
								{@const lastAdmin = isLastActiveAdmin(member)}
								{@const sp = member.schedulingProfile}
								<tr class="transition-colors hover:bg-surface-subtle/70">
									<td class="px-4 py-3.5">
										<div class="flex items-center gap-3">
											<div
												class="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-tint text-xs font-bold text-pine-dark"
											>
												{(member.displayName || member.name).slice(0, 2).toUpperCase()}
											</div>
											<div class="min-w-0">
												<div class="flex flex-wrap items-center gap-1.5">
													<a
														href={`/team/${member.id}`}
														class="font-semibold text-pine-dark hover:text-sage-accent hover:underline"
													>
														{member.name}
													</a>
													{#if isSelf}
														<StatusPill tone="info" label="You" />
													{/if}
												</div>
												<p class="text-xs text-ink-muted">
													{member.jobTitle || 'Team Member'} · {member.email}
												</p>
											</div>
										</div>
									</td>

									<td class="px-4 py-3.5">
										<StatusPill
											tone={roleBadgeTone(member.role)}
											label={roleDisplay(member.role)}
										/>
									</td>

									<td class="px-4 py-3.5">
										<span class="text-xs font-medium text-ink-primary">
											{branchDisplay(member.branchAccess)}
										</span>
									</td>

									<td class="px-4 py-3.5">
										<div class="space-y-0.5 text-xs">
											<div class="font-medium text-ink-primary">
												{CONTRACT_TYPE_LABELS[sp.contractType]}
												{#if sp.minWeeklyHrs > 0 || sp.maxWeeklyHrs !== null}
													<span class="text-ink-muted">
														· {sp.minWeeklyHrs}h{sp.maxWeeklyHrs !== null ? `–${sp.maxWeeklyHrs}h` : '+'}
													</span>
												{/if}
											</div>
											<div class="flex flex-wrap gap-1 text-[11px] text-ink-muted">
												{#if sp.canOpen}
													<span class="rounded bg-status-pass-soft px-1.5 py-0.5 font-medium text-status-pass">
														Opener
													</span>
												{/if}
												{#if sp.canClose}
													<span class="rounded bg-pine-mid px-1.5 py-0.5 font-medium text-mint-light">
														Closer
													</span>
												{/if}
												{#if sp.unavailableDays.length > 0}
													<span>Off: {sp.unavailableDays.join(', ')}</span>
												{/if}
											</div>
										</div>
									</td>

									<td class="px-4 py-3.5">
										{#if member.active}
											<StatusPill tone="pass" dot label="Active" />
										{:else}
											<StatusPill tone="neutral" dot label="Archived" />
										{/if}
									</td>

									<td class="px-4 py-3.5">
										<div class="flex items-center justify-end">
											<a
												href={`/team/${member.id}`}
												class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-mid bg-white px-3 text-xs font-semibold text-pine-dark transition-colors hover:border-sage-accent hover:bg-surface-tint"
											>
												<span>View</span>
											</a>
										</div>
									</td>
								</tr>
							{:else}
								<tr>
									<td colspan="5" class="px-4 py-10 text-center text-sm text-ink-muted">
										No team accounts match your current search or filter.
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 2: ACCESS & ACTIVITY AUDIT LOG (ADMIN ONLY) -->
		{#if data.canViewAudit}
			<Tabs.Content value="audit" class="space-y-4">
				<form
					method="GET"
					class="flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs lg:flex-row lg:items-end"
				>
					<input type="hidden" name="tab" value="audit" />
					<div class="flex-1 space-y-1">
						<Label for="audit-q" class="text-xs text-ink-muted">
							Search events, actors or details
						</Label>
						<Input
							id="audit-q"
							name="q"
							value={data.auditFilters.q}
							placeholder="e.g. sign_in, profile_created, temp_logged…"
							class="border-border-mid bg-surface-subtle"
						/>
					</div>

					<div class="grid grid-cols-2 gap-2.5 sm:flex sm:items-end">
						<div class="space-y-1">
							<Label for="audit-sev" class="text-xs text-ink-muted">Severity</Label>
							<select
								id="audit-sev"
								name="severity"
								value={data.auditFilters.severity}
								class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium text-ink-primary"
							>
								<option value="">All</option>
								<option value="info">Info</option>
								<option value="admin">Admin</option>
								<option value="warning">Warning</option>
								<option value="security">Security</option>
							</select>
						</div>

						<div class="space-y-1">
							<Label for="audit-branch" class="text-xs text-ink-muted">Branch</Label>
							<select
								id="audit-branch"
								name="branch"
								value={data.auditFilters.branch}
								class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium text-ink-primary"
							>
								<option value="">All</option>
								{#each data.branches as b (b.id)}
									<option value={b.id}>{b.name}</option>
								{/each}
								<option value="all">Company-wide</option>
							</select>
						</div>

						<Button type="submit" class="h-9 bg-sage-accent text-xs text-white hover:bg-sage-hover">
							Filter
						</Button>

						<a
							href={auditExportUrl}
							class="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
						>
							<Download class="size-3.5" />
							<span>Export CSV</span>
						</a>
					</div>
				</form>

				<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
					<div class="overflow-x-auto">
						<table class="w-full border-collapse text-left text-xs">
							<thead>
								<tr
									class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase"
								>
									<th class="px-4 py-3">Timestamp</th>
									<th class="px-4 py-3">Severity</th>
									<th class="px-4 py-3">Event</th>
									<th class="px-4 py-3">Actor</th>
									<th class="px-4 py-3">Branch</th>
									<th class="px-4 py-3">Detail</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage">
								{#each data.auditLogs as entry (entry.id)}
									<tr class="hover:bg-surface-subtle/60">
										<td class="px-4 py-3 whitespace-nowrap text-ink-muted tabular-nums">
											{formatUKDate(entry.occurredAt, { includeTime: true })}
										</td>
										<td class="px-4 py-3">
											<StatusPill tone={severityTone(entry.severity)} label={entry.severity} />
										</td>
										<td class="px-4 py-3 font-mono font-semibold text-pine-dark">
											{entry.eventType}
										</td>
										<td class="px-4 py-3">
											<p class="font-semibold text-ink-primary">{entry.actorName}</p>
											<p class="text-[11px] text-ink-muted">{entry.actorRole}</p>
										</td>
										<td class="px-4 py-3 whitespace-nowrap text-ink-muted">
											{branchDisplay(entry.branch)}
										</td>
										<td class="max-w-md px-4 py-3 text-ink-primary">
											{entry.detail}
										</td>
									</tr>
								{:else}
									<tr>
										<td colspan="6" class="px-4 py-10 text-center text-sm text-ink-muted">
											No audit events found for the selected filters.
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			</Tabs.Content>
		{/if}

		<!-- TAB 3: LIVE PERMISSIONS MATRIX -->
		<Tabs.Content value="matrix" class="space-y-4">
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="border-b border-border-sage bg-surface-subtle px-5 py-4">
					<h2 class="text-sm font-bold text-ink-primary">
						Role Permissions Summary
					</h2>
					<p class="mt-0.5 text-xs text-ink-muted">
						Applied automatically across every screen, report, and branch action.
					</p>
				</div>

				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr
								class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase"
							>
								<th class="px-4 py-3">Module</th>
								<th class="px-4 py-3">Capability</th>
								<th class="px-4 py-3 text-center">Admin (Owner)</th>
								<th class="px-4 py-3 text-center">Café Manager</th>
								<th class="px-4 py-3 text-center">Staff</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each permissionsMatrix as row (`${row.module}-${row.capability}`)}
								<tr class="hover:bg-surface-subtle/60">
									<td class="px-4 py-3 font-semibold whitespace-nowrap text-pine-dark">
										{row.module}
									</td>
									<td class="px-4 py-3">
										<p class="font-medium text-ink-primary">{row.capability}</p>
										{#if row.note}
											<p class="mt-0.5 text-[11px] text-ink-muted">{row.note}</p>
										{/if}
									</td>
									{#each [row.admin, row.manager, row.staff] as level, idx (`${row.capability}-${idx}`)}
										<td class="px-4 py-3 text-center">
											{#if level === 'full'}
												<span
													class="inline-flex items-center gap-1 rounded-full border border-status-pass/45 bg-status-pass-soft px-2.5 py-0.5 font-semibold text-ink-primary"
												>
													<Check class="size-3.5 text-status-pass" />
													Full
												</span>
											{:else if level === 'scoped'}
												<span
													class="inline-flex items-center gap-1 rounded-full border border-status-info/40 bg-status-info-soft px-2.5 py-0.5 font-semibold text-ink-primary"
												>
													<Check class="size-3.5 text-status-info" />
													Scoped
												</span>
											{:else}
												<span
													class="inline-flex items-center gap-1 rounded-full border border-border-sage bg-surface-tint px-2.5 py-0.5 font-medium text-ink-primary"
												>
													<Minus class="size-3.5 text-ink-muted" />
													Blocked
												</span>
											{/if}
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		</Tabs.Content>
	</Tabs.Root>
</div>

<!-- MODAL 1: ADD TEAM MEMBER -->
<Dialog.Root bind:open={createOpen}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">Add Team Member</Dialog.Title>
			<Dialog.Description>
				Create a new staff login with assigned role and branch access.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/createUser" use:enhance class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-name">Full name</Label>
					<Input id="create-name" name="name" required placeholder="e.g. Kirsty Reid" />
				</div>
				<div class="space-y-1.5">
					<Label for="create-display">Display name</Label>
					<Input id="create-display" name="displayName" placeholder="e.g. Kirsty" />
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-email">Email address</Label>
					<Input
						id="create-email"
						name="email"
						type="email"
						required
						placeholder="kirsty@spillthebeans.co.uk"
					/>
				</div>
				<div class="space-y-1.5">
					<Label for="create-password">Initial password</Label>
					<Input
						id="create-password"
						name="password"
						type="password"
						minlength={8}
						required
						placeholder="Min 8 characters"
					/>
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-role">Role</Label>
					<select
						id="create-role"
						name="role"
						bind:value={createRole}
						class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-sm"
					>
						<option value="staff">Staff / Keyholder</option>
						{#if isAdmin}
							<option value="manager">Café Manager</option>
							<option value="admin">Owner / Admin</option>
						{/if}
					</select>
				</div>

				<div class="space-y-1.5">
					<Label for="create-branch">Branch access</Label>
					<select
						id="create-branch"
						name="branchAccess"
						bind:value={createBranch}
						class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-sm"
					>
						{#each data.branches as b (b.id)}
							{#if isAdmin || currentUser?.branchAccess === 'all' || currentUser?.branchAccess === b.id}
								<option value={b.id}>{b.name}</option>
							{/if}
						{/each}
						{#if isAdmin || currentUser?.branchAccess === 'all'}
							<option value="all">All Branches</option>
						{/if}
					</select>
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-title">Job title</Label>
					<Input id="create-title" name="jobTitle" placeholder="Server / Barista" />
				</div>
				<div class="space-y-1.5">
					<Label for="create-phone">Phone (optional)</Label>
					<Input id="create-phone" name="phone" placeholder="07..." />
				</div>
			</div>

			<!-- Rota & Contractual Obligations -->
			<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5">
				<p class="text-xs font-semibold text-pine-dark">Rota &amp; Contractual Obligations</p>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1">
						<Label for="create-contract-type" class="text-xs">Contract type</Label>
						<select
							id="create-contract-type"
							name="contractType"
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs"
						>
							{#each CONTRACT_TYPES as ct (ct)}
								<option value={ct} selected={ct === 'zero_hours'}>
									{CONTRACT_TYPE_LABELS[ct]}
								</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1">
						<Label for="create-rota-role" class="text-xs">Default rota role</Label>
						<select
							id="create-rota-role"
							name="defaultRoleLabel"
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs"
						>
							{#each ROTA_ROLE_PRESETS as preset (preset)}
								<option value={preset} selected={preset === 'Server'}>{preset}</option>
							{/each}
						</select>
					</div>
				</div>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1">
						<Label for="create-min-hrs" class="text-xs">Min weekly hours</Label>
						<Input id="create-min-hrs" name="minWeeklyHrs" type="number" min="0" max="80" step="0.5" value="0" class="bg-white" />
					</div>
					<div class="space-y-1">
						<Label for="create-max-hrs" class="text-xs">Max weekly hours (optional)</Label>
						<Input id="create-max-hrs" name="maxWeeklyHrs" type="number" min="0" max="80" step="0.5" placeholder="No cap" class="bg-white" />
					</div>
				</div>
				<div class="flex flex-wrap items-center gap-4 text-xs text-ink-primary">
					<label class="flex items-center gap-1.5">
						<input type="checkbox" name="canOpen" class="accent-sage-accent" />
						<span>Keyholder / Can Open</span>
					</label>
					<label class="flex items-center gap-1.5">
						<input type="checkbox" name="canClose" class="accent-sage-accent" />
						<span>Keyholder / Can Close</span>
					</label>
				</div>
				<div class="space-y-1">
					<span class="text-xs font-medium text-ink-primary">Recurring unavailable days</span>
					<div class="flex flex-wrap gap-2">
						{#each DAY_KEYS as day (day)}
							<label class="flex items-center gap-1 rounded-md border border-border-mid bg-white px-2 py-1 text-xs">
								<input type="checkbox" name={`unavail_${day}`} class="accent-sage-accent" />
								<span>{day}</span>
							</label>
						{/each}
					</div>
				</div>
				<div class="space-y-1">
					<Label for="create-sched-notes" class="text-xs">Scheduling notes</Label>
					<Input
						id="create-sched-notes"
						name="schedulingNotes"
						placeholder="e.g. No clopens, prefers AM shifts, uni Tue–Wed"
						class="bg-white text-xs"
					/>
				</div>
			</div>

			{#if isAdmin && createRole === 'manager'}
				<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<p class="mb-2 text-xs font-semibold text-pine-dark">
						Optional Extra Finance Tabs for Manager
					</p>
					<div class="grid grid-cols-2 gap-2">
						{#each financePermOptions as opt (opt.key)}
							<label class="flex items-center gap-2 text-xs text-ink-primary">
								<input
									type="checkbox"
									name={`perm_${opt.key}`}
									checked={opt.key === 'wdbAnalytics'}
									class="accent-sage-accent"
								/>
								<span>{opt.label}</span>
							</label>
						{/each}
					</div>
				</div>
			{/if}

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (createOpen = false)}>Cancel</Button>
				<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
					Create Account
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<!-- MODAL 2: EDIT ROLE & BRANCH -->
<Dialog.Root
	open={Boolean(editTarget)}
	onOpenChange={(open) => {
		if (!open) editTarget = null;
	}}
>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		{#if editTarget}
			<Dialog.Header>
				<Dialog.Title class="text-pine-dark">Edit {editTarget.name}</Dialog.Title>
				<Dialog.Description>
					Update role assignment, branch access, and profile metadata.
				</Dialog.Description>
			</Dialog.Header>

			<form method="POST" action="?/updateUser" use:enhance class="space-y-4">
				<input type="hidden" name="targetUserId" value={editTarget.id} />

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="edit-name">Full name</Label>
						<Input id="edit-name" name="name" required value={editTarget.name} />
					</div>
					<div class="space-y-1.5">
						<Label for="edit-display">Display name</Label>
						<Input id="edit-display" name="displayName" value={editTarget.displayName} />
					</div>
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="edit-role">Role</Label>
						<select
							id="edit-role"
							name="role"
							bind:value={editRole}
							class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-sm"
						>
							<option value="staff">Staff / Keyholder</option>
							{#if isAdmin}
								<option value="manager">Café Manager</option>
								<option value="admin">Owner / Admin</option>
							{/if}
						</select>
					</div>

					<div class="space-y-1.5">
						<Label for="edit-branch">Branch access</Label>
						<select
							id="edit-branch"
							name="branchAccess"
							bind:value={editBranch}
							class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-sm"
						>
							{#each data.branches as b (b.id)}
								{#if isAdmin || currentUser?.branchAccess === 'all' || currentUser?.branchAccess === b.id}
									<option value={b.id}>{b.name}</option>
								{/if}
							{/each}
							{#if isAdmin || currentUser?.branchAccess === 'all'}
								<option value="all">All Branches</option>
							{/if}
						</select>
					</div>
				</div>

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="edit-title">Job title</Label>
						<Input id="edit-title" name="jobTitle" value={editTarget.jobTitle} />
					</div>
					<div class="space-y-1.5">
						<Label for="edit-phone">Phone</Label>
						<Input id="edit-phone" name="phone" value={editTarget.phone} />
					</div>
				</div>

				<!-- Rota & Contractual Obligations -->
				<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<p class="text-xs font-semibold text-pine-dark">Rota &amp; Contractual Obligations</p>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="space-y-1">
							<Label for="edit-contract-type" class="text-xs">Contract type</Label>
							<select
								id="edit-contract-type"
								name="contractType"
								class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs"
							>
								{#each CONTRACT_TYPES as ct (ct)}
									<option
										value={ct}
										selected={ct === editTarget.schedulingProfile.contractType}
									>
										{CONTRACT_TYPE_LABELS[ct]}
									</option>
								{/each}
							</select>
						</div>
						<div class="space-y-1">
							<Label for="edit-rota-role" class="text-xs">Default rota role</Label>
							<select
								id="edit-rota-role"
								name="defaultRoleLabel"
								class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs"
							>
								{#each ROTA_ROLE_PRESETS as preset (preset)}
									<option
										value={preset}
										selected={preset === editTarget.schedulingProfile.defaultRoleLabel}
									>
										{preset}
									</option>
								{/each}
							</select>
						</div>
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="space-y-1">
							<Label for="edit-min-hrs" class="text-xs">Min weekly hours</Label>
							<Input
								id="edit-min-hrs"
								name="minWeeklyHrs"
								type="number"
								min="0"
								max="80"
								step="0.5"
								value={String(editTarget.schedulingProfile.minWeeklyHrs)}
								class="bg-white"
							/>
						</div>
						<div class="space-y-1">
							<Label for="edit-max-hrs" class="text-xs">Max weekly hours (optional)</Label>
							<Input
								id="edit-max-hrs"
								name="maxWeeklyHrs"
								type="number"
								min="0"
								max="80"
								step="0.5"
								value={editTarget.schedulingProfile.maxWeeklyHrs !== null
									? String(editTarget.schedulingProfile.maxWeeklyHrs)
									: ''}
								placeholder="No cap"
								class="bg-white"
							/>
						</div>
					</div>
					<div class="flex flex-wrap items-center gap-4 text-xs text-ink-primary">
						<label class="flex items-center gap-1.5">
							<input
								type="checkbox"
								name="canOpen"
								checked={editTarget.schedulingProfile.canOpen}
								class="accent-sage-accent"
							/>
							<span>Keyholder / Can Open</span>
						</label>
						<label class="flex items-center gap-1.5">
							<input
								type="checkbox"
								name="canClose"
								checked={editTarget.schedulingProfile.canClose}
								class="accent-sage-accent"
							/>
							<span>Keyholder / Can Close</span>
						</label>
					</div>
					<div class="space-y-1">
						<span class="text-xs font-medium text-ink-primary">Recurring unavailable days</span>
						<div class="flex flex-wrap gap-2">
							{#each DAY_KEYS as day (day)}
								<label
									class="flex items-center gap-1 rounded-md border border-border-mid bg-white px-2 py-1 text-xs"
								>
									<input
										type="checkbox"
										name={`unavail_${day}`}
										checked={editTarget.schedulingProfile.unavailableDays.includes(day)}
										class="accent-sage-accent"
									/>
									<span>{day}</span>
								</label>
							{/each}
						</div>
					</div>
					<div class="space-y-1">
						<Label for="edit-sched-notes" class="text-xs">Scheduling notes</Label>
						<Input
							id="edit-sched-notes"
							name="schedulingNotes"
							value={editTarget.schedulingProfile.schedulingNotes}
							placeholder="e.g. No clopens, prefers AM shifts, uni Tue–Wed"
							class="bg-white text-xs"
						/>
					</div>
				</div>

				{#if isAdmin && editRole === 'manager'}
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
						<p class="mb-2 text-xs font-semibold text-pine-dark">
							Granular Finance Tab Access (Manager)
						</p>
						<div class="grid grid-cols-2 gap-2">
							{#each financePermOptions as opt (opt.key)}
								<label class="flex items-center gap-2 text-xs text-ink-primary">
									<input
										type="checkbox"
										name={`perm_${opt.key}`}
										checked={opt.key === 'wdbAnalytics' ||
											Boolean(editTarget.customPermissions[opt.key])}
										class="accent-sage-accent"
									/>
									<span>{opt.label}</span>
								</label>
							{/each}
						</div>
					</div>
				{/if}

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (editTarget = null)}>
						Cancel
					</Button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Changes
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<!-- MODAL 3: RESET PASSWORD -->
<Dialog.Root
	open={Boolean(resetTarget)}
	onOpenChange={(open) => {
		if (!open) resetTarget = null;
	}}
>
	<Dialog.Content class="sm:max-w-md">
		{#if resetTarget}
			<Dialog.Header>
				<Dialog.Title class="text-pine-dark">Reset Password</Dialog.Title>
				<Dialog.Description>
					Set a new password for <strong>{resetTarget.name}</strong>. All existing active sessions
					will be revoked immediately.
				</Dialog.Description>
			</Dialog.Header>

			<form method="POST" action="?/resetPassword" use:enhance class="space-y-4">
				<input type="hidden" name="targetUserId" value={resetTarget.id} />

				<div class="space-y-1.5">
					<Label for="reset-pw">New password (min 8 characters)</Label>
					<Input
						id="reset-pw"
						name="newPassword"
						type="password"
						minlength={8}
						required
						placeholder="Enter new password"
					/>
				</div>

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (resetTarget = null)}>
						Cancel
					</Button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Reset Password
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<!-- MODAL 4: DELETE CONFIRMATION (ADMIN ONLY) -->
<Dialog.Root
	open={Boolean(deleteTarget)}
	onOpenChange={(open) => {
		if (!open) deleteTarget = null;
	}}
>
	<Dialog.Content class="sm:max-w-md">
		{#if deleteTarget}
			<Dialog.Header>
				<Dialog.Title class="text-status-danger">Delete User Account</Dialog.Title>
				<Dialog.Description>
					Permanently delete <strong>{deleteTarget.name}</strong> ({deleteTarget.email})? This
					action cannot be undone. Consider deactivating the account instead to preserve history.
				</Dialog.Description>
			</Dialog.Header>

			<form method="POST" action="?/deleteUser" use:enhance class="mt-2">
				<input type="hidden" name="targetUserId" value={deleteTarget.id} />
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (deleteTarget = null)}>
						Cancel
					</Button>
					<Button type="submit" class="bg-status-danger text-white hover:bg-status-danger/90">
						Permanently Delete
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
