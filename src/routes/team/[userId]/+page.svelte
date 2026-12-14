<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import {
		AlertCircle,
		ArrowLeft,
		Award,
		CalendarDays,
		CheckCircle2,
		Clock,
		Download,
		FileText,
		KeyRound,
		Loader2,
		RefreshCw,
		Settings,
		ShieldCheck,
		Sparkles,
		Trash2,
		Upload,
		UserCheck,
		UserX
	} from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import * as Tabs from '#lib/components/ui/tabs';
	import { CONTRACT_TYPES, CONTRACT_TYPE_LABELS } from '#lib/domain/rota-ai';
	import {
		STAFF_DOCUMENT_TYPES,
		STAFF_DOCUMENT_TYPE_LABELS
	} from '#lib/domain/staff-profile';
	import { DAY_KEYS } from '#lib/domain/types';
	import { formatNumber, formatUKDate } from '#lib/format';
	import { ROTA_ROLE_PRESETS } from '../../rota/_components/rota-helpers';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const dossier = $derived(data.dossier);
	const member = $derived(dossier.user);
	const sp = $derived(member.schedulingProfile);
	const hm = $derived(dossier.hoursMetrics);

	let activeTab = $state<'overview' | 'contract' | 'training' | 'rota' | 'account'>('overview');
	let pollingQueue = $state(false);
	let deleteOpen = $state(false);

	const hasActiveQueueJobs = $derived(
		dossier.documents.some(
			(d) => d.extractionStatus === 'pending' || d.extractionStatus === 'processing'
		)
	);

	async function kickQueue(documentId?: string) {
		if (pollingQueue) return;
		pollingQueue = true;
		try {
			await fetch('/api/staff-documents/process-queue', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(documentId ? { documentId } : {})
			});
			await invalidateAll();
		} catch {
			// Ignore transient poll errors; next tick will retry
		} finally {
			pollingQueue = false;
		}
	}

	// Kick queue immediately after upload or manual retry
	$effect(() => {
		const docId =
			(form as { uploadedDocumentId?: string; retryDocumentId?: string } | null)
				?.uploadedDocumentId ??
			(form as { uploadedDocumentId?: string; retryDocumentId?: string } | null)
				?.retryDocumentId;
		if (docId) {
			activeTab = 'contract';
			kickQueue(docId);
		}
	});

	// Gentle background poller while any document on this profile is queued/processing
	$effect(() => {
		if (!hasActiveQueueJobs) return;
		const timer = setInterval(() => {
			kickQueue();
		}, 10_000);
		return () => clearInterval(timer);
	});

	function formatBytes(bytes: number): string {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function formatRetryEta(iso: string | null): string {
		if (!iso) return '';
		const diffSec = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 1000));
		if (diffSec < 60) return `in ${diffSec}s`;
		return `in ${Math.ceil(diffSec / 60)}m`;
	}
</script>

