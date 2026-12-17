<script lang="ts">
	import { AlertTriangle, CheckCircle2, FileText, Plus, Trash2, X } from '@lucide/svelte';
	import { parseNumeric, round2 } from '#lib/domain/calculations';
	import { validateInvoiceTotals } from '#lib/domain/procurement';
	import { formatGBP } from '#lib/format';

	interface EditableLine {
		id?: string;
		supplierSku: string;
		rawDescription: string;
		inventoryItemId: string | null;
		quantity: number;
		packDescription: string;
		packUnits: number;
		baseUnit: string;
		unitPriceGbp: number;
		vatRatePct: number;
		lineTotalGbp: number;
		shortDeliveredQty: number;
		damagedQty: number;
		priceDeltaPct: number | null;
		notes: string;
	}

	interface Props {
		invoice: {
			id: string;
			branchId: string;
			supplierId: string | null;
			supplierNameRaw: string;
			invoiceNumber: string;
			invoiceDate: string | null;
			dueDate: string | null;
			isCreditNote: boolean;
			status: string;
			netTotalGbp: string;
			vatTotalGbp: string;
			grossTotalGbp: string;
			dextNetGbp: string | null;
			cooksafeTempC: string | null;
			cooksafeStatus: string;
			cooksafeNotes: string;
			creditNoteNeededGbp: string;
			creditNoteNotes: string;
			hasFile: boolean;
			mimeType: string | null;
			postedToWdbAt: Date | string | null;
			lines: Array<{
				id: string;
				supplierSku: string;
				rawDescription: string;
				inventoryItemId: string | null;
				quantity: string;
				packDescription: string;
				packUnits: string;
				baseUnit: string;
				unitPriceGbp: string;
				vatRatePct: string;
				lineTotalGbp: string;
				shortDeliveredQty: string;
				damagedQty: string;
				priceDeltaPct: string | null;
				notes: string;
			}>;
		};
		suppliers: ReadonlyArray<{ id: string; name: string }>;
		inventoryItems: ReadonlyArray<{ id: string; name: string }>;
		canVerify: boolean;
		onClose: () => void;
		onVerified: () => void;
	}

	let { invoice, suppliers, inventoryItems, canVerify, onClose, onVerified }: Props = $props();

	let supplierId = $state(invoice.supplierId ?? '');
	let supplierNameRaw = $state(invoice.supplierNameRaw ?? '');
	let invoiceNumber = $state(invoice.invoiceNumber ?? '');
	let invoiceDate = $state(invoice.invoiceDate ?? new Date().toISOString().slice(0, 10));
	let dueDate = $state(invoice.dueDate ?? '');
	let isCreditNote = $state(invoice.isCreditNote);
	let netTotalGbp = $state(parseNumeric(invoice.netTotalGbp));
	let vatTotalGbp = $state(parseNumeric(invoice.vatTotalGbp));
	let grossTotalGbp = $state(parseNumeric(invoice.grossTotalGbp));
	let cooksafeTempC = $state(invoice.cooksafeTempC ?? '');
	let cooksafeStatus = $state(invoice.cooksafeStatus || 'na');
	let cooksafeNotes = $state(invoice.cooksafeNotes || '');
	let creditNoteNeededGbp = $state(parseNumeric(invoice.creditNoteNeededGbp));
	let creditNoteNotes = $state(invoice.creditNoteNotes || '');
	let postToWdb = $state(!invoice.postedToWdbAt);
	let autoCreateCatalogueItems = $state(true);
	let saving = $state(false);
	let errorMsg = $state('');

	let lines = $state<EditableLine[]>(
		invoice.lines.map((l) => ({
			id: l.id,
			supplierSku: l.supplierSku || '',
			rawDescription: l.rawDescription || '',
			inventoryItemId: l.inventoryItemId,
			quantity: parseNumeric(l.quantity) || 1,
			packDescription: l.packDescription || '',
			packUnits: parseNumeric(l.packUnits) || 1,
			baseUnit: l.baseUnit || 'unit',
			unitPriceGbp: parseNumeric(l.unitPriceGbp),
			vatRatePct: parseNumeric(l.vatRatePct),
			lineTotalGbp: parseNumeric(l.lineTotalGbp),
			shortDeliveredQty: parseNumeric(l.shortDeliveredQty),
			damagedQty: parseNumeric(l.damagedQty),
			priceDeltaPct: l.priceDeltaPct != null ? parseNumeric(l.priceDeltaPct) : null,
			notes: l.notes || ''
		}))
	);

	const validation = $derived(
		validateInvoiceTotals({
			lines,
			netTotalGbp,
			vatTotalGbp,
			grossTotalGbp,
			dextNetGbp: invoice.dextNetGbp != null ? parseNumeric(invoice.dextNetGbp) : null
		})
	);

	function addLine() {
		lines = [
			...lines,
			{
				supplierSku: '',
				rawDescription: '',
				inventoryItemId: null,
				quantity: 1,
				packDescription: '',
				packUnits: 1,
				baseUnit: 'unit',
				unitPriceGbp: 0,
				vatRatePct: 0,
				lineTotalGbp: 0,
				shortDeliveredQty: 0,
				damagedQty: 0,
				priceDeltaPct: null,
				notes: ''
			}
		];
	}

	function removeLine(idx: number) {
		lines = lines.filter((_, i) => i !== idx);
	}

	function recalcLine(idx: number) {
		const l = lines[idx];
		if (!l) return;
		l.lineTotalGbp = round2(l.quantity * l.unitPriceGbp);
	}

	function syncTotalsFromLines() {
		const net = round2(lines.reduce((s, l) => s + (Number(l.lineTotalGbp) || 0), 0));
		const vat = round2(
			lines.reduce((s, l) => s + (Number(l.lineTotalGbp) || 0) * ((Number(l.vatRatePct) || 0) / 100), 0)
		);
		netTotalGbp = net;
		vatTotalGbp = vat;
		grossTotalGbp = round2(net + vat);
	}

	async function handleVerify() {
		saving = true;
		errorMsg = '';
		try {
			const fd = new FormData();
			fd.set(
				'payload',
				JSON.stringify({
					invoiceId: invoice.id,
					supplierId: supplierId || null,
					supplierNameRaw,
					invoiceNumber,
					invoiceDate,
					dueDate: dueDate || null,
					isCreditNote,
					netTotalGbp,
					vatTotalGbp,
					grossTotalGbp,
					cooksafeTempC: cooksafeTempC.trim() !== '' ? Number(cooksafeTempC) : null,
					cooksafeStatus,
					cooksafeNotes,
					creditNoteNeededGbp,
					creditNoteNotes,
					postToWdb,
					autoCreateCatalogueItems,
					lines: lines.filter((l) => l.rawDescription.trim().length > 0)
				})
			);
			const res = await fetch('?/verifyInvoice', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok || json.type === 'failure') {
				errorMsg = json?.data?.error || 'Failed to verify invoice.';
				return;
			}
			onVerified();
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Network error saving verification.';
		} finally {
			saving = false;
		}
	}
