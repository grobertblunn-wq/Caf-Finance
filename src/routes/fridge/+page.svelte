<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		AlertTriangle,
		CalendarDays,
		CheckCircle2,
		ChevronLeft,
		ChevronRight,
		ClipboardList,
		Download,
		Minus,
		Plus,
		Printer,
		Settings2,
		ShieldAlert,
		ShieldCheck,
		Snowflake,
		Thermometer,
		Trash2,
		Wine
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import * as Tabs from '$lib/components/ui/tabs';
	import { Textarea } from '$lib/components/ui/textarea';
	import {
		evaluateTempStatus,
		getReadingDateForDay,
		parseNumeric,
		snapToMondayISO
	} from '$lib/domain/calculations';
	import {
		DAY_KEYS,
		type ColdUnitType,
		type DayKey,
		type ShiftSlot,
		type TempStatus
	} from '$lib/domain/types';
	import { formatTemp, formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type ColdUnit = PageProps['data']['units'][number];
	type TempReading = PageProps['data']['readings'][number];

	// Active UI tab and Phone Check-In day/shift selectors
	let activeTab = $state<'checkin' | 'sheet' | 'actions'>('checkin');
	let selectedDay = $state<DayKey>('Mon');
	let selectedShift = $state<ShiftSlot>('AM');

	// Track initial navigation query params cleanly when week changes
	let syncedWeekKey = $state('');
	$effect(() => {
		const key = `${data.branchId}:${data.weekCommencing}:${data.initialTab}:${data.initialDay}:${data.initialShift}`;
		if (syncedWeekKey === '') {
			activeTab = data.initialTab;
			selectedDay = data.initialDay;
			selectedShift = data.initialShift;
			syncedWeekKey = key;
		}
	});

	// Derive default staff initials from logged-in user displayName/name
	function computeUserInitials(displayName: string, name: string): string {
		const source = (displayName || name || '').trim();
		if (!source) return '';
		const parts = source.split(/\s+/).filter(Boolean);
		if (parts.length === 1) {
			return parts[0].slice(0, 2).toUpperCase();
		}
		return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase().slice(0, 4);
	}

	const defaultInitials = $derived(
		computeUserInitials(data.user?.displayName ?? '', data.user?.name ?? '')
	);

	// Helper: current HH:MM string
	function getCurrentTimeHHMM(): string {
		const now = new Date();
		const hh = String(now.getHours()).padStart(2, '0');
		const mm = String(now.getMinutes()).padStart(2, '0');
		return `${hh}:${mm}`;
	}

	// ============================================================================
	// Modal 1: Temp Entry & Mandatory HACCP Principle 5 Modal (Fixes Bug #6)
	// Passes (day, shift, unit) directly into modal state — zero stale closures!
	// ============================================================================
	interface TempModalSlot {
		day: DayKey;
		shift: ShiftSlot;
		unit: ColdUnit;
	}

	let modalSlot = $state<TempModalSlot | null>(null);
	let modalTempStr = $state('3.0');
	let modalTime = $state('08:00');
	let modalInitials = $state('');
	let modalActionTaken = $state('');
	let modalRecheckTemp = $state('');
	let modalRecheckTime = $state('');
	let modalFoodDiscarded = $state(false);
	let modalSubmitting = $state(false);

	// ============================================================================
	// Modal 2: Customise Unit Names Modal (Manager / Admin only)
	// ============================================================================
	interface EditableUnitDraft {
		id: string;
		code: string;
		name: string;
		type: ColdUnitType;
		targetMin: string;
		targetMax: string;
		criticalLimit: string;
	}

	let unitsModalOpen = $state(false);
	let unitDrafts = $state<EditableUnitDraft[]>([]);
	let unitsSubmitting = $state(false);

	// ============================================================================
	// HACCP Principle 6 Weekly Verification State (Fixes Bug #8!)
	// Resets cleanly whenever weekCommencing, activeBranch, or verification changes
	// ============================================================================
	let verifyProbeCalibrated = $state(true);
	let verifyNotes = $state('');
	let verifySubmitting = $state(false);

	$effect(() => {
		// Explicitly depend on branchId, weekCommencing, and verification
		const _branch = data.branchId;
		const _week = data.weekCommencing;
		const v = data.verification;
		void _branch;
		void _week;
		verifyProbeCalibrated = v ? v.probeCalibrated : true;
		verifyNotes = v ? v.notes : '';
	});

	// Close modals automatically when their form action succeeds
	$effect(() => {
		if (form?.success) {
			if (form.action === 'logReading') {
				modalSlot = null;
			} else if (form.action === 'updateUnits') {
				unitsModalOpen = false;
			}
		}
	});

	// ============================================================================
	// Lookups & Computed Metrics (pure $derived, no fabricated readings - Bug #7)
	// ============================================================================
	const branchName = $derived(
		data.branch?.name ?? (data.branchId === 'shawlands' ? 'Shawlands' : 'Battlefield')
	);

	const readingsBySlot = $derived.by(() => {
		const map: Record<string, TempReading> = {};
		for (const r of data.readings) {
			map[`${r.dayKey}|${r.shift}|${r.unitId}`] = r;
		}
		return map;
	});

	const caByReadingId = $derived.by(() => {
		const map: Record<string, PageProps['data']['correctiveActions'][number]> = {};
		for (const ca of data.correctiveActions) {
			if (ca.tempReadingId && !map[ca.tempReadingId]) {
				map[ca.tempReadingId] = ca;
			}
		}
		return map;
	});

	function getSlotReading(day: DayKey, shift: ShiftSlot, unitId: string): TempReading | null {
		return readingsBySlot[`${day}|${shift}|${unitId}`] ?? null;
	}

	const totalWeeklySlots = $derived(data.units.length * 14);
	const loggedCount = $derived(data.readings.length);
	const passCount = $derived(data.readings.filter((r) => r.status === 'pass').length);
	const cautionCount = $derived(data.readings.filter((r) => r.status === 'caution').length);
	const criticalCount = $derived(data.readings.filter((r) => r.status === 'critical').length);
	const alertCount = $derived(cautionCount + criticalCount);
	const completionPct = $derived(
		totalWeeklySlots > 0 ? Math.round((loggedCount / totalWeeklySlots) * 100) : 0
	);

	// Selected day/shift progress
	const selectedSlotLoggedCount = $derived.by(() => {
		let count = 0;
		for (const u of data.units) {
			if (getSlotReading(selectedDay, selectedShift, u.id)) count++;
		}
		return count;
	});

	const unitGroups = $derived.by(() => {
		const fridges = data.units.filter((u) => u.type === 'fridge');
		const drinks = data.units.filter((u) => u.type === 'drinks');
		const freezers = data.units.filter((u) => u.type === 'freezer');
		return [
			{
				type: 'fridge' as const,
				title: 'Food Fridges',
				spec: 'Target 0°C – 5°C · Critical Limit 8°C',
				icon: Thermometer,
				units: fridges
			},
			{
				type: 'drinks' as const,
				title: 'Drinks Chillers',
				spec: 'Target 0°C – 8°C · Critical Limit 10°C',
				icon: Wine,
				units: drinks
			},
			{
				type: 'freezer' as const,
				title: 'Freezers',
				spec: 'Target ≤ −18°C · Critical Limit −15°C',
				icon: Snowflake,
				units: freezers
			}
		].filter((g) => g.units.length > 0);
	});

	const weekEndSunday = $derived(getReadingDateForDay(data.weekCommencing, 'Sun'));

	// ============================================================================
	// Week Navigation (snaps any date to Monday - Fixes Bug #9)
	// ============================================================================
	function shiftWeekIso(mondayIso: string, deltaDays: number): string {
		const [y, m, d] = mondayIso.split('-').map(Number);
		const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
		return snapToMondayISO(dt.toISOString().slice(0, 10));
	}

	function navigateToWeek(dateInput: string) {
		const snapped = snapToMondayISO(dateInput);
		goto(`/fridge?week=${encodeURIComponent(snapped)}`);
	}

	function handleDatePickerChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (!input.value) return;
		navigateToWeek(input.value);
	}

	// ============================================================================
	// Modal Openers & Live HACCP Evaluation
	// ============================================================================
	function getDefaultTempForType(type: ColdUnitType): string {
		if (type === 'freezer') return '-19.0';
		if (type === 'drinks') return '4.0';
		return '3.0';
	}

	function openTempModal(day: DayKey, shift: ShiftSlot, unit: ColdUnit) {
		if (!data.permissions.canLog) return;
		const existing = getSlotReading(day, shift, unit.id);
		const existingCa = existing ? caByReadingId[existing.id] : undefined;

		modalSlot = { day, shift, unit };
		modalTempStr = existing
			? parseNumeric(existing.tempC).toFixed(1)
			: getDefaultTempForType(unit.type);
		modalTime = existing ? existing.recordedTime : getCurrentTimeHHMM();
		modalInitials = existing ? existing.initials : defaultInitials;
		modalActionTaken = existingCa ? existingCa.actionTaken : '';
		modalRecheckTemp = existingCa ? existingCa.recheckTempC : '';
		modalRecheckTime = existingCa ? existingCa.recheckTime : '';
		modalFoodDiscarded = existingCa ? existingCa.foodDiscarded : false;
	}

	function stepModalTemp(delta: number) {
		const parsed = Number(modalTempStr);
		const base = Number.isFinite(parsed)
			? parsed
			: modalSlot
				? Number(getDefaultTempForType(modalSlot.unit.type))
				: 3.0;
		modalTempStr = (Math.round((base + delta) * 10) / 10).toFixed(1);
	}

	const parsedModalTemp = $derived.by(() => {
		if (modalTempStr.trim() === '') return null;
		const n = Number(modalTempStr);
		return Number.isFinite(n) ? n : null;
	});

	const liveModalStatus = $derived.by<TempStatus | null>(() => {
		if (!modalSlot || parsedModalTemp === null) return null;
		return evaluateTempStatus(
			{
				type: modalSlot.unit.type,
				targetMax: parseNumeric(modalSlot.unit.targetMax),
				criticalLimit: parseNumeric(modalSlot.unit.criticalLimit)
			},
			parsedModalTemp
		);
	});

	const requiresCorrectiveAction = $derived(
		liveModalStatus === 'caution' || liveModalStatus === 'critical'
	);

	const canSubmitTempModal = $derived(
		modalSlot !== null &&
			parsedModalTemp !== null &&
			modalInitials.trim().length > 0 &&
			(!requiresCorrectiveAction || modalActionTaken.trim().length > 0) &&
			!modalSubmitting
	);

	const quickCorrectiveChips = [
		'Door seal checked & shut tightly; recheck scheduled in 30 mins.',
		'Unit mid-defrost cycle; stock checked with calibrated probe & recheck in 30 mins.',
		'High-risk stock relocated to backup fridge; thermostat adjusted & engineer notified.',
		'Stock held >8°C for >4 hours discarded per FSS CookSafe CCP-04; unit taken out of service.'
	] as const;

	function openUnitsModal() {
		unitDrafts = data.units.map((u) => ({
			id: u.id,
			code: u.code,
			name: u.name,
			type: u.type,
			targetMin: u.targetMin,
			targetMax: u.targetMax,
			criticalLimit: u.criticalLimit
		}));
		unitsModalOpen = true;
	}

	function statusLabel(status: TempStatus): string {
		if (status === 'pass') return 'Pass';
		if (status === 'caution') return 'Caution';
		return 'Critical';
	}

	function formatShortDayDate(day: DayKey): string {
		const iso = getReadingDateForDay(data.weekCommencing, day);
		const [, m, d] = iso.split('-');
		return `${d}/${m}`;
	}

	const matrixRows = $derived.by(() => {
		const rows: Array<{ day: DayKey; shift: ShiftSlot; dateIso: string }> = [];
		for (const day of DAY_KEYS) {
			const dateIso = getReadingDateForDay(data.weekCommencing, day);
			rows.push({ day, shift: 'AM', dateIso });
			rows.push({ day, shift: 'PM', dateIso });
		}
		return rows;
	});

	const unitsPayloadJson = $derived(
		JSON.stringify(
			unitDrafts.map((u) => ({
				id: u.id,
				code: u.code.trim(),
				name: u.name.trim()
			}))
		)
	);
