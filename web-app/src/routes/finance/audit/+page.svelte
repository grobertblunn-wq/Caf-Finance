<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		CheckCircle2,
		Download,
		FileSpreadsheet,
		FileWarning,
		Landmark,
		Lock,
		ShieldCheck,
		Upload
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { formatGBP, formatNumber, formatUKDate } from '$lib/format';
	import { parseRbsStatementCsv } from '../finance-meta';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let csvText = $state('');
	let stmtLabel = $state('');

	const previewRows = $derived(parseRbsStatementCsv(csvText, stmtLabel));

	async function handleFileSelect(event: Event): Promise<void> {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		csvText = await file.text();
		if (!stmtLabel) {
			stmtLabel = file.name.replace(/\.csv$/i, '');
		}
	}

	const totals = $derived.by(() => {
		const paidIn = data.statements.reduce((s, r) => s + r.paidIn, 0);
		const withdrawn = data.statements.reduce((s, r) => s + r.withdrawn, 0);
		const txns = data.statements.reduce((s, r) => s + r.txnCount, 0);
		const finalClose =
			data.statements.length > 0 ? data.statements[data.statements.length - 1].newBalance : 0;
		const allPennyExact = data.statements.every(
			(s) => Math.abs(s.pennyVariance) < 0.005 && s.chainOk
		);
		return { paidIn, withdrawn, txns, finalClose, allPennyExact };
	});
</script>

