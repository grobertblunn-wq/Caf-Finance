<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		CalendarDays,
		ChevronDown,
		ChevronRight,
		Download,
		ExternalLink,
		Grid3x3,
		ListTree,
		Search,
		Table2,
		Users,
		UtensilsCrossed
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import FinanceDrilldownDrawer, {
		type DrilldownContext
	} from '#lib/components/FinanceDrilldownDrawer.svelte';
	import FinancePeriodBar from '#lib/components/FinancePeriodBar.svelte';
	import SimpleSvgChart from '#lib/components/SimpleSvgChart.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import {
		buildPnlHierarchy,
		formatMonthLong,
		formatMonthShort,
		periodToSearchParams,
		resolvePeriodMonths,
		type FinancePeriodSelection,
		type FinanceTxnItem,
		type FlowSectionKey,
		type PnlCategoryNode
	} from '#lib/domain/finance-periods';
	import { downloadFile, formatGBP, formatNumber, formatPct, formatUKDate, toCsv } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const pnlSignals = $derived(
		data.andon.signals.filter((s) => s.id === 'cash_runway' || s.id === 'prime_cost')
	);

	// Period & View State (URL-backed via server load, with instant local override)
	let selectionOverride = $state<FinancePeriodSelection | null>(null);
	let viewOverride = $state<'tree' | 'matrix' | 'monthly' | null>(null);
	const selection = $derived(selectionOverride ?? data.initialSelection);
	const activeView = $derived(viewOverride ?? data.initialView);
	let tableSearch = $state('');

	// Expand/Collapse state for tree & matrix
	const expandedCats = new SvelteSet<string>();
	const expandedSubs = new SvelteSet<string>();
	const expandedMatrixCats = new SvelteSet<string>();

	// Drill-down drawer state
	let drilldown = $state<DrilldownContext | null>(null);

	const resolved = $derived(
		resolvePeriodMonths(selection, data.availableMonths, data.partialMonths)
	);

	const selectedMonthSet = $derived(new Set(resolved.months));

	const visibleMonths = $derived(
		data.monthly.filter((m) => selectedMonthSet.has(m.month))
	);

	const hierarchy = $derived(
		buildPnlHierarchy(data.transactions, resolved.months, resolved.comparisonMonth)
	);

	const totals = $derived(hierarchy.totals);
	const compTotals = $derived(hierarchy.comparisonTotals);

	// Sync URL query params cleanly
	function syncUrl(nextSel: FinancePeriodSelection, nextView: 'tree' | 'matrix' | 'monthly'): void {
		const params = new SvelteURLSearchParams(periodToSearchParams(nextSel));
		if (nextView !== 'tree') params.set('view', nextView);
		const target = `${page.url.pathname}?${params.toString()}`;
		void goto(target, { replaceState: true });
	}

	function handlePeriodChange(next: FinancePeriodSelection): void {
		selectionOverride = next;
		syncUrl(next, activeView);
	}

	function handleViewChange(nextView: 'tree' | 'matrix' | 'monthly'): void {
		viewOverride = nextView;
		syncUrl(selection, nextView);
	}

	function jumpToMonth(ym: string): void {
		handlePeriodChange({ mode: 'month', month: ym });
	}

	// Operational context for selected period (shown prominently for 1–3 month views)
	const periodWdbWeeks = $derived(
		data.wdbWeeks
			.filter((w) => selectedMonthSet.has(w.month))
			.sort((a, b) => a.weekEnding.localeCompare(b.weekEnding))
	);

	const periodPayrollRuns = $derived(
		data.payrollRuns
			.filter((r) => selectedMonthSet.has(r.month))
			.sort((a, b) => a.payDate.localeCompare(b.payDate))
	);

	// Search filtering inside Tree & Matrix views
	function filterCategories(cats: readonly PnlCategoryNode[]): PnlCategoryNode[] {
		const q = tableSearch.trim().toLowerCase();
		if (!q) return [...cats];
		return cats.filter(
			(c) =>
				c.category.toLowerCase().includes(q) ||
				c.subcats.some(
					(s) =>
						s.subcat.toLowerCase().includes(q) ||
						s.suppliers.some((sup) => sup.supplier.toLowerCase().includes(q))
				)
		);
	}

	const sectionDefs: readonly {
		key: FlowSectionKey;
		title: string;
		badgeTone: 'pass' | 'critical' | 'info' | 'caution';
		valueClass: string;
	}[] = [
		{
			key: 'operating_in',
			title: 'Trading Money In (Operating Income)',
			badgeTone: 'pass',
			valueClass: 'text-status-pass'
		},
		{
			key: 'operating_out',
			title: 'Operating Expenses',
			badgeTone: 'critical',
			valueClass: 'text-ink-primary'
		},
		{
			key: 'non_operating_in',
			title: 'Non-Operating Inflows',
			badgeTone: 'info',
			valueClass: 'text-status-info'
		},
		{
			key: 'non_operating_out',
			title: 'Non-Operating Outflows (Drawings & Transfers)',
			badgeTone: 'caution',
			valueClass: 'text-ink-muted'
		}
	];

	function toggleCat(key: string): void {
		if (expandedCats.has(key)) expandedCats.delete(key);
		else expandedCats.add(key);
	}

	function toggleSub(key: string): void {
		if (expandedSubs.has(key)) expandedSubs.delete(key);
		else expandedSubs.add(key);
	}

	function toggleMatrixCat(key: string): void {
		if (expandedMatrixCats.has(key)) expandedMatrixCats.delete(key);
		else expandedMatrixCats.add(key);
	}

	function expandAllTree(): void {
		for (const c of hierarchy.allCategories) {
			expandedCats.add(c.key);
			for (const s of c.subcats) {
				expandedSubs.add(`${c.key}|${s.subcat}`);
			}
		}
	}

	function collapseAllTree(): void {
		expandedCats.clear();
		expandedSubs.clear();
	}

	function buildLedgerLink(opts: {
		month?: string;
		monthFrom?: string;
		monthTo?: string;
		category?: string;
		subcat?: string;
		supplier?: string;
		flowType?: string;
	}): string {
		const params = new SvelteURLSearchParams();
		if (opts.month) {
			params.set('month', opts.month);
		} else if (resolved.months.length === 1) {
			params.set('month', resolved.months[0]);
		} else if (resolved.months.length > 1) {
			params.set('monthFrom', opts.monthFrom ?? resolved.months[0]);
			params.set('monthTo', opts.monthTo ?? resolved.months[resolved.months.length - 1]);
		}
		if (opts.category) params.set('category', opts.category);
		if (opts.subcat) params.set('subcat', opts.subcat);
		if (opts.supplier) params.set('supplier', opts.supplier);
		if (opts.flowType) params.set('flowType', opts.flowType);
		const qs = params.toString();
		return qs ? `/finance/ledger?${qs}` : '/finance/ledger';
	}

	function openDrilldown(opts: {
		title: string;
		subtitle: string;
		transactions: FinanceTxnItem[];
		ledgerHref: string;
		exportFilename?: string;
	}): void {
		drilldown = opts;
	}

	function openCategoryDrilldown(cat: PnlCategoryNode, specificMonth?: string): void {
		const txns: FinanceTxnItem[] = [];
		for (const s of cat.subcats) {
			for (const sup of s.suppliers) {
				for (const t of sup.transactions) {
					if (!specificMonth || t.month === specificMonth) txns.push(t);
				}
			}
		}
		const periodDesc = specificMonth ? formatMonthLong(specificMonth) : resolved.label;
		openDrilldown({
			title: cat.category,
			subtitle: `${cat.flowType} · ${periodDesc}`,
			transactions: txns,
			ledgerHref: buildLedgerLink({
				month: specificMonth,
				category: cat.category,
				flowType: cat.flowType
			}),
			exportFilename: `${cat.category}_${specificMonth ?? resolved.shortLabel}`
		});
	}

	function openSubcatDrilldown(
		cat: PnlCategoryNode,
		subcat: string,
		specificMonth?: string
	): void {
		const sub = cat.subcats.find((s) => s.subcat === subcat);
		if (!sub) return;
		const txns: FinanceTxnItem[] = [];
		for (const sup of sub.suppliers) {
			for (const t of sup.transactions) {
				if (!specificMonth || t.month === specificMonth) txns.push(t);
			}
		}
		const periodDesc = specificMonth ? formatMonthLong(specificMonth) : resolved.label;
		openDrilldown({
			title: `${cat.category} › ${subcat}`,
			subtitle: `${cat.flowType} · ${periodDesc}`,
			transactions: txns,
			ledgerHref: buildLedgerLink({
				month: specificMonth,
				category: cat.category,
				subcat,
				flowType: cat.flowType
			}),
			exportFilename: `${cat.category}_${subcat}_${specificMonth ?? resolved.shortLabel}`
		});
	}

	function openSupplierDrilldown(
		cat: PnlCategoryNode,
		subcat: string,
		supplier: string,
		txns: FinanceTxnItem[]
	): void {
		openDrilldown({
			title: supplier,
			subtitle: `${cat.category} › ${subcat} · ${resolved.label}`,
			transactions: txns,
			ledgerHref: buildLedgerLink({
				category: cat.category,
				subcat,
				supplier,
				flowType: cat.flowType
			}),
			exportFilename: `${supplier}_${resolved.shortLabel}`
		});
	}

	// Chart data (shown when viewing 2+ months)
	const chartLabels = $derived(visibleMonths.map((m) => formatMonthShort(m.month)));
	const chartSeries = $derived([
		{
			name: 'Money In (Trading)',
			values: visibleMonths.map((m) => m.operatingIn),
			color: '#2E6F56',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Operating Costs',
			values: visibleMonths.map((m) => m.operatingOut),
			color: '#C0322B',
			kind: 'bar' as const,
			yAxis: 'left' as const
		},
		{
			name: 'Closing Bank Balance',
			values: visibleMonths.map((m) => m.closingBalance),
			color: '#17231E',
			kind: 'line' as const,
			yAxis: 'right' as const
		}
	]);

	function formatDeltaBadge(delta: number | null, invertGood = false): {
		text: string;
		cls: string;
	} | null {
		if (delta === null || Math.abs(delta) < 0.005) return null;
		const isPositive = delta > 0;
		const isGood = invertGood ? !isPositive : isPositive;
		return {
			text: formatGBP(delta, { signed: true }),
			cls: isGood
				? 'border border-status-pass/30 bg-status-pass-soft text-ink-primary'
				: 'border border-status-danger/30 bg-status-danger-soft text-ink-primary'
		};
	}

	function exportActiveCsv(): void {
		if (activeView === 'matrix') {
			const rows: Record<string, string | number>[] = [];
			for (const cat of hierarchy.allCategories) {
				const row: Record<string, string | number> = {
					FlowType: cat.flowType,
					Category: cat.category,
					Subcategory: 'ALL'
				};
				for (const m of resolved.months) {
					row[m] = (cat.byMonth[m] ?? 0).toFixed(2);
				}
				row.Total = cat.total.toFixed(2);
				row.MonthlyAvg = cat.avgPerMonth.toFixed(2);
				row.PctOfTrading = cat.pctOfTradingIn.toFixed(1);
				rows.push(row);
			}
			downloadFile(
				toCsv(rows),
				`STB_PnL_Matrix_${resolved.shortLabel.replace(/[^a-z0-9_-]+/gi, '_')}.csv`
			);
			return;
		}

		if (activeView === 'tree') {
			const rows: Record<string, string | number>[] = [];
			for (const cat of hierarchy.allCategories) {
				for (const sub of cat.subcats) {
					for (const sup of sub.suppliers) {
						rows.push({
							Period: resolved.label,
							FlowType: cat.flowType,
							Category: cat.category,
							Subcategory: sub.subcat,
							Supplier: sup.supplier,
							TxnCount: sup.txnCount,
							Amount: sup.total.toFixed(2),
							PriorMonth: sup.comparisonTotal !== null ? sup.comparisonTotal.toFixed(2) : '',
							Delta: sup.delta !== null ? sup.delta.toFixed(2) : ''
						});
					}
				}
			}
			downloadFile(
				toCsv(rows),
				`STB_PnL_Breakdown_${resolved.shortLabel.replace(/[^a-z0-9_-]+/gi, '_')}.csv`
			);
			return;
		}

		const rows = visibleMonths.map((m) => ({
			Month: m.month,
			PeriodType: m.isPartial ? 'Partial' : 'Complete',
			OperatingIncome: m.operatingIn.toFixed(2),
			NonOperatingInflow: m.nonOperatingIn.toFixed(2),
			OperatingExpense: m.operatingOut.toFixed(2),
			NonOperatingOutflow: m.nonOperatingOut.toFixed(2),
			OperatingCashProfit: m.operatingProfit.toFixed(2),
			NetCashMovement: m.netCashFlow.toFixed(2),
			ClosingBalance: m.closingBalance.toFixed(2)
		}));
		downloadFile(
			toCsv(rows),
			`STB_PnL_Monthly_${resolved.shortLabel.replace(/[^a-z0-9_-]+/gi, '_')}.csv`
		);
	}
