<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		Award,
		Bell,
		Building2,
		CalendarDays,
		ClipboardCheck,
		FileSpreadsheet,
		Home,
		Landmark,
		Lock,
		LogOut,
		MapPin,
		Menu,
		Settings,
		Truck,
		Upload,
		Users,
		X
	} from '@lucide/svelte';
	import type { AndonNavCount, AndonNavSection } from '#lib/domain/andon';
	import type { AppRole, BranchId, BranchScope } from '#lib/domain/types';
	import type { TaskIssueRow } from '#lib/server/stores/checks.store';
	import { cn } from '#lib/utils';
	import IssuesDrawer from './IssuesDrawer.svelte';

	export interface ShellUser {
		id: string;
		name: string;
		displayName: string;
		email: string;
		role: AppRole;
		branchAccess: BranchScope;
		jobTitle: string;
	}

	export interface ShellBranch {
		id: BranchId;
		name: string;
		location: string;
	}

	export interface ShellOrg {
		orgName: string;
		tagline: string;
	}

	export interface NavPermissions {
		canFinance: boolean;
		canFinancePnl: boolean;
		canWdb: boolean;
		canProcurement?: boolean;
		canRota: boolean;
		canFridge: boolean;
		canChecks: boolean;
		canManual: boolean;
		canSignoff: boolean;
		canTraining: boolean;
		canTeam: boolean;
		canManageBranches: boolean;
		canSettings: boolean;
		canAuditLog: boolean;
	}

	interface Props {
		user: ShellUser;
		activeBranch: BranchId;
		org: ShellOrg;
		branches: readonly ShellBranch[];
		fridgeAlertCount: number;
		openIssues?: readonly TaskIssueRow[];
		andonNavCounts?: Record<AndonNavSection, AndonNavCount>;
		navPermissions: NavPermissions;
		children: Snippet;
	}

	let {
		user,
		activeBranch,
		org,
		branches,
		fridgeAlertCount,
		openIssues = [],
		andonNavCounts,
		navPermissions,
		children
	}: Props = $props();

	let mobileMenuOpen = $state(false);
	let issuesDrawerOpen = $state(false);
	let switchingBranch = $state(false);

	const canSeeIssuesInbox = $derived(user.role === 'admin' || user.role === 'manager');
	const branchNamesById = $derived(new Map(branches.map((b) => [b.id, b.name])));

	type NavSection = 'My Shift' | 'Daily Operations' | 'Overview' | 'Administration';

	interface SubNavItem {
		label: string;
		href: string;
		matchPrefixes?: string[];
		visible: boolean;
	}

	interface NavItem {
		id: string;
		section: NavSection;
		label: string;
		shortLabel: string;
		href: string;
		matchPrefixes?: string[];
		subNav?: SubNavItem[];
		icon: Component<{ class?: string }>;
		visible: boolean;
		badge?: number;
		badgeTone?: 'critical' | 'caution';
		mobilePriority?: boolean;
	}

	function sectionBadge(sec: AndonNavSection): { badge?: number; badgeTone?: 'critical' | 'caution' } {
		const counts = andonNavCounts?.[sec];
		if (!counts || counts.total <= 0) return {};
		return {
			badge: counts.total,
			badgeTone: counts.critical > 0 ? 'critical' : 'caution'
		};
	}

	const navItems = $derived.by<NavItem[]>(() => {
		// 1. Staff ("My Shift") — 3 narrow, high-trust items
		if (user.role === 'staff') {
			return [
				{
					id: 'today',
					section: 'My Shift',
					label: 'Today',
					shortLabel: 'Today',
					href: '/',
					matchPrefixes: ['/checks', '/fridge'],
					icon: Home,
					visible: true,
					...(andonNavCounts ? sectionBadge('checks') : {}),
					mobilePriority: true
				},
				{
					id: 'rota',
					section: 'My Shift',
					label: 'My Rota',
					shortLabel: 'Rota',
					href: '/rota',
					icon: CalendarDays,
					visible: navPermissions.canRota,
					...sectionBadge('rota'),
					mobilePriority: true
				},
				{
					id: 'training',
					section: 'My Shift',
					label: 'My Training',
					shortLabel: 'Training',
					href: '/training',
					matchPrefixes: ['/training', '/manual', '/signoff'],
					icon: Award,
					visible: navPermissions.canTraining,
					...sectionBadge('training'),
					mobilePriority: true
				},
				{
					id: 'deliveries',
					section: 'My Shift',
					label: 'Deliveries',
					shortLabel: 'Deliveries',
					href: '/orders',
					matchPrefixes: ['/orders'],
					icon: Truck,
					visible: Boolean(navPermissions.canProcurement),
					mobilePriority: true
				}
			];
		}

		// 2. Manager ("Daily Operations") — 4 operational items, zero financial/supplier noise
		if (user.role === 'manager') {
			return [
				{
					id: 'focus',
					section: 'Daily Operations',
					label: 'Focus',
					shortLabel: 'Focus',
					href: '/',
					icon: Home,
					visible: true,
					mobilePriority: true
				},
				{
					id: 'people_rota',
					section: 'Daily Operations',
					label: 'People & Rota',
					shortLabel: 'Rota',
					href: '/rota',
					matchPrefixes: ['/rota', '/team', '/training', '/manual', '/signoff'],
					icon: CalendarDays,
					visible: navPermissions.canRota,
					...sectionBadge('rota'),
					mobilePriority: true
				},
				{
					id: 'floor_checks',
					section: 'Daily Operations',
					label: 'Checks & Stock',
					shortLabel: 'Checks',
					href: '/resources',
					matchPrefixes: ['/resources', '/checks', '/fridge'],
					icon: ClipboardCheck,
					visible: navPermissions.canChecks || navPermissions.canFridge,
					...(andonNavCounts
						? sectionBadge('checks')
						: fridgeAlertCount > 0
							? { badge: fridgeAlertCount, badgeTone: 'critical' as const }
							: {}),
					mobilePriority: true
				},
				{
					id: 'daily_trading',
					section: 'Daily Operations',
					label: 'Daily Trading',
					shortLabel: 'Trading',
					href: '/wdb',
					matchPrefixes: ['/wdb', '/import', '/finance/wdb'],
					icon: FileSpreadsheet,
					visible: navPermissions.canWdb,
					...sectionBadge('wdb'),
					mobilePriority: true
				},
				{
					id: 'orders_deliveries',
					section: 'Daily Operations',
					label: 'Deliveries & Orders',
					shortLabel: 'Orders',
					href: '/orders',
					matchPrefixes: ['/orders'],
					icon: Truck,
					visible: Boolean(navPermissions.canProcurement),
					mobilePriority: true
				}
			];
		}

		// 3. Owner / Admin ("Dashboard & Drill") — 4 narrow top-level pillars + compact Admin tools
		return [
			{
				id: 'dashboard',
				section: 'Overview',
				label: 'Dashboard',
				shortLabel: 'Dashboard',
				href: '/',
				icon: Home,
				visible: true,
				mobilePriority: true
			},
			{
				id: 'finance',
				section: 'Overview',
				label: 'Finance',
				shortLabel: 'Finance',
				href: '/finance',
				matchPrefixes: ['/finance'],
				icon: Landmark,
				visible: navPermissions.canFinance,
				...sectionBadge('finance'),
				mobilePriority: true
			},
			{
				id: 'people_ops',
				section: 'Overview',
				label: 'Team & Shifts',
				shortLabel: 'Team',
				href: '/rota',
				matchPrefixes: ['/rota', '/checks', '/fridge', '/training', '/manual', '/signoff'],
				subNav: [
					{ label: 'Staff Rota', href: '/rota', visible: navPermissions.canRota },
					{ label: 'Tasks & Checks', href: '/checks', visible: navPermissions.canChecks },
					{ label: 'Fridge Temps', href: '/fridge', visible: navPermissions.canFridge },
					{
						label: 'Training & Manual',
						href: '/training',
						matchPrefixes: ['/training', '/manual', '/signoff'],
						visible: navPermissions.canTraining
					}
				],
				icon: CalendarDays,
				visible: navPermissions.canRota || navPermissions.canChecks,
				...sectionBadge('checks'),
				mobilePriority: true
			},
			{
				id: 'trading_resources',
				section: 'Overview',
				label: 'Resources & Stock',
				shortLabel: 'Resources',
				href: '/orders',
				matchPrefixes: ['/orders', '/resources', '/wdb'],
				subNav: [
					{ label: 'Deliveries & Orders', href: '/orders', matchPrefixes: ['/orders'], visible: Boolean(navPermissions.canProcurement) },
					{ label: 'Stock & Contracts', href: '/resources', visible: navPermissions.canWdb },
					{ label: 'Weekly Day Book', href: '/wdb', visible: navPermissions.canWdb }
				],
				icon: FileSpreadsheet,
				visible: navPermissions.canWdb || Boolean(navPermissions.canProcurement),
				...sectionBadge('wdb'),
				mobilePriority: true
			},
			{
				id: 'team',
				section: 'Administration',
				label: 'Team & Roles',
				shortLabel: 'Team',
				href: '/team',
				icon: Users,
				visible: navPermissions.canTeam
			},
			{
				id: 'import',
				section: 'Administration',
				label: 'Import Data',
				shortLabel: 'Import',
				href: '/import',
				matchPrefixes: ['/import'],
				icon: Upload,
				visible: navPermissions.canWdb || navPermissions.canFinance
			},
			{
				id: 'branches',
				section: 'Administration',
				label: 'Branches',
				shortLabel: 'Branches',
				href: '/branches',
				icon: Building2,
				visible: navPermissions.canManageBranches
			},
			{
				id: 'settings',
				section: 'Administration',
				label: 'Settings',
				shortLabel: 'Settings',
				href: '/settings',
				icon: Settings,
				visible: navPermissions.canSettings
			}
		];
	});

	const visibleNavItems = $derived(navItems.filter((item) => item.visible));
	const navSections = $derived.by(() => {
		const order: NavSection[] = ['My Shift', 'Overview', 'Daily Operations', 'Administration'];
		return order
			.map((section) => ({
				section,
				items: visibleNavItems.filter((i) => i.section === section)
			}))
			.filter((g) => g.items.length > 0);
	});
	const mobileBottomItems = $derived(
		visibleNavItems.filter((item) => item.mobilePriority).slice(0, 5)
	);

	const activeBranchMeta = $derived(
		branches.find((b) => b.id === activeBranch) ?? {
			id: activeBranch,
			name: activeBranch || 'No Branch',
			location: ''
		}
	);

	const roleLabel = $derived(
		user.role === 'admin'
			? 'Owner / Admin'
			: user.role === 'manager'
				? 'Café Manager'
				: 'Team Staff'
	);

	const branchScopeLabel = $derived.by(() => {
		if (user.branchAccess === 'all') return 'All Branches';
		const match = branches.find((b) => b.id === user.branchAccess);
		return match ? `${match.name} Only` : user.branchAccess || 'Unassigned';
	});

	function branchShortCode(name: string): string {
		const words = name.trim().split(/\s+/).filter(Boolean);
		if (words.length >= 2) {
			return `${words[0][0]}${words[1][0]}`.toUpperCase();
		}
		return (words[0]?.slice(0, 2) || 'BR').toUpperCase();
	}

	const userInitials = $derived.by(() => {
		const parts = (user.displayName || user.name).trim().split(/\s+/).filter(Boolean);
		if (parts.length >= 2) {
			return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
		}
		return (parts[0]?.slice(0, 2) || 'SB').toUpperCase();
	});

	function isActiveRoute(item: NavItem): boolean {
		const path = page.url.pathname;
		if (item.href === '/') return path === '/';
		const prefixes = item.matchPrefixes ?? [item.href];
		return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
	}

	const activePillar = $derived.by(() => {
		const activeItem = visibleNavItems.find((item) => isActiveRoute(item));
		if (!activeItem?.subNav) return null;
		const visible = activeItem.subNav.filter((s) => s.visible);
		if (visible.length <= 1) return null;
		const activeSub = visible.find((s) => isActiveSubNav(s)) ?? visible[0];
		return {
			label: activeItem.label,
			icon: activeItem.icon,
			subNav: visible,
			activeSub
		};
	});

	function isActiveSubNav(sub: SubNavItem): boolean {
		const path = page.url.pathname;
		const prefixes = sub.matchPrefixes ?? [sub.href];
		return prefixes.some((p) => path === p || path.startsWith(`${p}/`));
	}

	async function switchBranch(target: BranchId): Promise<void> {
		if (switchingBranch || target === activeBranch || user.branchAccess !== 'all') return;
		switchingBranch = true;
		try {
			const res = await fetch('/api/branch', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ branch: target })
			});
			if (res.ok) {
				await invalidateAll();
			}
		} finally {
			switchingBranch = false;
			mobileMenuOpen = false;
		}
	}
