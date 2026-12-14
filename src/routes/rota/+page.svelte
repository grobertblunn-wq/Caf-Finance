<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		Calendar,
		CalendarDays,
		CheckCircle2,
		ChevronLeft,
		ChevronRight,
		Edit3,
		Eye,
		Lock,
		Sparkles
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { evaluateRotaLabourSignal } from '#lib/domain/andon';
	import {
		emptyDayNumbers,
		emptyDayStrings,
		parseShiftHours,
		round2,
		snapToSundayISO
	} from '#lib/domain/calculations';
	import type { RotaDraftResponse } from '#lib/domain/rota-ai';
	import type { DayKey } from '#lib/domain/types';
	import { formatGBP, formatNumber, formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';
	import RotaAiDraftDialog from './_components/RotaAiDraftDialog.svelte';
	import RotaEditGrid from './_components/RotaEditGrid.svelte';
	import RotaScheduleBoard from './_components/RotaScheduleBoard.svelte';
	import {
		computeRotaSummary,
		getDayDatesForWeekEnding,
		shiftSundayISO,
		type EditableRotaRow
	} from './_components/rota-helpers';

	let { data, form }: PageProps = $props();

	let viewMode = $state<'board' | 'edit'>('board');
	let rows = $state<EditableRotaRow[]>([]);
	let hasUnsavedChanges = $state(false);
	let saving = $state(false);
	let copyPrevOpen = $state(false);
	let resetOpen = $state(false);
	let aiDraftOpen = $state(false);

	let saveFormEl = $state<HTMLFormElement | null>(null);
	let removeFormEl = $state<HTMLFormElement | null>(null);
	let pendingRemoveId = $state('');

	let lastSyncKey = $state('');

	$effect(() => {
		const key = `${data.activeBranch}|${data.weekEnding}|${data.linkedWdb.updatedAt}|${data.entries.length}`;
		if (key === lastSyncKey) return;
		lastSyncKey = key;
		viewMode = data.permissions.canManage ? data.initialMode : 'board';
		if (data.entries.length > 0) {
			rows = data.entries.map((e, idx) => ({
				id: e.id,
				persisted: true,
				staffUserId: e.staffUserId,
				staffName: e.staffName,
				roleLabel: e.roleLabel,
				contractHrs: e.contractHrs,
				shifts: { ...e.shifts },
				forecastHrs: { ...e.forecastHrs },
				actualHrs: { ...e.actualHrs },
				sortOrder: e.sortOrder || idx + 1
			}));
		} else if (data.permissions.canManage && data.branchTeam.length > 0) {
			// Auto-populate active branch team so managers can start scheduling immediately
			rows = data.branchTeam.map((member, idx) => ({
				id: `team-${member.userId}`,
				persisted: false,
				staffUserId: member.userId,
				staffName: member.name,
				roleLabel: member.roleLabel,
				contractHrs: member.contractHrs,
				shifts: emptyDayStrings(),
				forecastHrs: emptyDayNumbers(),
				actualHrs: emptyDayNumbers(),
				sortOrder: idx + 1
			}));
		} else {
			rows = [];
		}
		hasUnsavedChanges = false;
	});

	$effect(() => {
		if (form?.success) {
			hasUnsavedChanges = false;
			copyPrevOpen = false;
			resetOpen = false;
			pendingRemoveId = '';
		}
	});

	const effectiveMode = $derived<'board' | 'edit'>(data.permissions.canManage ? viewMode : 'board');
	const dayDates = $derived(getDayDatesForWeekEnding(data.weekEnding));

	const summary = $derived(
		computeRotaSummary(rows, data.linkedWdb.dailyGrossSales, data.linkedWdb.grossSales)
	);

	const hrsVariance = $derived(round2(summary.totalActualHrs - summary.totalForecastHrs));

	const rotaSignal = $derived([
		evaluateRotaLabourSignal({
			branchId: data.activeBranch,
			periodKey: data.weekEnding,
			forecastHrs: summary.totalForecastHrs,
			actualHrs: summary.totalActualHrs,
			operationalHrs: summary.totalOperationalHrs,
			grossSales: summary.totalGrossSales,
			thresholds: data.andon.thresholds
		})
	]);

	function navigateToWeek(targetDate: string) {
		const snapped = snapToSundayISO(targetDate);
		const modeQuery = data.permissions.canManage && effectiveMode === 'edit' ? '&mode=edit' : '';
		goto(`/rota?week=${encodeURIComponent(snapped)}${modeQuery}`);
	}

	function handleUpdateMeta(
		rowId: string,
		patch: Partial<Pick<EditableRotaRow, 'staffName' | 'roleLabel' | 'contractHrs'>>
	) {
		if (!data.permissions.canManage) return;
		rows = rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r));
		hasUnsavedChanges = true;
	}

	function handleUpdateShift(rowId: string, day: DayKey, shiftText: string) {
		if (!data.permissions.canManage) return;
		const parsedHrs = parseShiftHours(shiftText);
		const upper = shiftText.trim().toUpperCase();
		const isOffCode = ['X', 'OFF', 'H', 'HOL', 'HOLIDAY', 'S', 'SICK', ''].includes(upper);

		rows = rows.map((r) => {
			if (r.id !== rowId) return r;
			const nextShifts = { ...r.shifts, [day]: shiftText };
			const nextForecast = { ...r.forecastHrs };
			const nextActual = { ...r.actualHrs };

			if (parsedHrs !== null) {
				nextForecast[day] = parsedHrs;
				if (nextActual[day] === 0) {
					nextActual[day] = parsedHrs;
				}
			} else if (isOffCode) {
				nextForecast[day] = 0;
				nextActual[day] = 0;
			}

			return {
				...r,
				shifts: nextShifts,
				forecastHrs: nextForecast,
				actualHrs: nextActual
			};
		});
		hasUnsavedChanges = true;
	}

	function handleUpdateHours(
		rowId: string,
		field: 'forecastHrs' | 'actualHrs',
		day: DayKey,
		value: number
	) {
		if (!data.permissions.canManage) return;
		rows = rows.map((r) =>
			r.id === rowId
				? {
						...r,
						[field]: {
							...r[field],
							[day]: round2(value)
						}
					}
				: r
		);
		hasUnsavedChanges = true;
	}

	function handleAddStaffRow() {
		if (!data.permissions.canManage) return;
		const nextNum = rows.length + 1;
		const newRow: EditableRotaRow = {
			id: `draft-${Date.now()}-${nextNum}`,
			persisted: false,
			staffUserId: null,
			staffName: `Staff Member ${nextNum}`,
			roleLabel: 'Server',
			contractHrs: 20,
			shifts: emptyDayStrings(),
			forecastHrs: emptyDayNumbers(),
			actualHrs: emptyDayNumbers(),
			sortOrder: nextNum
		};
		rows = [...rows, newRow];
		hasUnsavedChanges = true;
	}

	function handleApplyAiDraft(draft: RotaDraftResponse) {
		if (!data.permissions.canManage) return;
		const existingByUserId = new Map(
			rows.filter((r) => r.staffUserId).map((r) => [r.staffUserId!, r])
		);
		const existingByName = new Map(rows.map((r) => [r.staffName.trim().toLowerCase(), r]));

		rows = draft.entries.map((entry, idx) => {
			const existing =
				(entry.staffUserId ? existingByUserId.get(entry.staffUserId) : undefined) ??
				existingByName.get(entry.staffName.trim().toLowerCase());

			return {
				id: existing?.id ?? `ai-draft-${Date.now()}-${idx + 1}`,
				persisted: existing?.persisted ?? false,
				staffUserId: entry.staffUserId,
				staffName: entry.staffName,
				roleLabel: entry.roleLabel,
				contractHrs: entry.contractHrs,
				shifts: { ...entry.shifts },
				forecastHrs: { ...entry.forecastHrs },
				actualHrs: existing ? { ...existing.actualHrs } : { ...entry.forecastHrs },
				sortOrder: idx + 1
			};
		});

		viewMode = 'edit';
		hasUnsavedChanges = true;
	}

	function handleRemoveStaffRow(row: EditableRotaRow) {
		if (!data.permissions.canManage) return;
		if (!row.persisted) {
			rows = rows.filter((r) => r.id !== row.id);
			return;
		}
		pendingRemoveId = row.id;
		queueMicrotask(() => {
			removeFormEl?.requestSubmit();
		});
	}

	const serializableEntries = $derived(
		rows.map((r, idx) => ({
			staffUserId: r.staffUserId,
			staffName: r.staffName,
			roleLabel: r.roleLabel,
			contractHrs: r.contractHrs,
			shifts: r.shifts,
			forecastHrs: r.forecastHrs,
			actualHrs: r.actualHrs,
			sortOrder: idx + 1
		}))
	);
