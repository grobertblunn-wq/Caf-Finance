<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertTriangle,
		ArrowRight,
		BookOpen,
		Camera,
		CheckCircle2,
		Package,
		Plus,
		Receipt,
		Save,
		Trash2
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { getWeekStartFromEndingISO, type WdbComputedTotals } from '#lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type WdbDailyFigures } from '#lib/domain/types';
	import type { ZReadFieldKey } from '#lib/domain/zread-scanner';
	import { formatGBP } from '#lib/format';
	import ZReadScannerDialog from './ZReadScannerDialog.svelte';
	import {
		PETTY_CASH_CATEGORIES,
		WDB_DAYS,
		type EditableGoodsRow,
		type SerializedPettyCashItem,
		type SerializedRefundItem,
		type SerializedWastageItem,
		type WdbTabId
	} from './wdb-constants';

	interface Props {
		weekEnding: string;
		initialDate?: string | null;
		autoOpenScan?: boolean;
		dayDates: Record<DayKey, string>;
		dailyFigures: WdbDailyFigures;
		computed: WdbComputedTotals;
		pettyCash: readonly SerializedPettyCashItem[];
		wastage: readonly SerializedWastageItem[];
		refunds: readonly SerializedRefundItem[];
		goodsRows: readonly EditableGoodsRow[];
		canEdit: boolean;
		saving: boolean;
		hasUnsavedChanges: boolean;
		onUpdateDailyField: (field: keyof WdbDailyFigures, day: DayKey, value: number) => void;
		onSaveWbd: () => void;
		onOpenSheetTab: (tab: WdbTabId) => void;
	}

	let {
		weekEnding,
		initialDate = null,
		autoOpenScan = false,
		dayDates,
		dailyFigures,
		computed,
		pettyCash,
		wastage,
		refunds,
		goodsRows,
		canEdit,
		saving,
		hasUnsavedChanges,
		onUpdateDailyField,
		onSaveWbd,
		onOpenSheetTab
	}: Props = $props();

	let selectedDay = $state<DayKey>('Mon');
	let lastInitializedWeek = $state('');
	let zreadDialogOpen = $state(false);
	let didAutoOpenScan = $state(false);

	// Quick petty cash inline form state
	let pcDescription = $state('');
	let pcCategory = $state('Milk & Dairy');
	let pcFoodStock = $state<'Yes' | 'No'>('Yes');
	let pcCost = $state('');
	let pcSubmitting = $state(false);

	$effect(() => {
		const initKey = `${weekEnding}|${initialDate ?? ''}`;
		if (initKey === lastInitializedWeek) return;
		lastInitializedWeek = initKey;

		// Default to initialDate (or today) if it falls inside this Mon-Sun week; else latest day with sales, or Mon
		const weekStart = getWeekStartFromEndingISO(weekEnding);
		const targetIso = initialDate || new Date().toISOString().slice(0, 10);
		if (targetIso >= weekStart && targetIso <= weekEnding) {
			const [y, m, d] = weekStart.split('-').map(Number);
			const startMs = Date.UTC(y, (m || 1) - 1, d || 1);
			const [ty, tm, td] = targetIso.split('-').map(Number);
			const targetMs = Date.UTC(ty, (tm || 1) - 1, td || 1);
			const idx = Math.max(0, Math.min(6, Math.round((targetMs - startMs) / 86_400_000)));
			selectedDay = DAY_KEYS[idx] ?? 'Mon';
			return;
		}

		let latestWithSales: DayKey | null = null;
		for (const d of DAY_KEYS) {
			if ((computed.daily.grossSales[d] ?? 0) > 0) {
				latestWithSales = d;
			}
		}
		selectedDay = latestWithSales ?? 'Mon';
	});

	$effect(() => {
		if (autoOpenScan && canEdit && !didAutoOpenScan) {
			didAutoOpenScan = true;
			zreadDialogOpen = true;
		}
	});

	function parseInput(event: Event): number {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	const selectedDayMeta = $derived(
		WDB_DAYS.find((d) => d.key === selectedDay) ?? { key: 'Mon' as DayKey, full: 'Monday' }
	);

	const dayGross = $derived(computed.daily.grossSales[selectedDay] ?? 0);
	const dayVat = $derived(computed.daily.vatAmount[selectedDay] ?? 0);
	const dayNet = $derived(computed.daily.netSales[selectedDay] ?? 0);
	const dayPettyTotal = $derived(computed.daily.pettyCash[selectedDay] ?? 0);
	const dayExpectedCash = $derived(computed.daily.cashToBank[selectedDay] ?? 0);
	const dayActualCash = $derived(dailyFigures.actualCashBanked[selectedDay] ?? 0);
	const dayCashVariance = $derived(computed.daily.cashVariance[selectedDay] ?? 0);

	const dayVarianceTone = $derived<'pass' | 'caution' | 'critical'>(
		Math.abs(dayCashVariance) < 0.05
			? 'pass'
			: Math.abs(dayCashVariance) <= 20
				? 'caution'
				: 'critical'
	);

	const dayPettyItems = $derived(pettyCash.filter((p) => p.dayKey === selectedDay));
	const dayWastageItems = $derived(wastage.filter((w) => w.dayKey === selectedDay));
	const dayRefundItems = $derived(refunds.filter((r) => r.dayKey === selectedDay));

	const dayDeliveries = $derived(
		goodsRows
			.map((row) => ({
				id: row.id,
				supplier: row.supplier,
				group: row.supplierGroup,
				amount: row.deliveries[selectedDay] ?? 0
			}))
			.filter((r) => r.amount > 0)
	);
	const dayDeliveriesTotal = $derived(dayDeliveries.reduce((s, r) => s + r.amount, 0));
	const dayWastageTotal = $derived(dayWastageItems.reduce((s, w) => s + w.salesValue, 0));
	const dayRefundTotal = $derived(dayRefundItems.reduce((s, r) => s + r.value, 0));

	function handleApplyZRead(values: Record<ZReadFieldKey, number>) {
		for (const [key, value] of Object.entries(values) as Array<[ZReadFieldKey, number]>) {
			onUpdateDailyField(key, selectedDay, value);
		}
	}
</script>

<div class="space-y-5">
	<!-- Context & POS Readiness Strip -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-surface-tint px-4 py-3.5"
	>
		<div class="space-y-0.5">
			<div class="flex flex-wrap items-center gap-2">
				<h2 class="text-sm font-bold text-ink-primary">
					Daily Till Close · {selectedDayMeta.full} ({dayDates[selectedDay]})
				</h2>
				<StatusPill tone="info" label="Till Report Scan" />
			</div>
			<p class="text-xs text-ink-primary">
				Enter today’s till report and cash count below.
			</p>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<a
				href="/manual/sec-11-till-zreport-sop"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-sage bg-white px-3 py-2 text-xs font-semibold text-ink-primary transition hover:bg-surface-subtle"
				title="Open Daily Till Close & Z-Report Sync SOP (SOP-11)"
			>
				<BookOpen class="size-3.5 text-sage-accent" />
				<span>Till Close SOP</span>
			</a>
			<button
				type="button"
				onclick={() => onOpenSheetTab('wbd')}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-white px-3 py-2 text-xs font-semibold text-ink-primary transition hover:bg-surface-subtle"
			>
				<span>Open Full Weekly Sheet</span>
				<ArrowRight class="size-3.5 text-sage-accent" />
			</button>
		</div>
	</div>

	<!-- Mon–Sun Day Picker -->
	<div
		class="grid grid-cols-7 gap-1.5 rounded-2xl border border-border-sage bg-white p-2 shadow-xs"
	>
		{#each WDB_DAYS as day (day.key)}
			{@const isSelected = selectedDay === day.key}
			{@const hasSales = (computed.daily.grossSales[day.key] ?? 0) > 0}
			<button
				type="button"
				onclick={() => (selectedDay = day.key)}
				class="flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition {isSelected
					? 'border-pine-dark bg-pine-dark text-white shadow-xs'
					: 'border-border-sage bg-surface-subtle text-ink-primary hover:border-border-strong hover:bg-surface-tint'}"
			>
				<div class="flex items-center gap-1.5">
					<span
						class="size-1.5 rounded-full {hasSales
							? isSelected
								? 'bg-mint-light'
								: 'bg-status-pass'
							: isSelected
								? 'bg-mint-soft/50'
								: 'bg-border-strong'}"
						aria-hidden="true"
					></span>
					<span class="text-xs font-bold">{day.key}</span>
				</div>
				<span class="mt-0.5 text-[10px] tabular-nums opacity-90">{dayDates[day.key]}</span>
			</button>
		{/each}
	</div>

	<!-- Step 1: Till Z-Read & Cash Count -->
	<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
		<div
			class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border-sage pb-3.5"
		>
			<div>
				<p class="text-[11px] font-bold tracking-wider text-sage-accent uppercase">
					Step 1 · Till Report &amp; Banking
				</p>
				<h3 class="text-base font-bold text-ink-primary">
					{selectedDayMeta.full} Sales &amp; Cash Count
				</h3>
			</div>

			{#if canEdit}
				<div class="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onclick={() => (zreadDialogOpen = true)}
						class="border-border-strong bg-white text-ink-primary hover:bg-surface-tint"
					>
						<Camera class="size-4 text-sage-accent" />
						Scan Till Report
					</Button>
					<Button
						type="button"
						size="sm"
						disabled={saving}
						onclick={onSaveWbd}
						class="bg-sage-accent text-white hover:bg-sage-hover"
					>
						<Save class="size-4" />
						{saving
							? 'Saving…'
							: hasUnsavedChanges
								? `Save ${selectedDay} Till & Cash *`
								: `Save ${selectedDay} Till & Cash`}
					</Button>
				</div>
			{/if}
		</div>

		<div class="grid gap-5 lg:grid-cols-2">
			<!-- Card A: Sales (Z-Read) -->
			<div class="space-y-3.5 rounded-xl border border-border-sage bg-surface-subtle p-4">
				<h4 class="text-xs font-bold tracking-wider text-pine-dark uppercase">
					Sales Totals
				</h4>

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="close-sales-vat" class="mb-1 block text-xs font-semibold text-ink-primary">
							Sales — Standard 20% VAT (£)
						</label>
						<input
							id="close-sales-vat"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.salesVat[selectedDay]}
							oninput={(e) => onUpdateDailyField('salesVat', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>

					<div>
						<label
							for="close-sales-nonvat"
							class="mb-1 block text-xs font-semibold text-ink-primary"
						>
							Sales — Zero-Rated / Non-VAT (£)
						</label>
						<input
							id="close-sales-nonvat"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.salesNonVat[selectedDay]}
							oninput={(e) => onUpdateDailyField('salesNonVat', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>

					<div>
						<label
							for="close-vouchers-sold"
							class="mb-1 block text-xs font-semibold text-ink-muted"
						>
							Gift Vouchers Sold (£)
						</label>
						<input
							id="close-vouchers-sold"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.voucherSales[selectedDay]}
							oninput={(e) => onUpdateDailyField('voucherSales', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>

					<div>
						<label
							for="close-discounts-till"
							class="mb-1 block text-xs font-semibold text-ink-muted"
						>
							Discounts Given (£)
						</label>
						<input
							id="close-discounts-till"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.discountsTill[selectedDay]}
							oninput={(e) => onUpdateDailyField('discountsTill', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>
				</div>

				<div
					class="grid grid-cols-3 gap-2 rounded-xl border border-border-sage bg-white p-3 text-xs"
				>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">Gross Sales</p>
						<p class="mt-0.5 text-sm font-bold text-pine-dark tabular-nums">
							{formatGBP(dayGross)}
						</p>
					</div>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">UK 20% VAT</p>
						<p class="mt-0.5 text-sm font-semibold text-ink-primary tabular-nums">
							{formatGBP(dayVat)}
						</p>
					</div>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">Net Sales</p>
						<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
							{formatGBP(dayNet)}
						</p>
					</div>
				</div>
			</div>

			<!-- Card B: Tender & Cash Count -->
			<div class="space-y-3.5 rounded-xl border border-border-sage bg-surface-subtle p-4">
				<h4 class="text-xs font-bold tracking-wider text-pine-dark uppercase">
					Card &amp; Cash Count
				</h4>

				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<label for="close-card" class="mb-1 block text-xs font-semibold text-ink-primary">
							Card Payments (£)
						</label>
						<input
							id="close-card"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.cardTakings[selectedDay]}
							oninput={(e) => onUpdateDailyField('cardTakings', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>

					<div>
						<label
							for="close-vouchers-redeemed"
							class="mb-1 block text-xs font-semibold text-ink-muted"
						>
							Vouchers Redeemed (£)
						</label>
						<input
							id="close-vouchers-redeemed"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dailyFigures.vouchersRedeemed[selectedDay]}
							oninput={(e) => onUpdateDailyField('vouchersRedeemed', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>

					<div class="sm:col-span-2">
						<label
							for="close-cash-banked"
							class="mb-1 block text-xs font-semibold text-ink-primary"
						>
							Actual Cash Counted / Banked (£)
						</label>
						<input
							id="close-cash-banked"
							type="number"
							step="0.01"
							disabled={!canEdit}
							value={dayActualCash}
							oninput={(e) => onUpdateDailyField('actualCashBanked', selectedDay, parseInput(e))}
							class="h-10 w-full rounded-lg border border-border-mid bg-cell-editable px-3 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none disabled:opacity-70"
						/>
					</div>
				</div>

				<div
					class="grid grid-cols-3 items-center gap-2 rounded-xl border border-border-sage bg-white p-3 text-xs"
				>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">Petty Cash Out</p>
						<p class="mt-0.5 text-sm font-semibold text-ink-primary tabular-nums">
							{formatGBP(dayPettyTotal)}
						</p>
					</div>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">Expected Cash</p>
						<p class="mt-0.5 text-sm font-bold text-pine-dark tabular-nums">
							{formatGBP(dayExpectedCash)}
						</p>
					</div>
					<div>
						<p class="text-[11px] font-medium text-ink-muted">Cash Over / Short</p>
						<div class="mt-0.5">
							<StatusPill
								tone={dayVarianceTone}
								dot
								label={formatGBP(dayCashVariance, { signed: true })}
							/>
						</div>
					</div>
				</div>
			</div>
		</div>
	</section>

	<!-- Step 2: Daily Petty Cash, Deliveries, Wastage & Refunds -->
	<div class="grid gap-4 lg:grid-cols-3">
		<!-- 2A. Petty Cash Receipts -->
		<section
			class="flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-4 shadow-xs lg:col-span-2"
		>
			<div class="space-y-3">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="flex items-center gap-2">
						<Receipt class="size-4 text-sage-accent" />
						<h3 class="text-sm font-bold text-ink-primary">
							Step 2 · Petty Cash ({selectedDay})
						</h3>
						<StatusPill
							tone={dayPettyItems.length > 0 ? 'info' : 'neutral'}
							label={`${dayPettyItems.length} · ${formatGBP(dayPettyTotal)}`}
						/>
					</div>
					<button
						type="button"
						onclick={() => onOpenSheetTab('expenses')}
						class="inline-flex items-center gap-1 text-xs font-semibold text-ink-primary hover:underline"
					>
						<span>All Week Receipts ({pettyCash.length})</span>
						<ArrowRight class="size-3.5 text-sage-accent" />
					</button>
				</div>

				{#if computed.expensesMissingClassification > 0}
					<div
						class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-warn/55 bg-status-warn-soft px-3 py-2 text-xs text-ink-primary"
					>
						<span class="font-medium">
							{computed.expensesMissingClassification} older receipt{computed.expensesMissingClassification ===
							1
								? ''
								: 's'} missing a Food &amp; Drink / Non-Food type.
						</span>
						<button
							type="button"
							onclick={() => onOpenSheetTab('expenses')}
							class="font-bold underline"
						>
							Tag in Petty Cash →
						</button>
					</div>
				{/if}

				{#if dayPettyItems.length > 0}
					<ul
						class="divide-y divide-border-sage rounded-xl border border-border-sage bg-surface-subtle"
					>
						{#each dayPettyItems as item (item.id)}
							<li class="flex items-center justify-between gap-2 px-3 py-2 text-xs">
								<div class="min-w-0">
									<p class="truncate font-semibold text-ink-primary">{item.description}</p>
									<p class="text-[11px] text-ink-muted">
										{item.category || 'Uncategorised'} · Type:
										<strong class="text-ink-primary">
											{item.foodStock === 'Yes'
												? 'Food & Drink'
												: item.foodStock === 'No'
													? 'Non-Food'
													: 'Unset'}
										</strong>
									</p>
								</div>
								<span class="shrink-0 font-bold text-ink-primary tabular-nums">
									{formatGBP(item.cost)}
								</span>
							</li>
						{/each}
					</ul>
				{:else}
					<p
						class="rounded-xl border border-dashed border-border-sage bg-surface-subtle px-3 py-2.5 text-xs text-ink-muted"
					>
						No petty cash receipts logged for {selectedDayMeta.full}.
					</p>
				{/if}
			</div>

			{#if canEdit}
				<form
					method="POST"
					action="?/addPettyCash"
					use:enhance={() => {
						pcSubmitting = true;
						return async ({ result, update }) => {
							pcSubmitting = false;
							if (result.type === 'success') {
								pcDescription = '';
								pcCost = '';
							}
							await update();
						};
					}}
					class="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-border-sage bg-surface-subtle p-3 sm:grid-cols-12"
				>
					<input type="hidden" name="weekEnding" value={weekEnding} />
					<input type="hidden" name="dayKey" value={selectedDay} />

					<div class="sm:col-span-4">
						<label for="close-pc-desc" class="sr-only">Description</label>
						<input
							id="close-pc-desc"
							name="description"
							type="text"
							required
							bind:value={pcDescription}
							placeholder="Receipt item (e.g. Oat milk)"
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
						/>
					</div>
					<div class="sm:col-span-3">
						<label for="close-pc-cat" class="sr-only">Category</label>
						<select
							id="close-pc-cat"
							name="category"
							bind:value={pcCategory}
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
						>
							{#each PETTY_CASH_CATEGORIES as cat (cat)}
								<option value={cat}>{cat}</option>
							{/each}
						</select>
					</div>
					<div class="sm:col-span-2">
						<label for="close-pc-food" class="sr-only">Type</label>
						<select
							id="close-pc-food"
							name="foodStock"
							bind:value={pcFoodStock}
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2 text-xs font-semibold text-ink-primary focus:border-sage-accent focus:outline-none"
						>
							<option value="Yes">Food &amp; Drink</option>
							<option value="No">Non-Food</option>
						</select>
					</div>
					<div class="flex gap-1.5 sm:col-span-3">
						<label for="close-pc-cost" class="sr-only">Cost (£)</label>
						<input
							id="close-pc-cost"
							name="cost"
							type="number"
							step="0.01"
							min="0.01"
							required
							bind:value={pcCost}
							placeholder="£0.00"
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2 text-right text-xs font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:outline-none"
						/>
						<Button
							type="submit"
							size="sm"
							disabled={pcSubmitting}
							class="h-9 shrink-0 bg-sage-accent text-white hover:bg-sage-hover"
						>
							<Plus class="size-3.5" />
							Add
						</Button>
					</div>
				</form>
			{/if}
		</section>

		<!-- 2B. Deliveries, Wastage & Refunds -->
		<section
			class="flex flex-col justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
		>
			<div class="space-y-3">
				<div class="flex items-center justify-between gap-2">
					<div class="flex items-center gap-2">
						<Package class="size-4 text-sage-accent" />
						<h3 class="text-sm font-bold text-ink-primary">Deliveries &amp; Adjustments</h3>
					</div>
				</div>

				<!-- Deliveries for day -->
				<div class="rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
					<div class="flex items-center justify-between">
						<span class="font-semibold text-ink-primary">Supplier Deliveries ({selectedDay})</span>
						<span class="font-bold text-pine-dark tabular-nums">
							{formatGBP(dayDeliveriesTotal)}
						</span>
					</div>
					{#if dayDeliveries.length > 0}
						<p class="mt-1 text-[11px] text-ink-muted">
							{dayDeliveries.map((d) => `${d.supplier} (${formatGBP(d.amount)})`).join(' · ')}
						</p>
					{:else}
						<p class="mt-1 text-[11px] text-ink-muted">
							No supplier deliveries logged for {selectedDay}.
						</p>
					{/if}
					<button
						type="button"
						onclick={() => onOpenSheetTab('goods')}
						class="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ink-primary hover:underline"
					>
						<span>Log Deliveries &amp; Stock</span>
						<ArrowRight class="size-3.5 text-sage-accent" />
					</button>
				</div>

				<!-- Wastage & Refunds for day -->
				<div class="grid grid-cols-2 gap-2">
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
						<div class="flex items-center gap-1 font-semibold text-ink-primary">
							<Trash2 class="size-3.5 text-ink-muted" />
							<span>Wastage</span>
						</div>
						<p class="mt-1 text-sm font-bold text-ink-primary tabular-nums">
							{formatGBP(dayWastageTotal)}
						</p>
						<p class="text-[11px] text-ink-muted">{dayWastageItems.length} items ({selectedDay})</p>
						<button
							type="button"
							onclick={() => onOpenSheetTab('wastage')}
							class="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-primary hover:underline"
						>
							Log Wastage <ArrowRight class="size-3 text-sage-accent" />
						</button>
					</div>

					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3 text-xs">
						<div class="flex items-center gap-1 font-semibold text-ink-primary">
							<AlertTriangle class="size-3.5 text-ink-muted" />
							<span>Refunds</span>
						</div>
						<p class="mt-1 text-sm font-bold text-ink-primary tabular-nums">
							{formatGBP(dayRefundTotal)}
						</p>
						<p class="text-[11px] text-ink-muted">{dayRefundItems.length} items ({selectedDay})</p>
						<button
							type="button"
							onclick={() => onOpenSheetTab('refunds')}
							class="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-primary hover:underline"
						>
							Log Refund <ArrowRight class="size-3 text-sage-accent" />
						</button>
					</div>
				</div>
			</div>

			<div
				class="flex items-center gap-2 rounded-xl border border-border-sage bg-surface-tint px-3 py-2 text-[11px] text-ink-primary"
			>
				<CheckCircle2 class="size-3.5 shrink-0 text-status-pass" />
				<span>
					Weekly Food Margin: <strong class="tabular-nums">
						{computed.foodGpPct.toFixed(1)}%
					</strong>
				</span>
			</div>
		</section>
	</div>
</div>

{#if canEdit}
	<ZReadScannerDialog
		bind:open={zreadDialogOpen}
		{weekEnding}
		{selectedDay}
		selectedDayLabel={selectedDayMeta.full}
		selectedDayDate={dayDates[selectedDay]}
		onApply={handleApplyZRead}
	/>
{/if}