</script>

<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-5">
	<div
		class="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#D5E2DC] bg-[#F2F6F4] shadow-2xl"
	>
		<!-- Header -->
		<div class="flex items-center justify-between bg-[#17231E] px-5 py-3.5 text-white">
			<div>
				<p class="text-[11px] font-semibold tracking-wider text-[#C9E0D3] uppercase">
					Invoice & Delivery Verification
				</p>
				<h2 class="text-base font-bold">
					{supplierNameRaw || 'Supplier Invoice'} {invoiceNumber ? `· #${invoiceNumber}` : ''}
				</h2>
			</div>
			<button
				type="button"
				onclick={onClose}
				class="rounded-lg p-1.5 text-[#C9E0D3] hover:bg-white/10 hover:text-white"
				aria-label="Close"
			>
				<X class="size-5" />
			</button>
		</div>

		<!-- Body -->
		<div class="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
			<!-- Document Preview -->
			{#if invoice.hasFile}
				<div class="flex flex-col rounded-xl border border-[#D5E2DC] bg-white p-3 lg:col-span-4">
					<div class="mb-2 flex items-center justify-between">
						<span class="flex items-center gap-1.5 text-xs font-semibold text-[#3E6B58]">
							<FileText class="size-4" /> Original Document
						</span>
						<a
							href={`/api/procurement/invoices/${invoice.id}/file`}
							target="_blank"
							class="text-xs font-medium text-[#2E6F56] underline"
						>
							Open full screen
						</a>
					</div>
					{#if invoice.mimeType === 'application/pdf'}
						<iframe
							src={`/api/procurement/invoices/${invoice.id}/file`}
							title="Invoice PDF"
							class="h-[460px] w-full rounded-lg border border-[#D5E2DC]"
						></iframe>
					{:else}
						<img
							src={`/api/procurement/invoices/${invoice.id}/file`}
							alt="Captured supplier invoice"
							class="max-h-[480px] w-full rounded-lg border border-[#D5E2DC] object-contain bg-[#F4F8F6]"
						/>
					{/if}
				</div>
			{/if}

			<!-- Editable Verification Form -->
			<div class="space-y-4 {invoice.hasFile ? 'lg:col-span-8' : 'lg:col-span-12'}">
				{#if errorMsg}
					<div class="rounded-lg border border-[#C0322B]/30 bg-[#FCEBEC] px-3.5 py-2.5 text-sm text-[#C0322B]">
						{errorMsg}
					</div>
				{/if}

				{#if validation.warnings.length > 0}
					<div class="rounded-xl border border-[#B86E08]/30 bg-[#FEF4E2] p-3 text-xs text-[#7A4904]">
						<div class="flex items-center gap-1.5 font-semibold">
							<AlertTriangle class="size-4 shrink-0 text-[#B86E08]" />
							Cross-Check Notices
						</div>
						<ul class="mt-1 list-disc pl-5 space-y-0.5">
							{#each validation.warnings as w}
								<li>{w}</li>
							{/each}
						</ul>
					</div>
				{:else}
					<div class="flex items-center gap-2 rounded-xl border border-[#147852]/30 bg-[#E6F5EE] px-3.5 py-2 text-xs font-medium text-[#147852]">
						<CheckCircle2 class="size-4 shrink-0" />
						Totals balanced{invoice.dextNetGbp ? ' and matched to Dext CSV ground truth' : ''}.
					</div>
				{/if}

				<!-- Header Fields -->
				<div class="grid grid-cols-1 gap-3 rounded-xl border border-[#D5E2DC] bg-white p-4 sm:grid-cols-3">
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Matched Supplier
							<select
								bind:value={supplierId}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] px-2.5 py-1.5 text-sm text-[#17221D]"
							>
								<option value="">— Unmapped ({supplierNameRaw}) —</option>
								{#each suppliers as s (s.id)}
									<option value={s.id}>{s.name}</option>
								{/each}
							</select>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Invoice #
							<input
								type="text"
								bind:value={invoiceNumber}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							/>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Invoice Date
							<input
								type="date"
								bind:value={invoiceDate}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							/>
						</label>
					</div>

					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Net (£)
							<input
								type="number"
								step="0.01"
								bind:value={netTotalGbp}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm font-semibold"
							/>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							VAT (£)
							<input
								type="number"
								step="0.01"
								bind:value={vatTotalGbp}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							/>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Gross (£)
							<input
								type="number"
								step="0.01"
								bind:value={grossTotalGbp}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm font-bold"
							/>
						</label>
					</div>

					<!-- CookSafe & Credit Note Row -->
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							CookSafe Temp (°C)
							<input
								type="number"
								step="0.1"
								placeholder="e.g. 3.4"
								bind:value={cooksafeTempC}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							/>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#4C6158] uppercase">
							Delivery Check
							<select
								bind:value={cooksafeStatus}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							>
								<option value="na">N/A (Ambient / Dry)</option>
								<option value="pass">Pass (≤5°C / Intact)</option>
								<option value="caution">Caution (5–8°C)</option>
								<option value="rejected">Rejected (&gt;8°C / Damaged)</option>
							</select>
						</label>
					</div>
					<div>
						<label class="block text-[11px] font-semibold text-[#C0322B] uppercase">
							Credit Note Needed (£)
							<input
								type="number"
								step="0.01"
								min="0"
								bind:value={creditNoteNeededGbp}
								class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-sm"
							/>
						</label>
					</div>
				</div>

				<!-- Line Items Table -->
				<div class="rounded-xl border border-[#D5E2DC] bg-white p-3.5">
					<div class="mb-2.5 flex flex-wrap items-center justify-between gap-2">
						<div>
							<h3 class="text-sm font-bold text-[#17221D]">
								Line Items ({lines.length})
							</h3>
							<p class="text-xs text-[#4C6158]">
								Confirming lines trains your supplier SKU aliases & logs unit price history.
							</p>
						</div>
						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={syncTotalsFromLines}
								class="rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] px-2.5 py-1 text-xs font-medium text-[#2E6F56] hover:bg-[#EAF2EE]"
							>
								Sum Lines → Totals
							</button>
							<button
								type="button"
								onclick={addLine}
								class="inline-flex items-center gap-1 rounded-lg bg-[#2E6F56] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#235844]"
							>
								<Plus class="size-3.5" /> Add Line
							</button>
						</div>
					</div>

					<div class="overflow-x-auto">
						<table class="w-full text-xs">
							<thead>
								<tr class="border-b border-[#D5E2DC] bg-[#F4F8F6] text-left text-[11px] font-semibold text-[#4C6158] uppercase">
									<th class="px-2 py-2">SKU</th>
									<th class="px-2 py-2">Description</th>
									<th class="px-2 py-2">Catalogue Link</th>
									<th class="px-2 py-2">Pack</th>
									<th class="px-2 py-2 text-right">Qty</th>
									<th class="px-2 py-2 text-right">Unit £</th>
									<th class="px-2 py-2 text-right">VAT%</th>
									<th class="px-2 py-2 text-right">Total £</th>
									<th class="px-2 py-2 text-right">Short</th>
									<th class="px-2 py-2"></th>
								</tr>
							</thead>
							<tbody class="divide-y divide-[#D5E2DC]">
								{#each lines as line, idx}
									<tr class="hover:bg-[#F4F8F6]/60">
										<td class="px-1.5 py-1.5">
											<input
												type="text"
												bind:value={line.supplierSku}
												class="w-20 rounded border border-[#D5E2DC] px-1.5 py-1 font-mono text-xs"
											/>
										</td>
										<td class="px-1.5 py-1.5">
											<input
												type="text"
												bind:value={line.rawDescription}
												class="w-44 rounded border border-[#D5E2DC] px-1.5 py-1 text-xs font-medium"
											/>
											{#if line.priceDeltaPct !== null && line.priceDeltaPct >= 5}
												<span class="mt-0.5 inline-block rounded bg-[#FCEBEC] px-1.5 py-0.5 text-[10px] font-semibold text-[#C0322B]">
													+{line.priceDeltaPct.toFixed(1)}% vs avg
												</span>
											{/if}
										</td>
										<td class="px-1.5 py-1.5">
											<select
												bind:value={line.inventoryItemId}
												class="w-36 rounded border border-[#D5E2DC] bg-white px-1.5 py-1 text-xs"
											>
												<option value={null}>Auto / New Item</option>
												{#each inventoryItems as item (item.id)}
													<option value={item.id}>{item.name}</option>
												{/each}
											</select>
										</td>
										<td class="px-1.5 py-1.5">
											<input
												type="text"
												placeholder="6x1L"
												bind:value={line.packDescription}
												class="w-20 rounded border border-[#D5E2DC] px-1.5 py-1 text-xs"
											/>
										</td>
										<td class="px-1.5 py-1.5 text-right">
											<input
												type="number"
												step="0.5"
												bind:value={line.quantity}
												oninput={() => recalcLine(idx)}
												class="w-14 rounded border border-[#D5E2DC] px-1.5 py-1 text-right text-xs"
											/>
										</td>
										<td class="px-1.5 py-1.5 text-right">
											<input
												type="number"
												step="0.01"
												bind:value={line.unitPriceGbp}
												oninput={() => recalcLine(idx)}
												class="w-18 rounded border border-[#D5E2DC] px-1.5 py-1 text-right text-xs"
											/>
										</td>
										<td class="px-1.5 py-1.5 text-right">
											<input
												type="number"
												step="5"
												bind:value={line.vatRatePct}
												class="w-12 rounded border border-[#D5E2DC] px-1.5 py-1 text-right text-xs"
											/>
										</td>
										<td class="px-1.5 py-1.5 text-right">
											<input
												type="number"
												step="0.01"
												bind:value={line.lineTotalGbp}
												class="w-20 rounded border border-[#D5E2DC] px-1.5 py-1 text-right text-xs font-semibold"
											/>
										</td>
										<td class="px-1.5 py-1.5 text-right">
											<input
												type="number"
												step="0.5"
												min="0"
												bind:value={line.shortDeliveredQty}
												class="w-12 rounded border border-[#D5E2DC] px-1.5 py-1 text-right text-xs"
											/>
										</td>
										<td class="px-1 py-1.5 text-right">
											<button
												type="button"
												onclick={() => removeLine(idx)}
												class="rounded p-1 text-[#748A80] hover:bg-[#FCEBEC] hover:text-[#C0322B]"
												aria-label="Remove line"
											>
												<Trash2 class="size-3.5" />
											</button>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>

				<!-- Posting Options -->
				<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D5E2DC] bg-[#EAF2EE] px-4 py-3 text-xs">
					<div class="flex flex-wrap items-center gap-4">
						<label class="flex items-center gap-2 font-medium text-[#17221D]">
							<input type="checkbox" bind:checked={postToWdb} class="rounded accent-[#2E6F56]" />
							Auto-post net total ({formatGBP(netTotalGbp)}) to WDB Goods Received
						</label>
						<label class="flex items-center gap-2 font-medium text-[#17221D]">
							<input
								type="checkbox"
								bind:checked={autoCreateCatalogueItems}
								class="rounded accent-[#2E6F56]"
							/>
							Auto-create unmapped lines in Stock Catalogue
						</label>
						<label class="flex items-center gap-2 font-medium text-[#17221D]">
							<input type="checkbox" bind:checked={isCreditNote} class="rounded accent-[#2E6F56]" />
							Credit Note
						</label>
					</div>
				</div>
			</div>
		</div>

		<!-- Footer -->
		<div class="flex items-center justify-between border-t border-[#D5E2DC] bg-white px-5 py-3">
			<button
				type="button"
				onclick={onClose}
				class="rounded-lg border border-[#D5E2DC] px-4 py-2 text-sm font-medium text-[#4C6158] hover:bg-[#F4F8F6]"
			>
				Cancel
			</button>
			{#if canVerify}
				<button
					type="button"
					disabled={saving}
					onclick={handleVerify}
					class="inline-flex items-center gap-2 rounded-lg bg-[#2E6F56] px-5 py-2 text-sm font-semibold text-white hover:bg-[#235844] disabled:opacity-50"
				>
					<CheckCircle2 class="size-4" />
					{saving ? 'Posting…' : 'Verify & Post Invoice'}
				</button>
			{/if}
		</div>
	</div>
</div>