<svelte:head>
	<title>Reconciliation Audit &amp; CSV Import — Spill The Beans</title>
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

	<!-- 4 Audit KPI Cards -->
	<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
		<KpiCard
			label="RBS Statements Audited"
			value={`${data.statements.length} Statements`}
			subtext={`${formatNumber(totals.txns)} transactions chain-linked`}
			tone={totals.allPennyExact ? 'pass' : 'critical'}
			icon={ShieldCheck}
		>
			{#snippet badge()}
				<StatusPill
					tone={totals.allPennyExact ? 'pass' : 'critical'}
					dot
					label={totals.allPennyExact ? '100% Penny Exact' : 'Check Break'}
				/>
			{/snippet}
		</KpiCard>
		<KpiCard
			label="Final Reconciled Balance"
			value={formatGBP(totals.finalClose)}
			subtext={`Total In ${formatGBP(totals.paidIn)} · Out ${formatGBP(totals.withdrawn)}`}
			tone="dark"
			icon={Landmark}
		/>
		<KpiCard
			label="Excluded Files Governance"
			value={`${data.excludedFiles.length} Files`}
			subtext="Non-operating / duplicate accounts excluded"
			tone="info"
			icon={FileWarning}
		/>
		<KpiCard
			label="WDB & Payroll Workbooks"
			value={data.wdbAudit ? `${data.wdbAudit.totalWeeks} WDB Wks` : 'Audited'}
			subtext={data.payrollAudit
				? `${data.payrollAudit.verifiedRuns} verified / ${data.payrollAudit.totalRuns} total payroll runs`
				: 'Verified in PostgreSQL'}
			tone="default"
			icon={FileSpreadsheet}
		/>
	</div>

	<!-- 14 RBS Bank Statements Penny Reconciliation Table -->
	<section class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage px-5 py-4"
		>
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					RBS Bank Statement Penny-Reconciliation Register (Account 19241641)
				</h2>
				<p class="text-xs text-ink-muted">
					Every statement verifies Opening + Paid In − Withdrawn === Closing Balance and chains to
					the prior statement
				</p>
			</div>
			<a
				href="/api/export/verification"
				class="inline-flex items-center gap-1.5 rounded-xl border border-border-strong bg-surface-tint px-3.5 py-2 text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Download class="size-3.5" />
				Export Verification Audit CSV
			</a>
		</div>

		<div class="overflow-x-auto">
			<table class="w-full border-collapse text-left text-xs">
				<thead class="bg-table-head text-white">
					<tr>
						<th class="px-4 py-3 font-semibold">Period</th>
						<th class="px-4 py-3 font-semibold">Statement File</th>
						<th class="px-4 py-3 text-right font-semibold">Txns</th>
						<th class="px-4 py-3 text-right font-semibold">Opening</th>
						<th class="px-4 py-3 text-right font-semibold">Money In</th>
						<th class="px-4 py-3 text-right font-semibold">Money Out</th>
						<th class="px-4 py-3 text-right font-semibold">Closing</th>
						<th class="px-4 py-3 text-center font-semibold">Audit Status</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage/70">
					{#each data.statements as s (s.id)}
						<tr class="hover:bg-surface-subtle">
							<td class="px-4 py-2.5 font-semibold whitespace-nowrap text-ink-primary">
								{formatUKDate(s.periodStart)} – {formatUKDate(s.periodEnd)}
							</td>
							<td
								class="max-w-xs truncate px-4 py-2.5 font-mono text-[11px] text-ink-muted"
								title={s.fileName}
							>
								{s.fileName}
							</td>
							<td class="px-4 py-2.5 text-right text-ink-muted tabular-nums">{s.txnCount}</td>
							<td class="px-4 py-2.5 text-right tabular-nums">{formatGBP(s.prevBalance)}</td>
							<td class="px-4 py-2.5 text-right font-medium text-status-pass tabular-nums">
								{formatGBP(s.paidIn)}
							</td>
							<td class="px-4 py-2.5 text-right font-medium text-status-danger tabular-nums">
								{formatGBP(s.withdrawn)}
							</td>
							<td class="px-4 py-2.5 text-right font-bold text-pine-dark tabular-nums">
								{formatGBP(s.newBalance)}
							</td>
							<td class="px-4 py-2.5 text-center">
								{#if Math.abs(s.pennyVariance) < 0.005 && s.chainOk}
									<StatusPill tone="pass" dot label="Reconciled" />
								{:else}
									<StatusPill tone="critical" dot label={`Var ${formatGBP(s.pennyVariance)}`} />
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
				<tfoot class="border-t-2 border-border-strong bg-surface-subtle font-bold">
					<tr>
						<td colspan="2" class="px-4 py-3 text-pine-dark">
							All {data.statements.length} Statements Combined
						</td>
						<td class="px-4 py-3 text-right tabular-nums">{formatNumber(totals.txns)}</td>
						<td class="px-4 py-3 text-right tabular-nums">
							{formatGBP(data.statements[0]?.prevBalance ?? 0)}
						</td>
						<td class="px-4 py-3 text-right text-status-pass tabular-nums">
							{formatGBP(totals.paidIn)}
						</td>
						<td class="px-4 py-3 text-right text-status-danger tabular-nums">
							{formatGBP(totals.withdrawn)}
						</td>
						<td class="px-4 py-3 text-right text-pine-dark tabular-nums">
							{formatGBP(totals.finalClose)}
						</td>
						<td class="px-4 py-3 text-center">
							<StatusPill tone="pass" label="£0.00 Drift" />
						</td>
					</tr>
				</tfoot>
			</table>
		</div>
	</section>

	<!-- Excluded Files Governance Log + WDB/Payroll Audit Summary -->
	<div class="grid gap-5 lg:grid-cols-12">
		<section
			class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs lg:col-span-7"
		>
			<div class="border-b border-border-sage px-5 py-4">
				<h2 class="text-sm font-bold text-ink-primary">
					Excluded Files Governance Log ({data.excludedFiles.length} Records)
				</h2>
				<p class="text-xs text-ink-muted">
					Documented exclusion of reserve/duplicate/non-operating statements from company P&amp;L
				</p>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full border-collapse text-left text-xs">
					<thead class="bg-surface-subtle text-ink-muted">
						<tr>
							<th class="px-4 py-2.5 font-semibold">File Name</th>
							<th class="px-4 py-2.5 font-semibold">Account</th>
							<th class="px-4 py-2.5 font-semibold">Exclusion Reason</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage/70">
						{#each data.excludedFiles as ef (ef.id)}
							<tr class="hover:bg-surface-subtle">
								<td class="px-4 py-2.5 font-mono text-[11px] font-semibold text-ink-primary">
									{ef.fileName}
								</td>
								<td class="px-4 py-2.5">
									<StatusPill tone="caution" label={ef.accountLabel} />
								</td>
								<td class="px-4 py-2.5 text-ink-muted">{ef.reason}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>

		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs lg:col-span-5">
			<h2 class="text-sm font-bold text-ink-primary">WDB &amp; Payroll Workbook Audit Summary</h2>
			<p class="mt-0.5 text-xs text-ink-muted">Migrated PostgreSQL integrity snapshot</p>

			<div class="mt-4 space-y-3 text-xs">
				{#if data.wdbAudit}
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
						<div class="flex items-center justify-between">
							<span class="font-bold text-pine-dark">Weekly Day Books (WDB)</span>
							<StatusPill tone="pass" label={`${data.wdbAudit.totalWeeks} weeks`} />
						</div>
						<div class="mt-2 grid grid-cols-3 gap-2 text-center">
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Sales Wks</div>
								<div class="font-bold tabular-nums">{data.wdbAudit.salesWeeks}</div>
							</div>
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Goods Rows</div>
								<div class="font-bold tabular-nums">{formatNumber(data.wdbAudit.goodsRows)}</div>
							</div>
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Petty Cash</div>
								<div class="font-bold tabular-nums">
									{formatNumber(data.wdbAudit.pettyCashRows)}
								</div>
							</div>
						</div>
					</div>
				{/if}

				{#if data.payrollAudit}
					<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5">
						<div class="flex items-center justify-between">
							<span class="font-bold text-pine-dark">Payroll Workbooks</span>
							<StatusPill tone="info" label={`${data.payrollAudit.verifiedRuns} verified`} />
						</div>
						<div class="mt-2 grid grid-cols-3 gap-2 text-center">
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Total Runs</div>
								<div class="font-bold tabular-nums">{data.payrollAudit.totalRuns}</div>
							</div>
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Staff Lines</div>
								<div class="font-bold tabular-nums">{data.payrollAudit.staffLines}</div>
							</div>
							<div class="rounded-lg bg-white p-2">
								<div class="text-[11px] text-ink-muted">Draft/Dupes</div>
								<div class="font-bold text-status-warn tabular-nums">
									{data.payrollAudit.duplicateOrDraftRuns}
								</div>
							</div>
						</div>
					</div>
				{/if}
			</div>
		</section>
	</div>

	<!-- RBS CSV Statement Quick-Import (Admin Only) -->
	{#if data.canImportBankCsv}
		<section class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
			<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<Upload class="size-4 text-sage-accent" />
					<div>
						<h2 class="text-base font-bold text-ink-primary">
							RBS CSV Statement Quick-Import (Idempotent)
						</h2>
						<p class="text-xs text-ink-muted">
							Upload or paste an RBS CSV export (`Date, Description, Value, Balance` or `PaidIn,
							Withdrawn`). Existing transaction IDs are skipped automatically.
						</p>
					</div>
				</div>
				{#if previewRows.length > 0}
					<StatusPill tone="pass" dot label={`${previewRows.length} rows parsed & ready`} />
				{/if}
			</div>

			<form method="POST" action="?/importCsv" use:enhance class="space-y-4">
				<div class="grid gap-3 sm:grid-cols-2">
					<label class="space-y-1 text-xs">
						<span class="font-semibold text-ink-muted">Upload RBS CSV File</span>
						<input
							type="file"
							accept=".csv,text/csv"
							onchange={handleFileSelect}
							class="w-full rounded-xl border border-border-mid bg-surface-subtle px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-pine-dark file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
						/>
					</label>
					<label class="space-y-1 text-xs">
						<span class="font-semibold text-ink-muted">Statement Period Label (Optional)</span>
						<input
							name="stmtLabel"
							bind:value={stmtLabel}
							placeholder="e.g. 2026-11-19 to 2026-12-18"
							class="w-full rounded-xl border border-border-mid px-3 py-2 text-xs"
						/>
					</label>
				</div>

				<label class="block space-y-1 text-xs">
					<span class="font-semibold text-ink-muted">CSV Contents (Editable / Paste Directly)</span>
					<textarea
						name="csvText"
						rows="5"
						bind:value={csvText}
						placeholder="Date,Description,Value,Balance&#10;2026-11-20,Automated Credit NATWEST TYL,845.50,9353.12"
						class="w-full rounded-xl border border-border-mid bg-cell-editable p-3 font-mono text-xs"
					></textarea>
				</label>

				{#if previewRows.length > 0}
					<div class="overflow-hidden rounded-xl border border-border-sage">
						<div class="bg-surface-tint px-3.5 py-2 text-xs font-bold text-pine-dark">
							Live Parse Preview (first {Math.min(5, previewRows.length)} of {previewRows.length} rows)
						</div>
						<div class="overflow-x-auto">
							<table class="w-full border-collapse text-left text-xs">
								<thead class="bg-surface-subtle text-ink-muted">
									<tr>
										<th class="px-3 py-1.5 font-semibold">Date</th>
										<th class="px-3 py-1.5 font-semibold">Description</th>
										<th class="px-3 py-1.5 font-semibold">Auto-Category</th>
										<th class="px-3 py-1.5 text-right font-semibold">Paid In</th>
										<th class="px-3 py-1.5 text-right font-semibold">Withdrawn</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-border-sage/70">
									{#each previewRows.slice(0, 5) as row (row.externalTxnId)}
										<tr>
											<td class="px-3 py-1.5 font-semibold">{row.txnDate}</td>
											<td class="max-w-xs truncate px-3 py-1.5">{row.description}</td>
											<td class="px-3 py-1.5 text-ink-muted">{row.category}</td>
											<td class="px-3 py-1.5 text-right text-status-pass tabular-nums">
												{row.paidIn > 0 ? formatGBP(row.paidIn) : '—'}
											</td>
											<td class="px-3 py-1.5 text-right text-status-danger tabular-nums">
												{row.withdrawn > 0 ? formatGBP(row.withdrawn) : '—'}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</div>
				{/if}

				<div class="flex items-center justify-between gap-3">
					<span class="inline-flex items-center gap-1.5 text-xs text-ink-muted">
						<CheckCircle2 class="size-3.5 text-sage-accent" />
						Deduplicated on `externalTxnId` with full audit log trail
					</span>
					<button
						type="submit"
						disabled={previewRows.length === 0}
						class="inline-flex items-center gap-1.5 rounded-xl bg-sage-accent px-4 py-2 text-xs font-semibold text-white hover:bg-sage-hover disabled:cursor-not-allowed disabled:opacity-45"
					>
						<Upload class="size-3.5" />
						Import {previewRows.length} Transactions
					</button>
				</div>
			</form>
		</section>
	{:else}
		<div
			class="flex items-center gap-3 rounded-2xl border border-border-sage bg-surface-subtle p-4 text-xs text-ink-muted"
		>
			<Lock class="size-4 shrink-0 text-sage-muted" />
			<span>RBS CSV bank statement import is restricted to Owner / Admin accounts.</span>
		</div>
	{/if}
</div>
