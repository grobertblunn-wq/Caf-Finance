<script lang="ts">
	import {
		Camera,
		CheckCircle2,
		FileSpreadsheet,
		FileText,
		Landmark,
		Receipt,
		Truck,
		Upload,
		Users,
		UtensilsCrossed
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type HubTab = 'bank' | 'daily' | 'payroll' | 'menu';
	let selectedTab = $state<HubTab | null>(null);
	const activeTab = $derived<HubTab>(
		selectedTab ?? data.initialTab ?? (data.canImportBank ? 'bank' : 'daily')
	);

	// ---- Bank Statement Importer ----
	let bankFile = $state<File | null>(null);
	let bankText = $state('');
	let bankStmtLabel = $state('');
	let bankLoading = $state(false);
	let bankError = $state('');
	let bankSuccess = $state('');
	let bankPreview = $state<{
		bankName: string;
		format: string;
		periodStart: string | null;
		periodEnd: string | null;
		openingBalance: number | null;
		closingBalance: number | null;
		reconciledExact: boolean | null;
		discrepancyPence: number;
		warnings: string[];
		totalRows: number;
		sampleRows: Array<{
			txnDate: string;
			description: string;
			paidIn: number;
			withdrawn: number;
			category: string;
			supplier: string;
		}>;
	} | null>(null);

	async function runBankImport(mode: 'preview' | 'commit') {
		bankError = '';
		bankSuccess = '';
		bankLoading = true;
		try {
			const fd = new FormData();
			fd.set('mode', mode);
			fd.set('stmtLabel', bankStmtLabel);
			if (bankFile) fd.set('file', bankFile);
			if (bankText.trim()) fd.set('text', bankText);

			const res = await fetch('/api/finance/import-statement', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) {
				bankError = json.error || 'Failed to process bank statement.';
				return;
			}
			if (mode === 'commit') {
				bankSuccess = `Imported ${json.insertedCount} new transactions (${json.skippedCount} duplicates skipped) from ${json.bankName} (${String(json.format).toUpperCase()}).`;
				bankPreview = null;
				bankFile = null;
				bankText = '';
			} else {
				bankPreview = json.preview;
			}
		} catch {
			bankError = 'Network error while processing bank statement.';
		} finally {
			bankLoading = false;
		}
	}

	// ---- Petty Cash & Invoice Scanners ----
	let receiptLoading = $state(false);
	let receiptError = $state('');
	let receiptResult = $state<{
		date: string | null;
		supplier: string | null;
		description: string | null;
		amountGross: number | null;
		vatAmount: number | null;
		category: string | null;
		notes: string[];
	} | null>(null);

	async function scanReceipt(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		receiptError = '';
		receiptResult = null;
		receiptLoading = true;
		try {
			const fd = new FormData();
			fd.set('file', file);
			const res = await fetch('/api/wdb/scan-receipt', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) receiptError = json.error || 'Could not scan receipt.';
			else receiptResult = json.result;
		} catch {
			receiptError = 'Network error while scanning receipt.';
		} finally {
			receiptLoading = false;
			input.value = '';
		}
	}

	let invoiceLoading = $state(false);
	let invoiceError = $state('');
	let invoiceResult = $state<{
		date: string | null;
		supplier: string | null;
		invoiceNumber: string | null;
		netTotal: number | null;
		vatTotal: number | null;
		grossTotal: number | null;
		summary: string | null;
		notes: string[];
	} | null>(null);

	async function scanInvoice(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		invoiceError = '';
		invoiceResult = null;
		invoiceLoading = true;
		try {
			const fd = new FormData();
			fd.set('file', file);
			const res = await fetch('/api/wdb/scan-invoice', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) invoiceError = json.error || 'Could not scan invoice.';
			else invoiceResult = json.result;
		} catch {
			invoiceError = 'Network error while scanning invoice.';
		} finally {
			invoiceLoading = false;
			input.value = '';
		}
	}

	// ---- Payroll Summary Scanner ----
	let payrollLoading = $state(false);
	let payrollError = $state('');
	let payrollResult = $state<{
		payPeriodLabel: string | null;
		payDate: string | null;
		totalGross: number | null;
		totalEmployerNi: number | null;
		totalEmployerPension: number | null;
		totalNetPay: number | null;
		staffLines: Array<{
			employeeName: string;
			grossPay: number;
			employerNi: number;
			employerPension: number;
			netPay: number;
			hoursWorked: number | null;
		}>;
		notes: string[];
	} | null>(null);

	async function scanPayroll(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		payrollError = '';
		payrollResult = null;
		payrollLoading = true;
		try {
			const fd = new FormData();
			fd.set('file', file);
			const res = await fetch('/api/finance/scan-payroll', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) payrollError = json.error || 'Could not scan payroll summary.';
			else payrollResult = json.result;
		} catch {
			payrollError = 'Network error while scanning payroll summary.';
		} finally {
			payrollLoading = false;
			input.value = '';
		}
	}

	// ---- Menu Bulk Importer ----
	let menuFile = $state<File | null>(null);
	let menuText = $state('');
	let menuLoading = $state(false);
	let menuError = $state('');
	let menuSuccess = $state('');
	let menuPreview = $state<{
		totalRows: number;
		sampleRows: Array<{
			category: string;
			item: string;
			variant: string;
			primarySupplier: string;
			menuPriceIncVat: number;
			estIngredientCost: number;
		}>;
	} | null>(null);

	async function runMenuImport(mode: 'preview' | 'commit') {
		menuError = '';
		menuSuccess = '';
		menuLoading = true;
		try {
			const fd = new FormData();
			fd.set('mode', mode);
			if (menuFile) fd.set('file', menuFile);
			if (menuText.trim()) fd.set('text', menuText);

			const res = await fetch('/api/finance/import-menu', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) {
				menuError = json.error || 'Failed to parse menu data.';
				return;
			}
			if (mode === 'commit') {
				menuSuccess = `Menu updated: ${json.createdCount} created, ${json.updatedCount} updated (${json.totalCount} total).`;
				menuPreview = null;
				menuFile = null;
				menuText = '';
			} else {
				menuPreview = { totalRows: json.totalRows, sampleRows: json.sampleRows };
			}
		} catch {
			menuError = 'Network error while importing menu.';
		} finally {
			menuLoading = false;
		}
	}
</script>

<div class="mx-auto max-w-6xl space-y-6 pb-12">
	<!-- Hero Header -->
	<div
		class="rounded-2xl bg-gradient-to-r from-[#17231E] via-[#23372F] to-[#2E4A3E] p-6 text-white shadow-sm"
	>
		<div class="flex flex-wrap items-center justify-between gap-4">
			<div>
				<p class="text-xs font-semibold uppercase tracking-widest text-[#B4DEC9]">
					Central Data Ingestion
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight">Load Data Hub</h1>
				<p class="mt-1 text-sm text-[#D7EFE3]">
					One place to scan receipts, import bank statements (CSV, OFX, QIF, PDF), parse payroll
					summaries, and bulk-load menu costings.
				</p>
			</div>
			{#if data.canWdbEdit}
				<a
					href="/wdb?tab=close&scan=1"
					class="inline-flex items-center gap-2 rounded-xl bg-[#4A9477] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3d7e64]"
				>
					<Camera class="h-4 w-4" />
					<span>Scan Z-Read Receipt</span>
				</a>
			{/if}
		</div>
	</div>

	<!-- Cadence Tabs -->
	<div class="flex flex-wrap gap-2 border-b border-[#D5E2DC] pb-3">
		{#if data.canImportBank}
			<button
				type="button"
				onclick={() => (selectedTab = 'bank')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab ===
				'bank'
					? 'bg-[#17231E] text-white'
					: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
			>
				<Landmark class="h-4 w-4" />
				<span>Bank Statements</span>
			</button>
		{/if}
		{#if data.canWdbEdit}
			<button
				type="button"
				onclick={() => (selectedTab = 'daily')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab ===
				'daily'
					? 'bg-[#17231E] text-white'
					: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
			>
				<Receipt class="h-4 w-4" />
				<span>Receipts & Invoices</span>
			</button>
		{/if}
		{#if data.canPayroll}
			<button
				type="button"
				onclick={() => (selectedTab = 'payroll')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab ===
				'payroll'
					? 'bg-[#17231E] text-white'
					: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
			>
				<Users class="h-4 w-4" />
				<span>Payroll Summary</span>
			</button>
		{/if}
		{#if data.canMenu}
			<button
				type="button"
				onclick={() => (selectedTab = 'menu')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab ===
				'menu'
					? 'bg-[#17231E] text-white'
					: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
			>
				<UtensilsCrossed class="h-4 w-4" />
				<span>Menu Costings</span>
			</button>
		{/if}
	</div>

	<!-- TAB 1: BANK STATEMENTS -->
	{#if activeTab === 'bank' && data.canImportBank}
		<section class="rounded-2xl border border-[#D5E2DC] bg-white p-6 shadow-xs space-y-5">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 class="text-lg font-bold text-[#17221D]">Multi-Format Bank Statement Importer</h2>
					<p class="text-xs text-[#4C6158]">
						Auto-detects RBS, NatWest, Starling, TSB, Monzo, Barclays, and generic UK bank exports
						in <strong>CSV, OFX, QFX, QIF, or PDF</strong>. Automatically classifies via your
						Settings rules and skips duplicates.
					</p>
				</div>
				<a
					href="/finance/ledger"
					class="text-xs font-semibold text-[#2E6F56] hover:underline"
				>
					View Bank Ledger →
				</a>
			</div>

			{#if bankError}
				<div class="rounded-xl border border-[#C0322B]/30 bg-[#FCEBEC] px-4 py-3 text-xs font-medium text-[#C0322B]">
					{bankError}
				</div>
			{/if}
			{#if bankSuccess}
				<div class="flex items-center gap-2 rounded-xl border border-[#147852]/30 bg-[#E6F5EE] px-4 py-3 text-xs font-medium text-[#147852]">
					<CheckCircle2 class="h-4 w-4 shrink-0" />
					<span>{bankSuccess}</span>
				</div>
			{/if}

			<div class="grid gap-4 sm:grid-cols-2">
				<label class="space-y-1.5 text-xs">
					<span class="font-semibold text-[#4C6158]">Upload Statement File (CSV, OFX, QIF, PDF)</span>
					<input
						type="file"
						accept=".csv,.ofx,.qfx,.qif,.pdf,text/csv,application/pdf"
						onchange={(e) => {
							bankFile = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
							bankPreview = null;
						}}
						class="w-full rounded-xl border border-[#BACDC4] bg-[#F4F8F6] px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#17231E] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
					/>
				</label>
				<label class="space-y-1.5 text-xs">
					<span class="font-semibold text-[#4C6158]">Statement Label (Optional)</span>
					<input
						type="text"
						bind:value={bankStmtLabel}
						placeholder="e.g. RBS Nov–Dec 2026"
						class="w-full rounded-xl border border-[#BACDC4] bg-[#EEF5FF] px-3 py-2 text-xs text-[#17221D]"
					/>
				</label>
			</div>

			<label class="block space-y-1.5 text-xs">
				<span class="font-semibold text-[#4C6158]">Or Paste Raw CSV / OFX Text</span>
				<textarea
					rows="4"
					bind:value={bankText}
					placeholder="Date,Description,Value,Balance&#10;20/11/2026,NATWEST TYL SETTLEMENT,845.50,9353.12"
					class="w-full rounded-xl border border-[#BACDC4] bg-[#EEF5FF] p-3 font-mono text-xs text-[#17221D]"
				></textarea>
			</label>

			<div class="flex flex-wrap items-center gap-3">
				<button
					type="button"
					disabled={bankLoading || (!bankFile && !bankText.trim())}
					onclick={() => runBankImport('preview')}
					class="inline-flex items-center gap-2 rounded-xl bg-[#2E6F56] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#235844] disabled:opacity-50"
				>
					<Upload class="h-3.5 w-3.5" />
					<span>{bankLoading ? 'Parsing…' : 'Preview & Reconcile'}</span>
				</button>

				{#if bankPreview}
					<button
						type="button"
						disabled={bankLoading}
						onclick={() => runBankImport('commit')}
						class="inline-flex items-center gap-2 rounded-xl bg-[#17231E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#23372F] disabled:opacity-50"
					>
						<CheckCircle2 class="h-3.5 w-3.5" />
						<span>Commit {bankPreview.totalRows} Transactions</span>
					</button>
				{/if}
			</div>

			{#if bankPreview}
				<div class="space-y-3 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4">
					<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
						<div class="font-bold text-[#17221D]">
							{bankPreview.bankName} ({bankPreview.format.toUpperCase()}) · {bankPreview.totalRows} rows
							{#if bankPreview.periodStart && bankPreview.periodEnd}
								· {bankPreview.periodStart} → {bankPreview.periodEnd}
							{/if}
						</div>
						{#if bankPreview.reconciledExact === true}
							<span class="rounded-full bg-[#E6F5EE] px-2.5 py-0.5 font-semibold text-[#147852]">
								Reconciled to 0p
							</span>
						{:else if bankPreview.reconciledExact === false}
							<span class="rounded-full bg-[#FEF4E2] px-2.5 py-0.5 font-semibold text-[#B86E08]">
								Balance variance: {(bankPreview.discrepancyPence / 100).toFixed(2)} GBP
							</span>
						{/if}
					</div>

					{#if bankPreview.warnings.length > 0}
						<ul class="list-disc pl-5 text-xs text-[#B86E08]">
							{#each bankPreview.warnings as w}
								<li>{w}</li>
							{/each}
						</ul>
					{/if}

					<div class="overflow-x-auto rounded-lg border border-[#D5E2DC] bg-white">
						<table class="w-full border-collapse text-left text-xs">
							<thead class="bg-[#1C2B25] text-white">
								<tr>
									<th class="px-3 py-2">Date</th>
									<th class="px-3 py-2">Description</th>
									<th class="px-3 py-2">Category</th>
									<th class="px-3 py-2 text-right">In</th>
									<th class="px-3 py-2 text-right">Out</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-[#D5E2DC]">
								{#each bankPreview.sampleRows as row}
									<tr>
										<td class="whitespace-nowrap px-3 py-1.5 font-mono">{row.txnDate}</td>
										<td class="max-w-xs truncate px-3 py-1.5">{row.description}</td>
										<td class="px-3 py-1.5 text-[#3E6B58]">{row.category}</td>
										<td class="px-3 py-1.5 text-right text-[#147852]">
											{row.paidIn > 0 ? `£${row.paidIn.toFixed(2)}` : '—'}
										</td>
										<td class="px-3 py-1.5 text-right text-[#C0322B]">
											{row.withdrawn > 0 ? `£${row.withdrawn.toFixed(2)}` : '—'}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}
		</section>
	{/if}

	<!-- TAB 2: DAILY OPS SCANNERS -->
	{#if activeTab === 'daily' && data.canWdbEdit}
		<div class="grid gap-6 md:grid-cols-2">
			<!-- Petty Cash Receipt Scanner -->
			<section class="rounded-2xl border border-[#D5E2DC] bg-white p-6 shadow-xs space-y-4">
				<div class="flex items-center gap-3">
					<div class="rounded-xl bg-[#EAF2EE] p-2.5 text-[#2E6F56]">
						<Receipt class="h-5 w-5" />
					</div>
					<div>
						<h2 class="text-base font-bold text-[#17221D]">Petty Cash Receipt Scanner</h2>
						<p class="text-xs text-[#4C6158]">
							Snap a photo or upload a PDF receipt to extract supplier, gross, VAT & category.
						</p>
					</div>
				</div>

				<label class="block">
					<span class="sr-only">Upload petty cash receipt</span>
					<input
						type="file"
						accept="image/*,application/pdf"
						onchange={scanReceipt}
						disabled={receiptLoading}
						class="w-full rounded-xl border border-[#BACDC4] bg-[#F4F8F6] px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#2E6F56] file:px-3 py-1.5 file:text-xs file:font-semibold file:text-white"
					/>
				</label>

				{#if receiptLoading}
					<p class="text-xs font-medium text-[#3E6B58]">Scanning receipt with Gemini…</p>
				{/if}
				{#if receiptError}
					<p class="rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs text-[#C0322B]">{receiptError}</p>
				{/if}
				{#if receiptResult}
					<div class="space-y-2 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 text-xs">
						<div class="grid grid-cols-2 gap-2">
							<div><span class="text-[#748A80]">Date:</span> <strong>{receiptResult.date ?? '—'}</strong></div>
							<div><span class="text-[#748A80]">Supplier:</span> <strong>{receiptResult.supplier ?? '—'}</strong></div>
							<div><span class="text-[#748A80]">Gross:</span> <strong>{receiptResult.amountGross !== null ? `£${receiptResult.amountGross.toFixed(2)}` : '—'}</strong></div>
							<div><span class="text-[#748A80]">VAT:</span> <strong>{receiptResult.vatAmount !== null ? `£${receiptResult.vatAmount.toFixed(2)}` : '—'}</strong></div>
							<div class="col-span-2"><span class="text-[#748A80]">Category:</span> <strong>{receiptResult.category ?? '—'}</strong></div>
							<div class="col-span-2"><span class="text-[#748A80]">Description:</span> {receiptResult.description ?? '—'}</div>
						</div>
						<a href="/wdb?tab=expenses" class="inline-block pt-1 font-semibold text-[#2E6F56] hover:underline">
							Open WDB Expenses Tab →
						</a>
					</div>
				{/if}
			</section>

			<!-- Supplier Invoice / Delivery Note Scanner -->
			<section class="rounded-2xl border border-[#D5E2DC] bg-white p-6 shadow-xs space-y-4">
				<div class="flex items-center gap-3">
					<div class="rounded-xl bg-[#EAF2EE] p-2.5 text-[#2E6F56]">
						<Truck class="h-5 w-5" />
					</div>
					<div>
						<h2 class="text-base font-bold text-[#17221D]">Supplier Invoice / Delivery Note</h2>
						<p class="text-xs text-[#4C6158]">
							Extract supplier, invoice number, net/VAT/gross totals, and delivery summary.
						</p>
					</div>
				</div>

				<label class="block">
					<span class="sr-only">Upload supplier invoice</span>
					<input
						type="file"
						accept="image/*,application/pdf"
						onchange={scanInvoice}
						disabled={invoiceLoading}
						class="w-full rounded-xl border border-[#BACDC4] bg-[#F4F8F6] px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#2E6F56] file:px-3 py-1.5 file:text-xs file:font-semibold file:text-white"
					/>
				</label>

				{#if invoiceLoading}
					<p class="text-xs font-medium text-[#3E6B58]">Scanning invoice with Gemini…</p>
				{/if}
				{#if invoiceError}
					<p class="rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs text-[#C0322B]">{invoiceError}</p>
				{/if}
				{#if invoiceResult}
					<div class="space-y-2 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 text-xs">
						<div class="grid grid-cols-2 gap-2">
							<div><span class="text-[#748A80]">Date:</span> <strong>{invoiceResult.date ?? '—'}</strong></div>
							<div><span class="text-[#748A80]">Supplier:</span> <strong>{invoiceResult.supplier ?? '—'}</strong></div>
							<div><span class="text-[#748A80]">Invoice #:</span> <strong>{invoiceResult.invoiceNumber ?? '—'}</strong></div>
							<div><span class="text-[#748A80]">Gross:</span> <strong>{invoiceResult.grossTotal !== null ? `£${invoiceResult.grossTotal.toFixed(2)}` : '—'}</strong></div>
							<div><span class="text-[#748A80]">Net:</span> <strong>{invoiceResult.netTotal !== null ? `£${invoiceResult.netTotal.toFixed(2)}` : '—'}</strong></div>
							<div><span class="text-[#748A80]">VAT:</span> <strong>{invoiceResult.vatTotal !== null ? `£${invoiceResult.vatTotal.toFixed(2)}` : '—'}</strong></div>
							<div class="col-span-2"><span class="text-[#748A80]">Summary:</span> {invoiceResult.summary ?? '—'}</div>
						</div>
						<a href="/wdb?tab=goods" class="inline-block pt-1 font-semibold text-[#2E6F56] hover:underline">
							Open WDB Goods Received Tab →
						</a>
					</div>
				{/if}
			</section>
		</div>
	{/if}

	<!-- TAB 3: PAYROLL SUMMARY -->
	{#if activeTab === 'payroll' && data.canPayroll}
		<section class="rounded-2xl border border-[#D5E2DC] bg-white p-6 shadow-xs space-y-4">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div class="flex items-center gap-3">
					<div class="rounded-xl bg-[#EAF2EE] p-2.5 text-[#2E6F56]">
						<FileText class="h-5 w-5" />
					</div>
					<div>
						<h2 class="text-lg font-bold text-[#17221D]">Payroll Summary Scanner (PDF / Image)</h2>
						<p class="text-xs text-[#4C6158]">
							Upload your monthly payroll summary from BrightPay, Sage, or Xero to extract gross
							pay, employer NI, pension, and per-employee lines.
						</p>
					</div>
				</div>
				<a href="/finance/payroll" class="text-xs font-semibold text-[#2E6F56] hover:underline">
					Open Payroll Page →
				</a>
			</div>

			<input
				type="file"
				accept="application/pdf,image/*"
				onchange={scanPayroll}
				disabled={payrollLoading}
				class="w-full max-w-md rounded-xl border border-[#BACDC4] bg-[#F4F8F6] px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#17231E] file:px-3 py-1.5 file:text-xs file:font-semibold file:text-white"
			/>

			{#if payrollLoading}
				<p class="text-xs font-medium text-[#3E6B58]">Extracting payroll figures…</p>
			{/if}
			{#if payrollError}
				<p class="rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs text-[#C0322B]">{payrollError}</p>
			{/if}
			{#if payrollResult}
				<div class="space-y-3 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 text-xs">
					<div class="flex flex-wrap gap-4 font-semibold text-[#17221D]">
						<span>Period: {payrollResult.payPeriodLabel ?? '—'}</span>
						<span>Pay Date: {payrollResult.payDate ?? '—'}</span>
						<span>Gross: {payrollResult.totalGross !== null ? `£${payrollResult.totalGross.toFixed(2)}` : '—'}</span>
						<span>Employer NI: {payrollResult.totalEmployerNi !== null ? `£${payrollResult.totalEmployerNi.toFixed(2)}` : '—'}</span>
						<span>Pension: {payrollResult.totalEmployerPension !== null ? `£${payrollResult.totalEmployerPension.toFixed(2)}` : '—'}</span>
					</div>
					{#if payrollResult.staffLines.length > 0}
						<div class="overflow-x-auto rounded-lg border border-[#D5E2DC] bg-white">
							<table class="w-full border-collapse text-left text-xs">
								<thead class="bg-[#1C2B25] text-white">
									<tr>
										<th class="px-3 py-2">Employee</th>
										<th class="px-3 py-2 text-right">Gross</th>
										<th class="px-3 py-2 text-right">Emp NI</th>
										<th class="px-3 py-2 text-right">Pension</th>
										<th class="px-3 py-2 text-right">Net Pay</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-[#D5E2DC]">
									{#each payrollResult.staffLines as line}
										<tr>
											<td class="px-3 py-1.5 font-medium">{line.employeeName}</td>
											<td class="px-3 py-1.5 text-right">£{line.grossPay.toFixed(2)}</td>
											<td class="px-3 py-1.5 text-right">£{line.employerNi.toFixed(2)}</td>
											<td class="px-3 py-1.5 text-right">£{line.employerPension.toFixed(2)}</td>
											<td class="px-3 py-1.5 text-right font-semibold">£{line.netPay.toFixed(2)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	<!-- TAB 4: MENU COSTINGS BULK IMPORTER -->
	{#if activeTab === 'menu' && data.canMenu}
		<section class="rounded-2xl border border-[#D5E2DC] bg-white p-6 shadow-xs space-y-5">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 class="text-lg font-bold text-[#17221D]">Bulk Menu & Costings Importer</h2>
					<p class="text-xs text-[#4C6158]">
						Paste rows directly from Excel / Google Sheets or upload a CSV with headers
						<code class="rounded bg-[#EAF2EE] px-1">Category, Item, Variant, Supplier, Price, Cost</code>.
						Existing items are updated automatically.
					</p>
				</div>
				<a href="/finance/menu" class="text-xs font-semibold text-[#2E6F56] hover:underline">
					Open Menu & Margins →
				</a>
			</div>

			{#if menuError}
				<div class="rounded-xl border border-[#C0322B]/30 bg-[#FCEBEC] px-4 py-3 text-xs font-medium text-[#C0322B]">
					{menuError}
				</div>
			{/if}
			{#if menuSuccess}
				<div class="flex items-center gap-2 rounded-xl border border-[#147852]/30 bg-[#E6F5EE] px-4 py-3 text-xs font-medium text-[#147852]">
					<CheckCircle2 class="h-4 w-4 shrink-0" />
					<span>{menuSuccess}</span>
				</div>
			{/if}

			<input
				type="file"
				accept=".csv,text/csv"
				onchange={(e) => {
					menuFile = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
					menuPreview = null;
				}}
				class="w-full max-w-md rounded-xl border border-[#BACDC4] bg-[#F4F8F6] px-3 py-2 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#17231E] file:px-3 py-1 file:text-xs file:font-semibold file:text-white"
			/>

			<textarea
				rows="5"
				bind:value={menuText}
				placeholder="Category,Item,Variant,Supplier,Price,Cost&#10;Coffee,Flat White,Regular,Dear Green,3.60,0.68&#10;Bakery,Almond Croissant,,Local Bakery,3.95,1.45"
				class="w-full rounded-xl border border-[#BACDC4] bg-[#EEF5FF] p-3 font-mono text-xs text-[#17221D]"
			></textarea>

			<div class="flex flex-wrap items-center gap-3">
				<button
					type="button"
					disabled={menuLoading || (!menuFile && !menuText.trim())}
					onclick={() => runMenuImport('preview')}
					class="inline-flex items-center gap-2 rounded-xl bg-[#2E6F56] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#235844] disabled:opacity-50"
				>
					<FileSpreadsheet class="h-3.5 w-3.5" />
					<span>{menuLoading ? 'Parsing…' : 'Preview Menu Rows'}</span>
				</button>

				{#if menuPreview}
					<button
						type="button"
						disabled={menuLoading}
						onclick={() => runMenuImport('commit')}
						class="inline-flex items-center gap-2 rounded-xl bg-[#17231E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#23372F] disabled:opacity-50"
					>
						<CheckCircle2 class="h-3.5 w-3.5" />
						<span>Upsert {menuPreview.totalRows} Menu Items</span>
					</button>
				{/if}
			</div>

			{#if menuPreview}
				<div class="overflow-x-auto rounded-xl border border-[#D5E2DC]">
					<table class="w-full border-collapse text-left text-xs">
						<thead class="bg-[#1C2B25] text-white">
							<tr>
								<th class="px-3 py-2">Category</th>
								<th class="px-3 py-2">Item</th>
								<th class="px-3 py-2">Variant</th>
								<th class="px-3 py-2 text-right">Sell (inc VAT)</th>
								<th class="px-3 py-2 text-right">Est. Cost</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-[#D5E2DC] bg-white">
							{#each menuPreview.sampleRows as row}
								<tr>
									<td class="px-3 py-1.5 text-[#3E6B58]">{row.category}</td>
									<td class="px-3 py-1.5 font-medium">{row.item}</td>
									<td class="px-3 py-1.5 text-[#748A80]">{row.variant || '—'}</td>
									<td class="px-3 py-1.5 text-right">£{row.menuPriceIncVat.toFixed(2)}</td>
									<td class="px-3 py-1.5 text-right">£{row.estIngredientCost.toFixed(2)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>
	{/if}
</div>