</script>


<div class="print-landscape space-y-5">
	<!-- Hidden Forms for Manager/Admin Mutations -->
	{#if data.permissions.canManage}
		<form
			bind:this={saveFormEl}
			method="POST"
			action="?/saveRota"
			use:enhance={() => {
				saving = true;
				return async ({ update }) => {
					saving = false;
					await update({ reset: false });
				};
			}}
			class="hidden"
		>
			<input type="hidden" name="weekEnding" value={data.weekEnding} />
			<input type="hidden" name="entries" value={JSON.stringify(serializableEntries)} />
		</form>

		<form
			bind:this={removeFormEl}
			method="POST"
			action="?/removeStaffRow"
			use:enhance
			class="hidden"
		>
			<input type="hidden" name="entryId" value={pendingRemoveId} />
		</form>
	{/if}

	<!-- Branded Hero Header -->
	<section
		class="rounded-2xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-5 text-white shadow-sm"
	>
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div>
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/40 bg-white/10 px-3 py-0.5 text-[11px] font-bold tracking-wider text-mint-light uppercase"
					>
						<CalendarDays class="size-3.5" />
						{data.branch.name} Branch · Staff Rota
					</span>
					{#if !data.permissions.canManage}
						<span
							class="inline-flex items-center gap-1 rounded-full border border-mint-soft/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-mint-soft"
						>
							<Lock class="size-3" />
							View Only
						</span>
					{/if}
					{#if hasUnsavedChanges}
						<span
							class="no-print rounded-full border border-status-warn bg-status-warn-soft px-2.5 py-0.5 text-[11px] font-bold text-ink-primary"
						>
							Unsaved changes
						</span>
					{/if}
				</div>
				<h1 class="mt-2 text-2xl font-bold tracking-tight">
					Rota · Week Ending {formatUKDate(data.weekEnding)}
				</h1>
				<p class="mt-1 text-xs text-mint-soft">
					{data.branch.companyName} · Mon {formatUKDate(data.weekStart)} – Sun
					{formatUKDate(data.weekEnding)} (synced with Weekly Day Book)
				</p>
			</div>

			<!-- View Mode Toggle & AI Draft -->
			<div class="no-print flex flex-wrap items-center gap-2">
				{#if data.permissions.canManage}
					<button
						type="button"
						onclick={() => {
							aiDraftOpen = true;
						}}
						class="inline-flex items-center gap-1.5 rounded-xl border border-sage-bright/60 bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sage-hover"
					>
						<Sparkles class="size-3.5" />
						Draft with AI
					</button>
				{/if}

				<div class="flex items-center gap-1.5 rounded-xl bg-white/10 p-1">
					<button
						type="button"
						onclick={() => {
							viewMode = 'board';
						}}
						class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition {effectiveMode ===
						'board'
							? 'bg-white text-pine-dark shadow-xs'
							: 'text-mint-light hover:bg-white/10'}"
					>
						<Eye class="size-3.5" />
						Schedule Board
					</button>

					{#if data.permissions.canManage}
						<button
							type="button"
							onclick={() => {
								viewMode = 'edit';
							}}
							class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition {effectiveMode ===
							'edit'
								? 'bg-white text-pine-dark shadow-xs'
								: 'text-mint-light hover:bg-white/10'}"
						>
							<Edit3 class="size-3.5" />
							Edit Shifts &amp; Hours
						</button>
					{/if}
				</div>
			</div>
		</div>
	</section>

	<!-- Week Navigation Bar -->
	<section
		class="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				size="sm"
				variant="outline"
				onclick={() => navigateToWeek(shiftSundayISO(data.weekEnding, -1))}
				class="h-8 border-border-sage px-2.5 text-xs"
			>
				<ChevronLeft class="size-4" />
				Prev Week
			</Button>

			<div class="relative flex items-center">
				<Calendar class="pointer-events-none absolute left-2.5 size-3.5 text-sage-accent" />
				<input
					type="date"
					value={data.weekEnding}
					onchange={(e) => {
						const val = (e.currentTarget as HTMLInputElement).value;
						if (val) navigateToWeek(val);
					}}
					aria-label="Select rota week ending Sunday"
					class="h-8 rounded-md border border-border-mid bg-surface-subtle pr-2.5 pl-8 text-xs font-semibold text-ink-primary focus:border-sage-accent focus:outline-none"
				/>
			</div>

			<Button
				type="button"
				size="sm"
				variant="outline"
				onclick={() => navigateToWeek(shiftSundayISO(data.weekEnding, 1))}
				class="h-8 border-border-sage px-2.5 text-xs"
			>
				Next Week
				<ChevronRight class="size-4" />
			</Button>

			{#if data.weekEnding !== data.currentSunday}
				<Button
					type="button"
					size="sm"
					variant="outline"
					onclick={() => navigateToWeek(data.currentSunday)}
					class="h-8 border-border-strong bg-surface-tint px-3 text-xs font-semibold text-ink-primary hover:bg-surface-banner"
				>
					This Week
				</Button>
			{/if}
		</div>

		<div class="flex items-center gap-2">
			<label for="rota-saved-weeks" class="text-xs font-semibold text-ink-muted">
				Saved Weeks ({data.savedWeeks.length}):
			</label>
			<select
				id="rota-saved-weeks"
				value={data.weekEnding}
				onchange={(e) => navigateToWeek((e.currentTarget as HTMLSelectElement).value)}
				class="h-8 max-w-xs rounded-md border border-border-mid bg-surface-subtle px-2.5 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
			>
				{#each data.savedWeeks as w (w.weekEnding)}
					<option value={w.weekEnding}>
						W/E {w.weekEnding} · {w.rotaActualHrs > 0
							? `${formatNumber(w.rotaActualHrs, 1)} hrs`
							: 'Unscheduled'}
					</option>
				{/each}
			</select>
		</div>
	</section>

	<!-- Action Feedback Banner -->
	{#if form?.message || form?.error}
		<div
			class="no-print flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium text-ink-primary {form.error
				? 'border-status-danger/50 bg-status-danger-soft'
				: 'border-status-pass/45 bg-status-pass-soft'}"
		>
			{#if form.error}
				<AlertCircle class="size-4 shrink-0 text-status-danger" />
				<span>{form.error}</span>
			{:else}
				<CheckCircle2 class="size-4 shrink-0 text-status-pass" />
				<span>{form.message}</span>
			{/if}
		</div>
	{/if}

	<!-- Live Rota & Labour Productivity ANDON -->
	<AndonPageStrip signals={rotaSignal} canResolve={data.andon.canResolve} title="Rota & Labour Controls" />

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Total Forecast Hrs',
				value: `${formatNumber(summary.totalForecastHrs, 1)} hrs`,
				subtext: `${rows.length} staff member${rows.length === 1 ? '' : 's'} on rota`
			},
			{
				label: 'Total Actual Hrs',
				value: `${formatNumber(summary.totalActualHrs, 1)} hrs`,
				subtext: `Variance vs Forecast: ${hrsVariance > 0 ? '+' : ''}${formatNumber(hrsVariance, 1)} hrs`
			},
			{
				label: 'Operational Hrs',
				value: `${formatNumber(summary.totalOperationalHrs, 1)} hrs`,
				subtext: `Excludes ${formatNumber(summary.totalCleaningHrs, 1)}h cleaning · ${formatNumber(summary.totalTrainingHrs, 1)}h training`
			},
			{
				label: 'Linked WDB Sales / Man-Hr',
				value: summary.weeklySalesPerManHr > 0 ? formatGBP(summary.weeklySalesPerManHr) : '—',
				subtext:
					summary.totalGrossSales > 0
						? `Linked Gross Sales ${formatGBP(summary.totalGrossSales)}`
						: 'No linked WDB sales entered for this week',
				href: data.permissions.canWdb
					? `/wdb?week=${encodeURIComponent(data.weekEnding)}`
					: undefined
			}
		]}
	/>

	<!-- Active Mode Content -->
	{#if effectiveMode === 'edit' && data.permissions.canManage}
		<RotaEditGrid
			weekEnding={data.weekEnding}
			{dayDates}
			{rows}
			{summary}
			{saving}
			canWdb={data.permissions.canWdb}
			onUpdateMeta={handleUpdateMeta}
			onUpdateShift={handleUpdateShift}
			onUpdateHours={handleUpdateHours}
			onAddStaffRow={handleAddStaffRow}
			onRemoveStaffRow={handleRemoveStaffRow}
			onSaveRota={() => saveFormEl?.requestSubmit()}
			onRequestCopyPrev={() => {
				copyPrevOpen = true;
			}}
			onRequestReset={() => {
				resetOpen = true;
			}}
			onOpenAiDraft={() => {
				aiDraftOpen = true;
			}}
		/>
	{:else}
		<RotaScheduleBoard
			branchId={data.activeBranch}
			branchName={data.branch.name}
			weekEnding={data.weekEnding}
			{dayDates}
			{rows}
			{summary}
			currentUser={data.user}
			canExport={data.permissions.canExport}
			canManage={data.permissions.canManage}
			onSwitchToEdit={() => {
				viewMode = 'edit';
			}}
			onOpenAiDraft={() => {
				aiDraftOpen = true;
			}}
		/>
	{/if}

	<!-- Print Metadata Footer -->
	<div class="print-only mt-4 border-t border-border-sage pt-2 text-[10px] text-ink-muted">
		Spill The Beans ({data.branch.companyName}) · Staff Rota W/E {data.weekEnding} · Forecast
		{formatNumber(summary.totalForecastHrs, 1)}h · Actual {formatNumber(summary.totalActualHrs, 1)}h
		· Operational {formatNumber(summary.totalOperationalHrs, 1)}h
	</div>
</div>

<!-- Copy Previous Week Confirmation Dialog -->
{#if data.permissions.canManage}
	<Dialog.Root bind:open={copyPrevOpen}>
		<Dialog.Content class="max-w-md border-border-sage bg-white">
			<Dialog.Header>
				<Dialog.Title class="text-ink-primary">Copy Previous Week’s Rota?</Dialog.Title>
				<Dialog.Description class="text-xs text-ink-muted">
					This copies staff rows, scheduled shifts, and hours from the most recent earlier week for
					<strong>{data.branch.name}</strong> into
					<strong>W/E {formatUKDate(data.weekEnding)}</strong>. Existing entries for matching staff
					names in this week will be updated.
				</Dialog.Description>
			</Dialog.Header>
			<Dialog.Footer class="gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => {
						copyPrevOpen = false;
					}}
				>
					Cancel
				</Button>
				<form method="POST" action="?/copyPrevWeek" use:enhance>
					<input type="hidden" name="weekEnding" value={data.weekEnding} />
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Copy Previous Week
					</Button>
				</form>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>

	<!-- Reset Rota Confirmation Dialog -->
	<Dialog.Root bind:open={resetOpen}>
		<Dialog.Content class="max-w-md border-border-sage bg-white">
			<Dialog.Header>
				<Dialog.Title class="text-ink-primary">Reset Staff Rota?</Dialog.Title>
				<Dialog.Description class="text-xs text-ink-muted">
					This clears all staff rows, shifts, and logged hours for
					<strong>{data.branch.name} W/E {formatUKDate(data.weekEnding)}</strong> and recalculates linked
					WDB labour rollups. WDB sales and cash figures are not affected.
				</Dialog.Description>
			</Dialog.Header>
			<Dialog.Footer class="gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => {
						resetOpen = false;
					}}
				>
					Cancel
				</Button>
				<form method="POST" action="?/resetRota" use:enhance>
					<input type="hidden" name="weekEnding" value={data.weekEnding} />
					<Button type="submit" class="bg-status-danger text-white hover:bg-status-danger/90">
						Yes, Reset Rota
					</Button>
				</form>
			</Dialog.Footer>
		</Dialog.Content>
	</Dialog.Root>

	<!-- AI Rota Draft Dialog -->
	<RotaAiDraftDialog
		bind:open={aiDraftOpen}
		branchName={data.branch.name}
		weekEnding={data.weekEnding}
		currentRows={rows}
		dailySalesForecast={data.linkedWdb.dailyGrossSales}
		onApply={handleApplyAiDraft}
	/>
{/if}
