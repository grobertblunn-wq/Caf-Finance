<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertCircle,
		Award,
		BookOpen,
		CheckCircle2,
		ClipboardCheck,
		Clock,
		FileCheck2,
		Printer,
		Search,
		ShieldCheck,
		UserCheck
	} from '@lucide/svelte';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const branchName = $derived(
		data.branch?.name ?? (data.branchId === 'shawlands' ? 'Shawlands' : 'Battlefield')
	);
	const companyName = $derived(
		data.branch?.companyName ??
			(data.branchId === 'shawlands'
				? 'Spill The Beans Shawlands Ltd'
				: 'Spill The Beans Battlefield Ltd')
	);

	// Form state pre-filled from logged-in user and reset cleanly on user/branch change
	let staffName = $state('');
	let roleLabel = $state('');
	let agreed = $state(false);
	let submitting = $state(false);
	let verifyingId = $state<string | null>(null);

	$effect(() => {
		const _branch = data.branchId;
		void _branch;
		staffName = data.user?.name || data.user?.displayName || '';
		roleLabel = data.user?.jobTitle || (data.user?.role ? `${data.user.role}` : 'Team Member');
		agreed = false;
	});

	$effect(() => {
		if (form?.success && form.action === 'submitSignOff') {
			agreed = false;
		}
	});

	// Register filters
	let searchQuery = $state('');
	let statusFilter = $state<'all' | 'verified' | 'pending'>('all');

	const totalCount = $derived(data.signoffs.length);
	const verifiedCount = $derived(data.signoffs.filter((s) => Boolean(s.verifiedAt)).length);
	const pendingCount = $derived(totalCount - verifiedCount);

	const filteredSignoffs = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		return data.signoffs.filter((row) => {
			const isVerified = Boolean(row.verifiedAt);
			if (statusFilter === 'verified' && !isVerified) return false;
			if (statusFilter === 'pending' && isVerified) return false;
			if (!q) return true;
			const hay = `${row.staffName} ${row.roleLabel} ${row.verifiedByName ?? ''}`.toLowerCase();
			return hay.includes(q);
		});
	});

	const declarationPoints = [
		'I have read and understood the Spill The Beans Health & Safety & FSS CookSafe Handbook (v3.0 2026), including CCP-04 cold storage limits (Food Fridges 0–5°C, Critical >8°C; Freezers ≤−18°C) and mandatory HACCP Principle 5 corrective actions.',
		'I understand the 14 UK Legal Allergens (Natasha’s Law / UK FIC Regulations), cross-contamination controls (dedicated plant-milk steam wand wiping/purging & clean utensils), and the strict zero-guess allergen policy.',
		'I will report any vomiting, diarrhoea, or foodborne illness immediately and will NOT return to food handling duties until at least 48 hours clear of symptoms (Food Hygiene (Scotland) Regulations 2006).',
		'I know the location of my branch’s fire assembly point, fire extinguishers, utility shut-offs, COSHH safety data sheets, first aid kit, and appointed first aider.',
		'I understand that accurate twice-daily temperature logging, clean-as-you-go sanitising (BS EN 1276 / 13697 contact times), and honest incident reporting are mandatory conditions of working on shift.'
	] as const;

	const quizAllPassed = $derived(
		data.userQuizStats.passedCount >= data.userQuizStats.totalCount &&
			data.userQuizStats.totalCount > 0
	);
</script>

<svelte:head>
	<title>Staff Induction Sign-Off ({branchName}) — Spill The Beans</title>
</svelte:head>

