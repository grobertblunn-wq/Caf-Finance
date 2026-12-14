<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		BookOpenCheck,
		CheckCircle2,
		ChevronLeft,
		ChevronRight,
		Download,
		FileSpreadsheet,
		Lock,
		Plus,
		Scale,
		Search,
		ShieldCheck,
		Trash2
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { fromPence, toPence } from '$lib/domain/calculations';
	import { formatGBP, formatNumber, formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type SubTabId = 'verification' | 'tb' | 'statements' | 'journal' | 'manual';

	let activeSubTab = $state<SubTabId>('verification');

	$effect(() => {
		const tab = data.subTab;
		if (
			tab === 'verification' ||
			tab === 'tb' ||
			tab === 'statements' ||
			tab === 'journal' ||
			tab === 'manual'
		) {
			activeSubTab = tab;
		}
	});

	let journalSearch = $state('');
	let coaSearch = $state('');

	// Manual Adjusting Journal Builder (exact integer pence enforcement!)
	interface DraftLine {
		id: number;
		accountCode: string;
		description: string;
		debit: string;
		credit: string;
	}

	let nextLineId = $state(3);
	let jeDate = $state(new Date().toISOString().slice(0, 10));
	let jeBook = $state<'accrual' | 'cash' | 'both'>('accrual');
	let jeRef = $state('');
	let jeMemo = $state('');
	let draftLines = $state<DraftLine[]>([
		{ id: 1, accountCode: '6100', description: '', debit: '0.00', credit: '0.00' },
		{ id: 2, accountCode: '2100', description: '', debit: '0.00', credit: '0.00' }
	]);

	function addDraftLine(): void {
		draftLines = [
			...draftLines,
			{ id: nextLineId, accountCode: '1000', description: '', debit: '0.00', credit: '0.00' }
		];
		nextLineId += 1;
	}

	function removeDraftLine(id: number): void {
		if (draftLines.length <= 2) return;
		draftLines = draftLines.filter((l) => l.id !== id);
	}

	const manualTotals = $derived.by(() => {
		let totalDrPence = 0;
		let totalCrPence = 0;
		for (const l of draftLines) {
			totalDrPence += Math.max(0, toPence(Number(l.debit) || 0));
			totalCrPence += Math.max(0, toPence(Number(l.credit) || 0));
		}
		const balanced = totalDrPence > 0 && totalDrPence === totalCrPence;
		return {
			totalDrPence,
			totalCrPence,
			diffPence: totalDrPence - totalCrPence,
			balanced
		};
	});

	const serializedLines = $derived(
		JSON.stringify(
			draftLines.map((l) => ({
				accountCode: l.accountCode,
				description: l.description,
				debit: Number(l.debit) || 0,
				credit: Number(l.credit) || 0
			}))
		)
	);

	// Verification summary
	const passCount = $derived(data.checks.filter((c) => c.status === 'PASS').length);
	const warnCount = $derived(data.checks.filter((c) => c.status === 'WARN').length);
	const failCount = $derived(
		data.checks.filter((c) => c.status !== 'PASS' && c.status !== 'WARN').length
	);

	const tbBalanced = $derived(Math.abs(data.totalDebitPounds - data.totalCreditPounds) < 0.005);

	// Financial Statements derived live from Trial Balance
	const statements = $derived.by(() => {
		const signedAmount = (row: (typeof data.trialBalance)[number]): number => {
			const netDrPence = row.closingDebitPence - row.closingCreditPence;
			return row.normalBalance === 'CR' ? fromPence(-netDrPence) : fromPence(netDrPence);
		};

		const assets = data.trialBalance
			.filter((r) => r.type === 'Asset')
			.map((r) => ({ ...r, amount: signedAmount(r) }));
		const liabilities = data.trialBalance
			.filter((r) => r.type === 'Liability')
			.map((r) => ({ ...r, amount: signedAmount(r) }));
		const equity = data.trialBalance
			.filter((r) => r.type === 'Equity')
			.map((r) => ({ ...r, amount: signedAmount(r) }));
		const revenues = data.trialBalance
			.filter((r) => r.type === 'Revenue')
			.map((r) => ({ ...r, amount: signedAmount(r) }));
		const expenses = data.trialBalance
			.filter((r) => r.type === 'Expense')
			.map((r) => ({ ...r, amount: signedAmount(r) }));

		const cogs = expenses.filter((e) => e.accountGroup.toLowerCase().includes('cost of goods'));
		const opEx = expenses.filter((e) => !e.accountGroup.toLowerCase().includes('cost of goods'));

		const totalAssets = assets.reduce((s, r) => s + r.amount, 0);
		const totalLiabilities = liabilities.reduce((s, r) => s + r.amount, 0);
		const totalEquity = equity.reduce((s, r) => s + r.amount, 0);
		const totalRevenue = revenues.reduce((s, r) => s + r.amount, 0);
		const totalCogs = cogs.reduce((s, r) => s + r.amount, 0);
		const totalOpEx = opEx.reduce((s, r) => s + r.amount, 0);
		const grossProfit = totalRevenue - totalCogs;
		const netProfit = grossProfit - totalOpEx;

		return {
			assets,
			liabilities,
			equity,
			revenues,
			cogs,
			opEx,
			totalAssets,
			totalLiabilities,
			totalEquity,
			totalRevenue,
			totalCogs,
			totalOpEx,
			grossProfit,
			netProfit,
			totalLiabEqProfit: totalLiabilities + totalEquity + netProfit
		};
	});

	const filteredJournals = $derived(
		data.journalEntries.filter((je) => {
			if (!journalSearch.trim()) return true;
			const q = journalSearch.trim().toLowerCase();
			return (
				je.journalCode.toLowerCase().includes(q) ||
				je.reference.toLowerCase().includes(q) ||
				je.memo.toLowerCase().includes(q) ||
				je.source.toLowerCase().includes(q) ||
				je.lines.some((l) => l.accountCode.includes(q) || l.description.toLowerCase().includes(q))
			);
		})
	);

	const filteredAccounts = $derived(
		data.accounts.filter((a) => {
			if (!coaSearch.trim()) return true;
			const q = coaSearch.trim().toLowerCase();
			return (
				a.code.includes(q) ||
				a.accountName.toLowerCase().includes(q) ||
				a.type.toLowerCase().includes(q) ||
				a.accountGroup.toLowerCase().includes(q)
			);
		})
	);

	const SUB_TABS: readonly { id: SubTabId; label: string }[] = [
		{ id: 'verification', label: '1. 12-Point Audit Matrix' },
		{ id: 'tb', label: '2. Trial Balance' },
		{ id: 'statements', label: '3. Balance Sheet & GL P&L' },
		{ id: 'journal', label: '4. Journal & T-Accounts' },
		{ id: 'manual', label: '5. Manual JE & Chart of Accounts' }
	];
</script>

<svelte:head>
	<title>Double-Entry Books (UK FRS 105) — Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	{#if form?.success}
		<div
			class="rounded-xl border border-status-pass/30 bg-status-pass-soft px-4 py-3 text-xs font-semibold text-status-pass"
		>
			{form.success}
		</div>
	{/if}
	{#if form?.error}
		<div
			class="rounded-xl border border-status-danger/30 bg-status-danger-soft px-4 py-3 text-xs font-semibold text-status-danger"
		>
			{form.error}
		</div>
	{/if}

	<!-- Book Basis Switcher + 5 Sub-Tabs -->
	<section class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="flex flex-wrap items-center gap-1.5">
				{#each SUB_TABS as st (st.id)}
					<button
						type="button"
						onclick={() => (activeSubTab = st.id)}
						class={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
							activeSubTab === st.id
								? 'bg-pine-dark text-white shadow-xs'
								: 'bg-surface-subtle text-ink-muted hover:bg-surface-tint hover:text-ink-primary'
						}`}
					>
						{st.label}
					</button>
				{/each}
			</div>

			<!-- Cash-Basis vs Full Accrual Toggle -->
			<div class="flex items-center gap-2">
				<span class="text-xs font-semibold text-ink-muted">Books:</span>
				<div
					class="inline-flex rounded-xl border border-border-sage bg-surface-subtle p-0.5 text-xs"
				>
					<a
						href={`/finance/bookkeeping?book=accrual&tab=${activeSubTab}&account=${encodeURIComponent(data.selectedAccountCode)}`}
						class={`rounded-lg px-2.5 py-1 font-semibold ${
							data.book === 'accrual' ? 'bg-sage-accent text-white' : 'text-ink-muted'
						}`}
					>
						Full Accrual
					</a>
					<a
						href={`/finance/bookkeeping?book=cash&tab=${activeSubTab}&account=${encodeURIComponent(data.selectedAccountCode)}`}
						class={`rounded-lg px-2.5 py-1 font-semibold ${
							data.book === 'cash' ? 'bg-sage-accent text-white' : 'text-ink-muted'
						}`}
					>
						Cash Basis
					</a>
				</div>
			</div>
		</div>
	</section>

	<!-- 4 Executive Bookkeeping KPIs -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="Trial Balance Equilibrium"
			value={tbBalanced ? 'BALANCED' : 'OUT OF BAL'}
			subtext={`DR ${formatGBP(data.totalDebitPounds)} = CR ${formatGBP(data.totalCreditPounds)}`}
			tone={tbBalanced ? 'pass' : 'critical'}
			icon={Scale}
		/>
		<KpiCard
			label="12-Point Audit Checks"
			value={`${passCount} Pass · ${warnCount} Warn`}
			subtext={failCount > 0
				? `${failCount} failures require attention`
				: '0 hard double-entry failures'}
			tone={failCount > 0 ? 'critical' : 'pass'}
			icon={ShieldCheck}
		/>
		<KpiCard
			label={`Journal Entries (${data.book})`}
			value={formatNumber(data.totalJournalCount)}
			subtext={`${data.accounts.length} UK FRS 105 GL accounts active`}
			tone="info"
			icon={BookOpenCheck}
		/>
		<KpiCard
			label={`GL Net Profit (${data.book})`}
			value={formatGBP(statements.netProfit, { signed: true })}
			subtext={`Rev ${formatGBP(statements.totalRevenue)} · Assets ${formatGBP(statements.totalAssets)}`}
			tone={statements.netProfit >= 0 ? 'dark' : 'critical'}
			icon={FileSpreadsheet}
		/>
	</div>

	<!-- SUB-TAB 1: 12-Point Verification Matrix -->
	{#if activeSubTab === 'verification'}
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div
				class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
			>
				<div>
					<h2 class="text-base font-bold text-ink-primary">
						12-Point Automated Double-Entry Verification Matrix (CHK-01 – CHK-12)
					</h2>
					<p class="text-xs text-ink-muted">
						Cross-checks Bank Statements, P&amp;L, Trial Balance, Payroll &amp; WDB internal
						identities
					</p>
				</div>
				<a
					href="/api/export/verification"
					class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
				>
					<Download class="size-3.5" />
					Export Verification CSV
				</a>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-table-head text-white">
						<tr>
							<th class="px-4 py-3 font-semibold">Check ID</th>
							<th class="px-4 py-3 font-semibold">Category</th>
							<th class="px-4 py-3 font-semibold">Verification Check &amp; Detail</th>
							<th class="px-4 py-3 font-semibold">Status</th>
							<th class="px-4 py-3 text-right font-semibold">Expected</th>
							<th class="px-4 py-3 text-right font-semibold">Actual</th>
							<th class="px-4 py-3 text-right font-semibold">Variance</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each data.checks as chk (chk.id)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-3 font-mono font-bold text-pine-dark">{chk.id}</td>
								<td class="px-4 py-3 text-ink-muted">{chk.category}</td>
								<td class="max-w-lg px-4 py-3">
									<div class="font-bold text-ink-primary">{chk.name}</div>
									<div class="mt-0.5 text-[11px] text-ink-muted">{chk.detail}</div>
								</td>
								<td class="px-4 py-3">
									<StatusPill
										tone={chk.status === 'PASS'
											? 'pass'
											: chk.status === 'WARN'
												? 'caution'
												: 'critical'}
										dot
										label={chk.status}
									/>
								</td>
								<td class="px-4 py-3 text-right tabular-nums">{formatNumber(chk.expected, 2)}</td>
								<td class="px-4 py-3 text-right tabular-nums">{formatNumber(chk.actual, 2)}</td>
								<td
									class={`px-4 py-3 text-right font-bold tabular-nums ${
										Math.abs(chk.variance) < 0.005 ? 'text-status-pass' : 'text-status-warn'
									}`}
								>
									{formatNumber(chk.variance, 2)}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}

	<!-- SUB-TAB 2: Trial Balance -->
	{#if activeSubTab === 'tb'}
		<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
			<div
				class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
			>
				<div class="flex flex-wrap items-center gap-2.5">
					<div>
						<h2 class="text-base font-bold text-ink-primary">
							Live Trial Balance ({data.book === 'accrual' ? 'Full Accrual' : 'Cash Basis'})
						</h2>
						<p class="text-xs text-ink-muted">
							Dynamically aggregated in exact integer pence from PostgreSQL `journal_lines`
						</p>
					</div>
					<StatusPill
						tone={tbBalanced ? 'pass' : 'critical'}
						dot
						label={tbBalanced ? 'DR === CR Balanced' : 'Unbalanced'}
					/>
				</div>
				<a
					href={`/api/export/trial-balance?book=${data.book}`}
					class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
				>
					<Download class="size-3.5" />
					Export Trial Balance CSV
				</a>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-table-head text-white">
						<tr>
							<th class="px-4 py-3 font-semibold">Code</th>
							<th class="px-4 py-3 font-semibold">Account Name</th>
							<th class="px-4 py-3 font-semibold">Type / Group</th>
							<th class="px-4 py-3 text-right font-semibold">Total DR</th>
							<th class="px-4 py-3 text-right font-semibold">Total CR</th>
							<th class="px-4 py-3 text-right font-semibold">Closing DR</th>
							<th class="px-4 py-3 text-right font-semibold">Closing CR</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each data.trialBalance as row (row.code)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2.5 font-mono font-bold">
									<a
										href={`/finance/bookkeeping?book=${data.book}&tab=journal&account=${encodeURIComponent(row.code)}`}
										class="text-sage-accent hover:underline"
									>
										{row.code}
									</a>
								</td>
								<td class="px-4 py-2.5 font-semibold text-ink-primary">{row.accountName}</td>
								<td class="px-4 py-2.5 text-ink-muted">
									{row.type} · {row.accountGroup}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatGBP(fromPence(row.totalDebitPence))}
								</td>
								<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">
									{formatGBP(fromPence(row.totalCreditPence))}
								</td>
								<td class="px-4 py-2.5 text-right font-bold text-ink-primary tabular-nums">
									{row.closingDebitPence > 0 ? formatGBP(fromPence(row.closingDebitPence)) : '—'}
								</td>
								<td class="px-4 py-2.5 text-right font-bold text-pine-dark tabular-nums">
									{row.closingCreditPence > 0 ? formatGBP(fromPence(row.closingCreditPence)) : '—'}
								</td>
							</tr>
						{/each}
					</tbody>
					<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold">
						<tr>
							<td colspan="5" class="px-4 py-3 text-pine-dark">Trial Balance Closing Totals</td>
							<td class="px-4 py-3 text-right text-status-pass tabular-nums">
								{formatGBP(data.totalDebitPounds)}
							</td>
							<td class="px-4 py-3 text-right text-status-pass tabular-nums">
								{formatGBP(data.totalCreditPounds)}
							</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</section>
	{/if}

	<!-- SUB-TAB 3: Balance Sheet & GL P&L -->
	{#if activeSubTab === 'statements'}
		<div class="grid gap-5 lg:grid-cols-2">
			<!-- Balance Sheet -->
			<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div
					class="flex items-center justify-between border-b border-border-sage bg-surface-tint/60 px-5 py-4"
				>
					<div>
						<h2 class="text-base font-bold text-pine-dark">
							Balance Sheet ({data.book === 'accrual' ? 'Accrual' : 'Cash'})
						</h2>
						<p class="text-xs text-ink-muted">
							Accounting Equation: Assets = Liabilities + Equity + Net Profit
						</p>
					</div>
					<StatusPill
						tone={Math.abs(statements.totalAssets - statements.totalLiabEqProfit) < 0.05
							? 'pass'
							: 'critical'}
						label={Math.abs(statements.totalAssets - statements.totalLiabEqProfit) < 0.05
							? 'Equation Balanced'
							: 'Check Equation'}
					/>
				</div>

				<div class="divide-y divide-border-sage/80 p-5 text-xs">
					<div class="pb-4">
						<h3 class="mb-2 font-bold tracking-wider text-sage-accent uppercase">Assets</h3>
						{#each statements.assets as a (a.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{a.code}</span> {a.accountName}</span>
								<span class="font-semibold tabular-nums">{formatGBP(a.amount)}</span>
							</div>
						{/each}
						<div
							class="mt-2 flex justify-between border-t border-border-sage pt-2 font-bold text-pine-dark"
						>
							<span>Total Assets</span>
							<span class="tabular-nums">{formatGBP(statements.totalAssets)}</span>
						</div>
					</div>

					<div class="py-4">
						<h3 class="mb-2 font-bold tracking-wider text-status-danger uppercase">Liabilities</h3>
						{#each statements.liabilities as l (l.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{l.code}</span> {l.accountName}</span>
								<span class="font-semibold tabular-nums">{formatGBP(l.amount)}</span>
							</div>
						{/each}
						<div class="mt-2 flex justify-between border-t border-border-sage pt-2 font-bold">
							<span>Total Liabilities</span>
							<span class="tabular-nums">{formatGBP(statements.totalLiabilities)}</span>
						</div>
					</div>

					<div class="pt-4">
						<h3 class="mb-2 font-bold tracking-wider text-pine-dark uppercase">
							Equity &amp; Current Period Earnings
						</h3>
						{#each statements.equity as e (e.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{e.code}</span> {e.accountName}</span>
								<span class="font-semibold tabular-nums">{formatGBP(e.amount)}</span>
							</div>
						{/each}
						<div class="flex justify-between py-1 font-semibold text-sage-accent">
							<span>Current Period Net Profit / (Loss)</span>
							<span class="tabular-nums">{formatGBP(statements.netProfit, { signed: true })}</span>
						</div>
						<div
							class="mt-2 flex justify-between border-t-2 border-border-strong pt-2 font-bold text-pine-dark"
						>
							<span>Total Liabilities + Equity + Profit</span>
							<span class="tabular-nums">{formatGBP(statements.totalLiabEqProfit)}</span>
						</div>
					</div>
				</div>
			</section>

			<!-- GL Profit & Loss -->
			<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="border-b border-border-sage bg-surface-tint/60 px-5 py-4">
					<h2 class="text-base font-bold text-pine-dark">
						General Ledger Profit &amp; Loss ({data.book === 'accrual' ? 'Accrual' : 'Cash'})
					</h2>
					<p class="text-xs text-ink-muted">
						UK FRS 105 Income, Cost of Sales &amp; Operating Overheads
					</p>
				</div>

				<div class="divide-y divide-border-sage/80 p-5 text-xs">
					<div class="pb-4">
						<h3 class="mb-2 font-bold tracking-wider text-status-pass uppercase">Income</h3>
						{#each statements.revenues as r (r.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{r.code}</span> {r.accountName}</span>
								<span class="font-semibold text-status-pass tabular-nums">
									{formatGBP(r.amount)}
								</span>
							</div>
						{/each}
						<div
							class="mt-2 flex justify-between border-t border-border-sage pt-2 font-bold text-pine-dark"
						>
							<span>Total Income</span>
							<span class="tabular-nums">{formatGBP(statements.totalRevenue)}</span>
						</div>
					</div>

					<div class="py-4">
						<h3 class="mb-2 font-bold tracking-wider text-status-warn uppercase">Cost of Sales</h3>
						{#each statements.cogs as c (c.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{c.code}</span> {c.accountName}</span>
								<span class="font-semibold tabular-nums">{formatGBP(c.amount)}</span>
							</div>
						{/each}
						<div
							class="mt-2 flex justify-between border-t border-border-sage pt-2 font-bold text-sage-accent"
						>
							<span>Gross Profit</span>
							<span class="tabular-nums">{formatGBP(statements.grossProfit)}</span>
						</div>
					</div>

					<div class="pt-4">
						<h3 class="mb-2 font-bold tracking-wider text-ink-muted uppercase">
							Operating Expenses &amp; Adjustments
						</h3>
						{#each statements.opEx as o (o.code)}
							<div class="flex justify-between py-1">
								<span><span class="font-mono text-ink-light">{o.code}</span> {o.accountName}</span>
								<span class="font-semibold tabular-nums">{formatGBP(o.amount)}</span>
							</div>
						{/each}
						<div
							class="mt-2 flex justify-between border-t-2 border-border-strong pt-2 text-sm font-bold text-pine-dark"
						>
							<span>Net Profit / (Loss)</span>
							<span
								class={`tabular-nums ${
									statements.netProfit >= 0 ? 'text-status-pass' : 'text-status-danger'
								}`}
							>
								{formatGBP(statements.netProfit, { signed: true })}
							</span>
						</div>
					</div>
				</div>
			</section>
		</div>
	{/if}

	<!-- SUB-TAB 4: General Journal & T-Account Inspector -->
	{#if activeSubTab === 'journal'}
		<div class="grid gap-5 lg:grid-cols-12">
			<!-- General Journal (Paginated) -->
			<section
				class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs lg:col-span-7"
			>
				<div
					class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
				>
					<div>
						<h2 class="text-sm font-bold text-ink-primary">
							General Journal ({formatNumber(data.totalJournalCount)} entries)
						</h2>
						<p class="text-xs text-ink-muted">Page {data.page} of {data.totalPages}</p>
					</div>
					<div class="flex items-center gap-2">
						<div class="relative">
							<Search
								class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-light"
							/>
							<input
								type="search"
								bind:value={journalSearch}
								placeholder="Filter current page..."
								class="w-44 rounded-xl border border-border-mid py-1.5 pr-2.5 pl-8 text-xs"
							/>
						</div>
						<a
							href={`/api/export/journal?book=${data.book}`}
							class="inline-flex items-center gap-1 rounded-xl border border-border-strong bg-surface-tint px-3 py-1.5 text-xs font-semibold text-pine-dark"
						>
							<Download class="size-3.5" />
							CSV
						</a>
					</div>
				</div>

				<div class="max-h-[540px] divide-y divide-border-sage overflow-auto">
					{#each filteredJournals as je (je.id)}
						<div class="p-4 hover:bg-surface-subtle/60">
							<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
								<div class="flex flex-wrap items-center gap-2">
									<span class="font-mono font-bold text-pine-dark">{je.journalCode}</span>
									<span class="font-semibold text-ink-muted">{formatUKDate(je.entryDate)}</span>
									<StatusPill tone={je.isManual ? 'info' : 'neutral'} label={je.source} />
								</div>
								<span class="text-[11px] text-ink-muted">{je.reference}</span>
							</div>
							{#if je.memo}
								<p class="mt-1 text-xs text-ink-muted">{je.memo}</p>
							{/if}
							<table class="mt-2 w-full border-collapse text-xs">
								<tbody>
									{#each je.lines as line (line.id)}
										<tr class="border-t border-border-sage/50">
											<td class="w-16 py-1 font-mono font-semibold text-sage-accent">
												<a
													href={`/finance/bookkeeping?book=${data.book}&tab=journal&page=${data.page}&account=${encodeURIComponent(line.accountCode)}`}
													class="hover:underline"
												>
													{line.accountCode}
												</a>
											</td>
											<td class="py-1 text-ink-primary">{line.description}</td>
											<td class="w-24 py-1 text-right font-semibold tabular-nums">
												{line.debitPence > 0 ? formatGBP(fromPence(line.debitPence)) : ''}
											</td>
											<td class="w-24 py-1 text-right font-semibold text-pine-dark tabular-nums">
												{line.creditPence > 0 ? formatGBP(fromPence(line.creditPence)) : ''}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/each}
				</div>

				<div
					class="flex items-center justify-between border-t border-border-sage bg-surface-subtle px-4 py-2.5 text-xs"
				>
					<span class="text-ink-muted">Page {data.page} / {data.totalPages}</span>
					<div class="flex items-center gap-1.5">
						{#if data.page > 1}
							<a
								href={`/finance/bookkeeping?book=${data.book}&tab=journal&page=${data.page - 1}&account=${encodeURIComponent(data.selectedAccountCode)}`}
								class="inline-flex items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1 font-semibold"
							>
								<ChevronLeft class="size-3.5" /> Prev
							</a>
						{/if}
						{#if data.page < data.totalPages}
							<a
								href={`/finance/bookkeeping?book=${data.book}&tab=journal&page=${data.page + 1}&account=${encodeURIComponent(data.selectedAccountCode)}`}
								class="inline-flex items-center gap-1 rounded-lg border border-border-mid bg-white px-2.5 py-1 font-semibold"
							>
								Next <ChevronRight class="size-3.5" />
							</a>
						{/if}
					</div>
				</div>
			</section>

			<!-- T-Account Ledger Inspector -->
			<section
				class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs lg:col-span-5"
			>
				<div class="border-b border-border-sage bg-surface-tint/60 p-4">
					<h2 class="text-sm font-bold text-pine-dark">T-Account Inspector (42 GL Accounts)</h2>
					<form method="GET" action="/finance/bookkeeping" class="mt-2.5 flex items-center gap-2">
						<input type="hidden" name="book" value={data.book} />
						<input type="hidden" name="tab" value="journal" />
						<input type="hidden" name="page" value={String(data.page)} />
						<select
							name="account"
							value={data.selectedAccountCode}
							class="min-w-0 flex-1 rounded-xl border border-border-mid bg-white px-3 py-1.5 text-xs font-semibold text-ink-primary"
						>
							{#each data.accounts as acc (acc.code)}
								<option value={acc.code}>
									{acc.code} — {acc.accountName} ({acc.normalBalance})
								</option>
							{/each}
						</select>
						<button
							type="submit"
							class="rounded-xl bg-pine-dark px-3 py-1.5 text-xs font-semibold text-white hover:bg-pine-mid"
						>
							Inspect
						</button>
					</form>
					{#if data.selectedAccountMeta}
						<div class="mt-2 flex items-center justify-between text-[11px] text-ink-muted">
							<span>
								{data.selectedAccountMeta.type} · Normal {data.selectedAccountMeta.normalBalance}
							</span>
							<span class="font-bold text-pine-dark">
								{data.tAccountRows.length} postings
							</span>
						</div>
					{/if}
				</div>

				<div class="max-h-[500px] overflow-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead class="sticky top-0 bg-table-head text-white">
							<tr>
								<th class="px-3 py-2 font-semibold">Date / JE</th>
								<th class="px-3 py-2 text-right font-semibold">DR</th>
								<th class="px-3 py-2 text-right font-semibold">CR</th>
								<th class="px-3 py-2 text-right font-semibold">Balance</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage/70">
							{#if data.tAccountRows.length === 0}
								<tr>
									<td colspan="4" class="px-4 py-8 text-center text-ink-muted">
										No postings in this account under {data.book} books.
									</td>
								</tr>
							{:else}
								{#each data.tAccountRows as r (r.lineId)}
									<tr class="hover:bg-surface-subtle">
										<td class="px-3 py-2">
											<div class="font-semibold text-ink-primary">
												{formatUKDate(r.entryDate)} ·
												<span class="font-mono text-[11px] text-sage-accent">{r.journalCode}</span>
											</div>
											<div
												class="max-w-[180px] truncate text-[11px] text-ink-muted"
												title={r.description}
											>
												{r.description}
											</div>
										</td>
										<td class="px-3 py-2 text-right tabular-nums">
											{r.debit > 0 ? formatGBP(r.debit) : '—'}
										</td>
										<td class="px-3 py-2 text-right tabular-nums">
											{r.credit > 0 ? formatGBP(r.credit) : '—'}
										</td>
										<td class="px-3 py-2 text-right font-bold text-pine-dark tabular-nums">
											{formatGBP(r.runningBalance)}
										</td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
				</div>
			</section>
		</div>
	{/if}

	<!-- SUB-TAB 5: Post Manual Adjusting Entry & Chart of Accounts -->
	{#if activeSubTab === 'manual'}
		<div class="space-y-5">
			{#if data.canPostManualJe}
				<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
					<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 class="text-base font-bold text-ink-primary">
								Post Manual Adjusting Journal Entry (Integer-Pence Enforced)
							</h2>
							<p class="text-xs text-ink-muted">
								Balanced double-entry postings (`DR === CR`) update the live Trial Balance
								immediately
							</p>
						</div>
						<StatusPill
							tone={manualTotals.balanced ? 'pass' : 'caution'}
							dot
							label={manualTotals.balanced
								? `Balanced: ${formatGBP(fromPence(manualTotals.totalDrPence))}`
								: `Diff: ${formatGBP(fromPence(manualTotals.diffPence), { signed: true })}`}
						/>
					</div>

					<form method="POST" action="?/postManualJe" use:enhance class="space-y-4">
						<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
							<label class="space-y-1 text-xs">
								<span class="font-semibold text-ink-muted">Entry Date *</span>
								<input
									type="date"
									name="entryDate"
									required
									bind:value={jeDate}
									class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
								/>
							</label>
							<label class="space-y-1 text-xs">
								<span class="font-semibold text-ink-muted">Book Basis *</span>
								<select
									name="book"
									bind:value={jeBook}
									class="w-full rounded-xl border border-border-mid bg-white px-3 py-2 text-xs font-semibold"
								>
									<option value="accrual">Accrual Only</option>
									<option value="both">Both (Cash &amp; Accrual)</option>
									<option value="cash">Cash Only</option>
								</select>
							</label>
							<label class="space-y-1 text-xs">
								<span class="font-semibold text-ink-muted">Reference</span>
								<input
									name="reference"
									bind:value={jeRef}
									placeholder="e.g. ADJ-2026-11"
									class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
								/>
							</label>
							<label class="space-y-1 text-xs">
								<span class="font-semibold text-ink-muted">Memo / Narration</span>
								<input
									name="memo"
									bind:value={jeMemo}
									placeholder="e.g. Month-end accrual"
									class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
								/>
							</label>
						</div>

						<div class="overflow-x-auto rounded-xl border border-border-sage">
							<table class="w-full border-collapse text-left text-xs">
								<thead class="bg-surface-subtle text-ink-muted">
									<tr>
										<th class="px-3 py-2 font-semibold">GL Account</th>
										<th class="px-3 py-2 font-semibold">Line Description</th>
										<th class="w-32 px-3 py-2 text-right font-semibold">Debit (£)</th>
										<th class="w-32 px-3 py-2 text-right font-semibold">Credit (£)</th>
										<th class="w-12 px-3 py-2"></th>
									</tr>
								</thead>
								<tbody class="divide-y divide-border-sage/70">
									{#each draftLines as line (line.id)}
										<tr>
											<td class="p-2">
												<select
													bind:value={line.accountCode}
													class="w-full rounded-lg border border-border-mid bg-white px-2.5 py-1.5 text-xs font-medium"
												>
													{#each data.accounts as acc (acc.code)}
														<option value={acc.code}>{acc.code} — {acc.accountName}</option>
													{/each}
												</select>
											</td>
											<td class="p-2">
												<input
													bind:value={line.description}
													placeholder="Line detail..."
													class="w-full rounded-lg border border-border-mid px-2.5 py-1.5 text-xs"
												/>
											</td>
											<td class="p-2">
												<input
													type="number"
													step="0.01"
													min="0"
													bind:value={line.debit}
													class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums"
												/>
											</td>
											<td class="p-2">
												<input
													type="number"
													step="0.01"
													min="0"
													bind:value={line.credit}
													class="w-full rounded-lg border border-border-mid bg-cell-editable px-2.5 py-1.5 text-right text-xs font-semibold tabular-nums"
												/>
											</td>
											<td class="p-2 text-center">
												{#if draftLines.length > 2}
													<button
														type="button"
														onclick={() => removeDraftLine(line.id)}
														class="rounded-lg p-1 text-status-danger hover:bg-status-danger-soft"
														title="Remove line"
													>
														<Trash2 class="size-3.5" />
													</button>
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
								<tfoot class="border-t border-border-sage bg-surface-subtle font-bold">
									<tr>
										<td colspan="2" class="px-3 py-2.5">
											<button
												type="button"
												onclick={addDraftLine}
												class="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-white px-2.5 py-1 text-xs font-semibold text-sage-accent hover:bg-surface-tint"
											>
												<Plus class="size-3.5" />
												Add Line
											</button>
										</td>
										<td class="px-3 py-2.5 text-right tabular-nums">
											{formatGBP(fromPence(manualTotals.totalDrPence))}
										</td>
										<td class="px-3 py-2.5 text-right tabular-nums">
											{formatGBP(fromPence(manualTotals.totalCrPence))}
										</td>
										<td></td>
									</tr>
								</tfoot>
							</table>
						</div>

						<input type="hidden" name="linesJson" value={serializedLines} />

						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="text-xs text-ink-muted">
								{#if manualTotals.balanced}
									<span class="inline-flex items-center gap-1 font-semibold text-status-pass">
										<CheckCircle2 class="size-3.5" />
										Ready to post — exact penny equilibrium verified.
									</span>
								{:else}
									Ensure Total Debits strictly equal Total Credits (and are greater than £0.00).
								{/if}
							</div>
							<button
								type="submit"
								disabled={!manualTotals.balanced}
								class="rounded-xl bg-sage-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-opacity hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-45"
							>
								Post Balanced Journal Entry
							</button>
						</div>
					</form>
				</section>
			{:else}
				<div
					class="flex items-center gap-3 rounded-2xl border border-border-sage bg-surface-subtle p-4 text-xs text-ink-muted"
				>
					<Lock class="size-4 shrink-0 text-sage-muted" />
					<span>
						Posting manual adjusting journal entries is restricted to Owner / Admin accounts.
					</span>
				</div>
			{/if}

			<!-- 42-Account UK FRS 105 Chart of Accounts -->
			<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div
					class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
				>
					<div>
						<h2 class="text-base font-bold text-ink-primary">
							UK FRS 105 Chart of Accounts ({data.accounts.length} Accounts)
						</h2>
						<p class="text-xs text-ink-muted">Canonical GL structure (1000 – 7990)</p>
					</div>
					<div class="relative">
						<Search
							class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
						/>
						<input
							type="search"
							bind:value={coaSearch}
							placeholder="Search code or account..."
							class="w-56 rounded-xl border border-border-mid py-1.5 pr-3 pl-8 text-xs"
						/>
					</div>
				</div>
				<div class="max-h-96 overflow-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead class="sticky top-0 bg-table-head text-white">
							<tr>
								<th class="px-4 py-2.5 font-semibold">Code</th>
								<th class="px-4 py-2.5 font-semibold">Account Name</th>
								<th class="px-4 py-2.5 font-semibold">Type</th>
								<th class="px-4 py-2.5 font-semibold">Normal Balance</th>
								<th class="px-4 py-2.5 font-semibold">Group</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage/70">
							{#each filteredAccounts as acc (acc.code)}
								<tr class="hover:bg-surface-subtle">
									<td class="px-4 py-2 font-mono font-bold text-pine-dark">{acc.code}</td>
									<td class="px-4 py-2 font-semibold text-ink-primary">{acc.accountName}</td>
									<td class="px-4 py-2 text-ink-muted">{acc.type}</td>
									<td class="px-4 py-2">
										<StatusPill
											tone={acc.normalBalance === 'DR' ? 'info' : 'pass'}
											label={acc.normalBalance}
										/>
									</td>
									<td class="px-4 py-2 text-ink-muted">{acc.accountGroup}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>
		</div>
	{/if}
</div>