</script>

<svelte:head>
	<title>Fridge &amp; Freezer Checks ({branchName}) — Spill The Beans</title>
</svelte:head>

<div class="space-y-6">
	<!-- Deep Espresso-Pine Header Banner & Canonical Monday Week Selector -->
	<section
		class="relative overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-7"
	>
		<div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
					>
						<Thermometer class="size-3.5" />
						FSS CookSafe CCP-04 · {branchName}
					</span>
					{#if data.verification}
						<span
							class="inline-flex items-center gap-1.5 rounded-full border border-status-pass/40 bg-status-pass/25 px-3 py-1 text-xs font-semibold text-mint-light"
						>
							<ShieldCheck class="size-3.5" />
							Verified by {data.verification.managerName}
						</span>
					{:else}
						<span
							class="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-mint-soft"
						>
							Weekly Verification Open
						</span>
					{/if}
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Fridge &amp; Freezer Temperature Checks
				</h1>
				<p class="max-w-2xl text-sm text-mint-soft/90">
					Week Commencing <strong class="font-semibold text-white">
						{formatUKDate(data.weekCommencing)}
					</strong>
					(Mon {formatUKDate(data.weekCommencing)} – Sun {formatUKDate(weekEndSunday)}) ·
					Twice-daily AM/PM cold chain monitoring with mandatory HACCP Principle 5 corrective
					actions.
				</p>
			</div>

			<!-- Canonical Monday Week Controls (Bug #9 Fix) -->
			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onclick={() => navigateToWeek(shiftWeekIso(data.weekCommencing, -7))}
					class="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
					title="Previous week"
				>
					<ChevronLeft class="size-4" />
					<span class="hidden sm:inline">Prev</span>
				</button>

				<label
					class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-pine-dark/70 px-3 py-1.5 text-xs text-mint-light"
				>
					<CalendarDays class="size-3.5 shrink-0 text-mint-soft" />
					<span class="sr-only">Jump to week (snaps to Monday)</span>
					<input
						type="date"
						value={data.weekCommencing}
						onchange={handleDatePickerChange}
						class="bg-transparent text-xs font-semibold text-white scheme-dark focus:outline-none"
					/>
				</label>

				<button
					type="button"
					onclick={() => navigateToWeek(shiftWeekIso(data.weekCommencing, 7))}
					class="inline-flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
					title="Next week"
				>
					<span class="hidden sm:inline">Next</span>
					<ChevronRight class="size-4" />
				</button>

				{#if data.weekCommencing !== data.currentWeekMonday}
					<button
						type="button"
						onclick={() => navigateToWeek(data.currentWeekMonday)}
						class="rounded-xl bg-sage-accent px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sage-hover"
					>
						This Week
					</button>
				{/if}
			</div>
		</div>
	</section>

	<!-- Server Form Action Feedback Banner -->
	{#if form?.error}
		<div
			role="alert"
			class="flex items-start gap-3 rounded-2xl border border-status-danger/30 bg-status-danger-soft px-4 py-3 text-sm text-status-danger"
		>
			<AlertCircle class="mt-0.5 size-4 shrink-0" />
			<p class="font-medium">{form.error}</p>
		</div>
	{:else if form?.success}
		<div
			role="status"
			class="flex items-start gap-3 rounded-2xl border border-status-pass/30 bg-status-pass-soft px-4 py-3 text-sm text-status-pass"
		>
			<CheckCircle2 class="mt-0.5 size-4 shrink-0" />
			<p class="font-medium">{form.success}</p>
		</div>
	{/if}

	<!-- Weekly KPI Summary Strip -->
	<section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Weekly fridge KPIs">
		<KpiCard
			label="Weekly Slots Logged"
			value={`${loggedCount} / ${totalWeeklySlots}`}
			subtext={`${completionPct}% of Mon–Sun AM/PM checks recorded`}
			tone={completionPct >= 90 ? 'pass' : 'default'}
			icon={ClipboardList}
		>
			{#snippet badge()}
				<StatusPill tone={completionPct >= 90 ? 'pass' : 'info'} label={`${completionPct}%`} />
			{/snippet}
		</KpiCard>

		<KpiCard
			label="In-Range Readings"
			value={String(passCount)}
			subtext="Compliant with CookSafe CCP-04 targets"
			tone={passCount > 0 ? 'pass' : 'default'}
			icon={CheckCircle2}
		>
			{#snippet badge()}
				<StatusPill tone="pass" label="Pass" />
			{/snippet}
		</KpiCard>

		<KpiCard
			label="HACCP Deviations"
			value={String(alertCount)}
			subtext={`${criticalCount} critical · ${cautionCount} caution (${data.correctiveActions.length} actions logged)`}
			tone={criticalCount > 0 ? 'critical' : cautionCount > 0 ? 'caution' : 'pass'}
			icon={AlertTriangle}
		>
			{#snippet badge()}
				{#if criticalCount > 0}
					<StatusPill tone="critical" dot label={`${criticalCount} Critical`} />
				{:else if cautionCount > 0}
					<StatusPill tone="caution" dot label={`${cautionCount} Caution`} />
				{:else}
					<StatusPill tone="pass" dot label="All Clear" />
				{/if}
			{/snippet}
		</KpiCard>

		<KpiCard
			label="Manager Verification"
			value={data.verification ? 'Verified' : 'Pending'}
			subtext={data.verification
				? `${data.verification.managerName} · ${formatUKDate(data.verification.signedAt, { includeTime: true })}`
				: 'HACCP Principle 6 sign-off open'}
			tone={data.verification ? 'pass' : 'info'}
			icon={ShieldCheck}
		>
			{#snippet badge()}
				<StatusPill
					tone={data.verification ? 'pass' : 'caution'}
					label={data.verification
						? data.verification.probeCalibrated
							? 'Probe Calibrated'
							: 'Probe Unchecked'
						: 'Awaiting Sign-Off'}
				/>
			{/snippet}
		</KpiCard>
	</section>

	<!-- 3-Tab CookSafe Workspace -->
	<Tabs.Root bind:value={activeTab} class="space-y-5">
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<Tabs.List
				class="inline-flex h-auto w-full flex-wrap gap-1 rounded-2xl border border-border-sage bg-white p-1.5 shadow-xs sm:w-auto"
			>
				<Tabs.Trigger
					value="checkin"
					class="flex-1 rounded-xl px-4 py-2 text-xs font-semibold text-ink-muted transition-all data-[state=active]:bg-pine-dark data-[state=active]:text-white sm:flex-none"
				>
					Phone Check-In
				</Tabs.Trigger>
				<Tabs.Trigger
					value="sheet"
					class="flex-1 rounded-xl px-4 py-2 text-xs font-semibold text-ink-muted transition-all data-[state=active]:bg-pine-dark data-[state=active]:text-white sm:flex-none"
				>
					Weekly Sheet (EHO)
				</Tabs.Trigger>
				<Tabs.Trigger
					value="actions"
					class="flex-1 rounded-xl px-4 py-2 text-xs font-semibold text-ink-muted transition-all data-[state=active]:bg-pine-dark data-[state=active]:text-white sm:flex-none"
				>
					Corrective Actions ({data.correctiveActions.length})
				</Tabs.Trigger>
			</Tabs.List>

			<div class="flex flex-wrap items-center gap-2">
				{#if data.permissions.canManageUnits}
					<Button
						type="button"
						variant="outline"
						size="sm"
						onclick={openUnitsModal}
						class="rounded-xl border-border-sage bg-white text-xs font-semibold text-ink-primary hover:bg-surface-tint"
					>
						<Settings2 class="size-3.5 text-sage-accent" />
						Customise Unit Names
					</Button>
				{/if}

				<a
					href={`/fridge/print?week=${encodeURIComponent(data.weekCommencing)}`}
					class="inline-flex items-center gap-1.5 rounded-xl bg-pine-dark px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-pine-mid"
				>
					<Printer class="size-3.5 text-mint-light" />
					<span>A4 EHO Print Sheet</span>
				</a>

				{#if data.permissions.canExport}
					<a
						href={`/api/export/fridge-readings?week=${encodeURIComponent(data.weekCommencing)}&branch=${encodeURIComponent(data.branchId)}`}
						class="inline-flex items-center gap-1.5 rounded-xl border border-border-sage bg-white px-3.5 py-2 text-xs font-semibold text-ink-primary shadow-xs transition-colors hover:bg-surface-tint"
					>
						<Download class="size-3.5 text-sage-accent" />
						<span>Export CSV</span>
					</a>
				{/if}
			</div>
		</div>

		<!-- ================================================================== -->
		<!-- TAB 1: Phone Check-In                                              -->
		<!-- ================================================================== -->
		<Tabs.Content value="checkin" class="space-y-5">
			<!-- Day & Shift Selector Bar -->
			<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs sm:p-5">
				<div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
					<div class="space-y-1.5">
						<p class="text-[11px] font-semibold tracking-wider text-sage-muted uppercase">
							Select Check-In Day ({formatUKDate(
								getReadingDateForDay(data.weekCommencing, selectedDay)
							)})
						</p>
						<div class="grid grid-cols-7 gap-1.5">
							{#each DAY_KEYS as day (day)}
								{@const isToday =
									data.weekCommencing === data.currentWeekMonday && day === data.todayDayKey}
								{@const isSelected = selectedDay === day}
								<button
									type="button"
									onclick={() => (selectedDay = day)}
									class={[
										'flex flex-col items-center rounded-xl border px-2 py-2 text-center transition-all',
										isSelected
											? 'border-pine-dark bg-pine-dark text-white shadow-xs'
											: isToday
												? 'border-sage-accent/60 bg-surface-tint text-pine-dark hover:border-sage-accent'
												: 'border-border-sage bg-surface-subtle text-ink-primary hover:border-border-strong'
									]}
								>
									<span class="text-xs font-bold">{day}</span>
									<span
										class={[
											'mt-0.5 text-[10px] tabular-nums',
											isSelected ? 'text-mint-soft' : 'text-ink-muted'
										]}
									>
										{formatShortDayDate(day)}
									</span>
								</button>
							{/each}
						</div>
					</div>

					<div class="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
						<div class="inline-flex rounded-xl border border-border-sage bg-surface-subtle p-1">
							{#each ['AM', 'PM'] as const as shift (shift)}
								<button
									type="button"
									onclick={() => (selectedShift = shift)}
									class={[
										'rounded-lg px-4 py-2 text-xs font-bold transition-colors',
										selectedShift === shift
											? 'bg-sage-accent text-white shadow-xs'
											: 'text-ink-muted hover:text-ink-primary'
									]}
								>
									{shift === 'AM' ? 'AM Opening Check' : 'PM Afternoon Check'}
								</button>
							{/each}
						</div>

						<div
							class="rounded-xl border border-border-sage bg-surface-tint px-3.5 py-2 text-right"
						>
							<p class="text-[11px] font-medium text-ink-muted">
								{selectedDay}
								{selectedShift} Progress
							</p>
							<p class="text-sm font-bold text-pine-dark tabular-nums">
								{selectedSlotLoggedCount} / {data.units.length} units
							</p>
						</div>
					</div>
				</div>
			</div>

			<!-- 3 Cold Storage Unit Groups -->
			{#each unitGroups as group (group.type)}
				{@const GroupIcon = group.icon}
				<section class="space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div class="flex items-center gap-2.5">
							<div
								class="flex size-8 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
							>
								<GroupIcon class="size-4" />
							</div>
							<div>
								<h2 class="text-sm font-bold text-ink-primary">{group.title}</h2>
								<p class="text-xs text-ink-muted">{group.spec}</p>
							</div>
						</div>
						<StatusPill tone="neutral" label={`${group.units.length} units`} />
					</div>

					<div class="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
						{#each group.units as unit (unit.id)}
							{@const reading = getSlotReading(selectedDay, selectedShift, unit.id)}
							{@const tone = reading ? reading.status : 'neutral'}
							<button
								type="button"
								disabled={!data.permissions.canLog}
								onclick={() => openTempModal(selectedDay, selectedShift, unit)}
								class={[
									'group flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none disabled:cursor-default disabled:hover:translate-y-0',
									reading?.status === 'critical'
										? 'border-status-danger/50 bg-status-danger-soft/30'
										: reading?.status === 'caution'
											? 'border-status-warn/50 bg-status-warn-soft/30'
											: reading?.status === 'pass'
												? 'border-status-pass/35'
												: 'border-border-sage hover:border-border-strong'
								]}
							>
								<div class="flex items-start justify-between gap-3">
									<div class="min-w-0">
										<p class="text-[11px] font-bold tracking-wider text-sage-accent uppercase">
											{unit.code}
										</p>
										<h3 class="mt-0.5 truncate text-sm font-bold text-ink-primary">
											{unit.name}
										</h3>
									</div>
									{#if reading}
										<StatusPill tone={reading.status} dot label={statusLabel(reading.status)} />
									{:else}
										<StatusPill tone="neutral" label="Not logged" />
									{/if}
								</div>

								<div class="mt-4 flex items-end justify-between gap-2">
									{#if reading}
										<div>
											<p
												class={[
													'text-2xl font-bold tracking-tight tabular-nums',
													tone === 'critical'
														? 'text-status-danger'
														: tone === 'caution'
															? 'text-status-warn'
															: 'text-pine-dark'
												]}
											>
												{formatTemp(reading.tempC)}
											</p>
											<p class="mt-0.5 text-[11px] text-ink-muted">
												Logged at {reading.recordedTime} by
												<strong class="font-semibold text-ink-primary">{reading.initials}</strong>
											</p>
										</div>
										<span
											class="text-xs font-semibold text-sage-accent opacity-80 group-hover:opacity-100"
										>
											Edit →
										</span>
									{:else}
										<div>
											<p class="text-lg font-semibold text-ink-light">Not logged</p>
											<p class="mt-0.5 text-[11px] text-ink-muted">
												Target {unit.type === 'freezer'
													? `≤ ${unit.targetMax}°C`
													: `${unit.targetMin}°C – ${unit.targetMax}°C`}
											</p>
										</div>
										<span
											class="rounded-lg bg-surface-tint px-2.5 py-1 text-xs font-semibold text-sage-accent transition-colors group-hover:bg-sage-accent group-hover:text-white"
										>
											Log temp
										</span>
									{/if}
								</div>
							</button>
						{/each}
					</div>
				</section>
			{/each}
		</Tabs.Content>

		<!-- ================================================================== -->
		<!-- TAB 2: Weekly Sheet (EHO) + HACCP Principle 6 Manager Verification -->
		<!-- ================================================================== -->
		<Tabs.Content value="sheet" class="space-y-6">
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div
					class="flex flex-wrap items-center justify-between gap-3 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
				>
					<div>
						<h2 class="text-sm font-bold text-ink-primary">
							Weekly Cold Storage Matrix — WC {formatUKDate(data.weekCommencing)}
						</h2>
						<p class="text-xs text-ink-muted">
							Click any cell to log or update that exact Day / Shift / Unit reading.
						</p>
					</div>
					<div class="flex flex-wrap items-center gap-2 text-xs">
						<StatusPill tone="pass" dot label="Pass" />
						<StatusPill tone="caution" dot label="Caution (Action Req.)" />
						<StatusPill tone="critical" dot label="Critical (Action Req.)" />
					</div>
				</div>

				<div class="overflow-x-auto">
					<table class="w-full min-w-[920px] border-collapse text-left text-xs">
						<thead>
							<tr class="bg-table-head text-white">
								<th
									class="sticky left-0 z-10 border-r border-pine-light bg-table-head px-3 py-3 font-semibold"
								>
									Day / Shift
								</th>
								{#each data.units as unit (unit.id)}
									<th class="border-r border-pine-light/60 px-2.5 py-2.5 text-center align-top">
										<div class="font-bold tracking-wide text-mint-light">{unit.code}</div>
										<div
											class="mt-0.5 max-w-[110px] truncate text-[10px] font-normal text-mint-soft/85"
										>
											{unit.name}
										</div>
										<div class="mt-1 text-[10px] font-medium text-mint-soft/75">
											{unit.type === 'freezer'
												? `≤${unit.targetMax}°C`
												: `${unit.targetMin}–${unit.targetMax}°C`}
										</div>
									</th>
								{/each}
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each matrixRows as row (`${row.day}-${row.shift}`)}
								<tr
									class={row.shift === 'PM'
										? 'border-b-2 border-border-mid bg-surface-subtle/45'
										: 'bg-white'}
								>
									<td
										class="sticky left-0 z-10 border-r border-border-sage bg-inherit px-3 py-2 font-semibold whitespace-nowrap text-ink-primary"
									>
										<div class="flex items-center gap-2">
											<span class="w-8 font-bold">{row.day}</span>
											<span
												class={[
													'rounded-md px-1.5 py-0.5 text-[10px] font-bold',
													row.shift === 'AM'
														? 'bg-surface-tint text-sage-accent'
														: 'bg-pine-dark/10 text-pine-dark'
												]}
											>
												{row.shift}
											</span>
											<span class="text-[10px] font-normal text-ink-light tabular-nums">
												{formatShortDayDate(row.day)}
											</span>
										</div>
									</td>

									{#each data.units as unit (unit.id)}
										{@const reading = getSlotReading(row.day, row.shift, unit.id)}
										<td class="border-r border-border-sage/70 p-1 text-center">
											<button
												type="button"
												disabled={!data.permissions.canLog}
												onclick={() => openTempModal(row.day, row.shift, unit)}
												class={[
													'flex min-h-[44px] w-full flex-col items-center justify-center rounded-lg px-1.5 py-1 transition-all focus-visible:ring-2 focus-visible:ring-sage-accent focus-visible:outline-none',
													reading?.status === 'critical'
														? 'border border-status-danger/40 bg-status-danger-soft text-status-danger hover:bg-status-danger-soft/80'
														: reading?.status === 'caution'
															? 'border border-status-warn/40 bg-status-warn-soft text-status-warn hover:bg-status-warn-soft/80'
															: reading?.status === 'pass'
																? 'border border-status-pass/25 bg-status-pass-soft/75 text-status-pass hover:bg-status-pass-soft'
																: 'border border-transparent text-ink-light hover:border-border-strong hover:bg-surface-tint hover:text-sage-accent'
												]}
											>
												{#if reading}
													<span class="text-xs font-bold tabular-nums">
														{formatTemp(reading.tempC)}
													</span>
													<span class="text-[10px] opacity-80">
														{reading.initials} · {reading.recordedTime}
													</span>
												{:else}
													<span class="text-[11px]">—</span>
												{/if}
											</button>
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>

			<!-- HACCP Principle 6: Weekly Manager Verification Panel (Fixes Bug #8) -->
			<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs sm:p-6">
				<div
					class="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border-sage pb-4"
				>
					<div class="flex items-start gap-3">
						<div
							class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
						>
							<ShieldCheck class="size-5" />
						</div>
						<div>
							<h2 class="text-base font-bold text-ink-primary">
								HACCP Principle 6 — Weekly Manager Verification
							</h2>
							<p class="text-xs text-ink-muted">
								Weekly audit sign-off for WC {formatUKDate(data.weekCommencing)} ({branchName}
								branch), including digital probe calibration verification (0°C ice / 100°C boiling ±1°C).
							</p>
						</div>
					</div>
					{#if data.verification}
						<StatusPill tone="pass" dot label={`Signed by ${data.verification.managerName}`} />
					{:else}
						<StatusPill tone="caution" dot label="Not Yet Verified" />
					{/if}
				</div>

				{#if data.permissions.canVerify}
					<form
						method="POST"
						action="?/verifyWeek"
						use:enhance={() => {
							verifySubmitting = true;
							return async ({ update }) => {
								verifySubmitting = false;
								await update({ reset: false });
							};
						}}
						class="space-y-4"
					>
						<input type="hidden" name="weekCommencing" value={data.weekCommencing} />

						<label
							class="flex cursor-pointer items-start gap-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5"
						>
							<input
								type="checkbox"
								name="probeCalibrated"
								bind:checked={verifyProbeCalibrated}
								class="mt-0.5 size-4 rounded border-border-mid accent-sage-accent"
							/>
							<div class="text-xs">
								<span class="font-bold text-ink-primary">
									Digital Food Probe Calibration Checked (Ice 0°C ±1°C / Boiling 100°C ±1°C)
								</span>
								<p class="mt-0.5 text-ink-muted">
									Confirm kitchen &amp; barista probes have been tested and sanitised with probe
									wipes this week.
								</p>
							</div>
						</label>

						<div class="space-y-1.5">
							<Label for="verify-notes" class="text-xs font-semibold text-ink-primary">
								Manager Verification Notes &amp; Follow-Up Audit
							</Label>
							<Textarea
								id="verify-notes"
								name="notes"
								rows={3}
								bind:value={verifyNotes}
								placeholder="Confirm all deviations have documented corrective actions, engineer visits, or door seal maintenance notes..."
								class="rounded-xl border-border-mid bg-white text-sm"
							/>
						</div>

						<div class="flex flex-wrap items-center justify-between gap-3">
							<p class="text-xs text-ink-muted">
								{#if data.verification}
									Last verified on {formatUKDate(data.verification.signedAt, {
										includeTime: true
									})} by {data.verification.managerName}. Submitting updates the sign-off.
								{:else}
									Signing off as <strong class="text-ink-primary">{data.user?.name}</strong>.
								{/if}
							</p>
							<Button
								type="submit"
								disabled={verifySubmitting}
								class="rounded-xl bg-sage-accent text-white hover:bg-sage-hover"
							>
								<ShieldCheck class="size-4" />
								{verifySubmitting
									? 'Saving Verification...'
									: data.verification
										? 'Update Weekly Verification'
										: 'Sign Off Weekly Sheet'}
							</Button>
						</div>
					</form>
				{:else}
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-4 text-xs">
						{#if data.verification}
							<p class="font-semibold text-status-pass">
								Verified by {data.verification.managerName} on {formatUKDate(
									data.verification.signedAt,
									{ includeTime: true }
								)}.
							</p>
							<p class="mt-1 text-ink-muted">
								Probe Calibrated:
								<strong class="text-ink-primary">
									{data.verification.probeCalibrated ? 'Yes' : 'No'}
								</strong>
							</p>
							{#if data.verification.notes}
								<p class="mt-1.5 text-ink-primary">{data.verification.notes}</p>
							{/if}
						{:else}
							<p class="text-ink-muted">
								This week has not been signed off yet. Only a Manager or Admin can complete HACCP
								Principle 6 weekly verification.
							</p>
						{/if}
					</div>
				{/if}
			</section>
		</Tabs.Content>

		<!-- ================================================================== -->
		<!-- TAB 3: Corrective Actions Ledger (HACCP Principle 5)               -->
		<!-- ================================================================== -->
		<Tabs.Content value="actions" class="space-y-4">
			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div
					class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
				>
					<div>
						<h2 class="text-sm font-bold text-ink-primary">
							HACCP Principle 5 — Corrective Actions Ledger
						</h2>
						<p class="text-xs text-ink-muted">
							Mandatory audit trail of all out-of-range temperature readings for WC {formatUKDate(
								data.weekCommencing
							)}.
						</p>
					</div>
					<StatusPill
						tone={data.correctiveActions.length > 0 ? 'caution' : 'pass'}
						label={`${data.correctiveActions.length} incident${data.correctiveActions.length === 1 ? '' : 's'}`}
					/>
				</div>

				{#if data.correctiveActions.length === 0}
					<div class="flex flex-col items-center justify-center px-6 py-12 text-center">
						<div
							class="flex size-12 items-center justify-center rounded-2xl bg-status-pass-soft text-status-pass"
						>
							<CheckCircle2 class="size-6" />
						</div>
						<h3 class="mt-3 text-sm font-bold text-ink-primary">
							No Corrective Actions Logged This Week
						</h3>
						<p class="mt-1 max-w-md text-xs text-ink-muted">
							All recorded cold storage temperatures for WC {formatUKDate(data.weekCommencing)} are within
							FSS CookSafe CCP-04 target ranges.
						</p>
					</div>
				{:else}
					<div class="overflow-x-auto">
						<table class="w-full min-w-[760px] border-collapse text-left text-xs">
							<thead>
								<tr class="bg-table-head text-white">
									<th class="px-4 py-3 font-semibold">Date / Shift</th>
									<th class="px-4 py-3 font-semibold">Cold Unit</th>
									<th class="px-4 py-3 font-semibold">Recorded Temp</th>
									<th class="px-4 py-3 font-semibold">Corrective Action Taken</th>
									<th class="px-4 py-3 font-semibold">Recheck</th>
									<th class="px-4 py-3 font-semibold">Stock Outcome</th>
									<th class="px-4 py-3 font-semibold">Staff</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage">
								{#each data.correctiveActions as ca (ca.id)}
									<tr class="hover:bg-surface-subtle/60">
										<td class="px-4 py-3 whitespace-nowrap text-ink-primary">
											<div class="font-semibold">{formatUKDate(ca.incidentDate)}</div>
											<div class="text-[11px] text-ink-muted">{ca.dayKey} · {ca.shift}</div>
										</td>
										<td class="px-4 py-3 font-semibold text-ink-primary">
											{ca.unitNameSnapshot}
										</td>
										<td class="px-4 py-3 whitespace-nowrap">
											<StatusPill tone="critical" label={formatTemp(ca.recordedTempC)} />
										</td>
										<td class="max-w-sm px-4 py-3 leading-relaxed text-ink-primary">
											{ca.actionTaken}
										</td>
										<td class="px-4 py-3 whitespace-nowrap text-ink-muted">
											{#if ca.recheckTempC || ca.recheckTime}
												<span class="font-semibold text-ink-primary">
													{ca.recheckTempC ? `${ca.recheckTempC}°C` : '—'}
												</span>
												{#if ca.recheckTime}
													<span class="block text-[11px]">at {ca.recheckTime}</span>
												{/if}
											{:else}
												<span>Not recorded</span>
											{/if}
										</td>
										<td class="px-4 py-3 whitespace-nowrap">
											{#if ca.foodDiscarded}
												<StatusPill tone="critical" label="Food Discarded" />
											{:else}
												<StatusPill tone="pass" label="Stock Retained" />
											{/if}
										</td>
										<td class="px-4 py-3 font-bold whitespace-nowrap text-pine-dark">
											{ca.signedByInitials}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		</Tabs.Content>
	</Tabs.Root>
</div>

<!-- ========================================================================== -->
<!-- MODAL 1: Temp Entry & Mandatory HACCP Principle 5 Modal                    -->
<!-- ========================================================================== -->
<Dialog.Root
	open={modalSlot !== null}
	onOpenChange={(open) => {
		if (!open) modalSlot = null;
	}}
>
	<Dialog.Content
		class="max-h-[92vh] overflow-y-auto rounded-2xl border-border-sage bg-white sm:max-w-lg"
	>
		{#if modalSlot}
			{@const slot = modalSlot}
			<Dialog.Header>
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="rounded-full bg-pine-dark px-2.5 py-0.5 text-[11px] font-bold text-mint-light"
					>
						{slot.unit.code}
					</span>
					<StatusPill
						tone="info"
						label={`${slot.day} ${slot.shift} · ${formatUKDate(getReadingDateForDay(data.weekCommencing, slot.day))}`}
					/>
				</div>
				<Dialog.Title class="mt-2 text-lg font-bold text-ink-primary">
					{slot.unit.name}
				</Dialog.Title>
				<Dialog.Description class="text-xs text-ink-muted">
					Target:
					{slot.unit.type === 'freezer'
						? `≤ ${slot.unit.targetMax}°C (Critical > ${slot.unit.criticalLimit}°C)`
						: `${slot.unit.targetMin}°C – ${slot.unit.targetMax}°C (Critical > ${slot.unit.criticalLimit}°C)`}
				</Dialog.Description>
			</Dialog.Header>

			<form
				method="POST"
				action="?/logReading"
				use:enhance={() => {
					modalSubmitting = true;
					return async ({ update }) => {
						modalSubmitting = false;
						await update({ reset: false });
					};
				}}
				class="mt-2 space-y-4"
			>
				<input type="hidden" name="unitId" value={slot.unit.id} />
				<input type="hidden" name="weekCommencing" value={data.weekCommencing} />
				<input type="hidden" name="dayKey" value={slot.day} />
				<input type="hidden" name="shift" value={slot.shift} />

				<!-- Temperature Stepper (-0.5 / Input / +0.5) & Live HACCP Status Pill -->
				<div class="rounded-2xl border border-border-sage bg-surface-subtle p-4">
					<div class="mb-2 flex items-center justify-between">
						<Label for="modal-temp-input" class="text-xs font-bold text-ink-primary">
							Temperature (°C)
						</Label>
						{#if liveModalStatus}
							<StatusPill
								tone={liveModalStatus}
								size="md"
								dot
								label={liveModalStatus === 'pass'
									? 'HACCP Pass (In Range)'
									: liveModalStatus === 'caution'
										? 'Caution — Action Required'
										: 'Critical Limit Breached'}
							/>
						{:else}
							<StatusPill tone="neutral" label="Enter temperature" />
						{/if}
					</div>

					<div class="flex items-center gap-2">
						<Button
							type="button"
							variant="outline"
							onclick={() => stepModalTemp(-0.5)}
							class="h-12 flex-1 rounded-xl border-border-mid bg-white text-sm font-bold text-pine-dark hover:bg-surface-tint"
						>
							<Minus class="size-4" />
							0.5°C
						</Button>

						<div class="relative w-32 shrink-0">
							<Input
								id="modal-temp-input"
								name="tempC"
								type="number"
								step="0.1"
								required
								bind:value={modalTempStr}
								class="h-12 rounded-xl border-border-strong bg-white pr-8 text-center text-xl font-bold text-pine-dark tabular-nums"
							/>
							<span
								class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-bold text-ink-muted"
							>
								°C
							</span>
						</div>

						<Button
							type="button"
							variant="outline"
							onclick={() => stepModalTemp(0.5)}
							class="h-12 flex-1 rounded-xl border-border-mid bg-white text-sm font-bold text-pine-dark hover:bg-surface-tint"
						>
							<Plus class="size-4" />
							0.5°C
						</Button>
					</div>
				</div>

				<!-- Time & Staff Initials -->
				<div class="grid grid-cols-2 gap-3">
					<div class="space-y-1.5">
						<Label for="modal-time" class="text-xs font-semibold text-ink-primary">
							Time Recorded
						</Label>
						<Input
							id="modal-time"
							name="recordedTime"
							type="time"
							required
							bind:value={modalTime}
							class="rounded-xl border-border-mid bg-white"
						/>
					</div>

					<div class="space-y-1.5">
						<Label for="modal-initials" class="text-xs font-semibold text-ink-primary">
							Staff Initials
						</Label>
						<Input
							id="modal-initials"
							name="initials"
							type="text"
							maxlength={4}
							required
							bind:value={modalInitials}
							placeholder="e.g. GR"
							class="rounded-xl border-border-mid bg-white font-bold uppercase"
						/>
					</div>
				</div>

				<!-- Mandatory HACCP Principle 5 Corrective Action Gate -->
				{#if requiresCorrectiveAction}
					<div
						class={[
							'space-y-3 rounded-2xl border p-4',
							liveModalStatus === 'critical'
								? 'border-status-danger/45 bg-status-danger-soft/55'
								: 'border-status-warn/45 bg-status-warn-soft/55'
						]}
					>
						<div class="flex items-start gap-2.5">
							<ShieldAlert
								class={[
									'mt-0.5 size-4.5 shrink-0',
									liveModalStatus === 'critical' ? 'text-status-danger' : 'text-status-warn'
								]}
							/>
							<div>
								<p class="text-xs font-bold text-ink-primary">
									Mandatory HACCP Principle 5 — Corrective Action Required
								</p>
								<p class="mt-0.5 text-[11px] text-ink-muted">
									This reading is outside target limits. You cannot save this entry without
									documenting the corrective action taken.
								</p>
							</div>
						</div>

						<!-- Quick-fill CookSafe chips -->
						<div class="flex flex-wrap gap-1.5">
							{#each quickCorrectiveChips as chip (chip)}
								<button
									type="button"
									onclick={() => (modalActionTaken = chip)}
									class="rounded-lg border border-border-sage bg-white/90 px-2 py-1 text-left text-[11px] text-ink-primary transition-colors hover:border-sage-accent hover:bg-surface-tint"
								>
									+ {chip.slice(0, 44)}…
								</button>
							{/each}
						</div>

						<div class="space-y-1.5">
							<Label for="modal-action-taken" class="text-xs font-bold text-ink-primary">
								Action Taken <span class="text-status-danger">*</span>
							</Label>
							<Textarea
								id="modal-action-taken"
								name="actionTaken"
								rows={3}
								required
								bind:value={modalActionTaken}
								placeholder="Describe immediate action taken (e.g., checked door seal, probed food core temp, moved stock, called engineer)..."
								class="rounded-xl border-border-mid bg-white text-xs"
							/>
						</div>

						<div class="grid grid-cols-2 gap-3">
							<div class="space-y-1">
								<Label for="modal-recheck-temp" class="text-[11px] font-semibold text-ink-primary">
									Recheck Temp (°C, optional)
								</Label>
								<Input
									id="modal-recheck-temp"
									name="recheckTempC"
									type="text"
									bind:value={modalRecheckTemp}
									placeholder="e.g. 4.2"
									class="h-9 rounded-xl border-border-mid bg-white text-xs"
								/>
							</div>

							<div class="space-y-1">
								<Label for="modal-recheck-time" class="text-[11px] font-semibold text-ink-primary">
									Recheck Time (optional)
								</Label>
								<Input
									id="modal-recheck-time"
									name="recheckTime"
									type="time"
									bind:value={modalRecheckTime}
									class="h-9 rounded-xl border-border-mid bg-white text-xs"
								/>
							</div>
						</div>

						<label
							class="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border-sage bg-white/90 px-3 py-2 text-xs"
						>
							<input
								type="checkbox"
								name="foodDiscarded"
								bind:checked={modalFoodDiscarded}
								class="size-4 rounded border-border-mid accent-status-danger"
							/>
							<Trash2 class="size-3.5 text-status-danger" />
							<span class="font-semibold text-ink-primary">
								High-risk food stock discarded due to temperature breach
							</span>
						</label>
					</div>
				{/if}

				<Dialog.Footer class="gap-2 pt-2">
					<Button
						type="button"
						variant="outline"
						onclick={() => (modalSlot = null)}
						class="rounded-xl border-border-sage"
					>
						Cancel
					</Button>
					<Button
						type="submit"
						disabled={!canSubmitTempModal}
						class="rounded-xl bg-sage-accent text-white hover:bg-sage-hover"
					>
						{modalSubmitting ? 'Saving...' : 'Save Temperature Reading'}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<!-- ========================================================================== -->
<!-- MODAL 2: Customise Cold Unit Names (Manager / Admin Only)                  -->
<!-- ========================================================================== -->
{#if data.permissions.canManageUnits}
	<Dialog.Root bind:open={unitsModalOpen}>
		<Dialog.Content
			class="max-h-[90vh] overflow-y-auto rounded-2xl border-border-sage bg-white sm:max-w-2xl"
		>
			<Dialog.Header>
				<Dialog.Title class="text-lg font-bold text-ink-primary">
					Customise Cold Storage Unit Labels ({branchName})
				</Dialog.Title>
				<Dialog.Description class="text-xs text-ink-muted">
					Rename unit codes and descriptions to match physical equipment labels in the {branchName}
					kitchen. Legal FSS CookSafe target and critical limits remain protected.
				</Dialog.Description>
			</Dialog.Header>

			<form
				method="POST"
				action="?/updateUnits"
				use:enhance={() => {
					unitsSubmitting = true;
					return async ({ update }) => {
						unitsSubmitting = false;
						await update({ reset: false });
					};
				}}
				class="mt-2 space-y-3"
			>
				<input type="hidden" name="unitsJson" value={unitsPayloadJson} />

				<div class="space-y-2.5">
					{#each unitDrafts as draft, idx (draft.id)}
						<div
							class="grid items-center gap-2.5 rounded-xl border border-border-sage bg-surface-subtle p-3 sm:grid-cols-12"
						>
							<div class="sm:col-span-3">
								<Label
									for={`unit-code-${idx}`}
									class="text-[10px] font-semibold text-ink-muted uppercase"
								>
									Code
								</Label>
								<Input
									id={`unit-code-${idx}`}
									type="text"
									required
									bind:value={draft.code}
									class="mt-1 h-9 rounded-lg border-border-mid bg-white text-xs font-bold"
								/>
							</div>

							<div class="sm:col-span-6">
								<Label
									for={`unit-name-${idx}`}
									class="text-[10px] font-semibold text-ink-muted uppercase"
								>
									Unit Description
								</Label>
								<Input
									id={`unit-name-${idx}`}
									type="text"
									required
									bind:value={draft.name}
									class="mt-1 h-9 rounded-lg border-border-mid bg-white text-xs"
								/>
							</div>

							<div class="sm:col-span-3 sm:text-right">
								<span class="text-[10px] font-semibold text-ink-muted uppercase">HACCP Limit</span>
								<p class="mt-1 text-xs font-semibold text-pine-dark tabular-nums">
									{draft.type === 'freezer'
										? `≤ ${draft.targetMax}°C`
										: `${draft.targetMin}–${draft.targetMax}°C`}
								</p>
								<p class="text-[10px] text-status-danger">Crit {draft.criticalLimit}°C</p>
							</div>
						</div>
					{/each}
				</div>

				<Dialog.Footer class="gap-2 pt-3">
					<Button
						type="button"
						variant="outline"
						onclick={() => (unitsModalOpen = false)}
						class="rounded-xl border-border-sage"
					>
						Cancel
					</Button>
					<Button
						type="submit"
						disabled={unitsSubmitting}
						class="rounded-xl bg-sage-accent text-white hover:bg-sage-hover"
					>
						{unitsSubmitting ? 'Saving...' : 'Save Unit Labels'}
					</Button>
				</Dialog.Footer>
			</form>
		</Dialog.Content>
	</Dialog.Root>
{/if}
