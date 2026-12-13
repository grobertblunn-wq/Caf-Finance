<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertCircle,
		ArrowRight,
		BookOpen,
		Building2,
		CheckCircle2,
		FileCheck2,
		Flame,
		Phone,
		Search,
		ShieldAlert,
		ShieldCheck,
		UserCheck,
		Wrench
	} from '@lucide/svelte';
	import AndonPageStrip from '#lib/components/AndonPageStrip.svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import { Progress } from '#lib/components/ui/progress';
	import * as Tabs from '#lib/components/ui/tabs';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let activeTab = $state<'modules' | 'certifications' | 'reference'>('modules');
	let lastInitialTab = $state<string | null>(null);
	$effect(() => {
		if (data.initialTab !== lastInitialTab) {
			activeTab = data.initialTab;
			lastInitialTab = data.initialTab;
		}
	});

	let moduleSearch = $state('');
	let moduleFilter = $state<'all' | 'passed' | 'remaining'>('all');
	let certSearch = $state('');
	let certFilter = $state<'all' | 'valid' | 'expiring_soon' | 'expired' | 'pending'>('all');

	let staffName = $state('');
	let roleLabel = $state('');
	let agreed = $state(false);
	let submitting = $state(false);

	$effect(() => {
		const _b = data.branchId;
		void _b;
		staffName = data.user?.name || data.user?.displayName || '';
		roleLabel = data.user?.jobTitle || data.user?.role || 'Team Member';
		agreed = false;
	});

	$effect(() => {
		if (form?.success && form.action === 'submitDeclaration') {
			agreed = false;
		}
	});

	const branchName = $derived(data.branch?.name ?? data.branchId);
	const totalModules = $derived(data.sections.length);
	const passedModules = $derived(data.sections.filter((s) => s.passed).length);
	const progressPct = $derived(totalModules > 0 ? Math.round((passedModules / totalModules) * 100) : 0);

	const filteredModules = $derived.by(() => {
		const q = moduleSearch.trim().toLowerCase();
		return data.sections.filter((sec) => {
			if (moduleFilter === 'passed' && !sec.passed) return false;
			if (moduleFilter === 'remaining' && sec.passed) return false;
			if (!q) return true;
			return `${sec.code} ${sec.title} ${sec.subtitle} ${sec.category}`.toLowerCase().includes(q);
		});
	});

	const validCertCount = $derived(data.certifications.filter((c) => c.certStatus === 'valid').length);
	const attentionCertCount = $derived(
		data.certifications.filter((c) => c.certStatus === 'expired' || c.certStatus === 'expiring_soon').length
	);
	const pendingCertCount = $derived(
		data.certifications.filter((c) => c.certStatus === 'pending').length
	);
	const certSignals = $derived(
		data.andon.signals.filter((s) => s.id === 'staff_certifications')
	);

	const filteredCerts = $derived.by(() => {
		const q = certSearch.trim().toLowerCase();
		return data.certifications.filter((c) => {
			if (certFilter !== 'all' && c.certStatus !== certFilter) return false;
			if (!q) return true;
			return `${c.staffName} ${c.roleLabel} ${c.verifiedByName ?? ''}`.toLowerCase().includes(q);
		});
	});

	const allergens = [
		'Celery',
		'Cereals containing Gluten',
		'Crustaceans',
		'Eggs',
		'Fish',
		'Lupin',
		'Milk',
		'Molluscs',
		'Mustard',
		'Tree Nuts',
		'Peanuts',
		'Sesame Seeds',
		'Soya',
		'Sulphur Dioxide / Sulphites'
	] as const;

	function certBadge(status: 'pending' | 'expired' | 'expiring_soon' | 'valid'): {
		tone: 'pass' | 'caution' | 'critical' | 'neutral';
		label: string;
	} {
		if (status === 'valid') return { tone: 'pass', label: 'Valid' };
		if (status === 'expiring_soon') return { tone: 'caution', label: 'Expiring Soon' };
		if (status === 'expired') return { tone: 'critical', label: 'Expired' };
		return { tone: 'neutral', label: 'Pending Verification' };
	}
</script>

<svelte:head>
	<title>Training &amp; Compliance ({branchName}) — {data.orgSettings.orgName}</title>
</svelte:head>

