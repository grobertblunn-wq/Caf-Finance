<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import {
		AlertTriangle,
		Camera,
		Check,
		CheckCircle2,
		FileText,
		Loader2,
		RotateCcw,
		Sparkles,
		Upload,
		X
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { Checkbox } from '#lib/components/ui/checkbox';
	import * as Dialog from '#lib/components/ui/dialog';
	import { round2 } from '#lib/domain/calculations';
	import type { DayKey } from '#lib/domain/types';
	import {
		ZREAD_FIELDS,
		checkDateMismatch,
		type ZReadFieldKey,
		type ZReadScanResult
	} from '#lib/domain/zread-scanner';

	interface Props {
		open: boolean;
		weekEnding: string;
		selectedDay: DayKey;
		selectedDayLabel: string;
		selectedDayDate: string;
		onApply: (values: Record<ZReadFieldKey, number>) => void;
	}

	let {
		open = $bindable(false),
		weekEnding,
		selectedDay,
		selectedDayLabel,
		selectedDayDate,
		onApply
	}: Props = $props();

	const MAX_PDF_BYTES = 5 * 1024 * 1024;

	let status = $state<'idle' | 'processing' | 'done' | 'error'>('idle');
	let errorMessage = $state('');
	let previewUrl = $state('');
	let previewMimeType = $state('image/jpeg');
	let previewFileName = $state('');
	let scanResult = $state<ZReadScanResult | null>(null);

	let editableValues = $state<Record<ZReadFieldKey, number>>({
		salesVat: 0,
		salesNonVat: 0,
		voucherSales: 0,
		discountsTill: 0,
		cardTakings: 0,
		vouchersRedeemed: 0
	});

	let verified = $state<Record<ZReadFieldKey, boolean>>({
		salesVat: false,
		salesNonVat: false,
		voucherSales: false,
		discountsTill: false,
		cardTakings: false,
		vouchersRedeemed: false
	});

	let fileInputEl = $state<HTMLInputElement | null>(null);
	let cameraInputEl = $state<HTMLInputElement | null>(null);
	let isDragOver = $state(false);

	// Desktop camera stream state
	let cameraActive = $state(false);
	let isStartingCamera = $state(false);
	let cameraError = $state('');
	let stream: MediaStream | null = $state(null);
	let videoEl = $state<HTMLVideoElement | null>(null);
	let canvasEl = $state<HTMLCanvasElement | null>(null);

	const verifiedCount = $derived(
		ZREAD_FIELDS.reduce((count, field) => count + (verified[field.key] ? 1 : 0), 0)
	);
	const allVerified = $derived(verifiedCount === ZREAD_FIELDS.length);

	const dateMismatchWarning = $derived(
		scanResult ? checkDateMismatch(scanResult.date, weekEnding, selectedDay) : null
	);

	function stopCamera() {
		if (stream) {
			stream.getTracks().forEach((track) => track.stop());
			stream = null;
		}
		cameraActive = false;
		if (videoEl) {
			videoEl.srcObject = null;
		}
	}

	function resetScanState() {
		stopCamera();
		status = 'idle';
		errorMessage = '';
		previewUrl = '';
		previewMimeType = 'image/jpeg';
		previewFileName = '';
		scanResult = null;
		editableValues = {
			salesVat: 0,
			salesNonVat: 0,
			voucherSales: 0,
			discountsTill: 0,
			cardTakings: 0,
			vouchersRedeemed: 0
		};
		verified = {
			salesVat: false,
			salesNonVat: false,
			voucherSales: false,
			discountsTill: false,
			cardTakings: false,
			vouchersRedeemed: false
		};
	}

	$effect(() => {
		if (!open) {
			stopCamera();
		}
	});

	onDestroy(() => {
		stopCamera();
	});

	async function compressImageDataUrl(dataUrl: string): Promise<string> {
		return new Promise((resolve) => {
			const fallbackTimer = setTimeout(() => resolve(dataUrl), 1500);
			const img = new Image();
			img.onload = () => {
				clearTimeout(fallbackTimer);
				const canvas = document.createElement('canvas');
				const MAX_WIDTH = 1200;
				let width = img.width;
				let height = img.height;

				if (width > MAX_WIDTH) {
					height = Math.round((height * MAX_WIDTH) / width);
					width = MAX_WIDTH;
				}

				canvas.width = width;
				canvas.height = height;
				const ctx = canvas.getContext('2d');
				if (!ctx) {
					resolve(dataUrl);
					return;
				}
				ctx.drawImage(img, 0, 0, width, height);
				resolve(canvas.toDataURL('image/jpeg', 0.72));
			};
			img.onerror = () => {
				clearTimeout(fallbackTimer);
				resolve(dataUrl);
			};
			img.src = dataUrl;
		});
	}

	async function runScan(dataUrl: string, mimeType: string) {
		status = 'processing';
		errorMessage = '';
		scanResult = null;

		const commaIdx = dataUrl.indexOf(',');
		const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

		try {
			const response = await fetch('/api/wdb/scan-zread', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					imageBase64: base64,
					mimeType
				})
			});

			const payload = (await response.json().catch(() => null)) as {
				scan?: ZReadScanResult;
				error?: string;
			} | null;

			if (!response.ok || !payload?.scan) {
				status = 'error';
				errorMessage =
					payload?.error || 'Could not extract figures from this Z-read. Please try again.';
				return;
			}

			const scan = payload.scan;
			scanResult = scan;
			editableValues = {
				salesVat: scan.fields.salesVat.amount,
				salesNonVat: scan.fields.salesNonVat.amount,
				voucherSales: scan.fields.voucherSales.amount,
				discountsTill: scan.fields.discountsTill.amount,
				cardTakings: scan.fields.cardTakings.amount,
				vouchersRedeemed: scan.fields.vouchersRedeemed.amount
			};
			verified = {
				salesVat: false,
				salesNonVat: false,
				voucherSales: false,
				discountsTill: false,
				cardTakings: false,
				vouchersRedeemed: false
			};
			status = 'done';
		} catch {
			status = 'error';
			errorMessage = 'Network error while scanning the Z-read. Please check your connection.';
		}
	}

	async function processFile(file: File) {
		stopCamera();

		const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
		const isImage = file.type.startsWith('image/');

		if (!isPdf && !isImage) {
			status = 'error';
			errorMessage = 'Unsupported file type. Upload a JPEG, PNG, WebP photo or PDF.';
			return;
		}

		if (isPdf && file.size > MAX_PDF_BYTES) {
			status = 'error';
			errorMessage = 'PDF file exceeds the 5 MB limit. Please upload a smaller PDF or photo.';
			return;
		}

		previewFileName = file.name;
		errorMessage = '';

		const rawDataUrl = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result ?? ''));
			reader.onerror = () => reject(new Error('Failed to read selected file.'));
			reader.readAsDataURL(file);
		});

		if (isPdf) {
			previewUrl = rawDataUrl;
			previewMimeType = 'application/pdf';
			await runScan(rawDataUrl, 'application/pdf');
		} else {
			const compressed = await compressImageDataUrl(rawDataUrl);
			previewUrl = compressed;
			previewMimeType = 'image/jpeg';
			await runScan(compressed, 'image/jpeg');
		}
	}

	async function handleFileSelected(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		await processFile(file);
	}

	function handleDragOver(event: DragEvent) {
		event.preventDefault();
		if (event.dataTransfer) {
			event.dataTransfer.dropEffect = 'copy';
		}
		isDragOver = true;
	}

	function handleDragLeave(event: DragEvent) {
		const current = event.currentTarget as HTMLElement | null;
		const related = event.relatedTarget as Node | null;
		if (current && related && current.contains(related)) return;
		isDragOver = false;
	}

	async function handleDrop(event: DragEvent) {
		event.preventDefault();
		isDragOver = false;
		const file = event.dataTransfer?.files?.[0];
		if (!file) return;
		await processFile(file);
	}

	async function startCamera() {
		if (isStartingCamera) return;
		const isTouch =
			typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
		if (isTouch && cameraInputEl) {
			cameraInputEl.click();
			return;
		}

		isStartingCamera = true;
		cameraError = '';

		try {
			stream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment' }
			});
			cameraActive = true;
			await tick();

			if (videoEl) {
				videoEl.srcObject = stream;
				await new Promise<void>((resolve) => {
					videoEl!.onloadedmetadata = () => {
						videoEl!.play().then(
							() => resolve(),
							() => resolve()
						);
					};
				});
			}
		} catch {
			cameraError =
				'Camera access was blocked or unavailable. You can upload a photo or PDF instead.';
			stopCamera();
		} finally {
			isStartingCamera = false;
		}
	}

	async function capturePhoto() {
		if (!videoEl || !canvasEl || !videoEl.videoWidth) return;
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		canvasEl.width = videoEl.videoWidth;
		canvasEl.height = videoEl.videoHeight;
		ctx.drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);

		const rawDataUrl = canvasEl.toDataURL('image/jpeg', 0.9);
		const compressed = await compressImageDataUrl(rawDataUrl);
		stopCamera();

		previewUrl = compressed;
		previewMimeType = 'image/jpeg';
		previewFileName = 'camera-zread.jpg';
		await runScan(compressed, 'image/jpeg');
	}

	function handleAmountChange(key: ZReadFieldKey, event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		editableValues = {
			...editableValues,
			[key]: Number.isFinite(parsed) && parsed >= 0 ? round2(parsed) : 0
		};
		// Require explicit re-verification whenever an extracted figure is edited
		verified = {
			...verified,
			[key]: false
		};
	}

	function handleApply() {
		if (!allVerified || status !== 'done') return;
		onApply({ ...editableValues });
		resetScanState();
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="max-h-[90vh] w-full overflow-y-auto border-border-sage bg-white p-0 sm:max-w-4xl"
	>
		<!-- Hidden file and mobile camera inputs -->
		<input
			bind:this={fileInputEl}
			type="file"
			accept="image/jpeg,image/png,image/webp,application/pdf"
			onchange={handleFileSelected}
			class="hidden"
		/>
		<input
			bind:this={cameraInputEl}
			type="file"
			accept="image/*"
			capture="environment"
			onchange={handleFileSelected}
			class="hidden"
		/>

		<!-- Branded Header Banner -->
		<Dialog.Header class="border-b border-border-sage bg-pine-dark px-6 py-4 text-white">
			<div class="flex items-start justify-between gap-4 pr-6">
				<div>
					<p class="text-[11px] font-bold tracking-wider text-mint-soft uppercase">
						Till Z-Read Import · {selectedDayLabel} ({selectedDayDate})
					</p>
					<Dialog.Title class="mt-0.5 text-lg font-bold text-white">
						Scan &amp; Verify Till Z-Read
					</Dialog.Title>
					<Dialog.Description class="mt-0.5 text-xs text-mint-light">
						Upload or photograph the end-of-day Z-read slip, then check each line item one by one
						before applying it to Close Day.
					</Dialog.Description>
				</div>
			</div>
		</Dialog.Header>

		<div class="space-y-4 p-6">
			{#if !previewUrl && status !== 'processing'}
				<!-- Capture / Upload Dropzone -->
				<div class="grid gap-3 sm:grid-cols-2">
					<button
						type="button"
						onclick={() => fileInputEl?.click()}
						ondragenter={handleDragOver}
						ondragover={handleDragOver}
						ondragleave={handleDragLeave}
						ondrop={handleDrop}
						class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition {isDragOver
							? 'border-sage-accent bg-surface-tint ring-2 ring-sage-accent/25'
							: 'border-border-strong bg-surface-subtle hover:border-sage-accent hover:bg-surface-tint'}"
					>
						<div
							class="flex size-11 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
						>
							<Upload class="size-5" />
						</div>
						<span class="text-sm font-bold text-ink-primary">
							{isDragOver ? 'Drop Z-Read to Scan' : 'Upload Z-Read Photo or PDF'}
						</span>
						<span class="text-xs text-ink-muted">
							Drag &amp; drop or click · JPEG, PNG, WebP, or PDF up to 5 MB
						</span>
					</button>

					<button
						type="button"
						onclick={startCamera}
						disabled={isStartingCamera}
						class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-strong bg-surface-subtle px-5 py-8 text-center transition hover:border-sage-accent hover:bg-surface-tint disabled:opacity-60"
					>
						<div
							class="flex size-11 items-center justify-center rounded-xl bg-sage-accent text-white"
						>
							<Camera class="size-5" />
						</div>
						<span class="text-sm font-bold text-ink-primary">
							{isStartingCamera ? 'Starting Camera…' : 'Take Photo with Camera'}
						</span>
						<span class="text-xs text-ink-muted">Snap the printed thermal till slip directly</span>
					</button>
				</div>

				{#if cameraError}
					<div
						class="flex items-start gap-2.5 rounded-xl border border-status-warn/50 bg-status-warn-soft px-3.5 py-2.5 text-xs text-ink-primary"
					>
						<AlertTriangle class="mt-0.5 size-4 shrink-0 text-status-warn" />
						<span>{cameraError}</span>
					</div>
				{/if}

				{#if cameraActive}
					<div class="relative overflow-hidden rounded-2xl border border-border-sage bg-pine-dark">
						<video bind:this={videoEl} autoplay playsinline class="max-h-80 w-full object-contain"
						></video>
						<canvas bind:this={canvasEl} class="hidden"></canvas>
						<div class="flex items-center justify-between gap-2 bg-pine-mid px-4 py-3">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onclick={stopCamera}
								class="border-border-strong bg-white text-ink-primary"
							>
								<X class="size-4" />
								Cancel Camera
							</Button>
							<Button
								type="button"
								size="sm"
								onclick={capturePhoto}
								class="bg-sage-accent text-white hover:bg-sage-hover"
							>
								<Check class="size-4" />
								Capture Z-Read
							</Button>
						</div>
					</div>
				{/if}
			{/if}

			{#if status === 'error' && errorMessage}
				<div
					class="flex items-start justify-between gap-3 rounded-xl border border-status-danger/50 bg-status-danger-soft px-4 py-3 text-xs text-ink-primary"
				>
					<div class="flex items-start gap-2.5">
						<AlertTriangle class="mt-0.5 size-4 shrink-0 text-status-danger" />
						<div>
							<p class="font-bold text-ink-primary">Scan Could Not Complete</p>
							<p class="mt-0.5 text-ink-primary">{errorMessage}</p>
						</div>
					</div>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onclick={resetScanState}
						class="shrink-0 border-border-mid bg-white text-ink-primary"
					>
						<RotateCcw class="size-3.5" />
						Try Again
					</Button>
				</div>
			{/if}

			{#if status === 'processing'}
				<div class="rounded-2xl border border-border-sage bg-surface-tint p-6">
					<div class="flex items-center gap-3.5">
						<div
							class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
						>
							<Loader2 class="size-5 animate-spin" />
						</div>
						<div>
							<h3 class="text-sm font-bold text-ink-primary">Reading Till Z-Read…</h3>
							<p class="mt-0.5 text-xs text-ink-primary">
								Extracting VAT sales, non-VAT sales, vouchers, discounts, and card takings for
								line-by-line verification.
							</p>
						</div>
					</div>
				</div>
			{/if}

			{#if status === 'done' && scanResult}
				<div class="grid gap-5 lg:grid-cols-12">
					<!-- Left: Slip Preview & Metadata -->
					<div class="space-y-3 lg:col-span-5">
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3">
							<div class="mb-2 flex items-center justify-between gap-2">
								<span class="text-xs font-bold text-ink-primary">Captured Z-Read</span>
								<button
									type="button"
									onclick={resetScanState}
									class="inline-flex items-center gap-1 text-xs font-semibold text-ink-primary hover:underline"
								>
									<RotateCcw class="size-3 text-sage-accent" />
									Scan Different Slip
								</button>
							</div>

							{#if previewMimeType === 'application/pdf'}
								<div
									class="flex items-center gap-3 rounded-lg border border-border-sage bg-white p-4"
								>
									<div
										class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-tint text-pine-dark"
									>
										<FileText class="size-5" />
									</div>
									<div class="min-w-0">
										<p class="truncate text-xs font-bold text-ink-primary">
											{previewFileName || 'Z-Read PDF'}
										</p>
										<p class="text-[11px] text-ink-muted">PDF document scanned</p>
									</div>
								</div>
							{:else if previewUrl}
								<img
									src={previewUrl}
									alt="Scanned Z-read slip preview"
									class="max-h-96 w-full rounded-lg border border-border-sage bg-white object-contain"
								/>
							{/if}

							<div class="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
								<StatusPill
									tone="info"
									label={scanResult.date ? `Slip Date: ${scanResult.date}` : 'Date not detected'}
								/>
								{#if scanResult.branchHint}
									<StatusPill tone="neutral" label={scanResult.branchHint} />
								{/if}
								<span class="ml-auto inline-flex items-center gap-1 text-[11px] text-ink-muted">
									<Sparkles class="size-3 text-sage-accent" />
									{scanResult.modelUsed}
								</span>
							</div>
						</div>

						{#if scanResult.printedGrossTotal !== null || scanResult.printedVatTotal !== null}
							<div
								class="rounded-xl border border-border-sage bg-surface-subtle px-3.5 py-2.5 text-xs"
							>
								<p class="font-bold text-ink-primary">Slip Cross-Check Totals</p>
								<div class="mt-1.5 flex items-center justify-between text-ink-muted">
									<span>Printed Gross Total</span>
									<span class="font-semibold text-ink-primary tabular-nums">
										{scanResult.printedGrossTotal !== null
											? `£${scanResult.printedGrossTotal.toFixed(2)}`
											: '—'}
									</span>
								</div>
								<div class="mt-1 flex items-center justify-between text-ink-muted">
									<span>Printed VAT Total</span>
									<span class="font-semibold text-ink-primary tabular-nums">
										{scanResult.printedVatTotal !== null
											? `£${scanResult.printedVatTotal.toFixed(2)}`
											: '—'}
									</span>
								</div>
							</div>
						{/if}
					</div>

					<!-- Right: Line-by-Line Verification Checklist -->
					<div class="space-y-3 lg:col-span-7">
						{#if dateMismatchWarning}
							<div
								class="flex items-start gap-2 rounded-xl border border-status-warn/60 bg-status-warn-soft px-3.5 py-2.5 text-xs text-ink-primary"
							>
								<AlertTriangle class="mt-0.5 size-4 shrink-0 text-status-warn" />
								<div>
									<p class="font-bold">Date Mismatch</p>
									<p class="mt-0.5">{dateMismatchWarning}</p>
								</div>
							</div>
						{/if}

						{#if scanResult.checks.warnings.length > 0}
							<div
								class="flex items-start gap-2 rounded-xl border border-status-warn/60 bg-status-warn-soft px-3.5 py-2.5 text-xs text-ink-primary"
							>
								<AlertTriangle class="mt-0.5 size-4 shrink-0 text-status-warn" />
								<div class="space-y-1">
									<p class="font-bold">Arithmetic Check Flagged</p>
									{#each scanResult.checks.warnings as warning (warning)}
										<p>{warning}</p>
									{/each}
								</div>
							</div>
						{/if}

						{#if scanResult.notes.length > 0}
							<div
								class="rounded-xl border border-border-sage bg-surface-tint px-3.5 py-2.5 text-xs text-ink-primary"
							>
								<p class="font-bold">Scanner Notes</p>
								<ul class="mt-1 list-disc space-y-0.5 pl-4 text-ink-primary">
									{#each scanResult.notes as note (note)}
										<li>{note}</li>
									{/each}
								</ul>
							</div>
						{/if}

						<div class="space-y-2">
							<div class="flex items-center justify-between">
								<p class="text-xs font-bold tracking-wider text-pine-dark uppercase">
									Verify Each Line Item
								</p>
								<StatusPill
									tone={allVerified ? 'pass' : 'caution'}
									label={`${verifiedCount} / ${ZREAD_FIELDS.length} verified`}
								/>
							</div>

							<ul class="space-y-2">
								{#each ZREAD_FIELDS as field (field.key)}
									{@const extraction = scanResult.fields[field.key]}
									{@const isChecked = verified[field.key]}
									<li
										class="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition sm:flex-nowrap {isChecked
											? 'border-status-pass/45 bg-status-pass-soft/50'
											: 'border-border-sage bg-surface-subtle'}"
									>
										<div class="min-w-0 flex-1">
											<label
												for={`zread-val-${field.key}`}
												class="block text-xs font-bold text-ink-primary"
											>
												{field.label}
											</label>
											<p class="mt-0.5 truncate text-[11px] text-ink-muted">
												{#if extraction.found && extraction.rawLabel}
													Detected from “{extraction.rawLabel}”
												{:else if extraction.found}
													Detected on Z-read slip
												{:else}
													Not shown on slip — defaulted to £0.00
												{/if}
											</p>
										</div>

										<div class="flex shrink-0 items-center gap-3">
											<div class="relative w-28">
												<span
													class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs font-semibold text-ink-muted"
												>
													£
												</span>
												<input
													id={`zread-val-${field.key}`}
													type="number"
													step="0.01"
													min="0"
													value={editableValues[field.key]}
													oninput={(e) => handleAmountChange(field.key, e)}
													class="h-9 w-full rounded-lg border border-border-mid bg-cell-editable pr-2.5 pl-6 text-right text-sm font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:ring-1 focus:ring-sage-accent focus:outline-none"
												/>
											</div>

											<label
												class="flex cursor-pointer items-center gap-2 rounded-lg border border-border-sage bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary select-none hover:border-sage-accent"
											>
												<Checkbox
													bind:checked={verified[field.key]}
													aria-label={`Verify ${field.label}`}
													class="border-border-strong data-checked:border-status-pass data-checked:bg-status-pass"
												/>
												<span>Verified</span>
											</label>
										</div>
									</li>
								{/each}
							</ul>
						</div>

						<div
							class="flex items-start gap-2 rounded-xl border border-border-sage bg-surface-tint px-3.5 py-2.5 text-[11px] text-ink-primary"
						>
							<CheckCircle2 class="mt-0.5 size-3.5 shrink-0 text-sage-accent" />
							<span>
								<strong>Actual Cash Counted / Banked</strong> is intentionally kept manual so cash variance
								reflects your physical till count.
							</span>
						</div>
					</div>
				</div>
			{/if}
		</div>

		<Dialog.Footer
			class="flex flex-wrap items-center justify-between gap-3 border-t border-border-sage bg-surface-subtle px-6 py-4"
		>
			<div class="text-xs text-ink-muted">
				{#if status === 'done'}
					{#if allVerified}
						All {ZREAD_FIELDS.length} figures verified. Ready to populate {selectedDayLabel}.
					{:else}
						Tick all {ZREAD_FIELDS.length} checkboxes on the right to unlock Apply.
					{/if}
				{:else}
					Review extracted figures before saving to the Weekly Day Book.
				{/if}
			</div>

			<div class="flex items-center gap-2">
				<Button
					type="button"
					variant="outline"
					onclick={() => {
						resetScanState();
						open = false;
					}}
					class="border-border-mid bg-white text-ink-primary"
				>
					Cancel
				</Button>

				{#if status === 'done'}
					<Button
						type="button"
						disabled={!allVerified}
						onclick={handleApply}
						class="bg-sage-accent text-white hover:bg-sage-hover disabled:opacity-50"
					>
						<CheckCircle2 class="size-4" />
						Apply Verified Figures
					</Button>
				{/if}
			</div>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