<div class="print-portrait space-y-6">
	<!-- Print-Only EHO Compliance Register Header -->
	<div class="print-only rounded-xl bg-pine-dark p-4 text-white">
		<p class="text-[10px] font-bold tracking-widest text-mint-soft uppercase">
			Food Standards Scotland · Staff Training &amp; Induction Compliance Register
		</p>
		<h1 class="mt-0.5 text-lg font-bold text-white">
			{companyName} — {branchName} Branch Sign-Off Register
		</h1>
		{#if data.branch?.premises}
			<p class="mt-0.5 text-xs text-mint-light">Premises: {data.branch.premises}</p>
		{/if}
	</div>

	<!-- Screen Deep Espresso-Pine Header Banner -->
	<section
		class="no-print relative overflow-hidden rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md sm:p-7"
	>
		<div class="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
			<div class="space-y-2">
				<div class="flex flex-wrap items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 rounded-full border border-sage-bright/50 bg-sage-accent/30 px-3 py-1 text-xs font-semibold text-mint-light"
					>
						<ClipboardCheck class="size-3.5" />
						EHO Training Compliance · {branchName}
					</span>
					<span class="text-xs font-medium text-mint-soft/85">
						Handbook v3.0 (2026) · Digital Audit Trail
					</span>
				</div>

				<h1 class="text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Staff Induction Sign-Off &amp; Compliance Register
				</h1>
				<p class="max-w-2xl text-sm text-mint-soft/90">
					Complete your legally binding CookSafe &amp; Health and Safety induction declaration for
					<strong class="font-semibold text-white">{companyName}</strong>. Your server-verified quiz
					pass count is automatically attached to your declaration.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2.5">
				<a
					href="/manual"
					class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
				>
					<BookOpen class="size-4" />
					<span>H&amp;S Manual &amp; Quizzes</span>
				</a>

				<button
					type="button"
					onclick={() => window.print()}
					class="inline-flex items-center gap-2 rounded-xl bg-sage-accent px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sage-hover"
				>
					<Printer class="size-4" />
					<span>Print Compliance Register</span>
				</button>
			</div>
		</div>
	</section>

	<!-- Server Action Feedback Banner -->
	{#if form?.error}
		<div
			role="alert"
			class="no-print flex items-start gap-3 rounded-2xl border border-status-danger/35 bg-status-danger-soft px-4 py-3 text-sm text-status-danger"
		>
			<AlertCircle class="mt-0.5 size-4 shrink-0" />
			<p class="font-medium">{form.error}</p>
		</div>
	{:else if form?.success}
		<div
			role="status"
			class="no-print flex items-start gap-3 rounded-2xl border border-status-pass/35 bg-status-pass-soft px-4 py-3 text-sm text-status-pass"
		>
			<CheckCircle2 class="mt-0.5 size-4 shrink-0" />
			<p class="font-medium">{form.success}</p>
		</div>
	{/if}

	<!-- KPI Strip -->
	<section class="no-print grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Sign-off metrics">
		<KpiCard
			label={`Total Sign-Offs (${branchName})`}
			value={String(totalCount)}
			subtext="Submitted induction declarations on record"
			icon={FileCheck2}
		/>

		<KpiCard
			label="Manager Verified"
			value={String(verifiedCount)}
			subtext="Countersigned & EHO inspection ready"
			tone={verifiedCount > 0 ? 'pass' : 'default'}
			icon={ShieldCheck}
		>
			{#snippet badge()}
				<StatusPill tone="pass" dot label="Verified" />
			{/snippet}
		</KpiCard>

		<KpiCard
			label="Pending Verification"
			value={String(pendingCount)}
			subtext="Awaiting Manager / Admin countersign"
			tone={pendingCount > 0 ? 'caution' : 'pass'}
			icon={Clock}
		>
			{#snippet badge()}
				<StatusPill
					tone={pendingCount > 0 ? 'caution' : 'pass'}
					dot
					label={pendingCount > 0 ? 'Action Needed' : 'Up to Date'}
				/>
			{/snippet}
		</KpiCard>

		<KpiCard
			label="Your Verified Quizzes"
			value={`${data.userQuizStats.passedCount} / ${data.userQuizStats.totalCount}`}
			subtext="Server-verified CookSafe sections passed"
			tone={quizAllPassed ? 'pass' : 'info'}
			href="/manual"
			icon={Award}
		>
			{#snippet badge()}
				<StatusPill
					tone={quizAllPassed ? 'pass' : 'info'}
					label={quizAllPassed ? 'All Passed' : 'Continue Quizzes'}
				/>
			{/snippet}
		</KpiCard>
	</section>

	<!-- ====================================================================== -->
	<!-- DIGITAL INDUCTION DECLARATION FORM                                     -->
	<!-- ====================================================================== -->
	{#if data.permissions.canSubmit}
		<section class="no-print rounded-3xl border border-border-sage bg-white p-5 shadow-xs sm:p-7">
			<div
				class="flex flex-wrap items-start justify-between gap-4 border-b border-border-sage pb-4"
			>
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pine-dark text-mint-light"
					>
						<UserCheck class="size-5" />
					</div>
					<div>
						<h2 class="text-base font-bold text-ink-primary">
							Digital Food Hygiene &amp; CookSafe Induction Declaration
						</h2>
						<p class="mt-0.5 text-xs text-ink-muted">
							Submitting creates a permanent, timestamped compliance record for the {branchName}
							branch register.
						</p>
					</div>
				</div>

				<div class="flex items-center gap-2">
					<StatusPill
						tone={quizAllPassed ? 'pass' : 'info'}
						size="md"
						dot
						label={`Verified Quizzes: ${data.userQuizStats.passedCount} / ${data.userQuizStats.totalCount}`}
					/>
				</div>
			</div>

			{#if !quizAllPassed}
				<div
					class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-info/30 bg-status-info-soft/75 px-4 py-3 text-xs text-status-info"
				>
					<p class="font-medium">
						You have currently passed
						<strong>{data.userQuizStats.passedCount} of {data.userQuizStats.totalCount}</strong>
						handbook quizzes. Complete all 10 sections in the H&amp;S Manual for full induction certification.
					</p>
					<a
						href="/manual"
						class="shrink-0 font-bold underline underline-offset-4 hover:opacity-80"
					>
						Open Manual Quizzes →
					</a>
				</div>
			{/if}

			<form
				method="POST"
				action="?/submitSignOff"
				use:enhance={() => {
					submitting = true;
					return async ({ update }) => {
						submitting = false;
						await update({ reset: false });
					};
				}}
				class="mt-5 space-y-5"
			>
				<input type="hidden" name="handbookVersion" value="v3.0 (2026)" />

				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="signoff-name" class="text-xs font-semibold text-ink-primary">
							Full Legal Name <span class="text-status-danger">*</span>
						</Label>
						<Input
							id="signoff-name"
							name="staffName"
							type="text"
							required
							bind:value={staffName}
							placeholder="Your full name"
							class="rounded-xl border-border-mid bg-surface-subtle"
						/>
					</div>

					<div class="space-y-1.5">
						<Label for="signoff-role" class="text-xs font-semibold text-ink-primary">
							Job Title / Role <span class="text-status-danger">*</span>
						</Label>
						<Input
							id="signoff-role"
							name="roleLabel"
							type="text"
							required
							bind:value={roleLabel}
							placeholder="e.g. Barista, Supervisor, Kitchen Staff"
							class="rounded-xl border-border-mid bg-surface-subtle"
						/>
					</div>
				</div>

				<!-- Legal Compliance Declaration Checklist -->
				<div class="rounded-2xl border border-border-sage bg-surface-subtle p-4 sm:p-5">
					<h3 class="text-xs font-bold tracking-wider text-sage-muted uppercase">
						Mandatory Legal &amp; FSS CookSafe Declarations
					</h3>
					<ul class="mt-3 space-y-2.5">
						{#each declarationPoints as point, idx (idx)}
							<li class="flex items-start gap-2.5 text-xs leading-relaxed text-ink-primary">
								<CheckCircle2 class="mt-0.5 size-4 shrink-0 text-sage-accent" />
								<span>{point}</span>
							</li>
						{/each}
					</ul>
				</div>

				<!-- Mandatory Agreement Checkbox -->
				<label
					class="flex cursor-pointer items-start gap-3 rounded-2xl border border-border-strong/70 bg-surface-tint p-4"
				>
					<input
						type="checkbox"
						name="agreed"
						required
						bind:checked={agreed}
						class="mt-0.5 size-4 shrink-0 rounded border-border-mid accent-sage-accent"
					/>
					<span class="text-xs leading-relaxed font-semibold text-pine-dark">
						I confirm that I have read, understood, and agree to follow all Spill The Beans Health
						&amp; Safety, Food Hygiene (Scotland) Regulations 2006, and FSS CookSafe HACCP
						procedures (Handbook v3.0 2026) at the {branchName} branch.
					</span>
				</label>

				<div class="flex flex-wrap items-center justify-between gap-3">
					<p class="text-xs text-ink-muted">
						Signed electronically as <strong class="text-ink-primary">{data.user?.email}</strong> ·
						Snapshot of {data.userQuizStats.passedCount}/{data.userQuizStats.totalCount} passed quizzes
						recorded automatically.
					</p>
					<Button
						type="submit"
						disabled={!agreed || !staffName.trim() || !roleLabel.trim() || submitting}
						class="rounded-xl bg-sage-accent px-5 text-white hover:bg-sage-hover"
					>
						<ClipboardCheck class="size-4" />
						{submitting ? 'Submitting Sign-Off...' : 'Submit Digital Sign-Off'}
					</Button>
				</div>
			</form>
		</section>
	{/if}

	<!-- ====================================================================== -->
	<!-- BRANCH COMPLIANCE REGISTER                                             -->
	<!-- ====================================================================== -->
	<section
		class="overflow-hidden rounded-3xl border border-border-sage bg-white shadow-xs print:rounded-none print:border-0 print:shadow-none"
	>
		<div
			class="flex flex-col gap-3 border-b border-border-sage bg-surface-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
		>
			<div>
				<h2 class="text-base font-bold text-ink-primary">
					{branchName} Branch — Staff Sign-Off Compliance Register
				</h2>
				<p class="text-xs text-ink-muted">
					Showing {filteredSignoffs.length} of {totalCount} induction declaration{totalCount === 1
						? ''
						: 's'} for {companyName}
				</p>
			</div>

			<div class="no-print flex flex-wrap items-center gap-2">
				<div class="relative">
					<Search
						class="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-light"
					/>
					<Input
						type="search"
						bind:value={searchQuery}
						placeholder="Filter by staff name..."
						class="h-9 w-48 rounded-xl border-border-mid bg-white pl-8 text-xs sm:w-56"
					/>
				</div>

				<div class="inline-flex rounded-xl border border-border-sage bg-white p-0.5">
					{#each [{ id: 'all', label: 'All' }, { id: 'verified', label: 'Verified' }, { id: 'pending', label: 'Pending' }] as const as f (f.id)}
						<button
							type="button"
							onclick={() => (statusFilter = f.id)}
							class={[
								'rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
								statusFilter === f.id
									? 'bg-pine-dark text-white'
									: 'text-ink-muted hover:text-ink-primary'
							]}
						>
							{f.label}
						</button>
					{/each}
				</div>
			</div>
		</div>

		{#if filteredSignoffs.length === 0}
			<div class="px-6 py-12 text-center">
				<p class="text-sm font-bold text-ink-primary">No sign-off records match this view</p>
				<p class="mt-1 text-xs text-ink-muted">
					{totalCount === 0
						? `No staff induction declarations have been submitted for ${branchName} yet.`
						: 'Try clearing your search or status filter.'}
				</p>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="print-eho-table w-full min-w-[780px] border-collapse text-left text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="px-4 py-3 font-semibold">Staff Member</th>
							<th class="px-4 py-3 font-semibold">Role</th>
							<th class="px-4 py-3 font-semibold">Quizzes Passed</th>
							<th class="px-4 py-3 font-semibold">Handbook</th>
							<th class="px-4 py-3 font-semibold">Signed Timestamp</th>
							<th class="px-4 py-3 font-semibold">Verification Status</th>
							{#if data.permissions.canVerify}
								<th class="no-print px-4 py-3 text-right font-semibold">Manager Action</th>
							{/if}
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each filteredSignoffs as row (row.id)}
							{@const passedCount = row.sectionsPassed?.length ?? 0}
							{@const isVerified = Boolean(row.verifiedAt)}
							<tr class="hover:bg-surface-subtle/60">
								<td class="px-4 py-3 font-bold text-ink-primary">{row.staffName}</td>
								<td class="px-4 py-3 text-ink-muted">{row.roleLabel}</td>
								<td class="px-4 py-3 whitespace-nowrap">
									<StatusPill
										tone={passedCount >= 10 ? 'pass' : passedCount > 0 ? 'info' : 'neutral'}
										label={`${passedCount} / 10 passed`}
									/>
								</td>
								<td class="px-4 py-3 whitespace-nowrap text-ink-muted">{row.handbookVersion}</td>
								<td class="px-4 py-3 whitespace-nowrap text-ink-primary tabular-nums">
									{formatUKDate(row.declaredAt, { includeTime: true })}
								</td>
								<td class="px-4 py-3">
									{#if isVerified}
										<div class="flex flex-col items-start gap-0.5">
											<StatusPill tone="pass" dot label="Verified" />
											<span class="text-[11px] text-ink-muted">
												by {row.verifiedByName ?? 'Manager'} · {formatUKDate(row.verifiedAt, {
													includeTime: true
												})}
											</span>
										</div>
									{:else}
										<StatusPill tone="caution" dot label="Pending Manager Verification" />
									{/if}
								</td>

								{#if data.permissions.canVerify}
									<td class="no-print px-4 py-3 text-right whitespace-nowrap">
										{#if !isVerified}
											<form
												method="POST"
												action="?/verifySignOff"
												use:enhance={() => {
													verifyingId = row.id;
													return async ({ update }) => {
														verifyingId = null;
														await update({ reset: false });
													};
												}}
												class="inline-block"
											>
												<input type="hidden" name="signoffId" value={row.id} />
												<Button
													type="submit"
													size="sm"
													disabled={verifyingId === row.id}
													class="h-8 rounded-xl bg-sage-accent px-3 text-xs font-semibold text-white hover:bg-sage-hover"
												>
													<ShieldCheck class="size-3.5" />
													{verifyingId === row.id ? 'Verifying...' : 'Verify Sign-Off'}
												</Button>
											</form>
										{:else}
											<span
												class="inline-flex items-center gap-1 text-[11px] font-semibold text-status-pass"
											>
												<CheckCircle2 class="size-3.5" />
												Countersigned
											</span>
										{/if}
									</td>
								{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>