</script>

<div class="space-y-5">
	<!-- Historic Period Selector Bar -->
	<FinancePeriodBar
		availableMonths={data.availableMonths}
		partialMonths={data.partialMonths}
		{resolved}
		onSelect={handlePeriodChange}
	>
		{#snippet actions()}
			<button
				type="button"
				onclick={exportActiveCsv}
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark transition-colors hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export {activeView === 'matrix' ? 'Matrix' : activeView === 'tree' ? 'Breakdown' : 'Monthly'} CSV
			</button>
		{/snippet}
	</FinancePeriodBar>

	<!-- ANDON Controls -->
	<AndonPageStrip signals={pnlSignals} canResolve={data.andon.canResolve} title="Cash & Cost Alerts" />

	<!-- Period KPI Context Strip -->
	<ContextStatBar
		items={[
			{
				label:
					resolved.months.length === 1
						? `${formatMonthShort(resolved.months[0])} Trading In`
						: 'Trading Money In',
				value: formatGBP(totals.operatingIn),
				subtext: compTotals
					? `vs ${formatGBP(compTotals.operatingIn)} in ${formatMonthShort(resolved.comparisonMonth!)} (${formatGBP(totals.operatingIn - compTotals.operatingIn, { signed: true })})`
					: `Avg ${formatGBP(resolved.months.length > 0 ? totals.operatingIn / resolved.months.length : 0)}/mo across ${resolved.months.length} months`
			},
			{
				label:
					resolved.months.length === 1
						? `${formatMonthShort(resolved.months[0])} Operating Costs`
						: 'Operating Costs',
				value: formatGBP(totals.operatingOut),
				subtext: compTotals
					? `vs ${formatGBP(compTotals.operatingOut)} in ${formatMonthShort(resolved.comparisonMonth!)} (${formatGBP(totals.operatingOut - compTotals.operatingOut, { signed: true })})`
					: `Non-op outflows: ${formatGBP(totals.nonOperatingOut)} (drawings & transfers)`
			},
			{
				label: 'Operating Cash Profit',
				value: formatGBP(totals.operatingProfit, { signed: true }),
				subtext: `Margin: ${formatPct(totals.operatingMargin)} · Net cash ${formatGBP(totals.netCashFlow, { signed: true })}`
			},
			{
				label:
					resolved.months.length === 1
						? `${formatMonthShort(resolved.months[0])} Closing Balance`
						: 'Period Closing Balance',
				value: formatGBP(
					visibleMonths.length > 0
						? visibleMonths[visibleMonths.length - 1].closingBalance
						: data.closingBalance
				),
				subtext:
					resolved.months.length === 1
						? `${formatNumber(totals.txnCount)} bank transactions in ${formatMonthShort(resolved.months[0])}`
						: data.latestPeriodEnd
							? `Latest statement: ${formatUKDate(data.latestPeriodEnd)} (${data.statementCount} statements)`
							: `${data.statementCount} RBS statements`,
				href: buildLedgerLink({})
			}
		]}
	/>

	<!-- Multi-Month Chart (when 2+ months are selected) -->
	{#if visibleMonths.length > 1}
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						Monthly Money In vs Operating Costs &amp; Closing Balance
					</h2>
					<p class="text-xs text-ink-muted">{resolved.label}</p>
				</div>
				<StatusPill tone="info" label={`${visibleMonths.length} months charted`} />
			</div>
			<SimpleSvgChart
				type="combo"
				labels={chartLabels}
				series={chartSeries}
				height={275}
				valueFormat="gbp"
				secondaryFormat="gbp"
			/>
		</section>
	{/if}

	<!-- Tabular Explorer Card -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<!-- Explorer Toolbar -->
		<div
			class="flex flex-col gap-3 border-b border-border-sage bg-surface-subtle/60 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
		>
			<div class="inline-flex flex-wrap rounded-xl border border-border-sage bg-white p-1">
				<button
					type="button"
					onclick={() => handleViewChange('tree')}
					class={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
						activeView === 'tree'
							? 'bg-pine-dark text-white shadow-xs'
							: 'text-ink-muted hover:text-ink-primary'
					}`}
				>
					<ListTree class="size-3.5" />
					Drill-Down Breakdown
				</button>
				<button
					type="button"
					onclick={() => handleViewChange('matrix')}
					class={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
						activeView === 'matrix'
							? 'bg-pine-dark text-white shadow-xs'
							: 'text-ink-muted hover:text-ink-primary'
					}`}
				>
					<Grid3x3 class="size-3.5" />
					Month × Category Matrix
				</button>
				<button
					type="button"
					onclick={() => handleViewChange('monthly')}
					class={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
						activeView === 'monthly'
							? 'bg-pine-dark text-white shadow-xs'
							: 'text-ink-muted hover:text-ink-primary'
					}`}
				>
					<Table2 class="size-3.5" />
					Monthly Summary
				</button>
			</div>

			{#if activeView === 'tree' || activeView === 'matrix'}
				<div class="flex flex-wrap items-center gap-2">
					<div class="relative min-w-48">
						<Search
							class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-light"
						/>
						<input
							type="search"
							bind:value={tableSearch}
							placeholder="Filter category, subcat, supplier..."
							class="w-full rounded-xl border border-border-mid bg-white py-1.5 pr-3 pl-8 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
						/>
					</div>

					{#if activeView === 'tree'}
						<button
							type="button"
							onclick={expandAllTree}
							class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
						>
							Expand All
						</button>
						<button
							type="button"
							onclick={collapseAllTree}
							class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-muted hover:bg-surface-tint hover:text-ink-primary"
						>
							Collapse All
						</button>
					{/if}
				</div>
			{/if}
		</div>

		<!-- VIEW 1: 4-Level Expandable P&L Tree Table -->
		{#if activeView === 'tree'}
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-table-head text-white">
						<tr>
							<th class="px-4 py-3 font-semibold">
								Category › Subcategory › Supplier
							</th>
							<th class="px-3 py-3 text-right font-semibold">Txns</th>
							<th class="px-4 py-3 text-right font-semibold">
								{resolved.months.length === 1
									? formatMonthShort(resolved.months[0])
									: 'Period Total'}
							</th>
							{#if compTotals && resolved.comparisonMonth}
								<th class="px-3 py-3 text-right font-semibold">
									{formatMonthShort(resolved.comparisonMonth)}
								</th>
								<th class="px-3 py-3 text-right font-semibold">Δ Change</th>
							{:else if resolved.months.length > 1}
								<th class="px-3 py-3 text-right font-semibold">Avg / Mo</th>
							{/if}
							<th class="px-4 py-3 text-right font-semibold">% of Trading</th>
							<th class="px-3 py-3 text-right font-semibold">Inspect</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each sectionDefs as sec (sec.key)}
							{@const cats = filterCategories(hierarchy.sections[sec.key])}
							{@const secTotal = cats.reduce((s, c) => s + c.total, 0)}
							{@const secTxns = cats.reduce((s, c) => s + c.txnCount, 0)}
							{@const isExpenseSection =
								sec.key === 'operating_out' || sec.key === 'non_operating_out'}

							{#if cats.length > 0}
								<!-- Section Header Row -->
								<tr class="bg-surface-banner/70 font-bold text-pine-dark">
									<td class="px-4 py-2.5" colspan="1">
										<div class="flex items-center gap-2">
											<span>{sec.title}</span>
											<StatusPill tone={sec.badgeTone} label={`${cats.length} categories`} />
										</div>
									</td>
									<td class="px-3 py-2.5 text-right text-pine-dark tabular-nums">
										{formatNumber(secTxns)}
									</td>
									<td class="px-4 py-2.5 text-right tabular-nums">{formatGBP(secTotal)}</td>
									{#if compTotals && resolved.comparisonMonth}
										{@const compVal =
											sec.key === 'operating_in'
												? compTotals.operatingIn
												: sec.key === 'operating_out'
													? compTotals.operatingOut
													: sec.key === 'non_operating_in'
														? compTotals.nonOperatingIn
														: compTotals.nonOperatingOut}
										{@const delta = formatDeltaBadge(secTotal - compVal, isExpenseSection)}
										<td class="px-3 py-2.5 text-right text-pine-dark tabular-nums">
											{formatGBP(compVal)}
										</td>
										<td class="px-3 py-2.5 text-right tabular-nums">
											{#if delta}
												<span class={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${delta.cls}`}>
													{delta.text}
												</span>
											{:else}
												<span class="text-pine-dark">—</span>
											{/if}
										</td>
									{:else if resolved.months.length > 1}
										<td class="px-3 py-2.5 text-right text-pine-dark tabular-nums">
											{formatGBP(secTotal / Math.max(resolved.months.length, 1))}
										</td>
									{/if}
									<td class="px-4 py-2.5 text-right text-pine-dark tabular-nums">
										{formatPct(totals.operatingIn > 0 ? (secTotal / totals.operatingIn) * 100 : 0)}
									</td>
									<td class="px-3 py-2.5 text-right"></td>
								</tr>

								{#each cats as cat (cat.key)}
									{@const catExpanded = expandedCats.has(cat.key)}
									{@const catDelta = formatDeltaBadge(cat.delta, isExpenseSection)}
									<!-- Level 1: Category Row -->
									<tr class="bg-white transition-colors hover:bg-surface-subtle">
										<td class="px-4 py-2.5 font-semibold text-ink-primary">
											<button
												type="button"
												onclick={() => toggleCat(cat.key)}
												class="inline-flex items-center gap-1.5 text-left hover:text-sage-accent"
											>
												{#if catExpanded}
													<ChevronDown class="size-3.5 shrink-0 text-sage-accent" />
												{:else}
													<ChevronRight class="size-3.5 shrink-0 text-ink-muted" />
												{/if}
												<span>{cat.category}</span>
												<span class="text-[11px] font-normal text-ink-muted">
													({cat.subcats.length} {cat.subcats.length === 1 ? 'subcat' : 'subcats'})
												</span>
											</button>
										</td>
										<td class="px-3 py-2.5 text-right text-ink-muted tabular-nums">
											{formatNumber(cat.txnCount)}
										</td>
										<td class={`px-4 py-2.5 text-right font-bold tabular-nums ${sec.valueClass}`}>
											{formatGBP(cat.total)}
										</td>
										{#if compTotals && resolved.comparisonMonth}
											<td class="px-3 py-2.5 text-right text-ink-muted tabular-nums">
												{cat.comparisonTotal !== null ? formatGBP(cat.comparisonTotal) : '—'}
											</td>
											<td class="px-3 py-2.5 text-right tabular-nums">
												{#if catDelta}
													<span class={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${catDelta.cls}`}>
														{catDelta.text}
													</span>
												{:else}
													<span class="text-ink-muted">—</span>
												{/if}
											</td>
										{:else if resolved.months.length > 1}
											<td class="px-3 py-2.5 text-right text-ink-muted tabular-nums">
												{formatGBP(cat.avgPerMonth)}
											</td>
										{/if}
										<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
											{formatPct(cat.pctOfTradingIn)}
										</td>
										<td class="px-3 py-2.5 text-right">
											<button
												type="button"
												onclick={() => openCategoryDrilldown(cat)}
												class="rounded-lg border border-border-sage bg-surface-subtle px-2 py-1 text-[11px] font-semibold text-pine-dark hover:border-sage-accent hover:bg-surface-tint"
											>
												View txns
											</button>
										</td>
									</tr>

									<!-- Level 2: Subcategory Rows -->
									{#if catExpanded}
										{#each cat.subcats as sub (`${cat.key}|${sub.subcat}`)}
											{@const subKey = `${cat.key}|${sub.subcat}`}
											{@const subExpanded = expandedSubs.has(subKey)}
											{@const subDelta = formatDeltaBadge(sub.delta, isExpenseSection)}
											<tr class="bg-surface-subtle/60 hover:bg-surface-tint/60">
												<td class="py-2 pr-4 pl-9 font-medium text-ink-primary">
													<button
														type="button"
														onclick={() => toggleSub(subKey)}
														class="inline-flex items-center gap-1.5 text-left hover:text-pine-dark"
													>
														{#if subExpanded}
															<ChevronDown class="size-3.5 shrink-0 text-sage-accent" />
														{:else}
															<ChevronRight class="size-3.5 shrink-0 text-ink-muted" />
														{/if}
														<span>{sub.subcat}</span>
														<span class="text-[11px] font-normal text-ink-muted">
															({sub.suppliers.length} {sub.suppliers.length === 1 ? 'supplier' : 'suppliers'})
														</span>
													</button>
												</td>
												<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
													{formatNumber(sub.txnCount)}
												</td>
												<td class="px-4 py-2 text-right font-semibold text-ink-primary tabular-nums">
													{formatGBP(sub.total)}
												</td>
												{#if compTotals && resolved.comparisonMonth}
													<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
														{sub.comparisonTotal !== null ? formatGBP(sub.comparisonTotal) : '—'}
													</td>
													<td class="px-3 py-2 text-right tabular-nums">
														{#if subDelta}
															<span class={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${subDelta.cls}`}>
																{subDelta.text}
															</span>
														{:else}
															<span class="text-ink-muted">—</span>
														{/if}
													</td>
												{:else if resolved.months.length > 1}
													<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
														{formatGBP(sub.total / Math.max(resolved.months.length, 1))}
													</td>
												{/if}
												<td class="px-4 py-2 text-right text-ink-muted tabular-nums">
													{formatPct(totals.operatingIn > 0 ? (sub.total / totals.operatingIn) * 100 : 0)}
												</td>
												<td class="px-3 py-2 text-right">
													<button
														type="button"
														onclick={() => openSubcatDrilldown(cat, sub.subcat)}
														class="text-[11px] font-semibold text-pine-dark hover:underline"
													>
														Txns ({sub.txnCount})
													</button>
												</td>
											</tr>

											<!-- Level 3: Supplier Rows -->
											{#if subExpanded}
												{#each sub.suppliers as sup (`${subKey}|${sup.supplier}`)}
													{@const supDelta = formatDeltaBadge(sup.delta, isExpenseSection)}
													<tr class="bg-surface-tint/35 hover:bg-surface-tint">
														<td class="py-1.5 pr-4 pl-16 text-ink-muted">
															<button
																type="button"
																onclick={() =>
																	openSupplierDrilldown(cat, sub.subcat, sup.supplier, sup.transactions)}
																class="inline-flex items-center gap-1.5 text-left font-medium text-pine-dark hover:underline"
															>
																<span>{sup.supplier}</span>
															</button>
														</td>
														<td class="px-3 py-1.5 text-right text-ink-muted tabular-nums">
															{formatNumber(sup.txnCount)}
														</td>
														<td class="px-4 py-1.5 text-right font-medium text-ink-primary tabular-nums">
															{formatGBP(sup.total)}
														</td>
														{#if compTotals && resolved.comparisonMonth}
															<td class="px-3 py-1.5 text-right text-ink-muted tabular-nums">
																{sup.comparisonTotal !== null ? formatGBP(sup.comparisonTotal) : '—'}
															</td>
															<td class="px-3 py-1.5 text-right tabular-nums">
																{#if supDelta}
																	<span class={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${supDelta.cls}`}>
																		{supDelta.text}
																	</span>
																{:else}
																	<span class="text-ink-muted">—</span>
																{/if}
															</td>
														{:else if resolved.months.length > 1}
															<td class="px-3 py-1.5 text-right text-ink-muted tabular-nums">
																{formatGBP(sup.total / Math.max(resolved.months.length, 1))}
															</td>
														{/if}
														<td class="px-4 py-1.5 text-right text-ink-muted tabular-nums">
															{formatPct(totals.operatingIn > 0 ? (sup.total / totals.operatingIn) * 100 : 0)}
														</td>
														<td class="px-3 py-1.5 text-right">
															<button
																type="button"
																onclick={() =>
																	openSupplierDrilldown(cat, sub.subcat, sup.supplier, sup.transactions)}
																class="text-[11px] font-semibold text-pine-dark hover:underline"
															>
																Inspect
															</button>
														</td>
													</tr>
												{/each}
											{/if}
										{/each}
									{/if}
								{/each}
							{/if}
						{/each}
					</tbody>
					<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold text-ink-primary">
						<tr>
							<td class="px-4 py-3">Operating Cash Profit (Trading In − Operating Out)</td>
							<td class="px-3 py-3 text-right text-ink-muted tabular-nums">
								{formatNumber(totals.txnCount)}
							</td>
							<td class="px-4 py-3 text-right text-pine-dark tabular-nums">
								{formatGBP(totals.operatingProfit, { signed: true })}
							</td>
							{#if compTotals && resolved.comparisonMonth}
								{@const profDelta = formatDeltaBadge(
									totals.operatingProfit - compTotals.operatingProfit,
									false
								)}
								<td class="px-3 py-3 text-right text-ink-muted tabular-nums">
									{formatGBP(compTotals.operatingProfit, { signed: true })}
								</td>
								<td class="px-3 py-3 text-right tabular-nums">
									{#if profDelta}
										<span class={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${profDelta.cls}`}>
											{profDelta.text}
										</span>
									{:else}
										—
									{/if}
								</td>
							{:else if resolved.months.length > 1}
								<td class="px-3 py-3 text-right text-ink-muted tabular-nums">
									{formatGBP(totals.operatingProfit / Math.max(resolved.months.length, 1), {
										signed: true
									})}
								</td>
							{/if}
							<td class="px-4 py-3 text-right tabular-nums">
								{formatPct(totals.operatingMargin)}
							</td>
							<td class="px-3 py-3 text-right"></td>
						</tr>
					</tfoot>
				</table>
			</div>

		<!-- VIEW 2: Month × Category Pivot Matrix -->
		{:else if activeView === 'matrix'}
			<div class="border-b border-border-sage bg-surface-tint/40 px-5 py-2 text-[11px] text-ink-muted">
				Click any <strong>amount cell</strong> to inspect the exact bank transactions for that category &amp; month, or click a <strong>month header</strong> to open that historic month.
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-table-head text-white">
						<tr>
							<th class="sticky left-0 z-20 min-w-52 bg-table-head px-4 py-3 font-semibold shadow-[2px_0_4px_-2px_rgba(0,0,0,0.25)]">
								Category / Subcategory
							</th>
							{#each resolved.months as m (m)}
								<th class="min-w-24 px-3 py-3 text-right font-semibold whitespace-nowrap">
									<button
										type="button"
										onclick={() => jumpToMonth(m)}
										title={`Inspect ${formatMonthLong(m)}`}
										class="underline-offset-2 hover:text-mint-light hover:underline"
									>
										{formatMonthShort(m)}
									</button>
								</th>
							{/each}
							<th class="sticky right-0 z-20 min-w-28 bg-pine-mid px-4 py-3 text-right font-semibold shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.25)]">
								Total
							</th>
							<th class="min-w-24 bg-pine-mid px-3 py-3 text-right font-semibold whitespace-nowrap">
								Avg / Mo
							</th>
							<th class="min-w-20 bg-pine-mid px-3 py-3 text-right font-semibold whitespace-nowrap">
								% Trading
							</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each sectionDefs as sec (sec.key)}
							{@const cats = filterCategories(hierarchy.sections[sec.key])}
							{#if cats.length > 0}
								{@const secTotal = cats.reduce((s, c) => s + c.total, 0)}
								<tr class="bg-surface-banner/70 font-bold text-pine-dark">
									<td class="sticky left-0 z-10 bg-surface-banner px-4 py-2">
										{sec.title}
									</td>
									{#each resolved.months as m (m)}
										{@const colSum = cats.reduce((s, c) => s + (c.byMonth[m] ?? 0), 0)}
										<td class="px-3 py-2 text-right tabular-nums">
											{colSum > 0 ? formatGBP(colSum, { decimals: 0 }) : '—'}
										</td>
									{/each}
									<td class="sticky right-0 z-10 bg-surface-banner px-4 py-2 text-right tabular-nums">
										{formatGBP(secTotal)}
									</td>
									<td class="bg-surface-banner/60 px-3 py-2 text-right text-pine-dark tabular-nums">
										{formatGBP(secTotal / Math.max(resolved.months.length, 1), { decimals: 0 })}
									</td>
									<td class="bg-surface-banner/60 px-3 py-2 text-right text-pine-dark tabular-nums">
										{formatPct(totals.operatingIn > 0 ? (secTotal / totals.operatingIn) * 100 : 0)}
									</td>
								</tr>

								{#each cats as cat (cat.key)}
									{@const isExp = expandedMatrixCats.has(cat.key)}
									<tr class="bg-white hover:bg-surface-subtle">
										<td class="sticky left-0 z-10 bg-white px-4 py-2 font-semibold text-ink-primary shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
											<button
												type="button"
												onclick={() => toggleMatrixCat(cat.key)}
												class="inline-flex items-center gap-1.5 text-left hover:text-sage-accent"
											>
												{#if isExp}
													<ChevronDown class="size-3.5 shrink-0 text-sage-accent" />
												{:else}
													<ChevronRight class="size-3.5 shrink-0 text-ink-muted" />
												{/if}
												<span class="truncate">{cat.category}</span>
											</button>
										</td>
										{#each resolved.months as m (m)}
											{@const val = cat.byMonth[m] ?? 0}
											<td class="px-3 py-2 text-right tabular-nums">
												{#if val > 0}
													<button
														type="button"
														onclick={() => openCategoryDrilldown(cat, m)}
														class="rounded px-1.5 py-0.5 font-medium text-ink-primary transition-colors hover:bg-surface-tint hover:text-pine-dark"
														title={`Inspect ${cat.category} in ${formatMonthLong(m)}`}
													>
														{formatGBP(val, { decimals: 0 })}
													</button>
												{:else}
													<span class="text-ink-muted">—</span>
												{/if}
											</td>
										{/each}
										<td class="sticky right-0 z-10 bg-surface-subtle px-4 py-2 text-right font-bold text-pine-dark tabular-nums shadow-[-2px_0_4px_-2px_rgba(0,0,0,0.08)]">
											<button
												type="button"
												onclick={() => openCategoryDrilldown(cat)}
												class="hover:underline"
											>
												{formatGBP(cat.total)}
											</button>
										</td>
										<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
											{formatGBP(cat.avgPerMonth, { decimals: 0 })}
										</td>
										<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
											{formatPct(cat.pctOfTradingIn)}
										</td>
									</tr>

									{#if isExp}
										{#each cat.subcats as sub (`${cat.key}|${sub.subcat}`)}
											<tr class="bg-surface-subtle/60 hover:bg-surface-tint/60">
												<td class="sticky left-0 z-10 bg-surface-subtle py-1.5 pr-4 pl-9 text-ink-muted shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
													{sub.subcat}
												</td>
												{#each resolved.months as m (m)}
													{@const sval = sub.byMonth[m] ?? 0}
													<td class="px-3 py-1.5 text-right tabular-nums">
														{#if sval > 0}
															<button
																type="button"
																onclick={() => openSubcatDrilldown(cat, sub.subcat, m)}
																class="rounded px-1.5 py-0.5 text-ink-muted hover:bg-white hover:text-pine-dark"
															>
																{formatGBP(sval, { decimals: 0 })}
															</button>
														{:else}
															<span class="text-ink-muted">—</span>
														{/if}
													</td>
												{/each}
												<td class="sticky right-0 z-10 bg-surface-subtle px-4 py-1.5 text-right font-semibold text-ink-primary tabular-nums">
													<button
														type="button"
														onclick={() => openSubcatDrilldown(cat, sub.subcat)}
														class="hover:underline"
													>
														{formatGBP(sub.total)}
													</button>
												</td>
												<td class="px-3 py-1.5 text-right text-ink-muted tabular-nums">
													{formatGBP(sub.total / Math.max(resolved.months.length, 1), {
														decimals: 0
													})}
												</td>
												<td class="px-3 py-1.5 text-right text-ink-muted tabular-nums">
													{formatPct(
														totals.operatingIn > 0 ? (sub.total / totals.operatingIn) * 100 : 0
													)}
												</td>
											</tr>
										{/each}
									{/if}
								{/each}
							{/if}
						{/each}
					</tbody>
					<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold text-ink-primary">
						<tr>
							<td class="sticky left-0 z-10 bg-surface-subtle px-4 py-3">
								Operating Cash Profit
							</td>
							{#each visibleMonths as m (m.month)}
								<td class="px-3 py-3 text-right text-pine-dark tabular-nums">
									{formatGBP(m.operatingProfit, { decimals: 0, signed: true })}
								</td>
							{/each}
							<td class="sticky right-0 z-10 bg-surface-subtle px-4 py-3 text-right text-pine-dark tabular-nums">
								{formatGBP(totals.operatingProfit, { signed: true })}
							</td>
							<td class="px-3 py-3 text-right text-ink-muted tabular-nums">
								{formatGBP(totals.operatingProfit / Math.max(resolved.months.length, 1), {
									decimals: 0,
									signed: true
								})}
							</td>
							<td class="px-3 py-3 text-right tabular-nums">
								{formatPct(totals.operatingMargin)}
							</td>
						</tr>
					</tfoot>
				</table>
			</div>

		<!-- VIEW 3: Monthly Summary Table -->
		{:else}
			<div class="border-b border-border-sage bg-surface-tint/40 px-5 py-2 text-[11px] text-ink-muted">
				Click any <strong>month</strong> to drill into its full category &amp; operational breakdown, or use the ledger icon to jump straight to Bank Transactions.
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-table-head text-white">
						<tr>
							<th class="px-4 py-3 font-semibold">Month</th>
							<th class="px-4 py-3 text-right font-semibold">Trading In</th>
							<th class="px-4 py-3 text-right font-semibold">Non-Op In</th>
							<th class="px-4 py-3 text-right font-semibold">Operating Out</th>
							<th class="px-4 py-3 text-right font-semibold">Non-Op Out</th>
							<th class="px-4 py-3 text-right font-semibold">Op Profit</th>
							<th class="px-4 py-3 text-right font-semibold">Net Cash</th>
							<th class="px-4 py-3 text-right font-semibold">Closing Balance</th>
							<th class="px-3 py-3 text-right font-semibold">Ledger</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each visibleMonths as m (m.month)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2.5 font-semibold text-ink-primary">
									<button
										type="button"
										onclick={() => {
											handlePeriodChange({ mode: 'month', month: m.month });
											handleViewChange('tree');
										}}
										class="inline-flex items-center gap-1.5 text-sage-accent hover:underline"
									>
										<span>{formatMonthLong(m.month)}</span>
										<span class="font-mono text-[10px] text-ink-muted">({m.month})</span>
										{#if m.isPartial}
											<StatusPill tone="caution" label="Partial" />
										{/if}
									</button>
								</td>
								<td class="px-4 py-2.5 text-right font-medium text-status-pass tabular-nums">
									{formatGBP(m.operatingIn)}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatGBP(m.nonOperatingIn)}
								</td>
								<td class="px-4 py-2.5 text-right font-medium text-status-danger tabular-nums">
									{formatGBP(m.operatingOut)}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatGBP(m.nonOperatingOut)}
								</td>
								<td
									class={`px-4 py-2.5 text-right font-bold tabular-nums ${
										m.operatingProfit >= 0 ? 'text-status-pass' : 'text-status-danger'
									}`}
								>
									{formatGBP(m.operatingProfit, { signed: true })}
								</td>
								<td
									class={`px-4 py-2.5 text-right font-semibold tabular-nums ${
										m.netCashFlow >= 0 ? 'text-status-pass' : 'text-status-danger'
									}`}
								>
									{formatGBP(m.netCashFlow, { signed: true })}
								</td>
								<td class="px-4 py-2.5 text-right font-bold text-pine-dark tabular-nums">
									{formatGBP(m.closingBalance)}
								</td>
								<td class="px-3 py-2.5 text-right">
									<a
										href={`/finance/ledger?month=${encodeURIComponent(m.month)}`}
										title={`View bank transactions for ${m.month}`}
										class="inline-flex items-center gap-1 rounded-lg border border-border-sage bg-surface-subtle px-2 py-1 text-[11px] font-semibold text-pine-dark hover:border-sage-accent hover:bg-surface-tint"
									>
										<span>{m.txnCount}</span>
										<ExternalLink class="size-3" />
									</a>
								</td>
							</tr>
						{/each}
					</tbody>
					<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold text-ink-primary">
						<tr>
							<td class="px-4 py-3">Total ({visibleMonths.length} months)</td>
							<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.operatingIn)}</td>
							<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.nonOperatingIn)}</td>
							<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.operatingOut)}</td>
							<td class="px-4 py-3 text-right tabular-nums">{formatGBP(totals.nonOperatingOut)}</td>
							<td class="px-4 py-3 text-right tabular-nums">
								{formatGBP(totals.operatingProfit, { signed: true })}
							</td>
							<td class="px-4 py-3 text-right tabular-nums">
								{formatGBP(totals.netCashFlow, { signed: true })}
							</td>
							<td class="px-4 py-3 text-right text-pine-dark tabular-nums">
								{formatGBP(
									visibleMonths.length > 0
										? visibleMonths[visibleMonths.length - 1].closingBalance
										: data.closingBalance
								)}
							</td>
							<td class="px-3 py-3 text-right"></td>
						</tr>
					</tfoot>
				</table>
			</div>
		{/if}
	</section>

	<!-- Historic Operational Context (WDB Trading Weeks & Payroll Runs for Selected Period) -->
	{#if resolved.months.length <= 3 && (periodWdbWeeks.length > 0 || periodPayrollRuns.length > 0)}
		<div class="grid gap-5 lg:grid-cols-2">
			<!-- Weekly Trading (WDB) in Selected Period -->
			{#if periodWdbWeeks.length > 0}
				<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
					<div
						class="flex items-center justify-between border-b border-border-sage bg-surface-tint/60 px-5 py-3.5"
					>
						<div class="flex items-center gap-2">
							<UtensilsCrossed class="size-4 text-sage-accent" />
							<div>
								<h3 class="text-sm font-bold text-pine-dark">
									Weekly Trading (WDB) — {resolved.shortLabel}
								</h3>
								<p class="text-[11px] text-ink-muted">
									{periodWdbWeeks.length} trading {periodWdbWeeks.length === 1 ? 'week' : 'weeks'} recorded in this period
								</p>
							</div>
						</div>
						<a
							href="/finance/wdb"
							class="inline-flex items-center gap-1 text-xs font-semibold text-pine-dark hover:underline"
						>
							Full Trading <ExternalLink class="size-3" />
						</a>
					</div>
					<div class="overflow-x-auto">
						<table class="w-full border-collapse text-left text-xs">
							<thead class="bg-surface-subtle text-ink-muted">
								<tr>
									<th class="px-4 py-2.5 font-semibold">Week Ending</th>
									<th class="px-3 py-2.5 font-semibold">Branch</th>
									<th class="px-3 py-2.5 text-right font-semibold">Gross Sales</th>
									<th class="px-3 py-2.5 text-right font-semibold">Food GP</th>
									<th class="px-3 py-2.5 text-right font-semibold">Rota Hrs</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage/70">
								{#each periodWdbWeeks as w (w.id)}
									<tr class="hover:bg-surface-subtle">
										<td class="px-4 py-2 font-semibold whitespace-nowrap text-ink-primary">
											{formatUKDate(w.weekEnding)}
										</td>
										<td class="px-3 py-2 text-ink-muted capitalize">{w.branchId}</td>
										<td class="px-3 py-2 text-right font-bold text-status-pass tabular-nums">
											{formatGBP(w.grossSales)}
										</td>
										<td class="px-3 py-2 text-right font-semibold text-pine-dark tabular-nums">
											{w.foodGpPct > 0 ? formatPct(w.foodGpPct) : '—'}
										</td>
										<td class="px-3 py-2 text-right text-ink-muted tabular-nums">
											{w.rotaActualHrs > 0 ? `${w.rotaActualHrs.toFixed(1)}h` : '—'}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}

			<!-- Payroll Runs in Selected Period -->
			{#if periodPayrollRuns.length > 0}
				<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
					<div
						class="flex items-center justify-between border-b border-border-sage bg-surface-tint/60 px-5 py-3.5"
					>
						<div class="flex items-center gap-2">
							<Users class="size-4 text-sage-accent" />
							<div>
								<h3 class="text-sm font-bold text-pine-dark">
									Payroll Runs — {resolved.shortLabel}
								</h3>
								<p class="text-[11px] text-ink-muted">
									{periodPayrollRuns.length} verified {periodPayrollRuns.length === 1 ? 'run' : 'runs'} paid in this period
								</p>
							</div>
						</div>
						<a
							href="/finance/payroll"
							class="inline-flex items-center gap-1 text-xs font-semibold text-pine-dark hover:underline"
						>
							Full Payroll <ExternalLink class="size-3" />
						</a>
					</div>
					<div class="overflow-x-auto">
						<table class="w-full border-collapse text-left text-xs">
							<thead class="bg-surface-subtle text-ink-muted">
								<tr>
									<th class="px-4 py-2.5 font-semibold">Pay Date</th>
									<th class="px-3 py-2.5 font-semibold">Period</th>
									<th class="px-3 py-2.5 text-right font-semibold">Staff</th>
									<th class="px-3 py-2.5 text-right font-semibold">Gross Pay</th>
									<th class="px-3 py-2.5 text-right font-semibold">Employer Cost</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage/70">
								{#each periodPayrollRuns as r (r.id)}
									<tr class="hover:bg-surface-subtle">
										<td class="px-4 py-2 font-semibold whitespace-nowrap text-ink-primary">
											{formatUKDate(r.payDate)}
										</td>
										<td class="px-3 py-2 text-ink-muted">{r.period}</td>
										<td class="px-3 py-2 text-right text-ink-muted tabular-nums">{r.staffCount}</td>
										<td class="px-3 py-2 text-right font-medium text-ink-primary tabular-nums">
											{formatGBP(r.grossPay)}
										</td>
										<td class="px-3 py-2 text-right font-bold text-pine-dark tabular-nums">
											{formatGBP(r.totalEmployerCost)}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</section>
			{/if}
		</div>
	{:else if resolved.months.length === 1}
		<div
			class="flex items-center gap-2 rounded-2xl border border-border-sage bg-surface-subtle px-4 py-3 text-xs text-ink-muted"
		>
			<CalendarDays class="size-4 text-sage-accent" />
			<span>
				No Weekly Trading (WDB) or verified Payroll records fall inside {resolved.label}; bank transactions above reflect the complete reconciled RBS ledger for this month.
			</span>
		</div>
	{/if}
</div>

<!-- Interactive Transaction Drill-Down Drawer -->
<FinanceDrilldownDrawer context={drilldown} onClose={() => (drilldown = null)} />
