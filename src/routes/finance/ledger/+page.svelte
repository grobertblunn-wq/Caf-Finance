<script lang="ts">
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import {
		ArrowDown,
		ArrowUp,
		ArrowUpDown,
		ChevronLeft,
		ChevronRight,
		Download,
		RotateCcw,
		Search
	} from '@lucide/svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { formatMonthLong } from '#lib/domain/finance-periods';
	import { formatGBP, formatNumber, formatUKDate } from '#lib/format';
	import type { LedgerSortField } from '#lib/server/stores/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const netSlice = $derived(data.totalPaidIn - data.totalWithdrawn);

	function buildQuery(overrides: Record<string, string | number>): string {
		const params = new SvelteURLSearchParams();
		const merged: Record<string, string> = {
			q: data.filters.q,
			month: data.filters.month,
			monthFrom: data.filters.monthFrom,
			monthTo: data.filters.monthTo,
			category: data.filters.category,
			subcat: data.filters.subcat,
			flowType: data.filters.flowType,
			supplier: data.filters.supplier,
			sortBy: data.filters.sortBy,
			sortDir: data.filters.sortDir,
			page: String(data.page),
			pageSize: String(data.pageSize)
		};
		for (const [k, v] of Object.entries(overrides)) {
			merged[k] = String(v);
		}
		for (const [k, v] of Object.entries(merged)) {
			if (v) params.set(k, v);
		}
		return params.toString();
	}

	function sortHref(field: LedgerSortField): string {
		const nextDir =
			data.filters.sortBy === field && data.filters.sortDir === 'desc' ? 'asc' : 'desc';
		return `/finance/ledger?${buildQuery({ sortBy: field, sortDir: nextDir, page: 1 })}`;
	}

	const exportHref = $derived.by(() => {
		const params = new SvelteURLSearchParams();
		if (data.filters.q) params.set('q', data.filters.q);
		if (data.filters.month) params.set('month', data.filters.month);
		if (data.filters.monthFrom) params.set('monthFrom', data.filters.monthFrom);
		if (data.filters.monthTo) params.set('monthTo', data.filters.monthTo);
		if (data.filters.category) params.set('category', data.filters.category);
		if (data.filters.subcat) params.set('subcat', data.filters.subcat);
		if (data.filters.flowType) params.set('flowType', data.filters.flowType);
		if (data.filters.supplier) params.set('supplier', data.filters.supplier);
		const qs = params.toString();
		return qs ? `/api/export/ledger?${qs}` : '/api/export/ledger';
	});

	const hasActiveFilters = $derived(
		Boolean(
			data.filters.q ||
			data.filters.month ||
			data.filters.monthFrom ||
			data.filters.monthTo ||
			data.filters.category ||
			data.filters.subcat ||
			data.filters.flowType ||
			data.filters.supplier
		)
	);
</script>


