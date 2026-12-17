<script lang="ts">
	import { Download, ExternalLink, Search, X } from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import type { FinanceTxnItem } from '#lib/domain/finance-periods';
	import { downloadFile, formatGBP, formatNumber, formatUKDate, toCsv } from '#lib/format';

	export interface DrilldownContext {
		title: string;
		subtitle: string;
		transactions: FinanceTxnItem[];
		ledgerHref: string;
		exportFilename?: string;
	}

	interface Props {
		context: DrilldownContext | null;
		onClose: () => void;
	}

	let { context, onClose }: Props = $props();

	let search = $state('');

	$effect(() => {
		// Reset search whenever a new slice is opened
		if (context) {
			search = '';
		}
	});

	const filtered = $derived.by(() => {
		if (!context) return [];
		const q = search.trim().toLowerCase();
		const base = [...context.transactions].sort((a, b) => b.txnDate.localeCompare(a.txnDate));
		if (!q) return base;
		return base.filter(
			(t) =>
				t.supplier.toLowerCase().includes(q) ||
				t.description.toLowerCase().includes(q) ||
				t.subcat.toLowerCase().includes(q) ||
				t.category.toLowerCase().includes(q) ||
				t.txnDate.includes(q)
		);
	});

	const summary = $derived.by(() => {
		let paidIn = 0;
		let withdrawn = 0;
		for (const tx of filtered) {
			paidIn += tx.paidIn;
			withdrawn += tx.withdrawn;
		}
		return { paidIn, withdrawn, net: paidIn - withdrawn };
	});

	function exportSliceCsv(): void {
		if (!context) return;
		const rows = filtered.map((t) => ({
			TxnId: t.externalTxnId,
			Date: t.txnDate,
			Month: t.month,
			Supplier: t.supplier,
			Description: t.description,
			FlowType: t.flowType,
			Category: t.category,
			Subcategory: t.subcat,
			PaidIn: t.paidIn.toFixed(2),
			Withdrawn: t.withdrawn.toFixed(2),
			Balance: t.balance.toFixed(2)
		}));
		const safeName = (context.exportFilename || context.title)
			.replace(/[^a-z0-9_-]+/gi, '_')
			.slice(0, 60);
		downloadFile(toCsv(rows), `STB_Drilldown_${safeName}.csv`);
	}

	function handleKeydown(e: KeyboardEvent): void {
		if (e.key === 'Escape' && context) {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if context}
	<div
		class="fixed inset-0 z-50 flex justify-end bg-pine-dark/45 backdrop-blur-[1px]"
		role="dialog"
		aria-modal="true"
		aria-label={context.title}
	>
		<!-- Backdrop click to close -->
		<button
			type="button"
			aria-label="Close drill-down drawer"
			onclick={onClose}
			class="flex-1 cursor-default"
		></button>

		<div
			class="flex h-full w-full max-w-3xl flex-col border-l border-pine-light bg-canvas shadow-2xl"
		>
			<!-- Header -->
			<div
				class="flex items-start justify-between gap-3 border-b border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light px-5 py-4 text-white"
			>
				<div class="min-w-0">
					<span class="text-[11px] font-semibold tracking-wider text-mint-soft uppercase">
						Transaction Drill-Down
					</span>
					<h2 class="mt-0.5 truncate text-lg font-bold text-white">{context.title}</h2>
					<p class="mt-0.5 text-xs text-mint-light/90">{context.subtitle}</p>
				</div>
				<button
					type="button"
					onclick={onClose}
					class="rounded-xl border border-white/15 bg-pine-dark/60 p-2 text-mint-light transition-colors hover:bg-white/10 hover:text-white"
					title="Close (Esc)"
				>
					<X class="size-4" />
				</button>
			</div>

			<!-- Summary & Controls -->
			<div class="space-y-3 border-b border-border-sage bg-white px-5 py-3.5">
				<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
					<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
						<div class="text-[11px] font-medium text-ink-muted">Transactions</div>
						<div class="text-sm font-bold text-ink-primary tabular-nums">
							{formatNumber(filtered.length)}
						</div>
					</div>
					<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
						<div class="text-[11px] font-medium text-ink-muted">Paid In</div>
						<div class="text-sm font-bold text-ink-primary tabular-nums">
							{formatGBP(summary.paidIn)}
						</div>
					</div>
					<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
						<div class="text-[11px] font-medium text-ink-muted">Withdrawn</div>
						<div class="text-sm font-bold text-ink-primary tabular-nums">
							{formatGBP(summary.withdrawn)}
						</div>
					</div>
					<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
						<div class="text-[11px] font-medium text-ink-muted">Net Impact</div>
						<div class="text-sm font-bold text-pine-dark tabular-nums">
							{formatGBP(summary.net, { signed: true })}
						</div>
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-between gap-2">
					<div class="relative min-w-52 flex-1">
						<Search
							class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
						/>
						<input
							type="search"
							bind:value={search}
							placeholder="Filter supplier, description, date..."
							class="w-full rounded-xl border border-border-mid bg-white py-1.5 pr-3 pl-8 text-xs text-ink-primary focus:border-sage-accent focus:outline-none"
						/>
					</div>

					<div class="flex items-center gap-2">
						<button
							type="button"
							onclick={exportSliceCsv}
							class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3 py-1.5 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
						>
							<Download class="size-3.5" />
							Export CSV
						</button>
						<a
							href={context.ledgerHref}
							class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-sage-hover"
						>
							Open in Bank Ledger
							<ExternalLink class="size-3.5" />
						</a>
					</div>
				</div>
			</div>

			<!-- Transactions Table -->
			<div class="flex-1 overflow-auto bg-white">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="sticky top-0 z-10 bg-table-head text-white">
						<tr>
							<th class="px-3.5 py-2.5 font-semibold">Date</th>
							<th class="px-3.5 py-2.5 font-semibold">Supplier &amp; Description</th>
							<th class="px-3.5 py-2.5 font-semibold">Subcategory</th>
							<th class="px-3.5 py-2.5 text-right font-semibold">Paid In</th>
							<th class="px-3.5 py-2.5 text-right font-semibold">Withdrawn</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#if filtered.length === 0}
							<tr>
								<td colspan="5" class="px-4 py-10 text-center text-ink-muted">
									No transactions match this filter.
								</td>
							</tr>
						{:else}
							{#each filtered as tx (tx.id)}
								<tr class="hover:bg-surface-subtle">
									<td class="px-3.5 py-2.5 font-semibold whitespace-nowrap text-ink-primary">
										{formatUKDate(tx.txnDate)}
									</td>
									<td class="max-w-xs px-3.5 py-2.5">
										<div class="font-semibold text-ink-primary">{tx.supplier || 'Unspecified'}</div>
										<div class="truncate text-[11px] text-ink-muted" title={tx.description}>
											{tx.description}
										</div>
									</td>
									<td class="px-3.5 py-2.5">
										<StatusPill tone="neutral" label={tx.subcat || 'General'} />
									</td>
									<td class="px-3.5 py-2.5 text-right font-bold text-status-pass tabular-nums">
										{tx.paidIn > 0 ? formatGBP(tx.paidIn) : '—'}
									</td>
									<td class="px-3.5 py-2.5 text-right font-bold text-status-danger tabular-nums">
										{tx.withdrawn > 0 ? formatGBP(tx.withdrawn) : '—'}
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>
		</div>
	</div>
{/if}
