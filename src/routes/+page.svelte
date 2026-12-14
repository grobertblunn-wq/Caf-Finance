<script lang="ts">
	import type { Component } from 'svelte';
	import {
		ArrowRight,
		BookOpen,
		Building2,
		CalendarDays,
		CheckCircle2,
		ChevronDown,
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
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import AndonSignalCard from '#lib/components/AndonSignalCard.svelte';
	import ContextStatBar, { type ContextStatItem } from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { formatGBP, formatPct, formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const branchName = $derived(data.branch?.name ?? data.activeBranch);
	const companyName = $derived(data.branch?.companyName ?? '');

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

	const isStaff = $derived(data.user?.role === 'staff');
	const isManager = $derived(data.user?.role === 'manager');
	const checksDone = $derived(data.checksSummary?.completedTodayCount ?? 0);
	const checksTotal = $derived(data.checksSummary?.totalActiveTemplates ?? 0);
	const checksPendingVerif = $derived(data.checksSummary?.pendingVerificationCount ?? 0);

	// Live ANDON signal partitions from layout board
	const activeSignals = $derived(
		data.andon.signals
			.filter((s) => s.effectiveSeverity !== 'ok')
			.sort((a, b) => {
				if (a.effectiveSeverity === b.effectiveSeverity) return 0;
				return a.effectiveSeverity === 'critical' ? -1 : 1;
			})
	);
	const acknowledgedSignals = $derived(
		data.andon.signals.filter((s) => s.effectiveSeverity === 'ok' && s.resolution !== null)
	);
	const inControlSignals = $derived(
		data.andon.signals.filter((s) => s.effectiveSeverity === 'ok' && s.resolution === null)
	);

	// Staff frontline signals
	const staffSignals = $derived(
		data.andon.signals.filter((s) =>
			['cold_storage_temps', 'shift_checks', 'staff_certifications'].includes(s.id)
		)
	);

	// Quiet neutral branch context stats (no alarm colours)
	const contextItems = $derived.by<ContextStatItem[]>(() => {
		const items: ContextStatItem[] = [
			{
				label: `Cold Storage (${branchName})`,
				value: `AM ${fridgeAm}/${fridgeTotalUnits} · PM ${fridgePm}/${fridgeTotalUnits}`,
				subtext: data.fridgeWeekVerified ? 'Weekly sheet verified' : 'Weekly EHO verify open',
				href: '/fridge'
			}
		];

		if (data.navPermissions.canWdb) {
			items.push({
				label: `Latest WDB (${branchName})`,
				value: data.latestWdb ? formatGBP(data.latestWdb.grossSales) : 'No WDB Yet',
				subtext: data.latestWdb
					? `WE ${formatUKDate(data.latestWdb.weekEnding)} · GP ${formatPct(data.latestWdb.foodGpPct)}`
					: `No weekly workbook yet for ${branchName}`,
				href: '/wdb'
			});
		}

		if (data.financeSnapshot) {
			items.push({
				label: 'Closing Bank Balance',
				value: formatGBP(data.financeSnapshot.closingBalance),
				subtext: data.financeSnapshot.latestStatementPeriod
					? `Reconciled to ${formatUKDate(data.financeSnapshot.latestStatementPeriod)}`
					: `${data.financeSnapshot.statementCount} statements`,
				href: '/finance/pnl'
			});
		} else {
			items.push({
				label: `Recurring Checks (${branchName})`,
				value: `${checksDone} / ${checksTotal}`,
				subtext: `${checksPendingVerif} awaiting verification`,
				href: '/checks'
			});
		}

		items.push({
			label: `Certifications (${branchName})`,
			value: `${data.signoffStats.verified} / ${data.signoffStats.total}`,
			subtext: `${data.handbookStats.passed}/${data.handbookStats.total} handbook modules`,
			href: '/training?tab=certifications'
		});

		return items;
	});

	interface ModuleCard {
		id: string;
		title: string;
		description: string;
		href: string;
		icon: Component<{ class?: string }>;
		meta: string;
		alertCount: number;
		hasCritical: boolean;
		visible: boolean;
	}

	const modules = $derived<ModuleCard[]>([
		{
			id: 'checks',
			title: 'Checks & Tasks',
			description:
				'Traceable recurring operational & safety checks, cold-storage monitoring, corrective actions & manager sign-offs.',
			href: '/checks',
			icon: Thermometer,
			meta: `${fridgeAm}/${fridgeTotalUnits} Cold AM · ${checksDone}/${checksTotal} Checks`,
			alertCount: data.andon.navCounts.checks.total,
			hasCritical: data.andon.navCounts.checks.critical > 0,
			visible: data.navPermissions.canChecks || data.navPermissions.canFridge
		},
		{
			id: 'wdb',
			title: 'Trading & Cash-Up',
			description:
				'Weekly Day Book: daily sales, till reconciliation, hourly trading, petty cash, wastage, refunds & stock GP%.',
			href: '/wdb',
			icon: FileSpreadsheet,
			meta: data.latestWdb ? `WE ${formatUKDate(data.latestWdb.weekEnding)}` : branchName,
			alertCount: data.andon.navCounts.wdb.total,
			hasCritical: data.andon.navCounts.wdb.critical > 0,
			visible: data.navPermissions.canWdb
		},
		{
			id: 'rota',
			title: 'Rota & Shifts',
			description:
				data.user?.role === 'staff'
					? `View-only weekly shift schedule board for ${branchName} branch.`
					: 'Build weekly shifts, forecast vs actual hours, copy prior week & sync operational labour.',
			href: '/rota',
			icon: CalendarDays,
			meta: `${branchName} Schedule`,
			alertCount: data.andon.navCounts.rota.total,
			hasCritical: data.andon.navCounts.rota.critical > 0,
			visible: data.navPermissions.canRota
		},
		{
			id: 'training',
			title: 'Training & Compliance',
			description:
				'Policy handbooks, knowledge quizzes, regulatory staff certifications with renewal tracking & safety quick reference.',
			href: '/training',
			icon: BookOpen,
			meta: `${data.handbookStats.passed}/${data.handbookStats.total} modules`,
			alertCount: data.andon.navCounts.training.total,
			hasCritical: data.andon.navCounts.training.critical > 0,
			visible: data.navPermissions.canTraining
		},
		{
			id: 'finance',
			title: 'Business & Finance',
			description:
				data.allowedFinanceTabCount >= 12
					? 'Executive finance suite: P&L, trading analytics, menu margin, 12m forecast, debt, payroll, ledger & double-entry books.'
					: `Access ${data.allowedFinanceTabCount} authorised finance & analytics module${data.allowedFinanceTabCount === 1 ? '' : 's'}.`,
			href: '/finance',
			icon: Landmark,
			meta: `${data.allowedFinanceTabCount} modules`,
			alertCount: data.andon.navCounts.finance.total,
			hasCritical: data.andon.navCounts.finance.critical > 0,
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
			meta: data.navPermissions.canAuditLog ? 'Full Admin' : 'Branch Team',
			alertCount: 0,
			hasCritical: false,
			visible: data.navPermissions.canTeam
		}
	]);

	const visibleModules = $derived(modules.filter((m) => m.visible));

	const cookSafeTemps = [
		{
			label: 'Food Fridges',
			target: '0°C – 5°C',
			critical: 'Critical > 8°C',
			icon: Thermometer
		},
		{
			label: 'Drinks Chillers',
			target: '0°C – 8°C',
			critical: 'Critical > 10°C',
			icon: Thermometer
		},
		{
			label: 'Freezers',
			target: '≤ −18°C',
			critical: 'Critical > −15°C',
			icon: Snowflake
		},
		{
			label: 'Hot Holding',
			target: '≥ 63°C',
			critical: 'Legal Min 63°C',
			icon: Flame
		},
		{
			label: 'Core Cooking',
			target: '≥ 75°C',
			critical: '30 sec (or 82°C reheat)',
			icon: Flame
		}
	];
</script>


<div class="space-y-6">
{#if isStaff}
	<!-- ================================================================== -->
	<!-- STAFF MOBILE-FIRST SHIFT VIEW                                      -->
	<!-- ================================================================== -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-5 text-white shadow-md sm:p-6"
	>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<span
				class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
			>
				<MapPin class="size-3.5" />
				{branchName} Shift Hub
			</span>
			<span class="text-xs font-medium text-mint-soft">{todayFormatted}</span>
		</div>

		<h1 class="mt-3 text-2xl font-bold tracking-tight text-white">
			Hi {greetingName}, ready for shift
		</h1>
		<p class="mt-1 text-xs text-mint-soft sm:text-sm">
			Action any open safety signals first, then complete your shift checks and temperature logs.
		</p>
	</section>

	<!-- Frontline ANDON Strip -->
	<AndonPageStrip signals={staffSignals} canResolve={false} title="Shift Safety & Compliance" />

	<!-- 2x2 Large Mobile Tap-Target Grid -->
	<section class="grid grid-cols-2 gap-3 sm:gap-4" aria-label="Staff quick actions">
		<a
			href="/fridge"
			class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-4 shadow-xs transition-all hover:border-sage-accent active:scale-[0.99] sm:p-5"
		>
			<div class="flex items-start justify-between gap-2">
				<div class="flex size-11 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark">
					<Thermometer class="size-5" />
				</div>
				{#if fridgeAlerts > 0}
					<StatusPill tone="critical" label={`${fridgeAlerts} Alert`} />
				{:else}
					<span class="text-xs font-semibold text-ink-muted tabular-nums">
						AM {fridgeAm}/{fridgeTotalUnits}
					</span>
				{/if}
			</div>
			<div class="mt-4">
				<h2 class="text-sm font-bold text-ink-primary sm:text-base">Cold Storage</h2>
				<p class="mt-0.5 text-xs text-ink-muted">Log AM / PM fridge &amp; freezer temps</p>
			</div>
		</a>

		<a
			href="/checks"
			class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-4 shadow-xs transition-all hover:border-sage-accent active:scale-[0.99] sm:p-5"
		>
			<div class="flex items-start justify-between gap-2">
				<div class="flex size-11 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark">
					<ClipboardCheck class="size-5" />
				</div>
				<span class="text-xs font-semibold text-ink-muted tabular-nums">
					{checksDone}/{checksTotal} Done
				</span>
			</div>
			<div class="mt-4">
				<h2 class="text-sm font-bold text-ink-primary sm:text-base">Shift Checks</h2>
				<p class="mt-0.5 text-xs text-ink-muted">Opening, closing &amp; safety tasks</p>
			</div>
		</a>

		<a
			href="/rota"
			class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-4 shadow-xs transition-all hover:border-sage-accent active:scale-[0.99] sm:p-5"
		>
			<div class="flex items-start justify-between gap-2">
				<div class="flex size-11 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark">
					<CalendarDays class="size-5" />
				</div>
				<span class="text-xs font-semibold text-ink-muted">Work Sheet</span>
			</div>
			<div class="mt-4">
				<h2 class="text-sm font-bold text-ink-primary sm:text-base">Rota &amp; Shifts</h2>
				<p class="mt-0.5 text-xs text-ink-muted">View weekly schedule for {branchName}</p>
			</div>
		</a>

		<a
			href="/training"
			class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-4 shadow-xs transition-all hover:border-sage-accent active:scale-[0.99] sm:p-5"
		>
			<div class="flex items-start justify-between gap-2">
				<div class="flex size-11 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark">
					<BookOpen class="size-5" />
				</div>
				<span class="text-xs font-semibold text-ink-muted tabular-nums">
					{data.handbookStats.passed}/{data.handbookStats.total}
				</span>
			</div>
			<div class="mt-4">
				<h2 class="text-sm font-bold text-ink-primary sm:text-base">Training</h2>
				<p class="mt-0.5 text-xs text-ink-muted">Policies, quizzes &amp; certifications</p>
			</div>
		</a>
	</section>

	<!-- Today's Checks Queue -->
	<section class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:p-5">
		<div class="mb-3 flex items-center justify-between gap-2">
			<div>
				<h2 class="text-sm font-bold text-ink-primary">Today&apos;s Recurring Checks</h2>
				<p class="text-xs text-ink-muted">Tap any task to log your completion</p>
			</div>
			<a href="/checks" class="text-xs font-semibold text-sage-accent hover:underline">
				Open All →
			</a>
		</div>

		{#if data.todayChecks.length === 0}
			<p class="text-xs text-ink-muted">No recurring check templates configured yet.</p>
		{:else}
			<div class="divide-y divide-border-sage">
				{#each data.todayChecks as chk (chk.id)}
					<a
						href="/checks"
						class="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-surface-subtle/60"
					>
						<div class="min-w-0">
							<p class="truncate text-sm font-semibold text-ink-primary">{chk.title}</p>
							<p class="text-[11px] text-ink-muted">{chk.category} · {chk.frequency}</p>
						</div>
						{#if chk.completedToday}
							<StatusPill
								tone={chk.latestStatus === 'pass' ? 'pass' : chk.latestStatus === 'caution' ? 'caution' : 'critical'}
								label={chk.latestStatus === 'pass' ? 'Done' : (chk.latestStatus ?? 'Logged').toUpperCase()}
							/>
						{:else}
							<StatusPill tone="caution" label="Pending" />
						{/if}
					</a>
				{/each}
			</div>
		{/if}
	</section>
{:else}
	<!-- ================================================================== -->
	<!-- OWNER / ADMIN & BRANCH MANAGER ANDON COMMAND BOARD                 -->
	<!-- ================================================================== -->
	<section
		class="relative overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-7"
	>
		<div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
					>
						<MapPin class="size-3.5" />
						{branchName} Branch
					</span>
					<span class="rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-mint-light">
						{isManager ? 'Branch Manager View' : 'Owner / Admin View'}
					</span>
					<span class="text-xs font-medium text-mint-soft">{todayFormatted}</span>
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Welcome back, {greetingName}
				</h1>
				<p class="max-w-2xl text-sm text-mint-soft">
					{companyName || data.org.orgName} · Live operational &amp; financial checks for {branchName}.
				</p>
			</div>
		</div>
	</section>

	<!-- PRIORITIZED FOCUS QUEUE (NARROW SURFACE) -->
	{#if data.focusQueue && data.focusQueue.length > 0}
		<section
			aria-label="Prioritized Focus Queue"
			class="rounded-2xl border border-[#7BB59D] bg-[#EAF2EE] p-5 shadow-xs"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<p class="text-xs font-bold tracking-wider text-[#2E6F56] uppercase">
						Focus Queue · Resolve In Order
					</p>
					<p class="text-xs text-[#4C6158]">
						{data.focusQueue.length} item{data.focusQueue.length === 1 ? '' : 's'} ranked by impact for your role
					</p>
				</div>
				<a
					href="/resources"
					class="text-xs font-semibold text-[#2E6F56] underline-offset-2 hover:underline"
				>
					Open Resources →
				</a>
			</div>
			<ul class="mt-3 space-y-2">
				{#each data.focusQueue.slice(0, 5) as item (item.signal.id)}
					<li class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D5E2DC] bg-white px-4 py-3">
						<div class="min-w-0 flex-1">
							<div class="flex flex-wrap items-center gap-2">
								<span
									class="rounded-full px-2 py-0.5 text-[11px] font-bold {item.signal.effectiveSeverity === 'critical'
										? 'bg-[#FCEBEC] text-[#C0322B]'
										: 'bg-[#FEF4E2] text-[#B86E08]'}"
								>
									{item.priorityRankLabel}
								</span>
								<span class="text-sm font-semibold text-[#17221D]">{item.signal.title}</span>
								<span class="text-xs font-medium text-[#4C6158]">· {item.signal.metricValue}</span>
							</div>
							<p class="mt-0.5 text-xs text-[#4C6158]">{item.signal.triggerSummary}</p>
						</div>
						<a
							href={item.signal.actionHref}
							class="shrink-0 rounded-lg bg-[#2E6F56] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#235844]"
						>
							{item.signal.actionLabel}
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<section class="flex items-center justify-between rounded-2xl border border-[#D5E2DC] bg-[#E6F5EE] px-5 py-4">
			<div class="flex items-center gap-3">
				<CheckCircle2 class="size-5 text-[#147852]" />
				<div>
					<p class="text-sm font-semibold text-[#17221D]">All clear — nothing needs your attention right now</p>
					<p class="text-xs text-[#4C6158]">All monitored signals for your role are within target.</p>
				</div>
			</div>
		</section>
	{/if}

	<!-- DEEP DRILL-DOWN (HIDDEN BY DEFAULT TO KEEP SURFACE CLEAN) -->
	<details class="group rounded-2xl border border-[#D5E2DC] bg-white shadow-xs">
		<summary class="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-semibold text-[#17221D] hover:bg-[#F4F8F6]">
			<span>Full operational &amp; signal breakdown ({activeSignals.length} active · {inControlSignals.length} in control)</span>
			<ChevronDown class="size-4 text-[#4C6158] transition-transform group-open:rotate-180" />
		</summary>
		<div class="space-y-6 border-t border-[#D5E2DC] p-5">

	<!-- ACTION BOARD -->
	<section class="space-y-3.5" aria-label="Action board">
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-5 py-3.5 shadow-xs">
			<div class="flex flex-wrap items-center gap-2.5">
				<h2 class="text-base font-bold tracking-tight text-ink-primary">
					Action Board ({branchName})
				</h2>
				{#if data.andon.totalCritical > 0}
					<StatusPill
						tone="critical"
						dot
						label={`${data.andon.totalCritical} Urgent`}
					/>
				{/if}
				{#if data.andon.totalCaution > 0}
					<StatusPill
						tone="caution"
						dot
						label={`${data.andon.totalCaution} Action Needed`}
					/>
				{/if}
				{#if data.andon.totalActive === 0}
					<StatusPill
						tone="pass"
						dot
						label={`All ${data.andon.totalControls} Checks In Range`}
					/>
				{/if}
			</div>

			<div class="flex items-center gap-3 text-xs text-ink-muted">
				{#if acknowledgedSignals.length > 0}
					<span>{acknowledgedSignals.length} acknowledged</span>
				{/if}
				<span>{inControlSignals.length} in control</span>
			</div>
		</div>

		{#if activeSignals.length > 0}
			<div class="space-y-3">
				{#each activeSignals as signal (signal.id)}
					<AndonSignalCard {signal} canResolve={data.andon.canResolve} />
				{/each}
			</div>
		{:else}
			<div class="flex items-center gap-3 rounded-2xl border border-status-pass/30 bg-status-pass-soft/70 px-5 py-4 text-sm text-pine-dark">
				<CheckCircle2 class="size-5 shrink-0 text-status-pass" />
				<div>
					<p class="font-bold">Clear to Trade — No Open Alerts</p>
					<p class="text-xs text-ink-muted">
						All {data.andon.totalControls} monitored safety, trading, labour, and financial checks are
						within configured target bands.
					</p>
				</div>
			</div>
		{/if}

		{#if acknowledgedSignals.length > 0 || inControlSignals.length > 0}
			<details class="rounded-2xl border border-border-sage bg-white px-5 py-3 shadow-xs">
				<summary class="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-ink-muted hover:text-ink-primary">
					<span>
						Show {inControlSignals.length} in-control{acknowledgedSignals.length > 0
							? ` & ${acknowledgedSignals.length} acknowledged/snoozed`
							: ''} signals
					</span>
					<ChevronDown class="size-4" />
				</summary>
				<div class="mt-4 space-y-2.5">
					{#each acknowledgedSignals as signal (signal.id)}
						<AndonSignalCard {signal} canResolve={data.andon.canResolve} compact />
					{/each}
					{#each inControlSignals as signal (signal.id)}
						<AndonSignalCard {signal} canResolve={data.andon.canResolve} compact />
					{/each}
				</div>
			</details>
		{/if}
	</section>

	<!-- Quiet Context Strip (Non-Alarm Reference Numbers) -->
	<section class="space-y-2" aria-label="Branch context metrics">
		<h2 class="text-xs font-semibold tracking-wider text-ink-muted uppercase">
			Branch Context ({branchName})
		</h2>
		<ContextStatBar items={contextItems} />
	</section>

	<!-- Permitted Modules Grid -->
	<section class="space-y-3.5">
		<div>
			<h2 class="text-lg font-bold tracking-tight text-ink-primary">Workspace Modules</h2>
			<p class="text-xs text-ink-muted">
				Showing modules authorised for {isManager ? 'Branch Manager' : 'Owner / Admin'}.
			</p>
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
								class="flex size-11 items-center justify-center rounded-xl border border-border-sage bg-surface-tint text-pine-dark transition-colors group-hover:border-sage-accent group-hover:bg-sage-accent group-hover:text-white"
							>
								<Icon class="size-5" />
							</div>
							{#if mod.alertCount > 0}
								<StatusPill
									tone={mod.hasCritical ? 'critical' : 'caution'}
									dot
									label={`${mod.alertCount} alert${mod.alertCount === 1 ? '' : 's'}`}
								/>
							{:else}
								<span class="text-[11px] font-medium text-ink-muted">{mod.meta}</span>
							{/if}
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
		</div>
	</details>
{/if}

	<!-- Collapsible Static Reference Strip (CookSafe Thresholds & Emergency Contacts) -->
	<details class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2.5">
				<div class="flex size-8 items-center justify-center rounded-xl bg-pine-dark text-mint-light">
					<ShieldAlert class="size-4" />
				</div>
				<div>
					<h2 class="text-sm font-bold text-ink-primary">
						Reference: CookSafe Critical Temperatures &amp; {data.branch?.name ?? branchName} Site Contacts
					</h2>
					<p class="text-xs text-ink-muted">
						Mandatory FSS CCP-04 / CCP-06 limits, emergency shut-offs &amp; EHO contacts
					</p>
				</div>
			</div>
			<span class="inline-flex items-center gap-1 text-xs font-semibold text-sage-accent">
				<span>Expand Reference</span>
				<ChevronDown class="size-4" />
			</span>
		</summary>

		<div class="mt-5 space-y-5 border-t border-border-sage pt-4">
			<div>
				<div class="mb-3 flex items-center justify-between gap-2">
					<p class="text-xs font-bold tracking-wider text-ink-muted uppercase">
						Food Standards Scotland — CookSafe Critical Temperatures
					</p>
					<a href="/manual" class="text-xs font-semibold text-sage-accent hover:underline">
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
							<p class="mt-1 text-[11px] font-medium text-ink-muted">{item.critical}</p>
						</div>
					{/each}
				</div>
			</div>

			{#if data.branch}
				<div>
					<div class="mb-3 flex items-center gap-2">
						<Building2 class="size-4 text-sage-accent" />
						<p class="text-xs font-bold tracking-wider text-ink-muted uppercase">
							{data.branch.name} Site Quick Reference ({data.branch.location})
						</p>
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
							<p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								<Wrench class="size-3.5" />
								Utility Shut-Offs
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.shutoffs}</p>
						</div>
						<div class="rounded-xl border border-border-sage/80 bg-surface-subtle p-3.5">
							<p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
								<Phone class="size-3.5" />
								Local EHO &amp; Nearest A&amp;E
							</p>
							<p class="mt-1 text-sm font-medium text-ink-primary">{data.branch.localEho}</p>
							<p class="mt-0.5 text-xs text-ink-muted">A&amp;E: {data.branch.nearestAe}</p>
						</div>
						<div class="rounded-xl border border-status-danger/45 bg-status-danger-soft/60 p-3.5">
							<p class="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-ink-primary uppercase">
								<span class="size-2 rounded-full bg-status-danger"></span>
								Gas &amp; 999 Emergency
							</p>
							<p class="mt-1 text-sm font-bold text-ink-primary">{data.branch.gasEmergency}</p>
							<p class="mt-0.5 text-xs text-ink-muted">Fire / Ambulance / Police: Dial 999</p>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</details>
</div>
