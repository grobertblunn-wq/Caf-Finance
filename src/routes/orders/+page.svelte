<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		AlertTriangle,
		Camera,
		CheckCircle2,
		ClipboardCopy,
		Download,
		FileArchive,
		FileText,
		MessageSquare,
		PackageCheck,
		Plus,
		Printer,
		RefreshCw,
		ShoppingCart,
		Thermometer,
		Truck,
		Upload
	} from '@lucide/svelte';
	import { parseNumeric, round2 } from '#lib/domain/calculations';
	import {
		computeDemandSuggestion,
		formatOrderAsPortalCsv,
		formatOrderForWhatsApp
	} from '#lib/domain/procurement';
	import { DAY_KEYS, type DayKey } from '#lib/domain/types';
	import { formatGBP } from '#lib/format';
	import type { PageData } from './$types';
	import InvoiceVerifyDialog from './_components/InvoiceVerifyDialog.svelte';

	let { data }: { data: PageData } = $props();

	type TabKey = 'deliveries' | 'order_pad' | 'dext_import' | 'suppliers';
	let activeTab = $state<TabKey>('deliveries');

	// =========================================================================
	// Tab 1: Snap Delivery / Invoice Capture
	// =========================================================================
	let selectedFiles = $state<File[]>([]);
	let linkedPoId = $state('');
	let cooksafeTempC = $state('');
	let cooksafeStatus = $state<'na' | 'pass' | 'caution' | 'rejected'>('na');
	let cooksafeNotes = $state('');
	let scanning = $state(false);
	let scanMessage = $state('');
	let scanError = $state('');
	let verifyingInvoiceId = $state<string | null>(null);

	const verifyingInvoice = $derived(
		data.dashboard.invoices.find((i) => i.id === verifyingInvoiceId) ?? null
	);

	const openOrders = $derived(
		data.dashboard.orders.filter((o) => o.status === 'sent' || o.status === 'approved' || o.status === 'draft')
	);

	async function compressImageIfNeeded(file: File): Promise<File> {
		if (!file.type.startsWith('image/') || file.size < 450_000) return file;
		return new Promise((resolve) => {
			const img = new Image();
			const url = URL.createObjectURL(file);
			img.onload = () => {
				URL.revokeObjectURL(url);
				const maxW = 1400;
				const scale = img.width > maxW ? maxW / img.width : 1;
				const canvas = document.createElement('canvas');
				canvas.width = Math.round(img.width * scale);
				canvas.height = Math.round(img.height * scale);
				const ctx = canvas.getContext('2d');
				if (!ctx) return resolve(file);
				ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
				canvas.toBlob(
					(blob) => {
						if (!blob) return resolve(file);
						resolve(
							new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })
						);
					},
					'image/jpeg',
					0.78
				);
			};
			img.onerror = () => {
				URL.revokeObjectURL(url);
				resolve(file);
			};
			img.src = url;
		});
	}

	function handleDeliveryFiles(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		if (!input.files) return;
		selectedFiles = [...selectedFiles, ...Array.from(input.files)].slice(0, 6);
		input.value = '';
	}

	async function submitDeliveryScan() {
		if (selectedFiles.length === 0) return;
		scanning = true;
		scanError = '';
		scanMessage = '';
		try {
			const fd = new FormData();
			fd.set('branchId', data.branchId);
			if (linkedPoId) fd.set('purchaseOrderId', linkedPoId);
			if (cooksafeTempC.trim()) fd.set('cooksafeTempC', cooksafeTempC.trim());
			fd.set('cooksafeStatus', cooksafeStatus);
			fd.set('cooksafeNotes', cooksafeNotes);
			fd.set('source', 'camera');

			for (const file of selectedFiles) {
				const compressed = await compressImageIfNeeded(file);
				fd.append('files', compressed);
			}

			const res = await fetch('/api/procurement/scan-delivery', { method: 'POST', body: fd });
			const result = await res.json();
			if (!res.ok) {
				scanError = result.error || 'Scan failed.';
				return;
			}
			if (result.duplicate) {
				scanMessage = `Duplicate file detected — already loaded as invoice ${result.invoiceNumber || result.invoiceId.slice(0, 8)}.`;
			} else {
				scanMessage = `Extracted ${result.scanned?.lines?.length ?? 0} line items — open verification below to confirm & post.`;
				selectedFiles = [];
				cooksafeTempC = '';
				cooksafeNotes = '';
				await invalidateAll();
				if (result.invoiceId) verifyingInvoiceId = result.invoiceId;
			}
		} catch (err) {
			scanError = err instanceof Error ? err.message : 'Network error scanning delivery.';
		} finally {
			scanning = false;
		}
	}

	// =========================================================================
	// Tab 2: Smart Order Pad (Hybrid Stock-Take + Velocity)
	// =========================================================================
	let selectedSupplierId = $state(data.dashboard.suppliers[0]?.id ?? '');
	let expectedDeliveryDate = $state(
		new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
	);
	let orderNotes = $state('');
	let orderQtyOverrides = $state<Record<string, number>>({});
	let spotCountInputs = $state<Record<string, string>>({});
	let adHocLines = $state<
		Array<{ supplierSku: string; itemName: string; packDescription: string; orderedQty: number; unitPriceGbp: number; vatRatePct: number }>
	>([]);
	let savingOrder = $state(false);
	let orderFeedback = $state('');
	let copyNotice = $state('');

	const activeSupplier = $derived(
		data.dashboard.suppliers.find((s) => s.id === selectedSupplierId) ?? null
	);

	const supplierSuggestions = $derived.by(() => {
		const base = data.dashboard.suggestions.filter((s) => s.supplierId === selectedSupplierId);
		return base.map((item) => {
			const spotRaw = spotCountInputs[item.inventoryItemId];
			const spotNum =
				spotRaw !== undefined && spotRaw.trim() !== '' && Number.isFinite(Number(spotRaw))
					? Number(spotRaw)
					: null;
			if (spotNum === null) return item;
			return computeDemandSuggestion({
				inventoryItemId: item.inventoryItemId,
				supplierProductId: item.supplierProductId,
				supplierId: item.supplierId,
				supplierSku: item.supplierSku,
				itemName: item.itemName,
				packDescription: item.packDescription,
				baseUnit: item.baseUnit,
				packUnits: 1,
				unitPriceGbp: item.unitPriceGbp,
				vatRatePct: item.vatRatePct,
				parLevel: item.parLevel,
				reorderPoint: 0,
				currentQty: item.estOnHand,
				lastCountedAt: new Date(),
				deliveriesSinceCount: 0,
				wastageSinceCount: 0,
				avgDailyUsage: item.daysOfCover && item.daysOfCover > 0 ? item.estOnHand / item.daysOfCover : 0,
				rollingWeeklyOrderQty: item.suggestedQty,
				salesScaleFactor: data.dashboard.salesScaleFactor,
				leadTimeDays: activeSupplier?.leadTimeDays ?? 1,
				spotCountQty: spotNum
			});
		});
	});

	function getLineOrderQty(invId: string, suggested: number): number {
		return orderQtyOverrides[invId] !== undefined ? orderQtyOverrides[invId] : suggested;
	}

	function setLineOrderQty(invId: string, qty: number) {
		orderQtyOverrides = { ...orderQtyOverrides, [invId]: Math.max(0, round2(qty)) };
	}

	const draftOrderLines = $derived.by(() => {
		const catalogueLines = supplierSuggestions
			.map((s) => {
				const orderedQty = getLineOrderQty(s.inventoryItemId, s.suggestedQty);
				const spotRaw = spotCountInputs[s.inventoryItemId];
				const spotCountQty =
					spotRaw !== undefined && spotRaw.trim() !== '' && Number.isFinite(Number(spotRaw))
						? Number(spotRaw)
						: null;
				return {
					inventoryItemId: s.inventoryItemId,
					supplierProductId: s.supplierProductId,
					supplierSku: s.supplierSku,
					itemName: s.itemName,
					packDescription: s.packDescription,
					orderedQty,
					unitPriceGbp: s.unitPriceGbp,
					vatRatePct: s.vatRatePct,
					lineTotalGbp: round2(orderedQty * s.unitPriceGbp),
					suggestedQty: s.suggestedQty,
					spotCountQty,
					estimationBasis: s.basis
				};
			})
			.filter((l) => l.orderedQty > 0);

		const customLines = adHocLines
			.filter((l) => l.itemName.trim() && l.orderedQty > 0)
			.map((l) => ({
				inventoryItemId: null as string | null,
				supplierProductId: null as string | null,
				supplierSku: l.supplierSku,
				itemName: l.itemName.trim(),
				packDescription: l.packDescription,
				orderedQty: l.orderedQty,
				unitPriceGbp: l.unitPriceGbp,
				vatRatePct: l.vatRatePct,
				lineTotalGbp: round2(l.orderedQty * l.unitPriceGbp),
				suggestedQty: null as number | null,
				spotCountQty: null as number | null,
				estimationBasis: 'manual'
			}));

		return [...catalogueLines, ...customLines];
	});

	const draftNetTotal = $derived(
		round2(draftOrderLines.reduce((sum, l) => sum + l.lineTotalGbp, 0))
	);
	const movTarget = $derived(parseNumeric(activeSupplier?.minOrderValueGbp ?? 0));
	const movPct = $derived(movTarget > 0 ? Math.min(100, Math.round((draftNetTotal / movTarget) * 100)) : 100);

	async function saveSpotCount(inventoryItemId: string) {
		const raw = spotCountInputs[inventoryItemId];
		if (!raw || !Number.isFinite(Number(raw))) return;
		const fd = new FormData();
		fd.set('branchId', data.branchId);
		fd.set('inventoryItemId', inventoryItemId);
		fd.set('countedQty', raw);
		await fetch('?/spotCount', { method: 'POST', body: fd });
		await invalidateAll();
	}

	async function createOrder(markAsSent: boolean) {
		if (!activeSupplier || draftOrderLines.length === 0) return;
		savingOrder = true;
		orderFeedback = '';
		try {
			const fd = new FormData();
			fd.set(
				'payload',
				JSON.stringify({
					branchId: data.branchId,
					supplierId: activeSupplier.id,
					dispatchChannel: activeSupplier.orderingChannel || 'whatsapp',
					expectedDeliveryDate,
					notes: orderNotes,
					markAsSent,
					lines: draftOrderLines
				})
			);
			const res = await fetch('?/createOrder', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok || json.type === 'failure') {
				orderFeedback = json?.data?.error || 'Could not create order.';
				return;
			}
			orderFeedback = `Order created (${markAsSent ? 'Sent' : 'Draft'}).`;
			adHocLines = [];
			orderQtyOverrides = {};
			orderNotes = '';
			await invalidateAll();
		} finally {
			savingOrder = false;
		}
	}

	function copyOrderWhatsApp(poNumber: string, lines: typeof draftOrderLines) {
		if (!activeSupplier) return;
		const formatted = formatOrderForWhatsApp({
			poNumber,
			orgName: 'Spill The Beans',
			branchName: data.branch?.name ?? data.branchId,
			branchAddress: data.branch?.premises || data.branch?.location || '',
			supplierName: activeSupplier.name,
			accountRef: activeSupplier.accountRefs?.[data.branchId] || '',
			expectedDeliveryDate,
			notes: orderNotes,
			lines,
			phone: activeSupplier.orderPhone
		});
		navigator.clipboard?.writeText(formatted.text);
		copyNotice = 'Order text copied to clipboard!';
		setTimeout(() => (copyNotice = ''), 3000);
	}

	function openOrderWhatsApp(poNumber: string, lines: typeof draftOrderLines) {
		if (!activeSupplier) return;
		const formatted = formatOrderForWhatsApp({
			poNumber,
			orgName: 'Spill The Beans',
			branchName: data.branch?.name ?? data.branchId,
			branchAddress: data.branch?.premises || data.branch?.location || '',
			supplierName: activeSupplier.name,
			accountRef: activeSupplier.accountRefs?.[data.branchId] || '',
			expectedDeliveryDate,
			notes: orderNotes,
			lines,
			phone: activeSupplier.orderPhone
		});
		if (formatted.waUrl) window.open(formatted.waUrl, '_blank', 'noopener');
	}

	function downloadPortalCsv(poNumber: string, lines: typeof draftOrderLines) {
		const csv = formatOrderAsPortalCsv({ poNumber, lines });
		const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${poNumber}_${(activeSupplier?.name || 'supplier').replace(/\s+/g, '_')}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	}

	// =========================================================================
	// Tab 3: Dext Bulk Import
	// =========================================================================
	let dextCsvFile = $state<File | null>(null);
	let dextZipFile = $state<File | null>(null);
	let importingDext = $state(false);
	let dextResult = $state<{
		csvRowsParsed: number;
		zipFilesFound: number;
		importedCount: number;
		duplicateCount: number;
		ocrProcessedCount: number;
		queuedCount: number;
	} | null>(null);
	let dextError = $state('');
	let processingQueue = $state(false);
	let queueMessage = $state('');

	async function runDextImport() {
		if (!dextCsvFile && !dextZipFile) return;
		importingDext = true;
		dextError = '';
		dextResult = null;
		try {
			const fd = new FormData();
			fd.set('branchId', data.branchId);
			if (dextCsvFile) fd.set('csvFile', dextCsvFile);
			if (dextZipFile) fd.set('zipFile', dextZipFile);
			fd.set('runImmediateOcrCount', '2');
			const res = await fetch('/api/procurement/dext-import', { method: 'POST', body: fd });
			const json = await res.json();
			if (!res.ok) {
				dextError = json.error || 'Dext import failed.';
				return;
			}
			dextResult = json.summary;
			dextCsvFile = null;
			dextZipFile = null;
			await invalidateAll();
		} catch (err) {
			dextError = err instanceof Error ? err.message : 'Network error during Dext import.';
		} finally {
			importingDext = false;
		}
	}

	async function runQueueBatch() {
		processingQueue = true;
		queueMessage = '';
		try {
			const res = await fetch('/api/procurement/process-queue', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ branchId: data.branchId, limit: 5 })
			});
			const json = await res.json();
			if (!res.ok) {
				queueMessage = json.error || 'Queue batch failed.';
				return;
			}
			queueMessage = `Processed ${json.result.processed} queued invoice(s)${json.result.failed ? ` (${json.result.failed} fell back to manual review)` : ''}.`;
			await invalidateAll();
		} finally {
			processingQueue = false;
		}
	}

	// =========================================================================
	// Tab 4: Suppliers & Aliases Editor
	// =========================================================================
	let editingSupplierId = $state<string | null>(null);
	let supChannel = $state('whatsapp');
	let supContact = $state('');
	let supPhone = $state('');
	let supPortalUrl = $state('');
	let supCutoff = $state('');
	let supLeadTime = $state(1);
	let supMov = $state(0);
	let supTerms = $state(30);
	let supDeliveryDays = $state<DayKey[]>([]);
	let supAccountRef = $state('');
	let supNotes = $state('');
	let newAliasText = $state('');
	let savingSupplier = $state(false);

	function startEditSupplier(s: (typeof data.dashboard.suppliers)[number]) {
		editingSupplierId = s.id;
		supChannel = s.orderingChannel || 'whatsapp';
		supContact = s.orderContactName || '';
		supPhone = s.orderPhone || '';
		supPortalUrl = s.portalUrl || '';
		supCutoff = s.cutoffTime || '';
		supLeadTime = s.leadTimeDays ?? 1;
		supMov = parseNumeric(s.minOrderValueGbp);
		supTerms = s.paymentTermsDays ?? 30;
		supDeliveryDays = [...(s.deliveryDays ?? [])];
		supAccountRef = s.accountRefs?.[data.branchId] || '';
		supNotes = s.notes || '';
		newAliasText = '';
	}

	function toggleDeliveryDay(day: DayKey) {
		supDeliveryDays = supDeliveryDays.includes(day)
			? supDeliveryDays.filter((d) => d !== day)
			: [...supDeliveryDays, day];
	}

	async function saveSupplierProfile() {
		if (!editingSupplierId) return;
		const existing = data.dashboard.suppliers.find((s) => s.id === editingSupplierId);
		savingSupplier = true;
		try {
			const fd = new FormData();
			fd.set('supplierId', editingSupplierId);
			fd.set('orderingChannel', supChannel);
			fd.set('orderContactName', supContact);
			fd.set('orderPhone', supPhone);
			fd.set('portalUrl', supPortalUrl);
			fd.set('cutoffTime', supCutoff);
			fd.set('leadTimeDays', String(supLeadTime));
			fd.set('minOrderValueGbp', String(supMov));
			fd.set('paymentTermsDays', String(supTerms));
			fd.set('deliveryDays', JSON.stringify(supDeliveryDays));
			fd.set(
				'accountRefs',
				JSON.stringify({ ...(existing?.accountRefs ?? {}), [data.branchId]: supAccountRef.trim() })
			);
			fd.set('notes', supNotes);
			await fetch('?/updateSupplier', { method: 'POST', body: fd });
			editingSupplierId = null;
			await invalidateAll();
		} finally {
			savingSupplier = false;
		}
	}

	async function addAlias(supplierId: string) {
		if (!newAliasText.trim()) return;
		const fd = new FormData();
		fd.set('supplierId', supplierId);
		fd.set('aliasName', newAliasText.trim());
		await fetch('?/addSupplierAlias', { method: 'POST', body: fd });
		newAliasText = '';
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>Deliveries, Invoices & Orders · Spill The Beans</title>
</svelte:head>

<div class="space-y-5">
	<!-- Deep Espresso-Pine Hero Banner -->
	<div
		class="rounded-2xl bg-gradient-to-r from-[#17231E] via-[#23372F] to-[#2E4A3E] p-5 text-white shadow-sm"
	>
		<div class="flex flex-wrap items-center justify-between gap-4">
			<div>
				<p class="text-[11px] font-semibold tracking-widest text-[#C9E0D3] uppercase">
					Procure-to-Pay · {data.branch?.name ?? data.branchId}
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight">Deliveries, Invoices & Smart Orders</h1>
				<p class="mt-1 text-sm text-[#D7EFE3]">
					Snap delivery invoices at the back door, import Dext history, track unit price drift, and generate data-backed orders.
				</p>
			</div>

			<!-- Quick KPI Strip -->
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/80 px-3 py-2">
					<p class="text-[10px] font-semibold text-[#C9E0D3] uppercase">Needs Review</p>
					<p class="mt-0.5 text-lg font-bold">{data.dashboard.kpis.needsReviewCount}</p>
				</div>
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/80 px-3 py-2">
					<p class="text-[10px] font-semibold text-[#C9E0D3] uppercase">Open Orders</p>
					<p class="mt-0.5 text-lg font-bold">{data.dashboard.kpis.openOrdersCount}</p>
				</div>
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/80 px-3 py-2">
					<p class="text-[10px] font-semibold text-[#C9E0D3] uppercase">Credit Owed</p>
					<p class="mt-0.5 text-lg font-bold">
						{formatGBP(data.dashboard.kpis.creditNotesOwedGbp)}
					</p>
				</div>
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/80 px-3 py-2">
					<p class="text-[10px] font-semibold text-[#C9E0D3] uppercase">Price Alerts</p>
					<p class="mt-0.5 text-lg font-bold">{data.dashboard.kpis.priceAlertsCount}</p>
				</div>
			</div>
		</div>
	</div>

	<!-- Navigation Tabs -->
	<div class="flex flex-wrap gap-2 border-b border-[#D5E2DC] pb-2">
		<button
			type="button"
			onclick={() => (activeTab = 'deliveries')}
			class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab === 'deliveries'
				? 'bg-[#2E6F56] text-white shadow-sm'
				: 'bg-white text-[#4C6158] hover:bg-[#EAF2EE]'}"
		>
			<Truck class="size-4" />
			Deliveries & Invoices
			{#if data.dashboard.kpis.needsReviewCount > 0}
				<span class="rounded-full bg-white/20 px-1.5 py-0.5 text-xs">
					{data.dashboard.kpis.needsReviewCount}
				</span>
			{/if}
		</button>

		{#if data.perms.canCreateOrder}
			<button
				type="button"
				onclick={() => (activeTab = 'order_pad')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab === 'order_pad'
					? 'bg-[#2E6F56] text-white shadow-sm'
					: 'bg-white text-[#4C6158] hover:bg-[#EAF2EE]'}"
			>
				<ShoppingCart class="size-4" />
				Smart Order Pad
			</button>
		{/if}

		{#if data.perms.canImportHistory}
			<button
				type="button"
				onclick={() => (activeTab = 'dext_import')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab === 'dext_import'
					? 'bg-[#2E6F56] text-white shadow-sm'
					: 'bg-white text-[#4C6158] hover:bg-[#EAF2EE]'}"
			>
				<FileArchive class="size-4" />
				Dext Bulk Import
				{#if data.dashboard.kpis.pendingQueueCount > 0}
					<span class="rounded-full bg-[#FEF4E2] px-1.5 py-0.5 text-xs text-[#B86E08]">
						{data.dashboard.kpis.pendingQueueCount} queued
					</span>
				{/if}
			</button>
		{/if}

		{#if data.perms.canManageCatalogue}
			<button
				type="button"
				onclick={() => (activeTab = 'suppliers')}
				class="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition {activeTab === 'suppliers'
					? 'bg-[#2E6F56] text-white shadow-sm'
					: 'bg-white text-[#4C6158] hover:bg-[#EAF2EE]'}"
			>
				<PackageCheck class="size-4" />
				Suppliers & Aliases ({data.dashboard.suppliers.length})
			</button>
		{/if}
	</div>

	<!-- ===================================================================== -->
	<!-- TAB 1: DELIVERIES & INVOICES                                          -->
	<!-- ===================================================================== -->
	{#if activeTab === 'deliveries'}
		<div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
			<!-- Left: Mobile Snap Delivery Card -->
			{#if data.perms.canReceive}
				<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs lg:col-span-5">
					<div class="flex items-center gap-2 text-[#2E6F56]">
						<Camera class="size-5" />
						<h2 class="text-base font-bold text-[#17221D]">Snap Delivery / Upload Invoice</h2>
					</div>
					<p class="mt-1 text-xs text-[#4C6158]">
						Photograph 1–6 pages of a delivery note or upload a supplier PDF. Gemini Vision extracts every line item and checks prices against history.
					</p>

					<div class="mt-4 space-y-3">
						<div class="grid grid-cols-2 gap-2.5">
							<label
								class="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#7BB59D] bg-[#EAF2EE] px-3 py-4 text-center hover:bg-[#DDECE4]"
							>
								<Camera class="size-5 text-[#2E6F56]" />
								<span class="mt-1 text-xs font-semibold text-[#17221D]">Take Photo</span>
								<input
									type="file"
									accept="image/*"
									capture="environment"
									multiple
									onchange={handleDeliveryFiles}
									class="hidden"
								/>
							</label>

							<label
								class="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D5E2DC] bg-[#F4F8F6] px-3 py-4 text-center hover:bg-[#EAF2EE]"
							>
								<Upload class="size-5 text-[#3E6B58]" />
								<span class="mt-1 text-xs font-semibold text-[#17221D]">Upload PDF / Img</span>
								<input
									type="file"
									accept="image/*,application/pdf"
									multiple
									onchange={handleDeliveryFiles}
									class="hidden"
								/>
							</label>
						</div>

						{#if selectedFiles.length > 0}
							<div class="rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] p-2.5 text-xs">
								<div class="flex items-center justify-between font-semibold text-[#17221D]">
									<span>{selectedFiles.length} page(s) ready</span>
									<button
										type="button"
										onclick={() => (selectedFiles = [])}
										class="text-[#C0322B] hover:underline"
									>
										Clear
									</button>
								</div>
								<ul class="mt-1 space-y-0.5 text-[#4C6158]">
									{#each selectedFiles as f}
										<li class="truncate">• {f.name} ({Math.round(f.size / 1024)} KB)</li>
									{/each}
								</ul>
							</div>
						{/if}

						{#if openOrders.length > 0}
							<label class="block text-xs font-semibold text-[#4C6158]">
								Match to Open Purchase Order (optional)
								<select
									bind:value={linkedPoId}
									class="mt-1 w-full rounded-lg border border-[#D5E2DC] bg-white px-2.5 py-1.5 text-sm text-[#17221D]"
								>
									<option value="">— No PO linked —</option>
									{#each openOrders as po (po.id)}
										<option value={po.id}>
											{po.poNumber} · {po.supplierName} ({formatGBP(parseNumeric(po.estimatedGrossGbp))})
										</option>
									{/each}
								</select>
							</label>
						{/if}

						<!-- CookSafe Chilled/Frozen Delivery Check -->
						<div class="rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-3">
							<p class="flex items-center gap-1.5 text-xs font-semibold text-[#2E6F56]">
								<Thermometer class="size-4" /> CookSafe Delivery Check (Optional)
							</p>
							<div class="mt-2 grid grid-cols-2 gap-2">
								<input
									type="number"
									step="0.1"
									placeholder="Probe °C (e.g. 3.2)"
									bind:value={cooksafeTempC}
									class="rounded-lg border border-[#D5E2DC] bg-white px-2.5 py-1.5 text-xs"
								/>
								<select
									bind:value={cooksafeStatus}
									class="rounded-lg border border-[#D5E2DC] bg-white px-2 py-1.5 text-xs"
								>
									<option value="na">Ambient / N/A</option>
									<option value="pass">Pass (≤5°C)</option>
									<option value="caution">Caution (5–8°C)</option>
									<option value="rejected">Rejected</option>
								</select>
							</div>
						</div>

						{#if scanError}
							<p class="rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs text-[#C0322B]">{scanError}</p>
						{/if}
						{#if scanMessage}
							<p class="rounded-lg bg-[#E6F5EE] px-3 py-2 text-xs text-[#147852]">{scanMessage}</p>
						{/if}

						<button
							type="button"
							disabled={selectedFiles.length === 0 || scanning}
							onclick={submitDeliveryScan}
							class="w-full rounded-xl bg-[#2E6F56] py-2.5 text-sm font-semibold text-white hover:bg-[#235844] disabled:opacity-50"
						>
							{scanning ? 'Extracting Line Items with AI…' : 'Scan & Extract Invoice'}
						</button>
					</div>
				</div>
			{/if}

			<!-- Right: Price Alerts + Recent Invoices List -->
			<div class="space-y-4 {data.perms.canReceive ? 'lg:col-span-7' : 'lg:col-span-12'}">
				{#if data.dashboard.priceAlerts.length > 0}
					<div class="rounded-2xl border border-[#B86E08]/30 bg-[#FEF4E2] p-4">
						<div class="flex items-center gap-2 text-sm font-bold text-[#8A5104]">
							<AlertTriangle class="size-4 text-[#B86E08]" />
							Unit Price Creep Alerts (≥5% vs Prior Average)
						</div>
						<div class="mt-2 space-y-1.5">
							{#each data.dashboard.priceAlerts.slice(0, 5) as alert (alert.lineId)}
								<div class="flex items-center justify-between rounded-lg bg-white/80 px-3 py-1.5 text-xs">
									<div>
										<span class="font-semibold text-[#17221D]">{alert.itemDescription}</span>
										<span class="text-[#4C6158]"> · {alert.supplierName}</span>
									</div>
									<div class="flex items-center gap-2">
										<span class="font-semibold">{formatGBP(alert.unitPriceGbp)}</span>
										<span class="rounded-full bg-[#FCEBEC] px-2 py-0.5 font-bold text-[#C0322B]">
											+{alert.priceDeltaPct.toFixed(1)}%
										</span>
									</div>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<div class="rounded-2xl border border-[#D5E2DC] bg-white p-4 shadow-xs">
					<div class="mb-3 flex items-center justify-between">
						<h2 class="text-base font-bold text-[#17221D]">
							Recent Deliveries & Invoices ({data.dashboard.invoices.length})
						</h2>
					</div>

					{#if data.dashboard.invoices.length === 0}
						<div class="rounded-xl border border-dashed border-[#D5E2DC] bg-[#F4F8F6] p-8 text-center text-sm text-[#4C6158]">
							No supplier invoices loaded yet. Snap your first delivery on the left or import your Dext archive in the <strong>Dext Bulk Import</strong> tab.
						</div>
					{:else}
						<div class="overflow-x-auto">
							<table class="w-full text-xs">
								<thead>
									<tr class="border-b border-[#D5E2DC] bg-[#F4F8F6] text-left text-[11px] font-semibold text-[#4C6158] uppercase">
										<th class="px-2.5 py-2">Date</th>
										<th class="px-2.5 py-2">Supplier</th>
										<th class="px-2.5 py-2">Inv #</th>
										<th class="px-2.5 py-2 text-right">Gross</th>
										<th class="px-2.5 py-2">Lines</th>
										<th class="px-2.5 py-2">Status</th>
										<th class="px-2.5 py-2 text-right">Action</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-[#D5E2DC]">
									{#each data.dashboard.invoices as inv (inv.id)}
										<tr class="hover:bg-[#F4F8F6]">
											<td class="px-2.5 py-2 whitespace-nowrap text-[#4C6158]">
												{inv.invoiceDate || '—'}
											</td>
											<td class="px-2.5 py-2 font-semibold text-[#17221D]">
												{inv.supplierNameRaw}
												{#if inv.hasDiscrepancy}
													<span class="ml-1 rounded bg-[#FCEBEC] px-1.5 py-0.5 text-[10px] text-[#C0322B]">
														Discrepancy
													</span>
												{/if}
											</td>
											<td class="px-2.5 py-2 font-mono text-[#4C6158]">
												{inv.invoiceNumber || '—'}
											</td>
											<td class="px-2.5 py-2 text-right font-bold">
												{formatGBP(parseNumeric(inv.grossTotalGbp))}
											</td>
											<td class="px-2.5 py-2 text-[#4C6158]">{inv.lines.length}</td>
											<td class="px-2.5 py-2">
												{#if inv.status === 'posted' || inv.status === 'verified'}
													<span class="inline-flex items-center gap-1 rounded-full bg-[#E6F5EE] px-2 py-0.5 font-semibold text-[#147852]">
														<CheckCircle2 class="size-3" /> {inv.status === 'posted' ? 'Posted' : 'Verified'}
													</span>
												{:else if inv.status === 'pending'}
													<span class="rounded-full bg-[#E8F2FA] px-2 py-0.5 font-semibold text-[#225E8A]">
														Queued OCR
													</span>
												{:else}
													<span class="rounded-full bg-[#FEF4E2] px-2 py-0.5 font-semibold text-[#B86E08]">
														Needs Review
													</span>
												{/if}
											</td>
											<td class="px-2.5 py-2 text-right">
												<button
													type="button"
													onclick={() => (verifyingInvoiceId = inv.id)}
													class="rounded-lg border border-[#D5E2DC] bg-white px-2.5 py-1 font-semibold text-[#2E6F56] hover:bg-[#EAF2EE]"
												>
													{inv.status === 'needs_review' ? 'Verify' : 'Inspect'}
												</button>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			</div>
		</div>
	{/if}

	<!-- ===================================================================== -->
	<!-- TAB 2: SMART ORDER PAD (HYBRID STOCK-TAKE + VELOCITY)                 -->
	<!-- ===================================================================== -->
	{#if activeTab === 'order_pad'}
		<div class="space-y-5">
			<!-- Supplier Picker & Dispatch Strip -->
			<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs">
				<div class="grid grid-cols-1 gap-4 md:grid-cols-4">
					<div class="md:col-span-2">
						<label class="block text-xs font-semibold text-[#4C6158] uppercase">
							Select Supplier
							<select
								bind:value={selectedSupplierId}
								class="mt-1 w-full rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] px-3 py-2 text-sm font-semibold text-[#17221D]"
							>
								{#each data.dashboard.suppliers as s (s.id)}
									<option value={s.id}>
										{s.name} ({s.orderingChannel.toUpperCase()}{s.cutoffTime ? ` · Cut-off ${s.cutoffTime}` : ''})
									</option>
								{/each}
							</select>
						</label>
					</div>
					<div>
						<label class="block text-xs font-semibold text-[#4C6158] uppercase">
							Requested Delivery Date
							<input
								type="date"
								bind:value={expectedDeliveryDate}
								class="mt-1 w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm"
							/>
						</label>
					</div>
					<div>
						<p class="text-xs font-semibold text-[#4C6158] uppercase">Sales Velocity Scale</p>
						<div class="mt-1 flex items-center justify-between rounded-xl border border-[#D5E2DC] bg-[#EAF2EE] px-3 py-2 text-sm">
							<span class="font-bold text-[#17231E]">{Math.round(data.dashboard.salesScaleFactor * 100)}%</span>
							<span class="text-xs text-[#3E6B58]">vs 8-wk WDB avg</span>
						</div>
					</div>
				</div>

				{#if movTarget > 0}
					<div class="mt-4">
						<div class="flex items-center justify-between text-xs">
							<span class="font-medium text-[#4C6158]">
								Minimum Order Value ({formatGBP(movTarget)})
							</span>
							<span class="font-bold {draftNetTotal >= movTarget ? 'text-[#147852]' : 'text-[#B86E08]'}">
								{formatGBP(draftNetTotal)} ({movPct}%)
							</span>
						</div>
						<div class="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#EAF2EE]">
							<div
								class="h-full transition-all {draftNetTotal >= movTarget ? 'bg-[#147852]' : 'bg-[#B86E08]'}"
								style={`width: ${movPct}%`}
							></div>
						</div>
					</div>
				{/if}
			</div>

			<!-- Suggested Items Table -->
			<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs">
				<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 class="text-base font-bold text-[#17221D]">
							Suggested Order · {activeSupplier?.name ?? 'Supplier'}
						</h2>
						<p class="text-xs text-[#4C6158]">
							Uses your latest stock take when available, or rolling purchase & WDB sales velocity otherwise. Type a quick spot count on any row to recalculate instantly.
						</p>
					</div>
					<button
						type="button"
						onclick={() =>
							(adHocLines = [
								...adHocLines,
								{ supplierSku: '', itemName: '', packDescription: '', orderedQty: 1, unitPriceGbp: 0, vatRatePct: 0 }
							])}
						class="inline-flex items-center gap-1.5 rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] px-3 py-1.5 text-xs font-semibold text-[#2E6F56] hover:bg-[#EAF2EE]"
					>
						<Plus class="size-3.5" /> Add Ad-Hoc Item
					</button>
				</div>

				{#if supplierSuggestions.length === 0 && adHocLines.length === 0}
					<div class="rounded-xl border border-dashed border-[#D5E2DC] bg-[#F4F8F6] p-6 text-center text-sm text-[#4C6158]">
						No catalogue items linked to <strong>{activeSupplier?.name}</strong> yet. Verify an invoice from this supplier (or import from Dext) to auto-populate its items, or click <strong>Add Ad-Hoc Item</strong> above.
					</div>
				{:else}
					<div class="overflow-x-auto">
						<table class="w-full text-xs">
							<thead>
								<tr class="border-b border-[#D5E2DC] bg-[#F4F8F6] text-left text-[11px] font-semibold text-[#4C6158] uppercase">
									<th class="px-2.5 py-2">Item</th>
									<th class="px-2.5 py-2">Basis</th>
									<th class="px-2.5 py-2 text-right">Est. On Hand</th>
									<th class="px-2.5 py-2 text-right">Quick Count</th>
									<th class="px-2.5 py-2 text-right">Par</th>
									<th class="px-2.5 py-2 text-right">Suggested</th>
									<th class="px-2.5 py-2 text-right">Order Qty</th>
									<th class="px-2.5 py-2 text-right">Est. Cost</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-[#D5E2DC]">
								{#each supplierSuggestions as item (item.inventoryItemId)}
									{@const qty = getLineOrderQty(item.inventoryItemId, item.suggestedQty)}
									<tr class="hover:bg-[#F4F8F6]/60">
										<td class="px-2.5 py-2">
											<p class="font-semibold text-[#17221D]">{item.itemName}</p>
											<p class="text-[11px] text-[#748A80]">
												{item.supplierSku ? `[${item.supplierSku}] ` : ''}{item.packDescription || item.baseUnit} · {formatGBP(item.unitPriceGbp)}
											</p>
										</td>
										<td class="px-2.5 py-2">
											<span
												class="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold {item.confidence === 'high'
													? 'bg-[#E6F5EE] text-[#147852]'
													: item.confidence === 'medium'
														? 'bg-[#E8F2FA] text-[#225E8A]'
														: 'bg-[#FEF4E2] text-[#B86E08]'}"
											>
												{item.reason}
											</span>
										</td>
										<td class="px-2.5 py-2 text-right font-medium">{item.estOnHand}</td>
										<td class="px-2.5 py-2 text-right">
											<div class="inline-flex items-center gap-1">
												<input
													type="number"
													step="0.5"
													min="0"
													placeholder="Count"
													value={spotCountInputs[item.inventoryItemId] ?? ''}
													oninput={(e) =>
														(spotCountInputs = {
															...spotCountInputs,
															[item.inventoryItemId]: (e.currentTarget as HTMLInputElement).value
														})}
													onblur={() => saveSpotCount(item.inventoryItemId)}
													class="w-16 rounded border border-[#7BB59D] bg-[#EEF5FF] px-1.5 py-1 text-right text-xs"
												/>
											</div>
										</td>
										<td class="px-2.5 py-2 text-right text-[#4C6158]">{item.parLevel}</td>
										<td class="px-2.5 py-2 text-right font-semibold text-[#2E6F56]">
											{item.suggestedQty}
										</td>
										<td class="px-2.5 py-2 text-right">
											<div class="inline-flex items-center gap-1">
												<button
													type="button"
													onclick={() => setLineOrderQty(item.inventoryItemId, qty - 1)}
													class="rounded border border-[#D5E2DC] px-2 py-0.5 font-bold hover:bg-[#EAF2EE]"
												>
													−
												</button>
												<input
													type="number"
													min="0"
													step="1"
													value={qty}
													oninput={(e) =>
														setLineOrderQty(
															item.inventoryItemId,
															Number((e.currentTarget as HTMLInputElement).value) || 0
														)}
													class="w-14 rounded border border-[#D5E2DC] px-1.5 py-0.5 text-right font-bold"
												/>
												<button
													type="button"
													onclick={() => setLineOrderQty(item.inventoryItemId, qty + 1)}
													class="rounded border border-[#D5E2DC] px-2 py-0.5 font-bold hover:bg-[#EAF2EE]"
												>
													+
												</button>
											</div>
										</td>
										<td class="px-2.5 py-2 text-right font-bold">
											{formatGBP(round2(qty * item.unitPriceGbp))}
										</td>
									</tr>
								{/each}

								{#each adHocLines as line, idx}
									<tr class="bg-[#F4F8F6]/60">
										<td class="px-2 py-1.5" colspan="2">
											<div class="flex gap-1.5">
												<input
													type="text"
													placeholder="SKU"
													bind:value={line.supplierSku}
													class="w-20 rounded border border-[#D5E2DC] bg-white px-2 py-1 text-xs font-mono"
												/>
												<input
													type="text"
													placeholder="Item name"
													bind:value={line.itemName}
													class="flex-1 rounded border border-[#D5E2DC] bg-white px-2 py-1 text-xs"
												/>
												<input
													type="text"
													placeholder="Pack"
													bind:value={line.packDescription}
													class="w-20 rounded border border-[#D5E2DC] bg-white px-2 py-1 text-xs"
												/>
											</div>
										</td>
										<td colspan="4" class="px-2 py-1.5 text-right">
											<input
												type="number"
												step="0.01"
												placeholder="Est £"
												bind:value={line.unitPriceGbp}
												class="w-20 rounded border border-[#D5E2DC] bg-white px-2 py-1 text-right text-xs"
											/>
										</td>
										<td class="px-2 py-1.5 text-right">
											<input
												type="number"
												min="0"
												bind:value={line.orderedQty}
												class="w-16 rounded border border-[#D5E2DC] bg-white px-2 py-1 text-right text-xs font-bold"
											/>
										</td>
										<td class="px-2 py-1.5 text-right font-bold">
											{formatGBP(round2(line.orderedQty * line.unitPriceGbp))}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}

				<!-- Dispatch Actions Footer -->
				<div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#D5E2DC] pt-4">
					<input
						type="text"
						placeholder="Delivery note (e.g. Leave at back door before 8am)"
						bind:value={orderNotes}
						class="min-w-[240px] flex-1 rounded-xl border border-[#D5E2DC] px-3 py-2 text-xs"
					/>
					<div class="flex flex-wrap items-center gap-2">
						<button
							type="button"
							disabled={draftOrderLines.length === 0}
							onclick={() => copyOrderWhatsApp('DRAFT', draftOrderLines)}
							class="inline-flex items-center gap-1.5 rounded-xl border border-[#D5E2DC] bg-white px-3 py-2 text-xs font-semibold text-[#17221D] hover:bg-[#EAF2EE] disabled:opacity-40"
						>
							<ClipboardCopy class="size-3.5" /> Copy Order Text
						</button>
						<button
							type="button"
							disabled={draftOrderLines.length === 0}
							onclick={() => openOrderWhatsApp('DRAFT', draftOrderLines)}
							class="inline-flex items-center gap-1.5 rounded-xl border border-[#2E6F56] bg-[#EAF2EE] px-3 py-2 text-xs font-semibold text-[#2E6F56] hover:bg-[#DDECE4] disabled:opacity-40"
						>
							<MessageSquare class="size-3.5" /> WhatsApp
						</button>
						<button
							type="button"
							disabled={draftOrderLines.length === 0}
							onclick={() => downloadPortalCsv('DRAFT', draftOrderLines)}
							class="inline-flex items-center gap-1.5 rounded-xl border border-[#D5E2DC] bg-white px-3 py-2 text-xs font-semibold text-[#17221D] hover:bg-[#EAF2EE] disabled:opacity-40"
						>
							<Download class="size-3.5" /> Portal CSV
						</button>
						<button
							type="button"
							disabled={draftOrderLines.length === 0 || savingOrder}
							onclick={() => createOrder(true)}
							class="inline-flex items-center gap-1.5 rounded-xl bg-[#2E6F56] px-4 py-2 text-xs font-semibold text-white hover:bg-[#235844] disabled:opacity-40"
						>
							<CheckCircle2 class="size-4" />
							Save & Mark Sent ({formatGBP(draftNetTotal)})
						</button>
					</div>
				</div>

				{#if copyNotice || orderFeedback}
					<p class="mt-2 text-xs font-semibold text-[#147852]">{copyNotice || orderFeedback}</p>
				{/if}
			</div>

			<!-- Recent Purchase Orders -->
			<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs">
				<h3 class="text-base font-bold text-[#17221D]">
					Recent Purchase Orders ({data.dashboard.orders.length})
				</h3>
				{#if data.dashboard.orders.length === 0}
					<p class="mt-2 text-xs text-[#4C6158]">No purchase orders created yet.</p>
				{:else}
					<div class="mt-3 overflow-x-auto">
						<table class="w-full text-xs">
							<thead>
								<tr class="border-b border-[#D5E2DC] bg-[#F4F8F6] text-left text-[11px] font-semibold text-[#4C6158] uppercase">
									<th class="px-2.5 py-2">PO #</th>
									<th class="px-2.5 py-2">Supplier</th>
									<th class="px-2.5 py-2">Expected</th>
									<th class="px-2.5 py-2">Lines</th>
									<th class="px-2.5 py-2 text-right">Est. Gross</th>
									<th class="px-2.5 py-2">Status</th>
									<th class="px-2.5 py-2 text-right">Actions</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-[#D5E2DC]">
								{#each data.dashboard.orders as po (po.id)}
									<tr>
										<td class="px-2.5 py-2 font-mono font-bold text-[#17231E]">{po.poNumber}</td>
										<td class="px-2.5 py-2 font-semibold">{po.supplierName}</td>
										<td class="px-2.5 py-2 text-[#4C6158]">{po.expectedDeliveryDate || '—'}</td>
										<td class="px-2.5 py-2 text-[#4C6158]">{po.lines.length}</td>
										<td class="px-2.5 py-2 text-right font-bold">
											{formatGBP(parseNumeric(po.estimatedGrossGbp))}
										</td>
										<td class="px-2.5 py-2">
											<span class="rounded-full bg-[#EAF2EE] px-2 py-0.5 font-semibold text-[#2E6F56] uppercase">
												{po.status}
											</span>
										</td>
										<td class="px-2.5 py-2 text-right">
											<a
												href={`/orders/${po.id}/print`}
												target="_blank"
												class="inline-flex items-center gap-1 rounded-lg border border-[#D5E2DC] px-2.5 py-1 font-semibold text-[#17221D] hover:bg-[#EAF2EE]"
											>
												<Printer class="size-3.5" /> PDF
											</a>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- ===================================================================== -->
	<!-- TAB 3: DEXT HISTORIC BULK IMPORT                                      -->
	<!-- ===================================================================== -->
	{#if activeTab === 'dext_import'}
		<div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
			<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs lg:col-span-7">
				<div class="flex items-center gap-2 text-[#2E6F56]">
					<FileArchive class="size-5" />
					<h2 class="text-base font-bold text-[#17221D]">Import Historic Invoices from Dext</h2>
				</div>
				<p class="mt-1 text-xs text-[#4C6158]">
					In Dext Prepare web app: go to <strong>Costs → Archive</strong> (or Inbox) → click <strong>Export</strong> → download both the <strong>CSV</strong> (totals & metadata) and the <strong>ZIP</strong> (original PDFs/images, up to 1 GB). Drop them below.
				</p>

				<div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
					<label class="flex cursor-pointer flex-col rounded-xl border-2 border-dashed border-[#D5E2DC] bg-[#F4F8F6] p-4 hover:bg-[#EAF2EE]">
						<span class="flex items-center gap-1.5 text-xs font-bold text-[#17221D]">
							<FileText class="size-4 text-[#2E6F56]" /> 1. Dext CSV Export
						</span>
						<span class="mt-1 text-[11px] text-[#4C6158]">
							{dextCsvFile ? dextCsvFile.name : 'Provides ground-truth supplier, date, VAT & gross'}
						</span>
						<input
							type="file"
							accept=".csv,text/csv"
							onchange={(e) => (dextCsvFile = (e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
							class="hidden"
						/>
					</label>

					<label class="flex cursor-pointer flex-col rounded-xl border-2 border-dashed border-[#7BB59D] bg-[#EAF2EE] p-4 hover:bg-[#DDECE4]">
						<span class="flex items-center gap-1.5 text-xs font-bold text-[#17221D]">
							<FileArchive class="size-4 text-[#2E6F56]" /> 2. Dext ZIP Archive (Optional)
						</span>
						<span class="mt-1 text-[11px] text-[#4C6158]">
							{dextZipFile ? dextZipFile.name : 'Original PDFs/images for Gemini line-item extraction'}
						</span>
						<input
							type="file"
							accept=".zip,application/zip"
							onchange={(e) => (dextZipFile = (e.currentTarget as HTMLInputElement).files?.[0] ?? null)}
							class="hidden"
						/>
					</label>
				</div>

				{#if dextError}
					<p class="mt-3 rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs text-[#C0322B]">{dextError}</p>
				{/if}

				{#if dextResult}
					<div class="mt-3 rounded-xl border border-[#147852]/30 bg-[#E6F5EE] p-3 text-xs text-[#147852]">
						<p class="font-bold">Dext Batch Imported Successfully</p>
						<p class="mt-1">
							CSV rows: {dextResult.csvRowsParsed} · ZIP files: {dextResult.zipFilesFound} · Imported: <strong>{dextResult.importedCount}</strong> · Duplicates skipped: {dextResult.duplicateCount} · OCR extracted now: {dextResult.ocrProcessedCount} · Queued for batch OCR: {dextResult.queuedCount}
						</p>
					</div>
				{/if}

				<button
					type="button"
					disabled={(!dextCsvFile && !dextZipFile) || importingDext}
					onclick={runDextImport}
					class="mt-4 w-full rounded-xl bg-[#2E6F56] py-2.5 text-sm font-semibold text-white hover:bg-[#235844] disabled:opacity-50"
				>
					{importingDext ? 'Ingesting Dext Archive…' : 'Import Dext Batch'}
				</button>
			</div>

			<!-- Queue Processor -->
			<div class="rounded-2xl border border-[#D5E2DC] bg-white p-5 shadow-xs lg:col-span-5">
				<h3 class="text-base font-bold text-[#17221D]">Background OCR Extraction Queue</h3>
				<p class="mt-1 text-xs text-[#4C6158]">
					To keep uploads fast and avoid serverless timeouts when loading hundreds of historic PDFs, queued documents are extracted in batches of 5.
				</p>

				<div class="mt-4 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4">
					<p class="text-xs font-semibold text-[#4C6158] uppercase">Invoices Waiting for Line-Item OCR</p>
					<p class="mt-1 text-3xl font-bold text-[#17231E]">{data.dashboard.kpis.pendingQueueCount}</p>
				</div>

				{#if queueMessage}
					<p class="mt-3 rounded-lg bg-[#E6F5EE] px-3 py-2 text-xs text-[#147852]">{queueMessage}</p>
				{/if}

				<button
					type="button"
					disabled={data.dashboard.kpis.pendingQueueCount === 0 || processingQueue}
					onclick={runQueueBatch}
					class="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#17231E] py-2.5 text-sm font-semibold text-white hover:bg-[#23372F] disabled:opacity-40"
				>
					<RefreshCw class="size-4 {processingQueue ? 'animate-spin' : ''}" />
					{processingQueue ? 'Extracting Next 5…' : 'Process Next 5 Queued Invoices'}
				</button>
			</div>
		</div>
	{/if}

	<!-- ===================================================================== -->
	<!-- TAB 4: SUPPLIERS & ALIASES                                            -->
	<!-- ===================================================================== -->
	{#if activeTab === 'suppliers'}
		<div class="grid grid-cols-1 gap-4 md:grid-cols-2">
			{#each data.dashboard.suppliers as supplier (supplier.id)}
				{@const supAliases = data.dashboard.aliases.filter((a) => a.supplierId === supplier.id)}
				<div class="rounded-2xl border border-[#D5E2DC] bg-white p-4 shadow-xs">
					<div class="flex items-start justify-between gap-2">
						<div>
							<h3 class="text-sm font-bold text-[#17221D]">{supplier.name}</h3>
							<p class="text-xs text-[#4C6158]">
								{supplier.supplierGroup === 'food' ? 'Food & Drink' : 'Non-Food'} · Channel:
								<span class="font-semibold uppercase text-[#2E6F56]">{supplier.orderingChannel}</span>
								{#if supplier.cutoffTime} · Cut-off {supplier.cutoffTime}{/if}
							</p>
						</div>
						<button
							type="button"
							onclick={() =>
								editingSupplierId === supplier.id
									? (editingSupplierId = null)
									: startEditSupplier(supplier)}
							class="rounded-lg border border-[#D5E2DC] px-2.5 py-1 text-xs font-semibold text-[#2E6F56] hover:bg-[#EAF2EE]"
						>
							{editingSupplierId === supplier.id ? 'Close' : 'Configure'}
						</button>
					</div>

					<div class="mt-2 flex flex-wrap gap-1.5 text-[11px]">
						{#if supplier.orderPhone}
							<span class="rounded bg-[#F4F8F6] px-2 py-0.5 text-[#4C6158]">Tel: {supplier.orderPhone}</span>
						{/if}
						{#if parseNumeric(supplier.minOrderValueGbp) > 0}
							<span class="rounded bg-[#F4F8F6] px-2 py-0.5 text-[#4C6158]">
								MOV: {formatGBP(parseNumeric(supplier.minOrderValueGbp))}
							</span>
						{/if}
						{#if supplier.accountRefs?.[data.branchId]}
							<span class="rounded bg-[#EAF2EE] px-2 py-0.5 font-semibold text-[#2E6F56]">
								Acc: {supplier.accountRefs[data.branchId]}
							</span>
						{/if}
						{#each supAliases as al (al.id)}
							<span class="rounded-full border border-[#D5E2DC] bg-white px-2 py-0.5 text-[#748A80]">
								≈ {al.aliasName}
							</span>
						{/each}
					</div>

					{#if editingSupplierId === supplier.id}
						<div class="mt-3 space-y-2.5 border-t border-[#D5E2DC] pt-3 text-xs">
							<div class="grid grid-cols-2 gap-2">
								<label class="font-semibold text-[#4C6158]">
									Ordering Channel
									<select
										bind:value={supChannel}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									>
										<option value="whatsapp">WhatsApp</option>
										<option value="portal">Online Portal (CSV)</option>
										<option value="phone">Phone</option>
										<option value="in_person">Cash & Carry / In Person</option>
									</select>
								</label>
								<label class="font-semibold text-[#4C6158]">
									WhatsApp / Tel
									<input
										type="text"
										placeholder="07... or 0141..."
										bind:value={supPhone}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									/>
								</label>
								<label class="font-semibold text-[#4C6158]">
									Portal URL
									<input
										type="url"
										placeholder="https://..."
										bind:value={supPortalUrl}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									/>
								</label>
								<label class="font-semibold text-[#4C6158]">
									Branch Account Ref
									<input
										type="text"
										bind:value={supAccountRef}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									/>
								</label>
								<label class="font-semibold text-[#4C6158]">
									Cut-off Time
									<input
										type="text"
										placeholder="16:00"
										bind:value={supCutoff}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									/>
								</label>
								<label class="font-semibold text-[#4C6158]">
									Min Order (£)
									<input
										type="number"
										step="1"
										bind:value={supMov}
										class="mt-1 w-full rounded-lg border border-[#D5E2DC] px-2 py-1.5 text-xs"
									/>
								</label>
							</div>

							<div>
								<p class="font-semibold text-[#4C6158]">Delivery Days</p>
								<div class="mt-1 flex flex-wrap gap-1.5">
									{#each DAY_KEYS as d}
										<button
											type="button"
											onclick={() => toggleDeliveryDay(d)}
											class="rounded-md px-2 py-1 text-[11px] font-semibold {supDeliveryDays.includes(d)
												? 'bg-[#2E6F56] text-white'
												: 'border border-[#D5E2DC] bg-[#F4F8F6] text-[#4C6158]'}"
										>
											{d}
										</button>
									{/each}
								</div>
							</div>

							<!-- Add OCR/Dext Alias -->
							<div class="flex gap-1.5 pt-1">
								<input
									type="text"
									placeholder="Add invoice/Dext alias (e.g. Lomond Fine Foods Ltd)"
									bind:value={newAliasText}
									class="flex-1 rounded-lg border border-[#D5E2DC] px-2.5 py-1.5 text-xs"
								/>
								<button
									type="button"
									onclick={() => addAlias(supplier.id)}
									class="rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] px-2.5 py-1.5 font-semibold text-[#2E6F56] hover:bg-[#EAF2EE]"
								>
									Add Alias
								</button>
							</div>

							<button
								type="button"
								disabled={savingSupplier}
								onclick={saveSupplierProfile}
								class="w-full rounded-lg bg-[#2E6F56] py-2 font-semibold text-white hover:bg-[#235844]"
							>
								{savingSupplier ? 'Saving…' : 'Save Supplier Profile'}
							</button>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if verifyingInvoice}
	<InvoiceVerifyDialog
		invoice={verifyingInvoice}
		suppliers={data.dashboard.suppliers}
		inventoryItems={data.dashboard.inventoryItems}
		canVerify={data.perms.canVerify}
		onClose={() => (verifyingInvoiceId = null)}
		onVerified={async () => {
			verifyingInvoiceId = null;
			await invalidateAll();
		}}
	/>
{/if}
