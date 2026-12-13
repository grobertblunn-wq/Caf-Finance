<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import {
		AlertCircle,
		BarChart3,
		Calendar,
		CheckCircle2,
		ChevronLeft,
		ChevronRight,
		ClipboardCheck,
		Download,
		FileSpreadsheet,
		Printer,
		RotateCcw,
		Save
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import {
		computeWdbTotals,
		emptyDayNumbers,
		round2,
		snapToSundayISO,
		sumDayNumbers
	} from '#lib/domain/calculations';
	import type {
		DayKey,
		SupplierGroup,
		WdbCategorySales,
		WdbDailyFigures,
		WdbHourlySales
	} from '#lib/domain/types';
	import { downloadFile, formatGBP, formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';
	import WdbDailyCloseTab from './_components/WdbDailyCloseTab.svelte';
	import WdbExpensesTab from './_components/WdbExpensesTab.svelte';
	import WdbGoodsTab from './_components/WdbGoodsTab.svelte';
	import WdbHourlyTab from './_components/WdbHourlyTab.svelte';
	import WdbMainTab from './_components/WdbMainTab.svelte';
	import WdbRefundsTab from './_components/WdbRefundsTab.svelte';
	import WdbSummaryTab from './_components/WdbSummaryTab.svelte';
	import WdbWastageTab from './_components/WdbWastageTab.svelte';
	import {
		WDB_SHEET_TAB_IDS,
		WDB_SHEET_TABS,
		buildEditableGoodsRows,
		getDayDatesForWeekEnding,
		normalizeCategorySales,
		normalizeDailyFigures,
		shiftSundayISO,
		type EditableGoodsRow,
		type WdbTabId
	} from './_components/wdb-constants';

	let { data, form }: PageProps = $props();

	let activeTab = $state<WdbTabId>('summary');
	let completedBy = $state('');
	let dailyFigures = $state<WdbDailyFigures>(normalizeDailyFigures(null));
	let categorySales = $state<WdbCategorySales>(normalizeCategorySales(null));
	let hourlySlots = $state<string[]>([]);
	let hourlySales = $state<WdbHourlySales>({});
	let goodsRows = $state<EditableGoodsRow[]>([]);
	let hasUnsavedMatrixChanges = $state(false);
	let savingMatrix = $state(false);
	let resetDialogOpen = $state(false);

	// Hidden form references for matrix saves
	let wbdFormEl = $state<HTMLFormElement | null>(null);
	let hourlyFormEl = $state<HTMLFormElement | null>(null);
	let goodsFormEl = $state<HTMLFormElement | null>(null);

	let lastSyncKey = $state('');

	$effect(() => {
		const key = `${data.activeBranch}|${data.weekEnding}|${data.weekMeta.updatedAt}`;
		if (key === lastSyncKey) return;
		lastSyncKey = key;
		activeTab = data.initialTab;
		completedBy = data.weekMeta.completedBy || data.user?.displayName || data.user?.name || '';
		dailyFigures = normalizeDailyFigures(data.dailyFigures);
		categorySales = normalizeCategorySales(data.categorySales);
		hourlySlots = [...data.hourlySlots];
		const clonedHourly: WdbHourlySales = {};
		for (const slot of data.hourlySlots) {
			clonedHourly[slot] = { ...(data.hourlySales[slot] ?? emptyDayNumbers()) };
		}
		hourlySales = clonedHourly;
		goodsRows = buildEditableGoodsRows(data.goodsReceived, data.orgSuppliers);
		hasUnsavedMatrixChanges = false;
	});

	$effect(() => {
		if (form?.success) {
			hasUnsavedMatrixChanges = false;
			resetDialogOpen = false;
		}
	});

	const dayDates = $derived(getDayDatesForWeekEnding(data.weekEnding));

	const computed = $derived(
		computeWdbTotals({
			dailyFigures,
			categorySales,
			hourlySales,
			pettyCashItems: data.pettyCash.map((p) => ({
				dayKey: p.dayKey,
				foodStock: p.foodStock,
				cost: p.cost
			})),
			goodsItems: goodsRows.map((g) => ({
				supplierGroup: g.supplierGroup,
				openingStock: g.openingStock,
				totalAmount: sumDayNumbers(g.deliveries),
				stockTransfer: g.stockTransfer,
				closingStock: g.closingStock
			})),
			wastageItems: data.wastage.map((w) => ({
				salesValue: w.salesValue,
				opsCost: w.opsCost
			})),
			refundItems: data.refunds.map((r) => ({ value: r.value })),
			rotaItems: data.rotaEntries.map((r) => ({
				roleLabel: r.roleLabel,
				forecastHrs: r.forecastHrs,
				actualHrs: r.actualHrs
			}))
		})
	);

	const serializableGoodsPayload = $derived(
		goodsRows
			.filter((r) => {
				if (r.persisted) return true;
				const delSum = sumDayNumbers(r.deliveries);
				return (
					delSum > 0 || r.openingStock > 0 || r.closingStock > 0 || Math.abs(r.stockTransfer) > 0
				);
			})
			.map((r) => ({
				supplier: r.supplier.trim(),
				supplierGroup: r.supplierGroup,
				openingStock: r.openingStock,
				deliveries: r.deliveries,
				stockTransfer: r.stockTransfer,
				closingStock: r.closingStock
			}))
	);

	function navigateToWeek(targetDate: string) {
		const snapped = snapToSundayISO(targetDate);
		goto(`/wdb?week=${encodeURIComponent(snapped)}&tab=${encodeURIComponent(activeTab)}`);
	}

	function handleSelectTab(tab: WdbTabId) {
		activeTab = tab;
	}

	function handleUpdateDailyField(field: keyof WdbDailyFigures, day: DayKey, value: number) {
		dailyFigures = {
			...dailyFigures,
			[field]: {
				...dailyFigures[field],
				[day]: round2(value)
			}
		};
		hasUnsavedMatrixChanges = true;
	}

	function handleUpdateCategory(catId: string, day: DayKey, value: number) {
		const prev = categorySales[catId] ?? emptyDayNumbers();
		categorySales = {
			...categorySales,
			[catId]: {
				...prev,
				[day]: round2(value)
			}
		};
		hasUnsavedMatrixChanges = true;
	}

	function handleUpdateHourly(slot: string, day: DayKey, value: number) {
		const prev = hourlySales[slot] ?? emptyDayNumbers();
		hourlySales = {
			...hourlySales,
			[slot]: {
				...prev,
				[day]: round2(value)
			}
		};
		hasUnsavedMatrixChanges = true;
	}

	function handleUpdateForecast(day: DayKey, value: number) {
		handleUpdateDailyField('forecastSales', day, value);
	}

	function handleUpdateGoodsDelivery(rowId: string, day: DayKey, value: number) {
		goodsRows = goodsRows.map((row) =>
			row.id === rowId ? { ...row, deliveries: { ...row.deliveries, [day]: round2(value) } } : row
		);
		hasUnsavedMatrixChanges = true;
	}

	function handleUpdateGoodsStock(
		rowId: string,
		field: 'openingStock' | 'stockTransfer' | 'closingStock',
		value: number
	) {
		goodsRows = goodsRows.map((row) =>
			row.id === rowId ? { ...row, [field]: round2(value) } : row
		);
		hasUnsavedMatrixChanges = true;
	}

	function handleUpdateSupplierName(rowId: string, name: string) {
		goodsRows = goodsRows.map((row) => (row.id === rowId ? { ...row, supplier: name } : row));
		hasUnsavedMatrixChanges = true;
	}

	function handleAddSupplierRow(group: SupplierGroup, name: string) {
		const newRow: EditableGoodsRow = {
			id: `custom-${group}-${Date.now()}`,
			supplier: name,
			supplierGroup: group,
			openingStock: 0,
			deliveries: emptyDayNumbers(),
			stockTransfer: 0,
			closingStock: 0,
			persisted: true
		};
		goodsRows = [...goodsRows, newRow];
		hasUnsavedMatrixChanges = true;
	}

	function triggerSaveCurrentTab() {
		if (!data.permissions.canEdit) return;
		if (activeTab === 'close' || activeTab === 'wbd' || activeTab === 'summary') {
			wbdFormEl?.requestSubmit();
		} else if (activeTab === 'hourly') {
			hourlyFormEl?.requestSubmit();
		} else if (activeTab === 'goods') {
			goodsFormEl?.requestSubmit();
		}
	}

	const canSaveCurrentTab = $derived(
		data.permissions.canEdit &&
			(activeTab === 'close' ||
				activeTab === 'summary' ||
				activeTab === 'wbd' ||
				activeTab === 'hourly' ||
				activeTab === 'goods')
	);

	const isSheetMode = $derived(WDB_SHEET_TAB_IDS.includes(activeTab));

	function handleExportJson() {
		const payload = {
			branch: data.activeBranch,
			branchName: data.branch.name,
			weekStart: data.weekStart,
			weekEnding: data.weekEnding,
			completedBy,
			exportedAt: new Date().toISOString(),
			computed,
			dailyFigures,
			categorySales,
			hourlySales,
			pettyCash: data.pettyCash,
			wastage: data.wastage,
			refunds: data.refunds,
			goodsReceived: serializableGoodsPayload,
			rotaEntries: data.rotaEntries
		};
		const filename = `WDB_${data.activeBranch}_WE_${data.weekEnding}.json`;
		downloadFile(JSON.stringify(payload, null, 2), filename, 'application/json;charset=utf-8');
	}

	function handlePrint() {
		if (typeof window !== 'undefined') {
			window.print();
		}
	}
</script>

<svelte:head>
	<title>Trading &amp; Cash-Up (W/E {data.weekEnding}) · {data.org.orgName}</title>
</svelte:head>

<div class="print-landscape space-y-5">
	<!-- Hidden Forms for Matrix Saves -->
	<form
		bind:this={wbdFormEl}
		method="POST"
		action="?/saveWbd"
		use:enhance={() => {
			savingMatrix = true;
			return async ({ update }) => {
				savingMatrix = false;
				await update({ reset: false });
			};
		}}
		class="hidden"
	>
		<input type="hidden" name="weekEnding" value={data.weekEnding} />
		<input type="hidden" name="completedBy" value={completedBy} />
		<input type="hidden" name="dailyFigures" value={JSON.stringify(dailyFigures)} />
		<input type="hidden" name="categorySales" value={JSON.stringify(categorySales)} />
	</form>

	<form
		bind:this={hourlyFormEl}
		method="POST"
		action="?/saveHourly"
		use:enhance={() => {
			savingMatrix = true;
			return async ({ update }) => {
				savingMatrix = false;
				await update({ reset: false });
			};
		}}
		class="hidden"
	>
		<input type="hidden" name="weekEnding" value={data.weekEnding} />
		<input type="hidden" name="hourlySales" value={JSON.stringify(hourlySales)} />
		<input type="hidden" name="forecastSales" value={JSON.stringify(dailyFigures.forecastSales)} />
	</form>

	<form
		bind:this={goodsFormEl}
		method="POST"
		action="?/saveGoods"
		use:enhance={() => {
			savingMatrix = true;
			return async ({ update }) => {
				savingMatrix = false;
				await update({ reset: false });
			};
		}}
		class="hidden"
	>
		<input type="hidden" name="weekEnding" value={data.weekEnding} />
		<input type="hidden" name="goodsRows" value={JSON.stringify(serializableGoodsPayload)} />
	</form>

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
						<FileSpreadsheet class="size-3.5" />
						{data.branch.name} Branch · Weekly Day Book
					</span>
					{#if data.weekMeta.source !== 'app'}
						<span
							class="rounded-full border border-mint-soft/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-mint-soft"
						>
							Historical ({data.weekMeta.source.toUpperCase()})
						</span>
					{/if}
					{#if hasUnsavedMatrixChanges}
						<span
							class="no-print rounded-full border border-status-warn bg-status-warn-soft px-2.5 py-0.5 text-[11px] font-bold text-ink-primary"
						>
							Unsaved changes
						</span>
					{/if}
				</div>
				<h1 class="mt-2 text-2xl font-bold tracking-tight">
					Week Ending {formatUKDate(data.weekEnding)}
				</h1>
				<p class="mt-1 text-xs text-mint-soft">
					{data.branch.companyName} · Trading week Mon {formatUKDate(data.weekStart)} – Sun
					{formatUKDate(data.weekEnding)} (snapped strictly to Sunday)
				</p>
			</div>

			<!-- Completed By + Toolbar Actions -->
			<div class="no-print flex flex-wrap items-end gap-2">
				<div>
					<label for="wdb-completed-by" class="mb-1 block text-[11px] font-semibold text-mint-soft">
						Completed By
					</label>
					<input
						id="wdb-completed-by"
						type="text"
						disabled={!data.permissions.canEdit}
						bind:value={completedBy}
						oninput={() => {
							hasUnsavedMatrixChanges = true;
						}}
						placeholder="Manager name"
						class="h-8 w-40 rounded-md border border-sage-bright/50 bg-white/10 px-2.5 text-xs text-white placeholder:text-mint-soft/60 focus:border-mint-light focus:outline-none"
					/>
				</div>

				{#if canSaveCurrentTab}
					<Button
						type="button"
						size="sm"
						disabled={savingMatrix}
						onclick={triggerSaveCurrentTab}
						class="h-8 bg-sage-accent text-white hover:bg-sage-hover"
					>
						<Save class="size-3.5" />
						{savingMatrix ? 'Saving…' : 'Save Tab'}
					</Button>
				{/if}

				{#if data.permissions.canExport}
					<Button
						type="button"
						size="sm"
						variant="outline"
						onclick={handleExportJson}
						class="h-8 border-sage-bright/50 bg-white/10 text-white hover:bg-white/20 hover:text-white"
					>
						<Download class="size-3.5" />
						Export Backup
					</Button>
				{/if}

				<Button
					type="button"
					size="sm"
					variant="outline"
					onclick={handlePrint}
					class="h-8 border-sage-bright/50 bg-white/10 text-white hover:bg-white/20 hover:text-white"
				>
					<Printer class="size-3.5" />
					Print
				</Button>

				{#if data.permissions.canReset}
					<Button
						type="button"
						size="sm"
						variant="outline"
						onclick={() => {
							resetDialogOpen = true;
						}}
						class="h-8 border-status-danger/60 bg-status-danger/20 text-white hover:bg-status-danger hover:text-white"
					>
						<RotateCcw class="size-3.5" />
						Reset Week
					</Button>
				{/if}
			</div>
		</div>
	</section>

	<!-- Week Selector Bar -->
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
					aria-label="Select week ending Sunday"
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

		<!-- Saved / Historical Weeks Dropdown -->
		<div class="flex items-center gap-2">
			<label for="wdb-saved-weeks" class="text-xs font-semibold text-ink-muted">
				Saved Weeks ({data.savedWeeks.length}):
			</label>
			<select
				id="wdb-saved-weeks"
				value={data.weekEnding}
				onchange={(e) => navigateToWeek((e.currentTarget as HTMLSelectElement).value)}
				class="h-8 max-w-xs rounded-md border border-border-mid bg-surface-subtle px-2.5 text-xs font-medium text-ink-primary focus:border-sage-accent focus:outline-none"
			>
				{#each data.savedWeeks as w (w.weekEnding)}
					<option value={w.weekEnding}>
						W/E {w.weekEnding} · {w.hasSales ? formatGBP(w.grossSales) : 'Empty'}
						{w.source !== 'app' ? ` (${w.source.toUpperCase()})` : ''}
					</option>
				{/each}
			</select>
		</div>
	</section>

	<!-- Form Action Feedback Banner -->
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

	<!-- Primary 3-Mode Workspace Switcher -->
	<nav
		aria-label="Trading and Cash-Up mode"
		class="no-print grid grid-cols-3 gap-1.5 rounded-2xl border border-border-sage bg-surface-subtle p-1.5"
	>
		<button
			type="button"
			onclick={() => handleSelectTab('summary')}
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {activeTab === 'summary'
				? 'bg-pine-dark text-white shadow-xs'
				: 'text-ink-muted hover:text-ink-primary'}"
		>
			<BarChart3 class="size-4" />
			<span>Week Review</span>
		</button>

		<button
			type="button"
			onclick={() => handleSelectTab('close')}
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {activeTab === 'close'
				? 'bg-pine-dark text-white shadow-xs'
				: 'text-ink-muted hover:text-ink-primary'}"
		>
			<ClipboardCheck class="size-4" />
			<span>Close Day</span>
		</button>

		<button
			type="button"
			onclick={() => handleSelectTab(isSheetMode ? activeTab : 'wbd')}
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition {isSheetMode
				? 'bg-pine-dark text-white shadow-xs'
				: 'text-ink-muted hover:text-ink-primary'}"
		>
			<FileSpreadsheet class="size-4" />
			<span>Full Weekly Sheet</span>
			{#if computed.expensesMissingClassification > 0}
				<span
					class="rounded-full px-1.5 py-0.5 text-[10px] font-bold {isSheetMode
						? 'bg-mint-soft text-pine-dark'
						: 'border border-status-warn/50 bg-status-warn-soft text-ink-primary'}"
				>
					{computed.expensesMissingClassification}
				</span>
			{/if}
		</button>
	</nav>

	<!-- Secondary Full Weekly Sheet Sub-Tabs -->
	{#if isSheetMode}
		<nav
			aria-label="Full Weekly Sheet sections"
			class="no-print flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border-sage bg-white p-1.5 shadow-xs"
		>
			{#each WDB_SHEET_TABS as tab (tab.id)}
				{@const isActive = activeTab === tab.id}
				<button
					type="button"
					onclick={() => handleSelectTab(tab.id)}
					class="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition {isActive
						? 'bg-sage-accent text-white shadow-xs'
						: 'text-ink-muted hover:bg-surface-tint hover:text-ink-primary'}"
				>
					<span>{tab.label}</span>
					{#if tab.id === 'expenses' && computed.expensesMissingClassification > 0}
						<span
							class="rounded-full px-1.5 py-0.5 text-[10px] font-bold {isActive
								? 'bg-status-warn-soft text-ink-primary'
								: 'border border-status-warn/55 bg-status-warn-soft text-ink-primary'}"
						>
							{computed.expensesMissingClassification}
						</span>
					{:else if tab.id === 'wastage' && data.wastage.length > 0}
						<span
							class="rounded-full px-1.5 py-0.5 text-[10px] font-bold {isActive
								? 'bg-pine-dark text-mint-light'
								: 'bg-surface-tint text-ink-primary'}"
						>
							{data.wastage.length}
						</span>
					{:else if tab.id === 'refunds' && data.refunds.length > 0}
						<span
							class="rounded-full px-1.5 py-0.5 text-[10px] font-bold {isActive
								? 'bg-pine-dark text-mint-light'
								: 'bg-surface-tint text-ink-primary'}"
						>
							{data.refunds.length}
						</span>
					{/if}
				</button>
			{/each}
		</nav>
	{/if}

	<!-- Active Tab Content -->
	{#if activeTab === 'summary'}
		<WdbSummaryTab
			branchId={data.activeBranch}
			weekEnding={data.weekEnding}
			{dayDates}
			{dailyFigures}
			{computed}
			rotaEntries={data.rotaEntries}
			canRota={data.permissions.canRota}
			thresholds={data.andon.thresholds}
			canResolve={data.andon.canResolve}
			onSelectTab={handleSelectTab}
		/>
	{:else if activeTab === 'close'}
		<WdbDailyCloseTab
			weekEnding={data.weekEnding}
			{dayDates}
			{dailyFigures}
			{computed}
			pettyCash={data.pettyCash}
			wastage={data.wastage}
			refunds={data.refunds}
			{goodsRows}
			canEdit={data.permissions.canEdit}
			saving={savingMatrix}
			hasUnsavedChanges={hasUnsavedMatrixChanges}
			onUpdateDailyField={handleUpdateDailyField}
			onSaveWbd={() => wbdFormEl?.requestSubmit()}
			onOpenSheetTab={handleSelectTab}
		/>
	{:else if activeTab === 'wbd'}
		<WdbMainTab
			{dayDates}
			{dailyFigures}
			{categorySales}
			{computed}
			canEdit={data.permissions.canEdit}
			saving={savingMatrix}
			onUpdateDailyField={handleUpdateDailyField}
			onUpdateCategory={handleUpdateCategory}
			onSaveWbd={() => wbdFormEl?.requestSubmit()}
		/>
	{:else if activeTab === 'hourly'}
		<WdbHourlyTab
			weekEnding={data.weekEnding}
			{dayDates}
			{hourlySlots}
			{hourlySales}
			forecastSales={dailyFigures.forecastSales}
			{computed}
			rotaEntries={data.rotaEntries}
			canEdit={data.permissions.canEdit}
			canRota={data.permissions.canRota}
			saving={savingMatrix}
			onUpdateHourly={handleUpdateHourly}
			onUpdateForecast={handleUpdateForecast}
			onSaveHourly={() => hourlyFormEl?.requestSubmit()}
		/>
	{:else if activeTab === 'expenses'}
		<WdbExpensesTab
			branchId={data.activeBranch}
			weekEnding={data.weekEnding}
			items={data.pettyCash}
			{computed}
			canEdit={data.permissions.canEdit}
			canResolve={data.andon.canResolve}
		/>
	{:else if activeTab === 'wastage'}
		<WdbWastageTab
			branchId={data.activeBranch}
			weekEnding={data.weekEnding}
			items={data.wastage}
			{computed}
			thresholds={data.andon.thresholds}
			canEdit={data.permissions.canEdit}
			canResolve={data.andon.canResolve}
		/>
	{:else if activeTab === 'refunds'}
		<WdbRefundsTab
			branchId={data.activeBranch}
			weekEnding={data.weekEnding}
			defaultAuthoriser={data.user?.displayName || data.user?.name || ''}
			items={data.refunds}
			{computed}
			thresholds={data.andon.thresholds}
			canEdit={data.permissions.canEdit}
			canResolve={data.andon.canResolve}
		/>
	{:else if activeTab === 'goods'}
		<WdbGoodsTab
			branchId={data.activeBranch}
			weekEnding={data.weekEnding}
			{dayDates}
			{goodsRows}
			{computed}
			thresholds={data.andon.thresholds}
			canEdit={data.permissions.canEdit}
			canResolve={data.andon.canResolve}
			saving={savingMatrix}
			onUpdateDelivery={handleUpdateGoodsDelivery}
			onUpdateStockField={handleUpdateGoodsStock}
			onUpdateSupplierName={handleUpdateSupplierName}
			onAddSupplierRow={handleAddSupplierRow}
			onSaveGoods={() => goodsFormEl?.requestSubmit()}
		/>
	{/if}

	<!-- Print Metadata Footer -->
	<div class="print-only mt-4 border-t border-border-sage pt-2 text-[10px] text-ink-muted">
		Spill The Beans ({data.branch.companyName}) · WDB W/E {data.weekEnding} · Completed By:
		{completedBy || '—'} · Gross Sales {formatGBP(computed.grossSales)} · True Food GP
		{computed.foodGpPct.toFixed(1)}%
	</div>
</div>

<!-- Confirm Reset Week Dialog -->
<Dialog.Root bind:open={resetDialogOpen}>
	<Dialog.Content class="max-w-md border-border-sage bg-white">
		<Dialog.Header>
			<Dialog.Title class="text-ink-primary">Reset Weekly Day Book?</Dialog.Title>
			<Dialog.Description class="text-xs text-ink-muted">
				This clears all daily sales, cash reconciliation, category/hourly breakdowns, petty cash
				receipts, wastage, refunds, and goods received for
				<strong>{data.branch.name} W/E {formatUKDate(data.weekEnding)}</strong>. Staff Rota entries
				are preserved. This action is logged in the audit trail.
			</Dialog.Description>
		</Dialog.Header>

		<div class="rounded-lg border border-status-danger/50 bg-status-danger-soft p-3 text-xs">
			<div class="flex items-center justify-between">
				<span class="font-semibold text-ink-primary">Current Week Gross Sales:</span>
				<StatusPill tone="critical" label={formatGBP(computed.grossSales)} />
			</div>
		</div>

		<Dialog.Footer class="gap-2">
			<Button
				type="button"
				variant="outline"
				onclick={() => {
					resetDialogOpen = false;
				}}
			>
				Cancel
			</Button>
			<form method="POST" action="?/resetWeek" use:enhance>
				<input type="hidden" name="weekEnding" value={data.weekEnding} />
				<Button type="submit" class="bg-status-danger text-white hover:bg-status-danger/90">
					Yes, Reset Week
				</Button>
			</form>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