<div class="space-y-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-br from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<p class="text-xs font-semibold tracking-wider text-mint-soft uppercase">
					{data.orgSettings.complianceFramework} · {branchName}
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-white">
					Training &amp; Regulatory Compliance
				</h1>
				<p class="mt-1 text-sm text-mint-soft">
					Complete policy handbooks and knowledge quizzes, maintain statutory staff certifications
					with renewal tracking, and access branch safety quick-reference guides.
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<span
					class="rounded-full border border-sage-bright/40 bg-white/10 px-3 py-1 text-xs font-semibold text-mint-light"
				>
					Policy {data.orgSettings.handbookVersion} · {data.orgSettings.certificationValidityDays}d
					renewal
				</span>
			</div>
		</div>
	</section>

	{#if form?.error}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-danger/50 bg-status-danger-soft p-4 text-sm font-medium text-ink-primary"
			role="alert"
		>
			<AlertCircle class="mt-0.5 size-4 shrink-0 text-status-danger" />
			<span>{form.error}</span>
		</div>
	{/if}

	{#if form?.success}
		<div
			class="flex items-start gap-2.5 rounded-2xl border border-status-pass/45 bg-status-pass-soft p-4 text-sm font-medium text-ink-primary"
			role="status"
		>
			<CheckCircle2 class="mt-0.5 size-4 shrink-0 text-status-pass" />
			<span>{form.success}</span>
		</div>
	{/if}

	<!-- Staff Certifications ANDON -->
	<AndonPageStrip
		signals={certSignals}
		canResolve={data.andon.canResolve}
		title="Certification Compliance"
	/>

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'My Module Progress',
				value: `${passedModules} / ${totalModules}`,
				subtext: `${progressPct}% of handbook quizzes passed`
			},
			{
				label: 'Valid Certifications',
				value: String(validCertCount),
				subtext: `Verified & in date for ${branchName}`
			},
			{
				label: 'Expiring / Expired',
				value: String(attentionCertCount),
				subtext: `Due within ${data.andon.thresholds.certExpiringSoonDays} days or overdue`
			},
			{
				label: 'Pending Sign-Off',
				value: String(pendingCertCount),
				subtext: 'Awaiting manager verification'
			}
		]}
	/>

	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List>
			{#if data.permissions.canManual}
				<Tabs.Trigger value="modules">
					<BookOpen class="size-3.5" />
					<span>Policies &amp; Quizzes ({totalModules})</span>
				</Tabs.Trigger>
			{/if}
			{#if data.permissions.canSignoff}
				<Tabs.Trigger value="certifications">
					<ShieldCheck class="size-3.5" />
					<span>Certifications &amp; Renewals ({data.certifications.length})</span>
				</Tabs.Trigger>
			{/if}
			<Tabs.Trigger value="reference">
				<Building2 class="size-3.5" />
				<span>Safety &amp; Allergen Reference</span>
			</Tabs.Trigger>
		</Tabs.List>

		<!-- TAB 1: POLICIES & QUIZZES -->
		{#if data.permissions.canManual}
			<Tabs.Content value="modules" class="space-y-4">
				<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<div class="relative min-w-56 flex-1">
						<Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light" />
						<Input
							bind:value={moduleSearch}
							placeholder="Search policies, standards, or codes..."
							class="pl-9"
						/>
					</div>
					<div class="flex items-center gap-2">
						{#each [['all', 'All'], ['passed', 'Passed'], ['remaining', 'Remaining']] as const as [val, label] (val)}
							<button
								type="button"
								onclick={() => (moduleFilter = val)}
								class={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
									moduleFilter === val
										? 'bg-sage-accent text-white'
										: 'bg-surface-subtle text-ink-primary hover:bg-surface-tint'
								}`}
							>
								{label}
							</button>
						{/each}
					</div>
				</div>

				<div class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
					<div class="mb-2 flex items-center justify-between text-xs font-semibold text-ink-muted">
						<span>Overall Handbook Completion</span>
						<span>{progressPct}%</span>
					</div>
					<Progress value={progressPct} class="h-2.5" />
				</div>

				<div class="grid gap-4 md:grid-cols-2">
					{#each filteredModules as sec (sec.id)}
						<a
							href={`/manual/${sec.id}`}
							class="group flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-5 shadow-xs transition-all hover:-translate-y-0.5 hover:border-sage-accent hover:shadow-md"
						>
							<div>
								<div class="flex items-center justify-between gap-2">
									<span class="rounded-md border border-border-sage bg-surface-tint px-2 py-0.5 font-mono text-xs font-semibold text-ink-primary">
										{sec.code}
									</span>
									{#if sec.passed}
										<StatusPill tone="pass" label={`Passed (${sec.bestPct ?? sec.passMark}%)`} />
									{:else}
										<StatusPill tone="neutral" label={`${sec.questionCount} Questions`} />
									{/if}
								</div>
								<h2 class="mt-2.5 text-base font-bold text-ink-primary group-hover:text-sage-accent">
									{sec.title}
								</h2>
								<p class="mt-1 text-xs text-ink-muted">{sec.subtitle}</p>
							</div>
							<div class="mt-4 flex items-center justify-between border-t border-border-sage pt-3 text-xs text-ink-muted">
								<span>{sec.standard} · {sec.readMinutes} min</span>
								<span class="inline-flex items-center gap-1 font-semibold text-sage-accent">
									Open <ArrowRight class="size-3.5" />
								</span>
							</div>
						</a>
					{/each}
				</div>
			</Tabs.Content>
		{/if}

		<!-- TAB 2: CERTIFICATIONS & RENEWALS -->
		{#if data.permissions.canSignoff}
			<Tabs.Content value="certifications" class="space-y-6">
				{#if data.permissions.canSubmit}
					<form
						method="POST"
						action="?/submitDeclaration"
						use:enhance={() => {
							submitting = true;
							return async ({ update }) => {
								await update();
								submitting = false;
							};
						}}
						class="space-y-4 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div>
								<h2 class="text-lg font-bold text-ink-primary">
									Submit Regulatory Compliance Declaration
								</h2>
								<p class="text-xs text-ink-muted">
									Valid for {data.orgSettings.certificationValidityDays} days from submission
									({data.orgSettings.handbookVersion}).
								</p>
							</div>
							<StatusPill
								tone={data.userQuizStats.passedCount >= data.userQuizStats.totalCount &&
								data.userQuizStats.totalCount > 0
									? 'pass'
									: 'info'}
								label={`${data.userQuizStats.passedCount}/${data.userQuizStats.totalCount} Quizzes Passed`}
							/>
						</div>

						<ul class="space-y-2 rounded-xl border border-border-sage bg-surface-subtle p-4 text-xs text-ink-primary">
							{#each data.orgSettings.declarationPoints as point, idx (idx)}
								<li class="flex items-start gap-2">
									<FileCheck2 class="mt-0.5 size-3.5 shrink-0 text-sage-accent" />
									<span>{point}</span>
								</li>
							{/each}
						</ul>

						<div class="grid gap-3 sm:grid-cols-2">
							<div class="space-y-1.5">
								<Label for="cert-staff-name">Full Legal Name</Label>
								<Input id="cert-staff-name" name="staffName" required bind:value={staffName} />
							</div>
							<div class="space-y-1.5">
								<Label for="cert-role-label">Job Title / Role</Label>
								<Input id="cert-role-label" name="roleLabel" required bind:value={roleLabel} />
							</div>
						</div>

						<label class="flex items-start gap-2.5 text-xs font-medium text-ink-primary">
							<input
								type="checkbox"
								name="agreed"
								bind:checked={agreed}
								required
								class="mt-0.5 accent-sage-accent"
							/>
							<span>
								I confirm that I have read the policy documentation and agree to uphold all
								compliance requirements listed above.
							</span>
						</label>

						<div class="flex justify-end">
							<Button
								type="submit"
								disabled={submitting || !agreed}
								class="bg-sage-accent text-white hover:bg-sage-hover"
							>
								<UserCheck class="size-4" />
								<span>{submitting ? 'Submitting…' : 'Record Certification'}</span>
							</Button>
						</div>
					</form>
				{/if}

				<!-- Certifications Register -->
				<div class="space-y-3">
					<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs">
						<div class="relative min-w-56 flex-1">
							<Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-light" />
							<Input
								bind:value={certSearch}
								placeholder="Search staff member, role, or verifier..."
								class="pl-9"
							/>
						</div>
						<select
							bind:value={certFilter}
							aria-label="Filter certification status"
							class="h-9 rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
						>
							<option value="all">All Statuses</option>
							<option value="valid">Valid</option>
							<option value="expiring_soon">Expiring Soon</option>
							<option value="expired">Expired</option>
							<option value="pending">Pending Verification</option>
						</select>
					</div>

					<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
						<div class="overflow-x-auto">
							<table class="w-full border-collapse text-left text-xs">
								<thead>
									<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
										<th class="px-4 py-3">Staff Member</th>
										<th class="px-4 py-3">Role / Version</th>
										<th class="px-4 py-3">Declared</th>
										<th class="px-4 py-3">Renews / Expires</th>
										<th class="px-4 py-3">Status</th>
										<th class="px-4 py-3 text-right">Action</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-border-sage">
									{#each filteredCerts as cert (cert.id)}
										{@const badge = certBadge(cert.certStatus)}
										<tr class="hover:bg-surface-subtle/60">
											<td class="px-4 py-3 font-semibold text-ink-primary">{cert.staffName}</td>
											<td class="px-4 py-3 text-ink-muted">
												{cert.roleLabel} · {cert.handbookVersion}
											</td>
											<td class="px-4 py-3 tabular-nums">{formatUKDate(cert.declaredAt)}</td>
											<td class="px-4 py-3 tabular-nums">{formatUKDate(cert.effectiveExpiresAt)}</td>
											<td class="px-4 py-3">
												<StatusPill tone={badge.tone} label={badge.label} />
											</td>
											<td class="px-4 py-3 text-right">
												{#if cert.verifiedAt}
													<span class="text-ink-muted">
														Verified by {cert.verifiedByName ?? 'Manager'}
													</span>
												{:else if data.permissions.canVerify}
													<form method="POST" action="?/verifyDeclaration" use:enhance class="inline">
														<input type="hidden" name="signoffId" value={cert.id} />
														<Button
															type="submit"
															variant="outline"
															size="sm"
															class="h-7 border-sage-accent/45 text-[11px] text-ink-primary hover:bg-surface-tint"
														>
															Verify
														</Button>
													</form>
												{:else}
													<span class="text-ink-muted">Pending</span>
												{/if}
											</td>
										</tr>
									{:else}
										<tr>
											<td colspan="6" class="px-4 py-8 text-center text-ink-muted">
												No certifications recorded yet for {branchName}.
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</Tabs.Content>
		{/if}

		<!-- TAB 3: SAFETY & ALLERGEN REFERENCE -->
		<Tabs.Content value="reference" class="space-y-6">
			{#if data.branch}
				<section class="rounded-2xl border border-border-sage bg-white p-6 shadow-xs">
					<h2 class="text-lg font-bold text-ink-primary">{data.branch.name} Emergency &amp; Site Quick Reference</h2>
					<div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-muted">
								<Building2 class="size-3.5 text-sage-accent" /> Premises
							</p>
							<p class="mt-1 font-medium text-ink-primary">{data.branch.premises}</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-muted">
								<ShieldAlert class="size-3.5 text-sage-accent" /> First Aider
							</p>
							<p class="mt-1 font-medium text-ink-primary">{data.branch.firstAider}</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-muted">
								<Flame class="size-3.5 text-sage-accent" /> Fire Assembly Point
							</p>
							<p class="mt-1 font-medium text-ink-primary">{data.branch.fireAssembly}</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-muted">
								<Wrench class="size-3.5 text-sage-accent" /> Utility Shut-Offs
							</p>
							<p class="mt-1 font-medium text-ink-primary">{data.branch.shutoffs}</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-muted">
								<Phone class="size-3.5 text-sage-accent" /> Local EHO &amp; Nearest A&amp;E
							</p>
							<p class="mt-1 font-medium text-ink-primary">
								{data.branch.localEho} · {data.branch.nearestAe}
							</p>
						</div>
						<div class="rounded-xl border border-status-danger/40 bg-status-danger-soft/50 p-3.5 text-xs">
							<p class="flex items-center gap-1.5 font-semibold text-ink-primary">
								<Phone class="size-3.5 text-status-danger" /> Gas Emergency
							</p>
							<p class="mt-1 font-bold text-ink-primary">{data.branch.gasEmergency}</p>
						</div>
					</div>
				</section>
			{/if}

			<section class="rounded-2xl border border-border-sage bg-white p-6 shadow-xs">
				<h2 class="text-lg font-bold text-ink-primary">Statutory 14 Allergens Quick Reference</h2>
				<p class="mt-1 text-xs text-ink-muted">
					Never guess allergen content — always verify product packaging and use dedicated allergen-safe utensils.
				</p>
				<div class="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
					{#each allergens as allergen, i (allergen)}
						<div class="flex items-center gap-2.5 rounded-xl border border-border-sage bg-surface-subtle px-3.5 py-2.5 text-xs font-semibold text-ink-primary">
							<span class="flex size-5 shrink-0 items-center justify-center rounded-full bg-sage-accent text-[11px] font-bold text-white">
								{i + 1}
							</span>
							<span>{allergen}</span>
						</div>
					{/each}
				</div>
			</section>
		</Tabs.Content>
	</Tabs.Root>
</div>
