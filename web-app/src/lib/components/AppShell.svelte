<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		BookOpen,
		CalendarDays,
		ClipboardCheck,
		Coffee,
		FileSpreadsheet,
		Home,
		Landmark,
		Lock,
		LogOut,
		MapPin,
		Menu,
		Thermometer,
		Users,
		X
	} from '@lucide/svelte';
	import type { AppRole, BranchId, BranchScope } from '$lib/domain/types';
	import { cn } from '$lib/utils';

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

	export interface NavPermissions {
		canFinance: boolean;
		canFinancePnl: boolean;
		canWdb: boolean;
		canRota: boolean;
		canFridge: boolean;
		canManual: boolean;
		canSignoff: boolean;
		canTeam: boolean;
		canAuditLog: boolean;
	}

	interface Props {
		user: ShellUser;
		activeBranch: BranchId;
		branches: readonly ShellBranch[];
		fridgeAlertCount: number;
		navPermissions: NavPermissions;
		children: Snippet;
	}

	let { user, activeBranch, branches, fridgeAlertCount, navPermissions, children }: Props =
		$props();

	let mobileMenuOpen = $state(false);
	let switchingBranch = $state(false);

	interface NavItem {
		id: string;
		label: string;
		shortLabel: string;
		href: string;
		icon: Component<{ class?: string }>;
		visible: boolean;
		badge?: number;
		mobilePriority?: boolean;
	}

	const navItems = $derived<NavItem[]>([
		{
			id: 'overview',
			label: 'Overview',
			shortLabel: 'Home',
			href: '/',
			icon: Home,
			visible: true,
			mobilePriority: true
		},
		{
			id: 'wdb',
			label: 'Weekly Day Book',
			shortLabel: 'WDB',
			href: '/wdb',
			icon: FileSpreadsheet,
			visible: navPermissions.canWdb,
			mobilePriority: true
		},
		{
			id: 'rota',
			label: 'Staff Rota',
			shortLabel: 'Rota',
			href: '/rota',
			icon: CalendarDays,
			visible: navPermissions.canRota,
			mobilePriority: true
		},
		{
			id: 'fridge',
			label: 'Fridge & Freezer',
			shortLabel: 'Fridge',
			href: '/fridge',
			icon: Thermometer,
			visible: navPermissions.canFridge,
			badge: fridgeAlertCount > 0 ? fridgeAlertCount : undefined,
			mobilePriority: true
		},
		{
			id: 'manual',
			label: 'H&S Manual',
			shortLabel: 'Manual',
			href: '/manual',
			icon: BookOpen,
			visible: navPermissions.canManual,
			mobilePriority: true
		},
		{
			id: 'signoff',
			label: 'Staff Sign-Off',
			shortLabel: 'Sign-Off',
			href: '/signoff',
			icon: ClipboardCheck,
			visible: navPermissions.canSignoff
		},
		{
			id: 'finance',
			label: 'Business & Finance',
			shortLabel: 'Finance',
			href: '/finance',
			icon: Landmark,
			visible: navPermissions.canFinance,
			mobilePriority: true
		},
		{
			id: 'team',
			label: 'Team & Roles',
			shortLabel: 'Team',
			href: '/team',
			icon: Users,
			visible: navPermissions.canTeam
		}
	]);

	const visibleNavItems = $derived(navItems.filter((item) => item.visible));
	const mobileBottomItems = $derived(
		visibleNavItems.filter((item) => item.mobilePriority).slice(0, 5)
	);

	const activeBranchMeta = $derived(
		branches.find((b) => b.id === activeBranch) ?? {
			id: activeBranch,
			name: activeBranch === 'shawlands' ? 'Shawlands' : 'Battlefield',
			location: 'Glasgow'
		}
	);

	const roleLabel = $derived(
		user.role === 'admin'
			? 'Owner / Admin'
			: user.role === 'manager'
				? 'Café Manager'
				: 'Team Staff'
	);

	const branchScopeLabel = $derived(
		user.branchAccess === 'all'
			? 'All Branches'
			: user.branchAccess === 'shawlands'
				? 'Shawlands Only'
				: 'Battlefield Only'
	);

	const userInitials = $derived.by(() => {
		const parts = (user.displayName || user.name).trim().split(/\s+/).filter(Boolean);
		if (parts.length >= 2) {
			return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
		}
		return (parts[0]?.slice(0, 2) || 'SB').toUpperCase();
	});

	function isActiveRoute(href: string): boolean {
		const path = page.url.pathname;
		if (href === '/') return path === '/';
		return path === href || path.startsWith(`${href}/`);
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
		<div class="flex items-center gap-3 border-b border-white/10 px-5 py-5">
			<div
				class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-sage-bright/40 bg-white/10 text-mint-light shadow-inner"
			>
				<Coffee class="size-5" />
			</div>
			<div class="min-w-0">
				<p class="truncate text-base font-bold tracking-tight text-white">Spill The Beans</p>
				<p class="truncate text-[11px] font-medium tracking-wider text-mint-soft uppercase">
					Operations &amp; Finance Hub
				</p>
			</div>
		</div>

		<!-- Branch Switcher -->
		<div class="border-b border-white/10 px-4 py-3.5">
			<div class="mb-2 flex items-center justify-between">
				<span class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
					Active Branch
				</span>
				{#if user.branchAccess !== 'all'}
					<span class="inline-flex items-center gap-1 text-[11px] text-mint-soft/80">
						<Lock class="size-3" />
						Locked
					</span>
				{/if}
			</div>

			{#if user.branchAccess === 'all'}
				<div
					class="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-pine-dark/70 p-1"
					role="group"
					aria-label="Switch active branch"
				>
					{#each ['battlefield', 'shawlands'] as const as branchId (branchId)}
						{@const isSelected = activeBranch === branchId}
						<button
							type="button"
							disabled={switchingBranch}
							onclick={() => switchBranch(branchId)}
							class={cn(
								'flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all',
								isSelected
									? 'bg-sage-accent text-white shadow-xs'
									: 'text-mint-soft hover:bg-white/10 hover:text-white',
								switchingBranch && 'cursor-wait opacity-70'
							)}
						>
							<MapPin class="size-3.5 shrink-0" />
							<span>{branchId === 'battlefield' ? 'Battlefield' : 'Shawlands'}</span>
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
		<nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
			{#each visibleNavItems as item (item.id)}
				{@const Icon = item.icon}
				{@const active = isActiveRoute(item.href)}
				<a
					href={item.href}
					aria-current={active ? 'page' : undefined}
					class={cn(
						'group flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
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
							class="inline-flex min-w-5 items-center justify-center rounded-full bg-status-danger px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums"
							title={`${item.badge} active temperature alert${item.badge === 1 ? '' : 's'}`}
						>
							{item.badge}
						</span>
					{/if}
				</a>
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
						<span class="truncate text-[11px] text-mint-soft/80">{branchScopeLabel}</span>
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
					<p class="truncate text-sm font-bold text-white">Spill The Beans</p>
					<p class="truncate text-[11px] text-mint-soft">{activeBranchMeta.name} Branch</p>
				</a>
			</div>

			{#if user.branchAccess === 'all'}
				<div
					class="flex shrink-0 items-center rounded-lg border border-white/15 bg-pine-dark/60 p-0.5"
				>
					{#each ['battlefield', 'shawlands'] as const as branchId (branchId)}
						<button
							type="button"
							disabled={switchingBranch}
							onclick={() => switchBranch(branchId)}
							class={cn(
								'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
								activeBranch === branchId
									? 'bg-sage-accent text-white'
									: 'text-mint-soft hover:text-white'
							)}
						>
							{branchId === 'battlefield' ? 'BF' : 'SH'}
						</button>
					{/each}
				</div>
			{:else}
				<span
					class="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage-bright/40 bg-pine-dark/60 px-2.5 py-1 text-[11px] font-semibold text-mint-light"
				>
					<Lock class="size-3" />
					{activeBranchMeta.name}
				</span>
			{/if}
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
							<Coffee class="size-5 text-mint-light" />
							<span class="text-sm font-bold text-white">Spill The Beans</span>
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
							{@const active = isActiveRoute(item.href)}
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
										class="inline-flex min-w-5 items-center justify-center rounded-full bg-status-danger px-1.5 py-0.5 text-[11px] font-bold text-white"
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
					{@const active = isActiveRoute(item.href)}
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
									class="absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-status-danger px-1 text-[10px] font-bold text-white"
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
