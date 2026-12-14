<script lang="ts">
	import type { Component } from 'svelte';
	import {
		AlertTriangle,
		ArrowRight,
		BookOpen,
		Building2,
		CalendarDays,
		ClipboardCheck,
		FileSpreadsheet,
		Flame,
		Landmark,
		MapPin,
		Phone,
		ShieldAlert,
		Snowflake,
		Thermometer,
		Users,
		Wrench
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { formatGBP, formatPct, formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const branchName = $derived(
		data.branch?.name ?? (data.activeBranch === 'shawlands' ? 'Shawlands' : 'Battlefield')
	);

	const companyName = $derived(
		data.branch?.companyName ??
			(data.activeBranch === 'shawlands'
				? 'Spill The Beans Shawlands Ltd'
				: 'Spill The Beans Battlefield Ltd')
	);

	const todayFormatted = $derived(
		new Intl.DateTimeFormat('en-GB', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric'
		}).format(new Date())
	);

	const greetingName = $derived(data.user?.displayName || data.user?.name || 'Team');

	const fridgeTotalUnits = $derived(data.fridgeSummary?.totalUnits ?? 0);
	const fridgeAm = $derived(data.fridgeSummary?.amLogged ?? 0);
	const fridgePm = $derived(data.fridgeSummary?.pmLogged ?? 0);
	const fridgeAlerts = $derived(data.fridgeSummary?.alertCount ?? 0);

	const fridgeTone = $derived<'pass' | 'caution' | 'critical' | 'default'>(
		(data.fridgeSummary?.criticalCount ?? 0) > 0
			? 'critical'
			: fridgeAlerts > 0
				? 'caution'
				: fridgeTotalUnits > 0 && fridgeAm >= fridgeTotalUnits
					? 'pass'
					: 'default'
	);

	interface ModuleCard {
		id: string;
		title: string;
		description: string;
		href: string;
		icon: Component<{ class?: string }>;
		badge: string;
		badgeTone: 'pass' | 'caution' | 'critical' | 'info' | 'neutral';
		visible: boolean;
	}

	const modules = $derived<ModuleCard[]>([
		{
			id: 'fridge',
			title: 'Fridge & Freezer Checks',
			description:
				'FSS CookSafe CCP-04 AM/PM temperature logging, mandatory HACCP corrective actions & A4 EHO print sheet.',
			href: '/fridge',
			icon: Thermometer,
			badge:
				fridgeAlerts > 0
					? `${fridgeAlerts} alert${fridgeAlerts === 1 ? '' : 's'}`
					: `${fridgeAm}/${fridgeTotalUnits} AM`,
			badgeTone: fridgeAlerts > 0 ? 'critical' : 'pass',
			visible: data.navPermissions.canFridge
		},
		{
			id: 'wdb',
			title: 'Weekly Day Book (WDB)',
			description:
				'7-tab interactive sales, till reconciliation, hourly forecast, petty cash, wastage, refunds & food GP%.',
			href: '/wdb',
			icon: FileSpreadsheet,
			badge: data.latestWdb ? `WE ${formatUKDate(data.latestWdb.weekEnding)}` : `${branchName} WDB`,
			badgeTone: 'info',
			visible: data.navPermissions.canWdb
		},
		{
			id: 'rota',
			title: 'Staff Rota & Hours',
			description:
				data.user?.role === 'staff'
					? `View-only weekly shift schedule board for ${branchName} branch.`
					: 'Build weekly shifts, forecast vs actual hours, copy prior week & sync operational labour to WDB.',
			href: '/rota',
			icon: CalendarDays,
			badge: data.user?.role === 'staff' ? 'View Only' : 'Interactive',
			badgeTone: data.user?.role === 'staff' ? 'neutral' : 'pass',
			visible: data.navPermissions.canRota
		},
		{
			id: 'manual',
			title: 'H&S Manual & Quizzes',
			description:
				'10-section CookSafe & Health and Safety handbook with randomized 6-question quizzes and 14 UK allergens.',
			href: '/manual',
			icon: BookOpen,
			badge: `${data.handbookStats.passed}/${data.handbookStats.total} passed`,
			badgeTone: data.handbookStats.passed >= data.handbookStats.total ? 'pass' : 'info',
			visible: data.navPermissions.canManual
		},
		{
			id: 'signoff',
			title: 'Staff Induction Sign-Off',
			description:
				'Digital H&S induction declarations, server-verified quiz snapshot, and branch manager sign-off register.',
			href: '/signoff',
			icon: ClipboardCheck,
			badge:
				data.signoffStats.pending > 0
					? `${data.signoffStats.pending} pending`
					: `${data.signoffStats.verified} verified`,
			badgeTone: data.signoffStats.pending > 0 ? 'caution' : 'pass',
			visible: data.navPermissions.canSignoff
		},
		{
			id: 'finance',
			title: 'Business & Finance Dashboard',
			description:
				data.allowedFinanceTabCount >= 12
					? '12-tab executive suite: P&L, WDB analytics, menu margin, 12m forecast, debt, payroll, ledger & UK FRS 105 books.'
					: `Access ${data.allowedFinanceTabCount} authorised finance & analytics tab${data.allowedFinanceTabCount === 1 ? '' : 's'}.`,
			href: '/finance',
			icon: Landmark,
			badge: `${data.allowedFinanceTabCount} tab${data.allowedFinanceTabCount === 1 ? '' : 's'}`,
			badgeTone: 'info',
			visible: data.navPermissions.canFinance
		},
		{
			id: 'team',
			title: 'Team & Roles',
			description: data.navPermissions.canAuditLog
				? 'Manage staff accounts, branch scopes, custom finance permissions, and security audit trail.'
				: `Manage ${branchName} staff accounts, password resets, and review the live permissions matrix.`,
			href: '/team',
			icon: Users,
			badge: data.navPermissions.canAuditLog ? 'Full Admin' : 'Branch Team',
			badgeTone: 'neutral',
			visible: data.navPermissions.canTeam
		}
	]);

	const visibleModules = $derived(modules.filter((m) => m.visible));

	const cookSafeTemps = [
		{
			label: 'Food Fridges',
			target: '0°C – 5°C',
			critical: 'Critical > 8°C',
			tone: 'pass' as const,
			icon: Thermometer
		},
		{
			label: 'Drinks Chillers',
			target: '0°C – 8°C',
			critical: 'Critical > 10°C',
			tone: 'info' as const,
			icon: Thermometer
		},
		{
			label: 'Freezers',
			target: '≤ −18°C',
			critical: 'Critical > −15°C',
			tone: 'info' as const,
			icon: Snowflake
		},
		{
			label: 'Hot Holding',
			target: '≥ 63°C',
			critical: 'Legal Min 63°C',
			tone: 'caution' as const,
			icon: Flame
		},
		{
			label: 'Core Cooking',
			target: '≥ 75°C',
			critical: '30 sec (or 82°C reheat)',
			tone: 'critical' as const,
			icon: Flame
		}
	];
</script>

<svelte:head>
	<title>Overview ({branchName}) — Spill The Beans</title>
</svelte:head>

<div class="space-y-6">
	<!-- Role-Adaptive Hero Banner -->
	<section
		class="relative overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-8"
	>
		<div class="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2.5">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
					>
						<MapPin class="size-3.5" />
						{branchName} Branch
					</span>
					<span class="text-xs font-medium text-mint-soft/85">{todayFormatted}</span>
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Welcome back, {greetingName}
				</h1>
				<p class="max-w-2xl text-sm text-mint-soft/90">
					{companyName} · All operational KPIs and compliance registers below are filtered exclusively
					to <strong class="font-semibold text-white">{branchName}</strong>.
				</p>
			</div>

			<!-- Role-Tailored Quick Actions -->
			<div class="flex flex-wrap items-center gap-2.5">
				{#if data.navPermissions.canFridge}
					<a
						href="/fridge"
						class="inline-flex items-center gap-2 rounded-xl bg-sage-accent px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sage-hover"
					>
						<Thermometer class="size-4" />
						<span>Log Fridge Check</span>
					</a>
				{/if}

				{#if data.navPermissions.canWdb}
					<a
						href="/wdb"
						class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
					>
						<FileSpreadsheet class="size-4" />
						<span>Open WDB</span>
					</a>
				{/if}

				{#if data.navPermissions.canRota && !data.navPermissions.canFinance}
					<a
						href="/rota"
						class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
					>
						<CalendarDays class="size-4" />
						<span>View Staff Rota</span>
					</a>
				{/if}

				{#if data.navPermissions.canFinance}
					<a
						href="/finance"
						class="inline-flex items-center gap-2 rounded-xl border border-sage-bright/50 bg-pine-dark/70 px-4 py-2.5 text-sm font-semibold text-mint-light transition-colors hover:bg-pine-dark"
					>
						<Landmark class="size-4" />
						<span>Finance Suite</span>
					</a>
				{/if}
			</div>
		</div>
	</section>

	<!-- 4 Branch-Scoped KPI Cards -->
	<section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key branch metrics">
		<!-- KPI 1: Today's Fridge AM/PM -->
		<KpiCard
			label={`Today's Fridge (${branchName})`}
			value={`AM ${fridgeAm}/${fridgeTotalUnits} · PM ${fridgePm}/${fridgeTotalUnits}`}
			subtext={data.fridgeWeekVerified
				? 'Current week verified by manager'
				: 'Weekly EHO verification open'}
			tone={fridgeTone}
			href="/fridge"
			icon={Thermometer}
		>
			{#snippet badge()}
				{#if fridgeAlerts > 0}
					<StatusPill
						tone={(data.fridgeSummary?.criticalCount ?? 0) > 0 ? 'critical' : 'caution'}
						dot
						label={`${fridgeAlerts} HACCP alert${fridgeAlerts === 1 ? '' : 's'}`}
					/>
				{:else}
					<StatusPill tone="pass" dot label="In Range" />
				{/if}
			{/snippet}
		</KpiCard>

		<!-- KPI 2: Latest WDB Week (Managers/Admin) OR H&S Handbook Progress (Staff) -->
		{#if data.navPermissions.canWdb}
			<KpiCard
				label={`Latest WDB (${branchName})`}
				value={data.latestWdb ? formatGBP(data.latestWdb.grossSales) : 'No WDB Yet'}
				subtext={data.latestWdb
					? `WE ${formatUKDate(data.latestWdb.weekEnding)} · Food GP ${formatPct(data.latestWdb.foodGpPct)}`
					: `Start the first weekly workbook for ${branchName}`}
				tone={data.latestWdb && data.latestWdb.foodGpPct >= 70 ? 'pass' : 'default'}
				href="/wdb"
				icon={FileSpreadsheet}
			>
				{#snippet badge()}
					{#if data.latestWdb}
						<StatusPill
							tone={Math.abs(data.latestWdb.cashVariance) < 0.01 ? 'pass' : 'caution'}
							label={Math.abs(data.latestWdb.cashVariance) < 0.01
								? 'Cash Balanced'
								: `Var ${formatGBP(data.latestWdb.cashVariance, { signed: true })}`}
						/>
					{:else}
						<StatusPill tone="neutral" label="Branch Scoped" />
					{/if}
				{/snippet}
			</KpiCard>
		{:else}
			<KpiCard
				label="H&S Handbook Progress"
				value={`${data.handbookStats.passed} / ${data.handbookStats.total}`}
				subtext="CookSafe & H&S knowledge quizzes passed"
				tone={data.handbookStats.passed >= data.handbookStats.total ? 'pass' : 'info'}
				href="/manual"
				icon={BookOpen}
			>
				{#snippet badge()}
					<StatusPill
						tone={data.handbookStats.passed >= data.handbookStats.total ? 'pass' : 'info'}
						label={formatPct((data.handbookStats.passed / data.handbookStats.total) * 100, 0)}
					/>
				{/snippet}
			</KpiCard>
		{/if}

		<!-- KPI 3: Closing Bank Balance (Finance P&L users) OR Weekly Corrective Actions -->
		{#if data.financeSnapshot}
			<KpiCard
				label="Closing Bank Balance"
				value={formatGBP(data.financeSnapshot.closingBalance)}
				subtext={data.financeSnapshot.latestStatementPeriod
					? `Reconciled to ${formatUKDate(data.financeSnapshot.latestStatementPeriod)} (${data.financeSnapshot.statementCount} statements)`
					: 'Company RBS reconciled balance'}
				tone="dark"
				href="/finance/pnl"
				icon={Landmark}
			>
				{#snippet badge()}
					<span
						class="inline-flex items-center rounded-full border border-sage-bright/50 bg-sage-accent/30 px-2.5 py-0.5 text-[11px] font-semibold text-mint-light"
					>
						RBS Verified
					</span>
				{/snippet}
			</KpiCard>
		{:else}
			<KpiCard
				label="Weekly Corrective Actions"
				value={String(data.weeklyCorrectiveActionsCount)}
				subtext={`Logged this week at ${branchName} (HACCP P5)`}
				tone={data.weeklyCorrectiveActionsCount > 0 ? 'caution' : 'pass'}
				href="/fridge"
				icon={AlertTriangle}
			>
				{#snippet badge()}
					<StatusPill
						tone={data.weeklyCorrectiveActionsCount > 0 ? 'caution' : 'pass'}
						label={data.weeklyCorrectiveActionsCount > 0 ? 'Review Log' : 'All Clear'}
					/>
				{/snippet}
			</KpiCard>
		{/if}

		<!-- KPI 4: Staff Sign-Off Compliance -->
		<KpiCard
			label={`Staff Sign-Offs (${branchName})`}
			value={`${data.signoffStats.verified} / ${data.signoffStats.total}`}
			subtext="Manager-verified H&S induction declarations"
			tone={data.signoffStats.pending > 0 ? 'caution' : 'pass'}
			href="/signoff"
			icon={ClipboardCheck}
		>
			{#snippet badge()}
				{#if data.signoffStats.pending > 0}
					<StatusPill tone="caution" dot label={`${data.signoffStats.pending} awaiting verify`} />
				{:else}
					<StatusPill tone="pass" dot label="Compliant" />
				{/if}
			{/snippet}
		</KpiCard>
	</section>

	<!-- Permitted Modules Grid -->
	<section class="space-y-3.5">
		<div class="flex items-center justify-between gap-2">
			<div>
				<h2 class="text-lg font-bold tracking-tight text-ink-primary">Workspace Modules</h2>
				<p class="text-xs text-ink-muted">
					Showing all modules authorised for your role ({data.user?.role}).
				</p>
			</div>
		</div>

		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each visibleModules as mod (mod.id)}
				{@const Icon = mod.icon}
				<a
					href={mod.href}
					class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md"
				>
					<div>
						<div class="flex items-start justify-between gap-3">
							<div
								class="flex size-11 items-center justify-center rounded-xl bg-surface-tint text-sage-accent transition-colors group-hover:bg-sage-accent group-hover:text-white"
							>
								<Icon class="size-5" />
							</div>
							<StatusPill tone={mod.badgeTone} label={mod.badge} />
						</div>

						<h3 class="mt-4 text-base font-bold text-ink-primary group-hover:text-sage-accent">
							{mod.title}
						</h3>
						<p class="mt-1.5 text-xs leading-relaxed text-ink-muted">{mod.description}</p>
					</div>

					<div
						class="mt-4 flex items-center gap-1.5 border-t border-border-sage/70 pt-3 text-xs font-semibold text-sage-accent"
					>
						<span>Open module</span>
						<ArrowRight class="size-3.5 transition-transform group-hover:translate-x-1" />
					</div>
				</a>
			{/each}
		</div>
	</section>

	<!-- Scotland CookSafe Critical Temperatures Strip -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2.5">
				<div
					class="flex size-9 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
				>
					<ShieldAlert class="size-4.5" />
				</div>
				<div>
					<h2 class="text-sm font-bold text-ink-primary">
						Food Standards Scotland — CookSafe Critical Temperatures
					</h2>
					<p class="text-xs text-ink-muted">
						Mandatory CCP-04 / CCP-06 thresholds enforced on all daily checks
					</p>
				</div>
			</div>
			<a
				href="/manual"
				class="text-xs font-semibold text-sage-accent underline-offset-4 hover:underline"
			>
				Full Allergens &amp; Quick Ref →
			</a>
		</div>

		<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
			{#each cookSafeTemps as item (item.label)}
				{@const Icon = item.icon}
				<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-ink-muted">{item.label}</span>
						<Icon class="size-4 text-sage-accent" />
					</div>
					<p class="mt-1.5 text-lg font-bold tracking-tight text-pine-dark tabular-nums">
						{item.target}
					</p>
					<div class="mt-2">
						<StatusPill tone={item.tone} label={item.critical} />
					</div>
				</div>
			{/each}
		</div>
	</section>

	<!-- Active Branch Site Quick Reference Card -->
	{#if data.branch}
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div
				class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border-sage pb-3.5"
			>
				<div class="flex items-center gap-2.5">
					<div
						class="flex size-9 items-center justify-center rounded-xl bg-surface-tint text-sage-accent"
					>
						<Building2 class="size-4.5" />
					</div>
					<div>
						<h2 class="text-sm font-bold text-ink-primary">
							{data.branch.name} Site Quick Reference
						</h2>
						<p class="text-xs text-ink-muted">
							{data.branch.companyName} · {data.branch.location}
						</p>
					</div>
				</div>
				<StatusPill tone="info" label="Emergency & Compliance Contacts" />
			</div>

			<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
					<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
						Premises Address
					</p>
					<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.premises}</p>
				</div>

				<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
					<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
						Appointed First Aider
					</p>
					<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.firstAider}</p>
				</div>

				<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
					<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
						Fire Assembly Point
					</p>
					<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.fireAssembly}</p>
				</div>

				<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
					<p
						class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase"
					>
						<Wrench class="size-3.5" />
						Utility Shut-Offs
					</p>
					<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.shutoffs}</p>
				</div>

				<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
					<p
						class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase"
					>
						<Phone class="size-3.5" />
						Local EHO &amp; Nearest A&amp;E
					</p>
					<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.localEho}</p>
					<p class="mt-0.5 text-xs text-ink-muted">A&amp;E: {data.branch.nearestAe}</p>
				</div>

				<div class="rounded-xl border border-status-danger/25 bg-status-danger-soft/50 p-3.5">
					<p class="text-[11px] font-semibold tracking-wider text-status-danger uppercase">
						Gas &amp; 999 Emergency
					</p>
					<p class="mt-1 text-sm font-semibold text-status-danger">{data.branch.gasEmergency}</p>
					<p class="mt-0.5 text-xs text-ink-muted">Fire / Ambulance / Police: Dial 999</p>
				</div>
			</div>
		</section>
	{/if}
</div>