</script>

<div class="flex min-h-screen bg-canvas text-ink-primary">
	<!-- Desktop Sticky Sidebar -->
	<aside
		class="no-print sticky top-0 hidden h-screen w-72 shrink-0 flex-col border-r border-pine-light bg-linear-to-b from-pine-dark via-pine-mid to-pine-light text-white md:flex"
	>
		<!-- Brand Header -->
		<div class="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-5">
			<div class="flex min-w-0 items-center gap-3">
				<img
					src="/icon.svg"
					alt={org.orgName}
					class="size-10 shrink-0 rounded-xl shadow-inner"
				/>
				<div class="min-w-0">
					<p class="truncate text-base font-bold tracking-tight text-white">{org.orgName}</p>
				</div>
			</div>

			{#if canSeeIssuesInbox}
				<button
					type="button"
					onclick={() => (issuesDrawerOpen = true)}
					aria-label={`Open reported issues (${openIssues.length})`}
					class="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-mint-light transition hover:bg-white/20"
				>
					<Bell class="size-4" />
					{#if openIssues.length > 0}
						<span class="absolute -top-1.5 -right-1.5 flex min-w-5 items-center justify-center rounded-full bg-status-danger px-1 py-0.5 text-[10px] font-bold text-white tabular-nums">
							{openIssues.length}
						</span>
					{/if}
				</button>
			{/if}
		</div>

		<!-- Branch Switcher -->
		<div class="border-b border-white/10 px-4 py-3.5">
			{#if user.branchAccess !== 'all'}
				<div class="mb-2 flex items-center justify-end">
					<span class="inline-flex items-center gap-1 text-[11px] text-mint-soft">
						<Lock class="size-3" />
						Locked
					</span>
				</div>
			{:else if navPermissions.canManageBranches}
				<div class="mb-2 flex items-center justify-end">
					<a
						href="/branches"
						class="text-[11px] font-semibold text-mint-mid transition-colors hover:text-white"
					>
						Manage
					</a>
				</div>
			{/if}

			{#if user.branchAccess === 'all'}
				<div
					class={cn(
						'grid gap-1 rounded-xl border border-white/10 bg-pine-dark/70 p-1',
						branches.length <= 1 ? 'grid-cols-1' : 'grid-cols-2'
					)}
					role="group"
					aria-label="Switch active branch"
				>
					{#each branches as branch (branch.id)}
						{@const isSelected = activeBranch === branch.id}
						<button
							type="button"
							disabled={switchingBranch}
							onclick={() => switchBranch(branch.id)}
							class={cn(
								'flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all',
								isSelected
									? 'bg-sage-accent text-white shadow-xs'
									: 'text-mint-soft hover:bg-white/10 hover:text-white',
								switchingBranch && 'cursor-wait opacity-70'
							)}
						>
							<MapPin class="size-3.5 shrink-0" />
							<span class="truncate">{branch.name}</span>
						</button>
					{/each}
				</div>
			{:else}
				<div
					class="flex items-center justify-between gap-2 rounded-xl border border-sage-bright/30 bg-pine-dark/60 px-3 py-2 text-xs font-semibold text-mint-light"
				>
					<span class="inline-flex items-center gap-2">
						<MapPin class="size-3.5 text-sage-bright" />
						{activeBranchMeta.name} Branch
					</span>
					<Lock class="size-3.5 text-mint-soft/75" />
				</div>
			{/if}
		</div>

		<!-- Primary Navigation -->
		<nav class="flex-1 space-y-4 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
			{#each navSections as group (group.section)}
				<div>
					{#if group.section !== 'Overview'}
						<p class="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-mint-soft uppercase">
							{group.section}
						</p>
					{/if}
					<div class="space-y-1">
						{#each group.items as item (item.id)}
							{@const Icon = item.icon}
							{@const active = isActiveRoute(item)}
							<a
								href={item.href}
								aria-current={active ? 'page' : undefined}
								class={cn(
									'group flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition-all',
									active
										? 'bg-sage-accent text-white shadow-xs ring-1 ring-sage-bright/40'
										: 'text-mint-soft hover:bg-white/10 hover:text-white'
								)}
							>
								<span class="flex min-w-0 items-center gap-3">
									<Icon
										class={cn(
											'size-4.5 shrink-0 transition-colors',
											active ? 'text-white' : 'text-mint-mid/80 group-hover:text-white'
										)}
									/>
									<span class="truncate">{item.label}</span>
								</span>

								{#if item.badge && item.badge > 0}
									<span
										class={cn(
											'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
											item.badgeTone === 'caution'
												? 'bg-status-warn-soft text-ink-primary ring-1 ring-status-warn'
												: 'bg-status-danger text-white'
										)}
										title={`${item.badge} open alert${item.badge === 1 ? '' : 's'}`}
									>
										{item.badge}
									</span>
								{/if}
							</a>
						{/each}
					</div>
				</div>
			{/each}
		</nav>

		<!-- User Footer Card -->
		<div class="border-t border-white/10 bg-pine-dark/55 p-4">
			<div class="flex items-center gap-3">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-full border border-sage-bright/50 bg-sage-accent/30 text-xs font-bold text-mint-light"
				>
					{userInitials}
				</div>
				<div class="min-w-0 flex-1">
					<p class="truncate text-sm font-semibold text-white">{user.displayName || user.name}</p>
					<div class="mt-0.5 flex flex-wrap items-center gap-1.5">
						<span
							class="inline-flex items-center rounded-full bg-sage-bright/25 px-2 py-0.5 text-[10px] font-semibold text-mint-light"
						>
							{roleLabel}
						</span>
						<span class="truncate text-[11px] text-mint-soft">{branchScopeLabel}</span>
					</div>
				</div>
			</div>

			<form method="POST" action="/auth/sign-out" class="mt-3">
				<button
					type="submit"
					class="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-mint-soft transition-colors hover:bg-white/15 hover:text-white"
				>
					<LogOut class="size-3.5" />
					<span>Sign Out</span>
				</button>
			</form>
		</div>
	</aside>

	<!-- Main Content Column -->
	<div class="flex min-w-0 flex-1 flex-col">
		<!-- Mobile Top Bar -->
		<header
			class="no-print sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light px-3.5 py-3 text-white shadow-xs md:hidden"
		>
			<div class="flex min-w-0 items-center gap-2.5">
				<button
					type="button"
					onclick={() => {
						mobileMenuOpen = !mobileMenuOpen;
					}}
					class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-mint-light"
					aria-label="Toggle navigation menu"
				>
					{#if mobileMenuOpen}
						<X class="size-5" />
					{:else}
						<Menu class="size-5" />
					{/if}
				</button>
				<a href="/" class="min-w-0">
					<p class="truncate text-sm font-bold text-white">{org.orgName}</p>
					<p class="truncate text-[11px] text-mint-soft">{activeBranchMeta.name} Branch</p>
				</a>
			</div>

			<div class="flex shrink-0 items-center gap-2">
				{#if canSeeIssuesInbox}
					<button
						type="button"
						onclick={() => (issuesDrawerOpen = true)}
						aria-label={`Open reported issues (${openIssues.length})`}
						class="relative flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-mint-light"
					>
						<Bell class="size-4" />
						{#if openIssues.length > 0}
							<span class="absolute -top-1.5 -right-1.5 flex min-w-4.5 items-center justify-center rounded-full bg-status-danger px-1 text-[10px] font-bold text-white tabular-nums">
								{openIssues.length}
							</span>
						{/if}
					</button>
				{/if}
			{#if user.branchAccess === 'all'}
				{#if branches.length <= 3}
					<div
						class="flex shrink-0 items-center rounded-lg border border-white/15 bg-pine-dark/60 p-0.5"
					>
						{#each branches as branch (branch.id)}
							<button
								type="button"
								disabled={switchingBranch}
								onclick={() => switchBranch(branch.id)}
								title={branch.name}
								class={cn(
									'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
									activeBranch === branch.id
										? 'bg-sage-accent text-white'
										: 'text-mint-soft hover:text-white'
								)}
							>
								{branchShortCode(branch.name)}
							</button>
						{/each}
					</div>
				{:else}
					<select
						aria-label="Switch active branch"
						disabled={switchingBranch}
						value={activeBranch}
						onchange={(e) => switchBranch((e.currentTarget as HTMLSelectElement).value)}
						class="h-8 max-w-36 shrink-0 rounded-lg border border-white/20 bg-pine-dark/80 px-2 text-xs font-semibold text-white"
					>
						{#each branches as branch (branch.id)}
							<option value={branch.id}>{branch.name}</option>
						{/each}
					</select>
				{/if}
			{:else}
				<span
					class="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage-bright/40 bg-pine-dark/60 px-2.5 py-1 text-[11px] font-semibold text-mint-light"
				>
					<Lock class="size-3" />
					{activeBranchMeta.name}
				</span>
			{/if}
			</div>
		</header>

		<!-- Mobile Slide-Over Menu -->
		{#if mobileMenuOpen}
			<div class="no-print fixed inset-0 z-40 md:hidden">
				<button
					type="button"
					class="fixed inset-0 bg-pine-dark/60 backdrop-blur-xs"
					aria-label="Close navigation menu"
					onclick={() => {
						mobileMenuOpen = false;
					}}
				></button>

				<div
					class="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-pine-light bg-linear-to-b from-pine-dark via-pine-mid to-pine-light text-white shadow-2xl"
				>
					<div class="flex items-center justify-between border-b border-white/10 px-4 py-4">
						<div class="flex items-center gap-2.5">
							<img src="/icon.svg" alt={org.orgName} class="size-7 shrink-0 rounded-lg" />
							<span class="text-sm font-bold text-white">{org.orgName}</span>
						</div>
						<button
							type="button"
							onclick={() => {
								mobileMenuOpen = false;
							}}
							class="rounded-lg p-1.5 text-mint-soft hover:bg-white/10"
							aria-label="Close menu"
						>
							<X class="size-5" />
						</button>
					</div>

					<nav class="flex-1 space-y-1 overflow-y-auto px-3 py-3">
						{#each visibleNavItems as item (item.id)}
							{@const Icon = item.icon}
							{@const active = isActiveRoute(item)}
							<a
								href={item.href}
								onclick={() => {
									mobileMenuOpen = false;
								}}
								class={cn(
									'flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium',
									active
										? 'bg-sage-accent text-white'
										: 'text-mint-soft hover:bg-white/10 hover:text-white'
								)}
							>
								<span class="flex items-center gap-3">
									<Icon class="size-4.5" />
									<span>{item.label}</span>
								</span>
								{#if item.badge && item.badge > 0}
									<span
										class={cn(
											'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
											item.badgeTone === 'caution'
												? 'bg-status-warn-soft text-ink-primary ring-1 ring-status-warn'
												: 'bg-status-danger text-white'
										)}
									>
										{item.badge}
									</span>
								{/if}
							</a>
						{/each}
					</nav>

					<div class="border-t border-white/10 bg-pine-dark/60 p-4">
						<p class="text-sm font-semibold text-white">{user.displayName || user.name}</p>
						<p class="text-xs text-mint-soft">{roleLabel} · {branchScopeLabel}</p>
						<form method="POST" action="/auth/sign-out" class="mt-3">
							<button
								type="submit"
								class="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white"
							>
								<LogOut class="size-3.5" />
								<span>Sign Out</span>
							</button>
						</form>
					</div>
				</div>
			</div>
		{/if}

		<!-- Page Workspace -->
		<main class="flex-1 px-4 py-5 pb-24 sm:px-6 md:pb-8 lg:px-8">
			<div class="mx-auto w-full max-w-7xl">
				{#if activePillar}
					{@const PillarIcon = activePillar.icon}
					<section
						class="no-print mb-5 rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light text-white shadow-md"
					>
						<div class="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between">
							<div class="flex items-center gap-3">
								<div
									class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sage-bright/40 bg-pine-dark/70 text-mint-light"
								>
									<PillarIcon class="size-5" />
								</div>
								<div class="min-w-0">
									<span class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
										{activePillar.label}
									</span>
									<h1 class="mt-0.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
										{activePillar.activeSub.label}
									</h1>
								</div>
							</div>
						</div>

						<nav
							aria-label={`${activePillar.label} sections`}
							class="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-b-3xl border-t border-white/10 bg-pine-dark/55 px-3 py-2"
						>
							{#each activePillar.subNav as sub, i (sub.href)}
								{@const active = isActiveSubNav(sub)}
								{#if i > 0}
									<span aria-hidden="true" class="shrink-0 text-[10px] text-white/20 select-none">|</span>
								{/if}
								<a
									href={sub.href}
									aria-current={active ? 'page' : undefined}
									class={cn(
										'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors',
										active
											? 'bg-sage-accent text-white shadow-xs ring-1 ring-mint-mid/50'
											: 'text-mint-soft hover:bg-white/10 hover:text-white'
									)}
								>
									{sub.label}
								</a>
							{/each}
						</nav>
					</section>
				{/if}
				{@render children()}
			</div>
		</main>

		<!-- Mobile Bottom Navigation Bar -->
		<nav
			class="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border-sage bg-white/95 backdrop-blur-sm md:hidden"
			aria-label="Mobile quick navigation"
		>
			<div
				class="grid"
				style={`grid-template-columns: repeat(${Math.max(1, mobileBottomItems.length)}, minmax(0, 1fr));`}
			>
				{#each mobileBottomItems as item (item.id)}
					{@const Icon = item.icon}
					{@const active = isActiveRoute(item)}
					<a
						href={item.href}
						class={cn(
							'relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors',
							active ? 'text-sage-accent' : 'text-ink-muted hover:text-ink-primary'
						)}
					>
						<div class="relative">
							<Icon class="size-5" />
							{#if item.badge && item.badge > 0}
								<span
									class={cn(
										'absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold',
										item.badgeTone === 'caution'
											? 'bg-status-warn-soft text-ink-primary ring-1 ring-status-warn'
											: 'bg-status-danger text-white'
									)}
								>
									{item.badge}
								</span>
							{/if}
						</div>
						<span class="truncate">{item.shortLabel}</span>
					</a>
				{/each}
			</div>
		</nav>
	</div>
</div>

{#if canSeeIssuesInbox}
	<IssuesDrawer
		bind:open={issuesDrawerOpen}
		issues={openIssues}
		{branchNamesById}
		onClose={() => (issuesDrawerOpen = false)}
	/>
{/if}