<div class="space-y-6">
	<!-- 3-Second Compliance & Risk Header -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
			<div class="space-y-2">
				<a
					href="/team"
					class="inline-flex items-center gap-1.5 text-xs font-semibold text-mint-soft hover:text-white"
				>
					<ArrowLeft class="size-3.5" />
					Back to Team &amp; Roles
				</a>

				<div class="flex items-center gap-3.5">
					<div
						class="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-sage-bright/40 bg-white/10 text-base font-bold text-mint-light"
					>
						{(member.displayName || member.name).slice(0, 2).toUpperCase()}
					</div>
					<div>
						<h1 class="text-2xl font-bold tracking-tight text-white">{member.name}</h1>
						<p class="text-xs text-mint-soft">
							{member.jobTitle || 'Team Member'} · {member.email} · Branch:
							<strong class="text-white">{member.branchAccess}</strong>
						</p>
					</div>
				</div>
			</div>

			<!-- 4 Instant Traffic-Light Compliance Pills -->
			<div class="flex flex-wrap items-center gap-2">
				<div class="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs">
					<div class="text-[10px] tracking-wider text-mint-soft uppercase">Contract</div>
					<div class="mt-0.5 font-semibold text-white">
						{dossier.compliance.hasContractDoc ? 'On file' : 'Missing'} ·
						{CONTRACT_TYPE_LABELS[sp.contractType]}
					</div>
				</div>

				<div class="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs">
					<div class="text-[10px] tracking-wider text-mint-soft uppercase">17-Wk WTR Avg</div>
					<div
						class="mt-0.5 font-semibold {hm.wtrOver48Risk ? 'text-status-warn-soft' : 'text-white'}"
					>
						{formatNumber(hm.rolling17WkAvgHrs, 1)}h/wk
						{#if hm.wtrOver48Risk}
							· Over 48h!
						{/if}
					</div>
				</div>

				<div class="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs">
					<div class="text-[10px] tracking-wider text-mint-soft uppercase">H&amp;S Induction</div>
					<div class="mt-0.5 font-semibold text-white">
						{dossier.compliance.inductionStatus.label}
					</div>
				</div>

				<div class="rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs">
					<div class="text-[10px] tracking-wider text-mint-soft uppercase">Inspection Quality</div>
					<div class="mt-0.5 font-semibold text-white">
						{dossier.training.inspectionPassRate !== null
							? `${dossier.training.inspectionPassRate}% pass`
							: 'No inspections yet'}
					</div>
				</div>
			</div>
		</div>
	</section>

	{#if form?.success}
		<div
			class="flex items-center gap-2 rounded-xl border border-status-pass/45 bg-status-pass-soft px-4 py-3 text-sm font-medium text-ink-primary"
			role="status"
		>
			<CheckCircle2 class="size-4 shrink-0 text-status-pass" />
			<span>{form.success}</span>
		</div>
	{/if}

	{#if form?.error}
		<div
			class="flex items-center gap-2 rounded-xl border border-status-danger/50 bg-status-danger-soft px-4 py-3 text-sm font-medium text-ink-primary"
			role="alert"
		>
			<AlertCircle class="size-4 shrink-0 text-status-danger" />
			<span>{form.error}</span>
		</div>
	{/if}

	<!-- 4 Focused Tabs -->
	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List>
			<Tabs.Trigger value="overview">
				<Clock class="size-3.5" />
				Overview &amp; Hours
			</Tabs.Trigger>
			<Tabs.Trigger value="contract">
				<FileText class="size-3.5" />
				Contract &amp; Documents ({dossier.documents.length})
			</Tabs.Trigger>
			<Tabs.Trigger value="training">
				<Award class="size-3.5" />
				Training &amp; Skills ({dossier.training.skills.length})
			</Tabs.Trigger>
			<Tabs.Trigger value="rota">
				<CalendarDays class="size-3.5" />
				Rota History ({dossier.rotaHistory.length})
			</Tabs.Trigger>
			{#if data.canManageAccount}
				<Tabs.Trigger value="account">
					<Settings class="size-3.5" />
					Account &amp; Access
				</Tabs.Trigger>
			{/if}
		</Tabs.List>

		<!-- TAB 1: OVERVIEW & HOURS -->
		<Tabs.Content value="overview" class="space-y-4">
			<div class="grid gap-4 md:grid-cols-4">
				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<p class="text-xs font-semibold text-ink-muted">17-Week Rolling Avg</p>
					<p class="mt-1 text-2xl font-bold text-pine-dark">
						{formatNumber(hm.rolling17WkAvgHrs, 1)}h
					</p>
					<p class="mt-0.5 text-xs text-ink-muted">
						Across {hm.weeksSampled} recent week{hm.weeksSampled === 1 ? '' : 's'}
					</p>
				</div>

				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<p class="text-xs font-semibold text-ink-muted">Contractual Drift</p>
					<p class="mt-1 text-2xl font-bold text-pine-dark">
						{hm.avgWeeklyVarianceVsContract >= 0 ? '+' : ''}{formatNumber(
							hm.avgWeeklyVarianceVsContract,
							1
						)}h
					</p>
					<p class="mt-0.5 text-xs text-ink-muted">
						vs {sp.minWeeklyHrs}h contracted min
					</p>
				</div>

				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<p class="text-xs font-semibold text-ink-muted">Shift Mix (Open / Mid / Close)</p>
					<p class="mt-1 text-2xl font-bold text-pine-dark">
						{hm.shiftMix.open} / {hm.shiftMix.mid} / {hm.shiftMix.close}
					</p>
					<p class="mt-0.5 text-xs text-ink-muted">
						Hol: {hm.shiftMix.holidayDays}d · Sick: {hm.shiftMix.sickDays}d
					</p>
				</div>

				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<p class="text-xs font-semibold text-ink-muted">Holiday Balance</p>
					{#if dossier.holiday}
						<p class="mt-1 text-2xl font-bold text-pine-dark">
							{formatNumber(dossier.holiday.remainingHrs, 1)}h
						</p>
						<p class="mt-0.5 text-xs text-ink-muted">
							{formatNumber(dossier.holiday.takenHrs, 1)}h taken of
							{formatNumber(dossier.holiday.accruedHrs, 1)}h accrued
						</p>
					{:else}
						<p class="mt-1 text-lg font-semibold text-ink-muted">No payroll record</p>
						<p class="mt-0.5 text-xs text-ink-muted">Synced from Payroll module</p>
					{/if}
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 2: CONTRACT & DOCUMENTS (WITH LIVE EXTRACTION QUEUE) -->
		<Tabs.Content value="contract" class="space-y-5">
			<div class="grid gap-5 lg:grid-cols-2">
				<!-- Upload Document Card -->
				{#if data.canEdit}
					<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
						<div class="flex items-center gap-2">
							<Upload class="size-4 text-sage-accent" />
							<h2 class="text-sm font-bold text-pine-dark">Upload Contract or HR Document</h2>
						</div>
						<p class="mt-1 text-xs text-ink-muted">
							Files are stored privately with version history. Contracts are automatically queued
							for Gemini term extraction with automatic retry if Gemini is busy.
						</p>

						<form
							method="POST"
							action="?/uploadDocument"
							enctype="multipart/form-data"
							use:enhance
							class="mt-4 space-y-3"
						>
							<div class="grid gap-3 sm:grid-cols-2">
								<div class="space-y-1">
									<Label for="doc-type" class="text-xs">Document type</Label>
									<select
										id="doc-type"
										name="documentType"
										class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-2.5 text-xs"
									>
										{#each STAFF_DOCUMENT_TYPES as dt (dt)}
											<option value={dt}>{STAFF_DOCUMENT_TYPE_LABELS[dt]}</option>
										{/each}
									</select>
								</div>
								<div class="space-y-1">
									<Label for="doc-title" class="text-xs">Title (optional)</Label>
									<Input
										id="doc-title"
										name="title"
										placeholder="e.g. 2026 Signed Contract"
										class="h-9 text-xs"
									/>
								</div>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<div class="space-y-1">
									<Label for="doc-effective" class="text-xs">Effective date (optional)</Label>
									<Input id="doc-effective" name="effectiveDate" type="date" class="h-9 text-xs" />
								</div>
								<div class="space-y-1">
									<Label for="doc-expires" class="text-xs">Expiry date (optional)</Label>
									<Input id="doc-expires" name="expiresAt" type="date" class="h-9 text-xs" />
								</div>
							</div>

							<div class="space-y-1">
								<Label for="doc-file" class="text-xs">PDF or Image (max 10MB)</Label>
								<input
									id="doc-file"
									name="file"
									type="file"
									required
									accept="application/pdf,image/png,image/jpeg,image/webp"
									class="block w-full rounded-lg border border-border-mid bg-surface-subtle px-3 py-2 text-xs text-ink-primary file:mr-3 file:rounded-md file:border-0 file:bg-pine-dark file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-white"
								/>
							</div>

							<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
								<Upload class="size-4" />
								Upload &amp; Queue Extraction
							</Button>
						</form>
					</div>
				{/if}

				<!-- Editable Contractual & Rota Profile -->
				<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
					<h2 class="text-sm font-bold text-pine-dark">Contractual &amp; Rota Obligations</h2>
					<p class="mt-1 text-xs text-ink-muted">
						Used automatically by the Gemini Rota Drafter and WTR compliance checks.
					</p>

					<form method="POST" action="?/updateContractProfile" use:enhance class="mt-4 space-y-3">
						<div class="grid gap-3 sm:grid-cols-2">
							<div class="space-y-1">
								<Label for="sp-type" class="text-xs">Contract type</Label>
								<select
									id="sp-type"
									name="contractType"
									disabled={!data.canEdit}
									class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-2.5 text-xs"
								>
									{#each CONTRACT_TYPES as ct (ct)}
										<option value={ct} selected={ct === sp.contractType}>
											{CONTRACT_TYPE_LABELS[ct]}
										</option>
									{/each}
								</select>
							</div>
							<div class="space-y-1">
								<Label for="sp-role" class="text-xs">Default rota role</Label>
								<select
									id="sp-role"
									name="defaultRoleLabel"
									disabled={!data.canEdit}
									class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-2.5 text-xs"
								>
									{#each ROTA_ROLE_PRESETS as preset (preset)}
										<option value={preset} selected={preset === sp.defaultRoleLabel}>
											{preset}
										</option>
									{/each}
								</select>
							</div>
						</div>

						<div class="grid gap-3 sm:grid-cols-2">
							<div class="space-y-1">
								<Label for="sp-min" class="text-xs">Min weekly hours</Label>
								<Input
									id="sp-min"
									name="minWeeklyHrs"
									type="number"
									min="0"
									max="80"
									step="0.5"
									disabled={!data.canEdit}
									value={String(sp.minWeeklyHrs)}
									class="h-9 text-xs"
								/>
							</div>
							<div class="space-y-1">
								<Label for="sp-max" class="text-xs">Max weekly hours (optional)</Label>
								<Input
									id="sp-max"
									name="maxWeeklyHrs"
									type="number"
									min="0"
									max="80"
									step="0.5"
									disabled={!data.canEdit}
									value={sp.maxWeeklyHrs !== null ? String(sp.maxWeeklyHrs) : ''}
									placeholder="No cap"
									class="h-9 text-xs"
								/>
							</div>
						</div>

						<div class="flex flex-wrap gap-4 text-xs text-ink-primary">
							<label class="flex items-center gap-1.5">
								<input
									type="checkbox"
									name="canOpen"
									disabled={!data.canEdit}
									checked={sp.canOpen}
									class="accent-sage-accent"
								/>
								<span>Keyholder / Can Open</span>
							</label>
							<label class="flex items-center gap-1.5">
								<input
									type="checkbox"
									name="canClose"
									disabled={!data.canEdit}
									checked={sp.canClose}
									class="accent-sage-accent"
								/>
								<span>Keyholder / Can Close</span>
							</label>
						</div>

						<div class="space-y-1">
							<span class="text-xs font-medium text-ink-primary">Recurring unavailable days</span>
							<div class="flex flex-wrap gap-2">
								{#each DAY_KEYS as day (day)}
									<label
										class="flex items-center gap-1 rounded-md border border-border-mid bg-surface-subtle px-2 py-1 text-xs"
									>
										<input
											type="checkbox"
											name={`unavail_${day}`}
											disabled={!data.canEdit}
											checked={sp.unavailableDays.includes(day)}
											class="accent-sage-accent"
										/>
										<span>{day}</span>
									</label>
								{/each}
							</div>
						</div>

						<div class="space-y-1">
							<Label for="sp-notes" class="text-xs">Scheduling notes</Label>
							<Input
								id="sp-notes"
								name="schedulingNotes"
								disabled={!data.canEdit}
								value={sp.schedulingNotes}
								placeholder="e.g. No clopens, prefers AM shifts"
								class="h-9 text-xs"
							/>
						</div>

						{#if data.canEdit}
							<Button type="submit" class="bg-pine-dark text-white hover:bg-pine-mid">
								Save Contractual Profile
							</Button>
						{/if}
					</form>
				</div>
			</div>

			<!-- Stored Documents & Live Extraction Queue -->
			<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 class="text-sm font-bold text-pine-dark">Stored Documents &amp; Extraction Queue</h2>
						<p class="text-xs text-ink-muted">
							All downloads are audit-logged. Queued documents retry automatically with backoff.
						</p>
					</div>
					{#if hasActiveQueueJobs}
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={pollingQueue}
							onclick={() => kickQueue()}
							class="h-8 text-xs"
						>
							{#if pollingQueue}
								<Loader2 class="size-3.5 animate-spin" />
								Checking queue…
							{:else}
								<RefreshCw class="size-3.5" />
								Process Queue Now
							{/if}
						</Button>
					{/if}
				</div>

				{#if dossier.documents.length === 0}
					<p class="mt-4 text-xs text-ink-muted">No documents uploaded for {member.name} yet.</p>
				{:else}
					<div class="mt-4 space-y-3">
						{#each dossier.documents as doc (doc.id)}
							<div class="rounded-xl border border-border-sage bg-surface-subtle p-4">
								<div class="flex flex-wrap items-start justify-between gap-3">
									<div>
										<div class="flex flex-wrap items-center gap-2">
											<span class="text-sm font-bold text-pine-dark">{doc.title}</span>
											<StatusPill
												tone="neutral"
												label={`${STAFF_DOCUMENT_TYPE_LABELS[doc.documentType]} v${doc.version}`}
											/>
											{#if doc.extractionStatus === 'completed'}
												<StatusPill tone="pass" label="AI Extracted" />
											{:else if doc.extractionStatus === 'processing'}
												<StatusPill tone="info" label="Extracting…" />
											{:else if doc.extractionStatus === 'pending'}
												<StatusPill
													tone="caution"
													label={doc.extractionAttempts > 0
														? `Retrying ${formatRetryEta(doc.nextRetryAt)} (${doc.extractionAttempts}/${doc.maxAttempts})`
														: 'Queued for AI'}
												/>
											{:else if doc.extractionStatus === 'failed'}
												<StatusPill tone="critical" label="Extraction Failed" />
											{/if}
										</div>
										<p class="mt-1 text-xs text-ink-muted">
											{doc.fileName} ({formatBytes(doc.fileSizeBytes)}) · Uploaded by
											{doc.uploadedByName} on {formatUKDate(doc.createdAt.slice(0, 10))}
											{#if doc.expiresAt}
												· Expires {formatUKDate(doc.expiresAt)}
											{/if}
										</p>
										{#if doc.extractionError}
											<p class="mt-1 text-xs text-status-danger">
												Last error: {doc.extractionError}
											</p>
										{/if}
									</div>

									<div class="flex flex-wrap items-center gap-2">
										<a
											href={`/api/staff-documents/${doc.id}/download`}
											class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-mid bg-white px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
										>
											<Download class="size-3.5 text-sage-accent" />
											Download
										</a>

										{#if data.canEdit && (doc.extractionStatus === 'failed' || (doc.extractionStatus === 'pending' && doc.extractionAttempts > 0))}
											<form method="POST" action="?/retryExtraction" use:enhance>
												<input type="hidden" name="documentId" value={doc.id} />
												<Button type="submit" size="sm" variant="outline" class="h-8 text-xs">
													<RefreshCw class="size-3.5" />
													Retry Now
												</Button>
											</form>
										{/if}
									</div>
								</div>

								{#if doc.extractedTerms}
									<div class="mt-3 rounded-lg border border-border-sage bg-white p-3">
										<div class="flex flex-wrap items-center justify-between gap-2">
											<span class="flex items-center gap-1.5 text-xs font-bold text-pine-dark">
												<Sparkles class="size-3.5 text-sage-accent" />
												Extracted Contract Terms
												{#if doc.termsAppliedAt}
													<span class="font-normal text-status-pass">(Applied)</span>
												{/if}
											</span>
											{#if data.canEdit}
												<form method="POST" action="?/applyTerms" use:enhance>
													<input type="hidden" name="documentId" value={doc.id} />
													<Button
														type="submit"
														size="sm"
														class="h-7 bg-sage-accent text-xs text-white hover:bg-sage-hover"
													>
														{doc.termsAppliedAt ? 'Re-apply to Profile' : 'Apply to Profile'}
													</Button>
												</form>
											{/if}
										</div>

										<div class="mt-2 grid gap-2 text-xs sm:grid-cols-3">
											{#if doc.extractedTerms.contractType}
												<div>
													<span class="text-ink-muted">Type:</span>
													<strong>{CONTRACT_TYPE_LABELS[doc.extractedTerms.contractType]}</strong>
												</div>
											{/if}
											{#if doc.extractedTerms.minWeeklyHrs !== null}
												<div>
													<span class="text-ink-muted">Min Hrs:</span>
													<strong>{doc.extractedTerms.minWeeklyHrs}h/wk</strong>
												</div>
											{/if}
											{#if doc.extractedTerms.maxWeeklyHrs !== null}
												<div>
													<span class="text-ink-muted">Max Hrs:</span>
													<strong>{doc.extractedTerms.maxWeeklyHrs}h/wk</strong>
												</div>
											{/if}
											{#if doc.extractedTerms.startDate}
												<div>
													<span class="text-ink-muted">Start:</span>
													<strong>{formatUKDate(doc.extractedTerms.startDate)}</strong>
												</div>
											{/if}
											{#if doc.extractedTerms.holidayEntitlementDays !== null}
												<div>
													<span class="text-ink-muted">Holiday:</span>
													<strong>{doc.extractedTerms.holidayEntitlementDays} days</strong>
												</div>
											{/if}
											{#if doc.extractedTerms.noticePeriod}
												<div>
													<span class="text-ink-muted">Notice:</span>
													<strong>{doc.extractedTerms.noticePeriod}</strong>
												</div>
											{/if}
										</div>
									</div>
								{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</Tabs.Content>

		<!-- TAB 3: TRAINING & SKILLS -->
		<Tabs.Content value="training" class="space-y-4">
			<div class="grid gap-4 md:grid-cols-2">
				<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
					<div class="flex items-center gap-2">
						<ShieldCheck class="size-4 text-sage-accent" />
						<h2 class="text-sm font-bold text-pine-dark">H&amp;S Induction &amp; Quizzes</h2>
					</div>
					{#if dossier.training.latestSignoff}
						<p class="mt-2 text-xs text-ink-primary">
							Signed <strong>{dossier.training.latestSignoff.handbookVersion}</strong> on
							{formatUKDate(dossier.training.latestSignoff.signedAt.slice(0, 10))}
							{#if dossier.training.latestSignoff.expiresAt}
								· Expires {formatUKDate(dossier.training.latestSignoff.expiresAt.slice(0, 10))}
							{/if}
						</p>
					{:else}
						<p class="mt-2 text-xs text-status-danger">No H&amp;S induction sign-off recorded.</p>
					{/if}
					<p class="mt-2 text-xs text-ink-muted">
						Quizzes passed: <strong>{dossier.training.passedQuizzesCount}</strong> of
						{dossier.training.quizzes.length} attempts
					</p>
				</div>

				<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
					<div class="flex items-center gap-2">
						<Award class="size-4 text-sage-accent" />
						<h2 class="text-sm font-bold text-pine-dark">Skills Matrix &amp; Inspections</h2>
					</div>
					{#if dossier.training.skills.length === 0}
						<p class="mt-2 text-xs text-ink-muted">No task skill grades recorded yet.</p>
					{:else}
						<div class="mt-3 divide-y divide-border-sage text-xs">
							{#each dossier.training.skills as sk (sk.id)}
								<div class="flex items-center justify-between py-2">
									<div>
										<span class="font-semibold text-ink-primary">{sk.templateTitle}</span>
										<span class="ml-1.5 text-ink-muted">({sk.category})</span>
									</div>
									<div class="flex items-center gap-2">
										<span class="text-ink-muted">{sk.totalCompletions} runs</span>
										<StatusPill tone={sk.grade >= 3 ? 'pass' : 'info'} label={`Grade ${sk.grade}`} />
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 4: ROTA HISTORY -->
		<Tabs.Content value="rota">
			<div class="overflow-x-auto rounded-2xl border border-border-sage bg-white shadow-xs">
				{#if dossier.rotaHistory.length === 0}
					<p class="p-6 text-xs text-ink-muted">No rota history recorded for {member.name} yet.</p>
				{:else}
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
								<th class="px-4 py-3">Week Ending</th>
								<th class="px-3 py-3">Role</th>
								{#each DAY_KEYS as d (d)}
									<th class="px-2 py-3 text-center">{d}</th>
								{/each}
								<th class="px-4 py-3 text-right">Actual / Forecast</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#each dossier.rotaHistory as row (row.id)}
								<tr class="hover:bg-surface-subtle/60">
									<td class="px-4 py-2.5 font-semibold text-pine-dark">
										<a
											href={`/rota?week=${encodeURIComponent(row.weekEnding)}`}
											class="hover:underline"
										>
											{formatUKDate(row.weekEnding)}
										</a>
									</td>
									<td class="px-3 py-2.5 text-ink-muted">{row.roleLabel}</td>
									{#each DAY_KEYS as d (d)}
										<td class="px-2 py-2.5 text-center text-ink-primary">
											{row.shifts?.[d] || '—'}
										</td>
									{/each}
									<td class="px-4 py-2.5 text-right font-semibold text-pine-dark">
										{formatNumber(row.actualTotal, 1)}h / {formatNumber(row.forecastTotal, 1)}h
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</div>
		</Tabs.Content>

		<!-- TAB 5: ACCOUNT & ACCESS -->
		{#if data.canManageAccount}
			<Tabs.Content value="account" class="space-y-5">
				<div class="grid gap-5 lg:grid-cols-2">
					<!-- Account Details -->
					<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
						<h2 class="text-sm font-bold text-pine-dark">Account Details &amp; Role</h2>
						<form method="POST" action="?/updateAccount" use:enhance class="mt-4 space-y-3">
							<div class="grid gap-3 sm:grid-cols-2">
								<div class="space-y-1">
									<Label for="acc-name" class="text-xs">Full name</Label>
									<Input id="acc-name" name="name" required value={member.name} class="h-9 text-xs" />
								</div>
								<div class="space-y-1">
									<Label for="acc-display" class="text-xs">Display name</Label>
									<Input
										id="acc-display"
										name="displayName"
										value={member.displayName}
										class="h-9 text-xs"
									/>
								</div>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<div class="space-y-1">
									<Label for="acc-role" class="text-xs">Role</Label>
									<select
										id="acc-role"
										name="role"
										class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-2.5 text-xs"
									>
										<option value="staff" selected={member.role === 'staff'}>Staff / Keyholder</option>
										{#if data.isAdmin}
											<option value="manager" selected={member.role === 'manager'}>Café Manager</option>
											<option value="admin" selected={member.role === 'admin'}>Owner / Admin</option>
										{/if}
									</select>
								</div>
								<div class="space-y-1">
									<Label for="acc-branch" class="text-xs">Branch access</Label>
									<select
										id="acc-branch"
										name="branchAccess"
										class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-2.5 text-xs"
									>
										{#each data.branches as b (b.id)}
											<option value={b.id} selected={member.branchAccess === b.id}>{b.name}</option>
										{/each}
										{#if data.isAdmin}
											<option value="all" selected={member.branchAccess === 'all'}>All Branches</option>
										{/if}
									</select>
								</div>
							</div>

							<div class="grid gap-3 sm:grid-cols-2">
								<div class="space-y-1">
									<Label for="acc-title" class="text-xs">Job title</Label>
									<Input id="acc-title" name="jobTitle" value={member.jobTitle} class="h-9 text-xs" />
								</div>
								<div class="space-y-1">
									<Label for="acc-phone" class="text-xs">Phone</Label>
									<Input id="acc-phone" name="phone" value={member.phone} class="h-9 text-xs" />
								</div>
							</div>

							<Button type="submit" class="bg-pine-dark text-white hover:bg-pine-mid">
								Save Account Details
							</Button>
						</form>
					</div>

					<!-- Security & Lifecycle -->
					<div class="space-y-4">
						<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
							<div class="flex items-center gap-2">
								<KeyRound class="size-4 text-sage-accent" />
								<h2 class="text-sm font-bold text-pine-dark">Reset Password</h2>
							</div>
							<form method="POST" action="?/resetPassword" use:enhance class="mt-3 flex gap-2">
								<Input
									name="newPassword"
									type="password"
									minlength={8}
									required
									placeholder="New password (min 8 chars)"
									class="h-9 flex-1 text-xs"
								/>
								<Button type="submit" variant="outline" class="h-9 text-xs">
									Reset Password
								</Button>
							</form>
						</div>

						<div class="rounded-2xl border border-border-sage bg-white p-5 shadow-xs">
							<h2 class="text-sm font-bold text-pine-dark">Archive &amp; Retention</h2>
							<p class="mt-1 text-xs text-ink-muted">
								<strong>Recommended:</strong> Archiving revokes login access and removes them from
								active rotas while preserving uploaded contracts, HR documents, training sign-offs,
								and payroll history for UK compliance retention.
							</p>
							<div class="mt-3 flex flex-wrap items-center gap-2">
								<form method="POST" action="?/toggleActive" use:enhance>
									<input type="hidden" name="active" value={member.active ? 'false' : 'true'} />
									<Button
										type="submit"
										variant="outline"
										class={member.active
											? 'h-9 border-status-warn/60 text-xs text-ink-primary hover:bg-status-warn-soft'
											: 'h-9 border-status-pass/60 text-xs text-ink-primary hover:bg-status-pass-soft'}
									>
										{#if member.active}
											<UserX class="size-3.5" />
											Archive Staff Member (Recommended)
										{:else}
											<UserCheck class="size-3.5" />
											Restore from Archive
										{/if}
									</Button>
								</form>

								{#if data.isAdmin}
									<Button
										type="button"
										variant="outline"
										onclick={() => {
											deleteOpen = true;
										}}
										class="h-9 border-status-danger/50 text-xs text-status-danger hover:bg-status-danger hover:text-white"
									>
										<Trash2 class="size-3.5" />
										Delete Permanently
									</Button>
								{/if}
							</div>
						</div>
					</div>
				</div>
			</Tabs.Content>
		{/if}
	</Tabs.Root>

	<!-- Delete Confirmation Dialog (Admin Only) -->
	{#if data.canManageAccount && data.isAdmin}
		<Dialog.Root bind:open={deleteOpen}>
			<Dialog.Content class="border-border-sage bg-white sm:max-w-md">
				<Dialog.Header>
					<Dialog.Title class="text-status-danger">Delete Staff Account</Dialog.Title>
					<Dialog.Description class="text-xs text-ink-muted">
						Permanently delete <strong>{member.name}</strong> ({member.email})? This cannot be
						undone and will permanently erase all uploaded contracts and HR documents. Consider
						<strong>archiving</strong> the account instead to preserve records for UK compliance.
					</Dialog.Description>
				</Dialog.Header>

				<Dialog.Footer class="mt-2 flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						onclick={() => {
							deleteOpen = false;
						}}
					>
						Cancel
					</Button>

					{#if member.active}
						<form
							method="POST"
							action="?/toggleActive"
							use:enhance={() => {
								return async ({ update }) => {
									deleteOpen = false;
									await update();
								};
							}}
						>
							<input type="hidden" name="active" value="false" />
							<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
								Archive Instead
							</Button>
						</form>
					{/if}

					<form method="POST" action="?/deleteUser">
						<Button type="submit" class="bg-status-danger text-white hover:bg-status-danger/90">
							Permanently Delete
						</Button>
					</form>
				</Dialog.Footer>
			</Dialog.Content>
		</Dialog.Root>
	{/if}
</div>