<div class="space-y-5">
	<!-- Quiet Filtered Slice Context -->
	<ContextStatBar
		items={[
			{
				label: 'Matching Transactions',
				value: formatNumber(data.totalCount),
				subtext: `Page ${data.page} of ${data.totalPages} (${data.pageSize}/page)`
			},
			{
				label: 'Filtered Paid In',
				value: formatGBP(data.totalPaidIn),
				subtext: 'Total paid in for current filter'
			},
			{
				label: 'Filtered Withdrawn',
				value: formatGBP(data.totalWithdrawn),
				subtext: 'Total withdrawn for current filter'
			},
			{
				label: 'Net Change',
				value: formatGBP(netSlice, { signed: true }),
				subtext: 'Paid In minus Withdrawn for filtered view'
			}
		]}
	/>

	<!-- Server-Side Filter Form -->
	<section class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
		<form method="GET" action="/finance/ledger" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
			<div class="relative lg:col-span-2">
				<Search
					class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
				/>
				<input
					type="search"
					name="q"
					value={data.filters.q}
					placeholder="Search description, supplier, category..."
					class="w-full rounded-xl border border-border-mid bg-white py-2 pr-3 pl-8 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
				/>
			</div>

			<select
				name="month"
				value={data.filters.month}
				class="rounded-xl border border-border-mid bg-white px-3 py-2 text-xs font-medium text-ink-primary"
			>
				<option value="">All Months ({data.facets.months.length})</option>
				{#each data.facets.months as m (m)}
					<option value={m}>{formatMonthLong(m)} ({m})</option>
				{/each}
			</select>

			<select
				name="category"
				value={data.filters.category}
				class="rounded-xl border border-border-mid bg-white px-3 py-2 text-xs font-medium text-ink-primary"
			>
				<option value="">All Categories ({data.facets.categories.length})</option>
				{#each data.facets.categories as c (c)}
					<option value={c}>{c}</option>
				{/each}
			</select>

			<select
				name="flowType"
				value={data.filters.flowType}
				class="rounded-xl border border-border-mid bg-white px-3 py-2 text-xs font-medium text-ink-primary"
			>
				<option value="">All Flow Directions</option>
				{#each data.facets.flowTypes as f (f)}
					<option value={f}>{f}</option>
				{/each}
			</select>

			<div class="flex items-center gap-2">
				<button
					type="submit"
					class="flex-1 rounded-xl bg-sage-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-sage-hover"
				>
					Apply
				</button>
				{#if hasActiveFilters}
					<a
						href="/finance/ledger"
						class="inline-flex items-center justify-center rounded-xl border border-border-sage p-2 text-ink-muted hover:bg-surface-subtle"
						title="Reset filters"
					>
						<RotateCcw class="size-3.5" />
					</a>
				{/if}
			</div>

			<div class="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-6">
				<div class="flex flex-wrap items-center gap-2">
					<select
						name="subcat"
						value={data.filters.subcat}
						class="max-w-xs rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-medium text-ink-primary"
					>
						<option value="">All Subcategories ({data.facets.subcats.length})</option>
						{#each data.facets.subcats as sc (sc)}
							<option value={sc}>{sc}</option>
						{/each}
					</select>

					<select
						name="supplier"
						value={data.filters.supplier}
						class="max-w-xs rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-medium text-ink-primary"
					>
						<option value="">All Suppliers ({data.facets.suppliers.length})</option>
						{#each data.facets.suppliers as s (s)}
							<option value={s}>{s}</option>
						{/each}
					</select>

					{#if !data.filters.month}
						<select
							name="monthFrom"
							aria-label="From month"
							value={data.filters.monthFrom}
							class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-medium text-ink-primary"
						>
							<option value="">From Month…</option>
							{#each [...data.facets.months].reverse() as m (m)}
								<option value={m}>{m}</option>
							{/each}
						</select>
						<select
							name="monthTo"
							aria-label="To month"
							value={data.filters.monthTo}
							class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-medium text-ink-primary"
						>
							<option value="">To Month…</option>
							{#each data.facets.months as m (m)}
								<option value={m}>{m}</option>
							{/each}
						</select>
					{/if}

					<input type="hidden" name="sortBy" value={data.filters.sortBy} />
					<input type="hidden" name="sortDir" value={data.filters.sortDir} />

					<select
						name="pageSize"
						value={String(data.pageSize)}
						class="rounded-xl border border-border-mid bg-white px-2.5 py-1.5 text-xs font-medium text-ink-primary"
					>
						<option value="25">25 / page</option>
						<option value="50">50 / page</option>
						<option value="100">100 / page</option>
						<option value="200">200 / page</option>
					</select>
				</div>

				<a
					href={exportHref}
					class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-1.5 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
				>
					<Download class="size-3.5" />
					Export Filtered Ledger CSV
				</a>
			</div>
		</form>
	</section>

	<!-- Reconciled Transactions Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-3.5 py-3 font-semibold">#ID</th>
						<th class="px-3.5 py-3 font-semibold">
							<a href={sortHref('date')} class="inline-flex items-center gap-1 hover:text-mint-light">
								Date
								{#if data.filters.sortBy === 'date'}
									{#if data.filters.sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
								{:else}
									<ArrowUpDown class="size-3 opacity-50" />
								{/if}
							</a>
						</th>
						<th class="px-3.5 py-3 font-semibold">
							<a href={sortHref('supplier')} class="inline-flex items-center gap-1 hover:text-mint-light">
								Supplier &amp; Description
								{#if data.filters.sortBy === 'supplier'}
									{#if data.filters.sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
								{:else}
									<ArrowUpDown class="size-3 opacity-50" />
								{/if}
							</a>
						</th>
						<th class="px-3.5 py-3 font-semibold">
							<a href={sortHref('category')} class="inline-flex items-center gap-1 hover:text-mint-light">
								Category
								{#if data.filters.sortBy === 'category'}
									{#if data.filters.sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
								{:else}
									<ArrowUpDown class="size-3 opacity-50" />
								{/if}
							</a>
						</th>
						<th class="px-3.5 py-3 font-semibold">Flow</th>
						<th class="px-3.5 py-3 text-right font-semibold">
							<a href={sortHref('paidIn')} class="inline-flex items-center justify-end gap-1 hover:text-mint-light">
								Paid In
								{#if data.filters.sortBy === 'paidIn'}
									{#if data.filters.sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
								{:else}
									<ArrowUpDown class="size-3 opacity-50" />
								{/if}
							</a>
						</th>
						<th class="px-3.5 py-3 text-right font-semibold">
							<a href={sortHref('withdrawn')} class="inline-flex items-center justify-end gap-1 hover:text-mint-light">
								Withdrawn
								{#if data.filters.sortBy === 'withdrawn'}
									{#if data.filters.sortDir === 'asc'}<ArrowUp class="size-3" />{:else}<ArrowDown class="size-3" />{/if}
								{:else}
									<ArrowUpDown class="size-3 opacity-50" />
								{/if}
							</a>
						</th>
						<th class="px-3.5 py-3 text-right font-semibold">Balance</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#if data.items.length === 0}
						<tr>
							<td colspan="8" class="px-4 py-10 text-center text-ink-muted">
								No bank transactions match the current filter criteria.
							</td>
						</tr>
					{:else}
						{#each data.items as tx (tx.id)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-3.5 py-2.5 font-mono text-[11px] text-ink-muted">
									{tx.externalTxnId}
								</td>
								<td class="px-3.5 py-2.5 font-semibold whitespace-nowrap text-ink-primary">
									{formatUKDate(tx.txnDate)}
								</td>
								<td class="max-w-md px-3.5 py-2.5">
									<div class="font-semibold text-ink-primary">{tx.supplier}</div>
									<div class="truncate text-[11px] text-ink-muted" title={tx.description}>
										{tx.description}
									</div>
								</td>
								<td class="px-3.5 py-2.5">
									<div class="font-medium text-ink-primary">{tx.category}</div>
									<div class="text-[11px] text-ink-muted">{tx.subcat}</div>
								</td>
								<td class="px-3.5 py-2.5">
									<StatusPill
										tone={tx.paidIn > 0
											? tx.flowType === 'Operating Income'
												? 'pass'
												: 'info'
											: tx.flowType === 'Operating Expense'
												? 'critical'
												: 'caution'}
										label={tx.flowType}
									/>
								</td>
								<td class="px-3.5 py-2.5 text-right font-bold text-status-pass tabular-nums">
									{tx.paidIn > 0 ? formatGBP(tx.paidIn) : '—'}
								</td>
								<td class="px-3.5 py-2.5 text-right font-bold text-status-danger tabular-nums">
									{tx.withdrawn > 0 ? formatGBP(tx.withdrawn) : '—'}
								</td>
								<td class="px-3.5 py-2.5 text-right font-semibold text-pine-dark tabular-nums">
									{formatGBP(tx.balance)}
								</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>

		<!-- Server Pagination Controls -->
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-t border-border-sage bg-surface-subtle px-4 py-3 text-xs"
		>
			<span class="text-ink-muted">
				Showing {(data.page - 1) * data.pageSize + (data.items.length > 0 ? 1 : 0)}–{Math.min(
					data.page * data.pageSize,
					data.totalCount
				)} of <strong>{formatNumber(data.totalCount)}</strong> reconciled transactions
			</span>
			<div class="flex items-center gap-1.5">
				{#if data.page > 1}
					<a
						href={`/finance/ledger?${buildQuery({ page: data.page - 1 })}`}
						class="inline-flex items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1.5 font-semibold text-ink-primary hover:bg-surface-tint"
					>
						<ChevronLeft class="size-3.5" />
						Prev
					</a>
				{/if}
				<span class="px-2 font-semibold text-pine-dark">
					Page {data.page} / {data.totalPages}
				</span>
				{#if data.page < data.totalPages}
					<a
						href={`/finance/ledger?${buildQuery({ page: data.page + 1 })}`}
						class="inline-flex items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1.5 font-semibold text-ink-primary hover:bg-surface-tint"
					>
						Next
						<ChevronRight class="size-3.5" />
					</a>
				{/if}
			</div>
		</div>
	</section>
</div>
