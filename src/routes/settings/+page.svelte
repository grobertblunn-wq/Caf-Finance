<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertCircle,
		BookOpen,
		Building,
		CheckCircle2,
		Copy,
		Download,
		FileSpreadsheet,
		Gauge,
		KeyRound,
		Package,
		Plus,
		Search,
		Settings,
		ShieldCheck,
		Trash2
	} from '@lucide/svelte';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import * as Tabs from '#lib/components/ui/tabs';
	import { Textarea } from '#lib/components/ui/textarea';
	import type { AuditSeverity } from '#lib/domain/types';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let activeTab = $state<'branding' | 'compliance' | 'finance' | 'thresholds' | 'tills' | 'audit'>('branding');
	let copiedToken = $state(false);
	let syncedTab = $state(false);
	$effect(() => {
		if (!syncedTab) {
			activeTab = data.initialTab;
			syncedTab = true;
		}
	});

	async function copyCreatedToken(token: string) {
		try {
			await navigator.clipboard.writeText(token);
			copiedToken = true;
			setTimeout(() => {
				copiedToken = false;
			}, 2500);
		} catch {
			copiedToken = false;
		}
	}

	const declarationText = $derived((data.settings.declarationPoints ?? []).join('\n'));

	const auditExportUrl = $derived.by(() => {
		const params = new SvelteURLSearchParams({ format: 'csv' });
		if (data.auditFilters.severity) params.set('severity', data.auditFilters.severity);
		if (data.auditFilters.branch) params.set('branch', data.auditFilters.branch);
		if (data.auditFilters.q) params.set('q', data.auditFilters.q);
		return `/api/export/audit-logs?${params.toString()}`;
	});

	function severityTone(sev: AuditSeverity): 'info' | 'caution' | 'critical' | 'pass' {
		if (sev === 'security') return 'critical';
		if (sev === 'warning') return 'caution';
		if (sev === 'admin') return 'pass';
		return 'info';
	}
</script>


<div class="space-y-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<h1 class="text-2xl font-bold tracking-tight text-white">Settings &amp; Branding</h1>
				<p class="mt-1 text-sm text-mint-soft">
					Configure workspace identity, regulatory compliance declarations, master suppliers,
					finance classification rules, and inspect the security audit trail.
				</p>
			</div>
			<div class="flex items-center gap-2">
				<a
					href="/branches"
					class="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
				>
					<Building class="size-3.5" />
					<span>Manage Branches ({data.branches.length})</span>
				</a>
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

	<Tabs.Root bind:value={activeTab} class="w-full">
		<Tabs.List>
			<Tabs.Trigger value="branding">
				<Settings class="size-3.5" />
				<span>Branding &amp; General</span>
			</Tabs.Trigger>
			<Tabs.Trigger value="compliance">
				<ShieldCheck class="size-3.5" />
				<span>Compliance &amp; Training</span>
			</Tabs.Trigger>
			<Tabs.Trigger value="finance">
				<Package class="size-3.5" />
				<span>Suppliers &amp; Finance Rules</span>
			</Tabs.Trigger>
			<Tabs.Trigger value="thresholds">
				<Gauge class="size-3.5" />
				<span>Alert Thresholds</span>
			</Tabs.Trigger>
			<Tabs.Trigger value="tills">
				<KeyRound class="size-3.5" />
				<span>Till Sync ({data.tillDevices.length})</span>
			</Tabs.Trigger>
			{#if data.canViewAudit}
				<Tabs.Trigger value="audit">
					<Search class="size-3.5" />
					<span>Audit Log ({data.auditLogs.length})</span>
				</Tabs.Trigger>
			{/if}
		</Tabs.List>

		<!-- TAB 1: BRANDING & GENERAL -->
		<Tabs.Content value="branding">
			<form
				method="POST"
				action="?/saveBranding"
				use:enhance
				class="space-y-5 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
			>
				<div>
					<h2 class="text-lg font-bold text-ink-primary">Workspace Identity &amp; Locale</h2>
					<p class="mt-0.5 text-xs text-ink-muted">
						Displayed across the sidebar, login screens, exports, and printable compliance sheets.
					</p>
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="orgName">Organisation / Brand Name</Label>
						<Input id="orgName" name="orgName" required value={data.settings.orgName} />
					</div>
					<div class="space-y-1.5">
						<Label for="tagline">Portal Tagline</Label>
						<Input id="tagline" name="tagline" required value={data.settings.tagline} />
					</div>
				</div>

				<div class="grid gap-4 sm:grid-cols-4">
					<div class="space-y-1.5">
						<Label for="currencyCode">Currency Code</Label>
						<Input id="currencyCode" name="currencyCode" required value={data.settings.currencyCode} />
					</div>
					<div class="space-y-1.5">
						<Label for="currencySymbol">Currency Symbol</Label>
						<Input
							id="currencySymbol"
							name="currencySymbol"
							required
							value={data.settings.currencySymbol}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="locale">Locale</Label>
						<Input id="locale" name="locale" required value={data.settings.locale} />
					</div>
					<div class="space-y-1.5">
						<Label for="exportPrefix">Export Filename Prefix</Label>
						<Input id="exportPrefix" name="exportPrefix" required value={data.settings.exportPrefix} />
					</div>
				</div>

				<div class="max-w-sm space-y-1.5">
					<Label for="defaultBankAccount">Default Bank Account Label / Number</Label>
					<Input
						id="defaultBankAccount"
						name="defaultBankAccount"
						placeholder="Optional reference for imports"
						value={data.settings.defaultBankAccount}
					/>
				</div>

				<div class="flex justify-end border-t border-border-sage pt-4">
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Branding Settings
					</Button>
				</div>
			</form>
		</Tabs.Content>

		<!-- TAB 2: COMPLIANCE & TRAINING -->
		<Tabs.Content value="compliance">
			<form
				method="POST"
				action="?/saveCompliance"
				use:enhance
				class="space-y-5 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
			>
				<div>
					<h2 class="text-lg font-bold text-ink-primary">
						Regulatory Framework &amp; Staff Declarations
					</h2>
					<p class="mt-0.5 text-xs text-ink-muted">
						Customise the regulatory header, policy version, renewal interval, and mandatory
						staff certification statements shown in Training &amp; Compliance.
					</p>
				</div>

				<div class="grid gap-4 sm:grid-cols-3">
					<div class="space-y-1.5 sm:col-span-1">
						<Label for="complianceFramework">Compliance Framework Label</Label>
						<Input
							id="complianceFramework"
							name="complianceFramework"
							required
							value={data.settings.complianceFramework}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="handbookVersion">Active Handbook / Policy Version</Label>
						<Input
							id="handbookVersion"
							name="handbookVersion"
							required
							value={data.settings.handbookVersion}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="certificationValidityDays">Certification Renewal (Days)</Label>
						<Input
							id="certificationValidityDays"
							name="certificationValidityDays"
							type="number"
							min={30}
							max={3650}
							required
							value={String(data.settings.certificationValidityDays)}
						/>
					</div>
				</div>

				<div class="space-y-1.5">
					<Label for="declarationPointsRaw">Staff Declaration Checklist (one point per line)</Label>
					<Textarea
						id="declarationPointsRaw"
						name="declarationPointsRaw"
						rows={7}
						value={declarationText}
						class="font-sans text-sm"
					/>
				</div>

				<div class="flex justify-end border-t border-border-sage pt-4">
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Compliance Settings
					</Button>
				</div>
			</form>
		</Tabs.Content>

		<!-- TAB 3: SUPPLIERS & FINANCE RULES -->
		<Tabs.Content value="finance" class="space-y-6">
			<!-- Suppliers Card -->
			<section class="space-y-4 rounded-2xl border border-border-sage bg-white p-6 shadow-xs">
				<div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h2 class="text-lg font-bold text-ink-primary">Organisation Suppliers</h2>
						<p class="text-xs text-ink-muted">
							Managed supplier list pre-populated in Trading &amp; Cash-Up Goods Received sheets.
						</p>
					</div>
				</div>

				<form
					method="POST"
					action="?/createSupplier"
					use:enhance
					class="flex flex-wrap items-end gap-2 rounded-xl border border-border-sage bg-surface-subtle p-3.5"
				>
					<div class="min-w-48 flex-1 space-y-1">
						<Label for="sup-name" class="text-xs">Supplier Name</Label>
						<Input id="sup-name" name="name" required placeholder="e.g. Acme Bakery" class="h-9 bg-white" />
					</div>
					<div class="space-y-1">
						<Label for="sup-group" class="text-xs">Group</Label>
						<select
							id="sup-group"
							name="supplierGroup"
							class="h-9 rounded-lg border border-border-mid bg-white px-3 text-xs font-medium"
						>
							<option value="food">Food &amp; Drink</option>
							<option value="nonfood">Non-Food / Packaging</option>
						</select>
					</div>
					<Button type="submit" class="h-9 bg-sage-accent text-white hover:bg-sage-hover">
						<Plus class="size-3.5" />
						<span>Add Supplier</span>
					</Button>
				</form>

				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="border-b border-border-sage text-ink-muted uppercase">
								<th class="py-2 pr-3 font-semibold">Supplier</th>
								<th class="py-2 pr-3 font-semibold">Group</th>
								<th class="py-2 pr-3 font-semibold">Status</th>
								<th class="py-2 text-right font-semibold">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage/70">
							{#each data.suppliers as sup (sup.id)}
								<tr>
									<td class="py-2.5 pr-3 font-semibold text-ink-primary">{sup.name}</td>
									<td class="py-2.5 pr-3">
										<StatusPill
											tone={sup.supplierGroup === 'food' ? 'info' : 'neutral'}
											label={sup.supplierGroup === 'food' ? 'Food' : 'Non-Food'}
										/>
									</td>
									<td class="py-2.5 pr-3">
										<StatusPill
											tone={sup.active ? 'pass' : 'neutral'}
											label={sup.active ? 'Active' : 'Archived'}
										/>
									</td>
									<td class="py-2.5 text-right">
										<div class="inline-flex items-center gap-2">
											<form method="POST" action="?/toggleSupplier" use:enhance>
												<input type="hidden" name="id" value={sup.id} />
												<input type="hidden" name="active" value={String(!sup.active)} />
												<Button type="submit" variant="outline" size="sm" class="h-7 text-[11px]">
													{sup.active ? 'Archive' : 'Restore'}
												</Button>
											</form>
											<form method="POST" action="?/deleteSupplier" use:enhance>
												<input type="hidden" name="id" value={sup.id} />
												<Button
													type="submit"
													variant="outline"
													size="sm"
													class="h-7 border-status-danger/40 text-[11px] text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
												>
													<Trash2 class="size-3" />
												</Button>
											</form>
										</div>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<!-- Bank Classification Rules -->
			<section class="space-y-4 rounded-2xl border border-border-sage bg-white p-6 shadow-xs">
				<div>
					<h2 class="text-lg font-bold text-ink-primary">Bank CSV Auto-Classification Rules</h2>
					<p class="text-xs text-ink-muted">
						Keywords separated by <code>|</code> (e.g. <code>STRIPE|SQUARE</code>) matched against
						imported bank descriptions in priority order.
					</p>
				</div>

				<form
					method="POST"
					action="?/createBankRule"
					use:enhance
					class="grid gap-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5 sm:grid-cols-6"
				>
					<div class="space-y-1 sm:col-span-2">
						<Label for="rule-pattern" class="text-xs">Match Keywords (separate with |)</Label>
						<Input
							id="rule-pattern"
							name="matchPattern"
							required
							placeholder="SUMUP|ZETTLE"
							class="h-9 bg-white"
						/>
					</div>
					<div class="space-y-1">
						<Label for="rule-dir" class="text-xs">Direction</Label>
						<select
							id="rule-dir"
							name="direction"
							class="h-9 w-full rounded-lg border border-border-mid bg-white px-2.5 text-xs font-medium"
						>
							<option value="outflow">Money Out</option>
							<option value="inflow">Money In</option>
						</select>
					</div>
					<div class="space-y-1">
						<Label for="rule-cat" class="text-xs">Category</Label>
						<Input
							id="rule-cat"
							name="category"
							required
							placeholder="Card Takings"
							class="h-9 bg-white"
						/>
					</div>
					<div class="space-y-1">
						<Label for="rule-sup" class="text-xs">Supplier Label</Label>
						<Input id="rule-sup" name="supplier" placeholder="SumUp" class="h-9 bg-white" />
					</div>
					<div class="flex items-end">
						<Button type="submit" class="h-9 w-full bg-sage-accent text-white hover:bg-sage-hover">
							<Plus class="size-3.5" />
							<span>Add Rule</span>
						</Button>
					</div>
				</form>

				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="border-b border-border-sage text-ink-muted uppercase">
								<th class="py-2 pr-3 font-semibold">Pattern</th>
								<th class="py-2 pr-3 font-semibold">Direction</th>
								<th class="py-2 pr-3 font-semibold">Category</th>
								<th class="py-2 pr-3 font-semibold">Supplier</th>
								<th class="py-2 text-right font-semibold">Remove</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage/70">
							{#each data.bankRules as rule (rule.id)}
								<tr>
									<td class="py-2.5 pr-3 font-mono font-semibold text-pine-dark">
										{rule.matchPattern}
									</td>
									<td class="py-2.5 pr-3">
										<StatusPill
											tone={rule.direction === 'inflow' ? 'pass' : 'neutral'}
											label={rule.direction === 'inflow' ? 'Money In' : 'Money Out'}
										/>
									</td>
									<td class="py-2.5 pr-3 text-ink-primary">{rule.category}</td>
									<td class="py-2.5 pr-3 text-ink-muted">{rule.supplier || '—'}</td>
									<td class="py-2.5 text-right">
										<form method="POST" action="?/deleteBankRule" use:enhance>
											<input type="hidden" name="id" value={rule.id} />
											<Button
												type="submit"
												variant="outline"
												size="sm"
												class="h-7 border-status-danger/40 text-[11px] text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
											>
												<Trash2 class="size-3" />
											</Button>
										</form>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<!-- Forecast Default Assumptions -->
			<form
				method="POST"
				action="?/saveForecastDefaults"
				use:enhance
				class="space-y-4 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
			>
				<div class="flex items-center gap-2">
					<FileSpreadsheet class="size-4 text-sage-accent" />
					<div>
						<h2 class="text-lg font-bold text-ink-primary">Default Cashflow Forecast Levers</h2>
						<p class="text-xs text-ink-muted">
							Baseline cost assumptions loaded automatically by the 12-Month Forecast planner.
						</p>
					</div>
				</div>

				<div class="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
					<div class="space-y-1">
						<Label for="cogsPct" class="text-xs">Food &amp; Drink Cost %</Label>
						<Input
							id="cogsPct"
							name="cogsPct"
							type="number"
							step="0.1"
							value={String(data.mergedForecastLevers.cogsPct)}
						/>
					</div>
					<div class="space-y-1">
						<Label for="quarterlyRent" class="text-xs">Quarterly Rent</Label>
						<Input
							id="quarterlyRent"
							name="quarterlyRent"
							type="number"
							step="1"
							value={String(data.mergedForecastLevers.quarterlyRent)}
						/>
					</div>
					<div class="space-y-1">
						<Label for="electricityMonthly" class="text-xs">Electricity / Mo</Label>
						<Input
							id="electricityMonthly"
							name="electricityMonthly"
							type="number"
							step="1"
							value={String(data.mergedForecastLevers.electricityMonthly)}
						/>
					</div>
					<div class="space-y-1">
						<Label for="utilitiesOtherMonthly" class="text-xs">Other Utilities / Mo</Label>
						<Input
							id="utilitiesOtherMonthly"
							name="utilitiesOtherMonthly"
							type="number"
							step="1"
							value={String(data.mergedForecastLevers.utilitiesOtherMonthly)}
						/>
					</div>
					<div class="space-y-1">
						<Label for="hmrcPayeMonthly" class="text-xs">Payroll Tax / Mo</Label>
						<Input
							id="hmrcPayeMonthly"
							name="hmrcPayeMonthly"
							type="number"
							step="1"
							value={String(data.mergedForecastLevers.hmrcPayeMonthly)}
						/>
					</div>
					<div class="space-y-1">
						<Label for="directorDrawMonthly" class="text-xs">Owner Draw / Mo</Label>
						<Input
							id="directorDrawMonthly"
							name="directorDrawMonthly"
							type="number"
							step="1"
							value={String(data.mergedForecastLevers.directorDrawMonthly)}
						/>
					</div>
				</div>

				<div class="flex justify-end border-t border-border-sage pt-3">
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Forecast Defaults
					</Button>
				</div>
			</form>
		</Tabs.Content>

		<!-- TAB 4: ALERT THRESHOLDS -->
		<Tabs.Content value="thresholds" class="space-y-6">
			<form
				method="POST"
				action="?/saveAndonThresholds"
				use:enhance
				class="space-y-6 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 class="text-lg font-bold text-ink-primary">Alert Thresholds</h2>
						<p class="mt-0.5 text-xs text-ink-muted">
							Configure warning and urgent thresholds across Overview, Trading &amp; Cash-Up,
							Rota, and Finance.
						</p>
					</div>
				</div>

				<!-- Trading & WDB -->
				<div class="space-y-3">
					<h3 class="text-xs font-bold tracking-wider text-sage-accent uppercase">
						Trading &amp; Weekly Day Book
					</h3>
					<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<div class="space-y-1">
							<Label for="foodGpCautionPct" class="text-xs">Food Margin Warning (below %)</Label>
							<Input id="foodGpCautionPct" name="foodGpCautionPct" type="number" step="0.5" value={String(data.andonThresholds.foodGpCautionPct)} />
						</div>
						<div class="space-y-1">
							<Label for="foodGpCriticalPct" class="text-xs">Food Margin Urgent (below %)</Label>
							<Input id="foodGpCriticalPct" name="foodGpCriticalPct" type="number" step="0.5" value={String(data.andonThresholds.foodGpCriticalPct)} />
						</div>
						<div class="space-y-1">
							<Label for="cashVarianceCautionGbp" class="text-xs">Till Cash Difference Warning (±£)</Label>
							<Input id="cashVarianceCautionGbp" name="cashVarianceCautionGbp" type="number" step="1" value={String(data.andonThresholds.cashVarianceCautionGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="cashVarianceCriticalGbp" class="text-xs">Till Cash Difference Urgent (±£)</Label>
							<Input id="cashVarianceCriticalGbp" name="cashVarianceCriticalGbp" type="number" step="1" value={String(data.andonThresholds.cashVarianceCriticalGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="wastageCautionPct" class="text-xs">Food Wastage Warning (&gt; %)</Label>
							<Input id="wastageCautionPct" name="wastageCautionPct" type="number" step="0.1" value={String(data.andonThresholds.wastageCautionPct)} />
						</div>
						<div class="space-y-1">
							<Label for="wastageCriticalPct" class="text-xs">Food Wastage Urgent (&gt; %)</Label>
							<Input id="wastageCriticalPct" name="wastageCriticalPct" type="number" step="0.1" value={String(data.andonThresholds.wastageCriticalPct)} />
						</div>
						<div class="space-y-1">
							<Label for="refundCautionPct" class="text-xs">Refunds Warning (&gt; %)</Label>
							<Input id="refundCautionPct" name="refundCautionPct" type="number" step="0.05" value={String(data.andonThresholds.refundCautionPct)} />
						</div>
						<div class="space-y-1">
							<Label for="refundCriticalPct" class="text-xs">Refunds Urgent (&gt; %)</Label>
							<Input id="refundCriticalPct" name="refundCriticalPct" type="number" step="0.05" value={String(data.andonThresholds.refundCriticalPct)} />
						</div>
					</div>
				</div>

				<!-- Labour & Rota -->
				<div class="space-y-3 border-t border-border-sage pt-4">
					<h3 class="text-xs font-bold tracking-wider text-sage-accent uppercase">
						Labour &amp; Rota
					</h3>
					<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<div class="space-y-1">
							<Label for="salesPerManHrCautionGbp" class="text-xs">Sales per Staff Hour Warning (&lt; £)</Label>
							<Input id="salesPerManHrCautionGbp" name="salesPerManHrCautionGbp" type="number" step="1" value={String(data.andonThresholds.salesPerManHrCautionGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="salesPerManHrCriticalGbp" class="text-xs">Sales per Staff Hour Urgent (&lt; £)</Label>
							<Input id="salesPerManHrCriticalGbp" name="salesPerManHrCriticalGbp" type="number" step="1" value={String(data.andonThresholds.salesPerManHrCriticalGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="rotaHoursOverCautionHrs" class="text-xs">Extra Rota Hours Warning (+hrs)</Label>
							<Input id="rotaHoursOverCautionHrs" name="rotaHoursOverCautionHrs" type="number" step="0.5" value={String(data.andonThresholds.rotaHoursOverCautionHrs)} />
						</div>
						<div class="space-y-1">
							<Label for="rotaHoursOverCriticalHrs" class="text-xs">Extra Rota Hours Urgent (+hrs)</Label>
							<Input id="rotaHoursOverCriticalHrs" name="rotaHoursOverCriticalHrs" type="number" step="0.5" value={String(data.andonThresholds.rotaHoursOverCriticalHrs)} />
						</div>
					</div>
				</div>

				<!-- Finance, Cost Drivers & Suppliers -->
				<div class="space-y-3 border-t border-border-sage pt-4">
					<h3 class="text-xs font-bold tracking-wider text-sage-accent uppercase">
						Finance, Costs &amp; Suppliers
					</h3>
					<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<div class="space-y-1">
							<Label for="primeCostCautionPct" class="text-xs">Food + Staff Cost Warning (&gt; %)</Label>
							<Input id="primeCostCautionPct" name="primeCostCautionPct" type="number" step="0.5" value={String(data.andonThresholds.primeCostCautionPct)} />
						</div>
						<div class="space-y-1">
							<Label for="primeCostCriticalPct" class="text-xs">Food + Staff Cost Urgent (&gt; %)</Label>
							<Input id="primeCostCriticalPct" name="primeCostCriticalPct" type="number" step="0.5" value={String(data.andonThresholds.primeCostCriticalPct)} />
						</div>
						<div class="space-y-1">
							<Label for="menuTargetGpPct" class="text-xs">Menu Target Margin (%)</Label>
							<Input id="menuTargetGpPct" name="menuTargetGpPct" type="number" step="0.5" value={String(data.andonThresholds.menuTargetGpPct)} />
						</div>
						<div class="space-y-1">
							<Label for="minCashBufferGbp" class="text-xs">Cash Safety Buffer Warning (&lt; £)</Label>
							<Input id="minCashBufferGbp" name="minCashBufferGbp" type="number" step="100" value={String(data.andonThresholds.minCashBufferGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="criticalCashBufferGbp" class="text-xs">Cash Safety Buffer Urgent (&lt; £)</Label>
							<Input id="criticalCashBufferGbp" name="criticalCashBufferGbp" type="number" step="100" value={String(data.andonThresholds.criticalCashBufferGbp)} />
						</div>
						<div class="space-y-1">
							<Label for="supplierCreepCautionPct" class="text-xs">Supplier Price Rise Warning (%)</Label>
							<Input id="supplierCreepCautionPct" name="supplierCreepCautionPct" type="number" step="1" value={String(data.andonThresholds.supplierCreepCautionPct)} />
						</div>
						<div class="space-y-1">
							<Label for="supplierCreepCriticalPct" class="text-xs">Supplier Price Rise Urgent (%)</Label>
							<Input id="supplierCreepCriticalPct" name="supplierCreepCriticalPct" type="number" step="1" value={String(data.andonThresholds.supplierCreepCriticalPct)} />
						</div>
						<div class="space-y-1">
							<Label for="supplierCreepMinInvoices" class="text-xs">Price Rise Min Orders</Label>
							<Input id="supplierCreepMinInvoices" name="supplierCreepMinInvoices" type="number" step="1" min="2" value={String(data.andonThresholds.supplierCreepMinInvoices)} />
						</div>
						<div class="space-y-1">
							<Label for="cogsMaxPct" class="text-xs">Food &amp; Drink Cost Max (%)</Label>
							<Input id="cogsMaxPct" name="cogsMaxPct" type="number" step="0.5" value={String(data.andonThresholds.cogsMaxPct)} />
						</div>
						<div class="space-y-1">
							<Label for="labourMaxPct" class="text-xs">Staff Wages Max (%)</Label>
							<Input id="labourMaxPct" name="labourMaxPct" type="number" step="0.5" value={String(data.andonThresholds.labourMaxPct)} />
						</div>
						<div class="space-y-1">
							<Label for="rentMaxPct" class="text-xs">Rent Max (%)</Label>
							<Input id="rentMaxPct" name="rentMaxPct" type="number" step="0.5" value={String(data.andonThresholds.rentMaxPct)} />
						</div>
						<div class="space-y-1">
							<Label for="utilitiesMaxPct" class="text-xs">Utilities Max (%)</Label>
							<Input id="utilitiesMaxPct" name="utilitiesMaxPct" type="number" step="0.5" value={String(data.andonThresholds.utilitiesMaxPct)} />
						</div>
					</div>
				</div>

				<!-- Compliance -->
				<div class="space-y-3 border-t border-border-sage pt-4">
					<h3 class="text-xs font-bold tracking-wider text-sage-accent uppercase">
						Compliance &amp; Certifications
					</h3>
					<div class="grid gap-4 sm:grid-cols-3">
						<div class="space-y-1">
							<Label for="certExpiringSoonDays" class="text-xs">Expiring-Soon Warning (Days)</Label>
							<Input id="certExpiringSoonDays" name="certExpiringSoonDays" type="number" step="1" min="7" value={String(data.andonThresholds.certExpiringSoonDays)} />
						</div>
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border-sage pt-4">
					<button
						type="submit"
						formaction="?/resetAndonThresholds"
						class="rounded-xl border border-border-sage bg-surface-subtle px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink-primary"
					>
						Reset to Defaults
					</button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Alert Thresholds
					</Button>
				</div>
			</form>
		</Tabs.Content>

		<!-- TAB 5: TILL SYNC & BRANCH TOKENS -->
		<Tabs.Content value="tills" class="space-y-4">
			{#if form?.createdTillToken}
				<div class="rounded-2xl border-2 border-sage-accent bg-surface-tint p-5 shadow-xs">
					<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<div>
							<p class="text-xs font-bold tracking-wider text-sage-accent uppercase">
								One-Time Till API Token — Copy Now
							</p>
							<p class="mt-1 text-sm font-semibold text-ink-primary">
								{form.createdTillName} ({form.createdTillBranchId})
							</p>
							<p class="mt-0.5 text-xs text-ink-muted">
								For security, this token is hashed in the database and will never be displayed again.
							</p>
						</div>
						<Button
							type="button"
							onclick={() => copyCreatedToken(String(form?.createdTillToken ?? ''))}
							class="bg-sage-accent text-white hover:bg-sage-hover"
						>
							<Copy class="size-3.5" />
							<span>{copiedToken ? 'Copied!' : 'Copy Token'}</span>
						</Button>
					</div>
					<pre
						class="mt-3 overflow-x-auto rounded-xl border border-border-mid bg-pine-dark p-3 font-mono text-xs text-mint-light select-all"
					>{form.createdTillToken}</pre>
				</div>
			{/if}

			<form
				method="POST"
				action="?/createTillDevice"
				use:enhance
				class="space-y-4 rounded-2xl border border-border-sage bg-white p-6 shadow-xs"
			>
				<div class="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 class="text-lg font-bold text-ink-primary">Register a POS Till (Branch-Bound Token)</h2>
						<p class="mt-0.5 text-xs text-ink-muted">
							Issue a separate token for each café till (e.g. Battlefield vs Shawlands). Every Z-report
							posted with a token is automatically routed to its assigned branch — no manual branch
							selection required on the till.
						</p>
					</div>
					<a
						href="/manual/sec-11-till-zreport-sop"
						class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border-sage bg-surface-subtle px-3 py-2 text-xs font-semibold text-ink-primary transition-colors hover:bg-surface-tint"
					>
						<BookOpen class="size-3.5 text-sage-accent" />
						<span>Read Till Sync SOP (SOP-11)</span>
					</a>
				</div>

				<div class="grid gap-4 sm:grid-cols-3">
					<div class="space-y-1.5">
						<Label for="till-branch">Branch Location</Label>
						<select
							id="till-branch"
							name="branchId"
							required
							class="h-10 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-sm font-medium text-ink-primary"
						>
							{#each data.branches as b (b.id)}
								<option value={b.id}>{b.name}</option>
							{/each}
						</select>
					</div>
					<div class="space-y-1.5 sm:col-span-2">
						<Label for="till-name">Till Name / Identifier</Label>
						<Input
							id="till-name"
							name="name"
							required
							placeholder="e.g. Battlefield Main Till (Sapphire S660)"
						/>
					</div>
				</div>

				<div class="flex flex-wrap items-center justify-between gap-3 pt-1">
					<p class="text-xs text-ink-muted">
						Endpoint: <code class="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-pine-dark">POST /api/integrations/till/z-report</code>
					</p>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						<Plus class="size-4" />
						<span>Generate Till Token</span>
					</Button>
				</div>
			</form>

			<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
				<div class="overflow-x-auto">
					<table class="w-full border-collapse text-left text-xs">
						<thead>
							<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
								<th class="px-4 py-3">Till Name</th>
								<th class="px-4 py-3">Bound Branch</th>
								<th class="px-4 py-3">Token Prefix</th>
								<th class="px-4 py-3">Status</th>
								<th class="px-4 py-3">Last Sync</th>
								<th class="px-4 py-3 text-right">Actions</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-border-sage">
							{#if data.tillDevices.length === 0}
								<tr>
									<td colspan="6" class="px-4 py-8 text-center text-ink-muted">
										No tills registered yet. Generate one token for Battlefield and one for Shawlands above.
									</td>
								</tr>
							{:else}
								{#each data.tillDevices as till (till.id)}
									<tr class="hover:bg-surface-subtle/60">
										<td class="px-4 py-3">
											<div class="font-semibold text-ink-primary">{till.name}</div>
											{#if till.hostname || till.macAddress}
												<div class="mt-0.5 font-mono text-[11px] text-ink-muted">
													{till.hostname}{till.hostname && till.macAddress ? ' · ' : ''}{till.macAddress}
												</div>
											{/if}
										</td>
										<td class="px-4 py-3">
											<StatusPill tone="info" label={till.branchName} />
										</td>
										<td class="px-4 py-3 font-mono text-[11px] text-pine-dark">
											{till.tokenPrefix}…
										</td>
										<td class="px-4 py-3">
											<StatusPill
												tone={till.active ? 'pass' : 'critical'}
												label={till.active ? 'Active' : 'Revoked'}
											/>
										</td>
										<td class="px-4 py-3 text-ink-muted">
											{#if till.lastSeenAt}
												<div class="font-medium text-ink-primary">
													{formatUKDate(till.lastSeenAt)} {till.lastSeenAt.toISOString().slice(11, 16)}
												</div>
												<div class="max-w-xs truncate text-[11px]" title={till.lastSyncMessage}>
													{till.lastSyncMessage}
												</div>
											{:else}
												<span>Never synced</span>
											{/if}
										</td>
										<td class="px-4 py-3 text-right">
											<div class="inline-flex items-center gap-1.5">
												<form method="POST" action="?/toggleTillDevice" use:enhance>
													<input type="hidden" name="id" value={till.id} />
													<input type="hidden" name="active" value={till.active ? 'false' : 'true'} />
													<Button
														type="submit"
														variant="outline"
														size="sm"
														class="h-7 px-2.5 text-[11px]"
													>
														{till.active ? 'Revoke' : 'Reactivate'}
													</Button>
												</form>
												<form method="POST" action="?/deleteTillDevice" use:enhance>
													<input type="hidden" name="id" value={till.id} />
													<Button
														type="submit"
														variant="ghost"
														size="sm"
														class="h-7 px-2 text-status-danger hover:bg-status-danger-soft"
														title="Delete till device"
													>
														<Trash2 class="size-3.5" />
													</Button>
												</form>
											</div>
										</td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
				</div>
			</div>
		</Tabs.Content>

		<!-- TAB 6: AUDIT LOG -->
		{#if data.canViewAudit}
			<Tabs.Content value="audit" class="space-y-4">
				<form
					method="GET"
					action="/settings"
					class="rounded-2xl border border-border-sage bg-white p-4 shadow-xs"
				>
					<input type="hidden" name="tab" value="audit" />
					<div class="grid gap-3 sm:grid-cols-5 sm:items-end">
						<div class="space-y-1 sm:col-span-2">
							<Label for="audit-q" class="text-xs text-ink-muted">Search</Label>
							<Input
								id="audit-q"
								name="q"
								value={data.auditFilters.q}
								placeholder="User, event type, detail..."
								class="h-9 bg-surface-subtle"
							/>
						</div>
						<div class="space-y-1">
							<Label for="audit-sev" class="text-xs text-ink-muted">Severity</Label>
							<select
								id="audit-sev"
								name="severity"
								value={data.auditFilters.severity}
								class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
							>
								<option value="">All Severities</option>
								<option value="info">Info</option>
								<option value="admin">Admin</option>
								<option value="warning">Warning</option>
								<option value="security">Security</option>
							</select>
						</div>
						<div class="space-y-1">
							<Label for="audit-branch" class="text-xs text-ink-muted">Branch</Label>
							<select
								id="audit-branch"
								name="branch"
								value={data.auditFilters.branch}
								class="h-9 w-full rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
							>
								<option value="">All</option>
								{#each data.branches as b (b.id)}
									<option value={b.id}>{b.name}</option>
								{/each}
								<option value="all">Company-wide</option>
							</select>
						</div>
						<div class="flex gap-2">
							<Button type="submit" class="h-9 flex-1 bg-sage-accent text-xs text-white hover:bg-sage-hover">
								Filter
							</Button>
							<a
								href={auditExportUrl}
								class="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-border-mid bg-surface-subtle px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
								title="Export CSV"
							>
								<Download class="size-3.5" />
							</a>
						</div>
					</div>
				</form>

				<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
					<div class="overflow-x-auto">
						<table class="w-full border-collapse text-left text-xs">
							<thead>
								<tr class="bg-table-head text-[11px] font-semibold tracking-wider text-mint-light uppercase">
									<th class="px-4 py-3">Timestamp</th>
									<th class="px-4 py-3">Severity</th>
									<th class="px-4 py-3">Event</th>
									<th class="px-4 py-3">User</th>
									<th class="px-4 py-3">Branch</th>
									<th class="px-4 py-3">Detail</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-border-sage">
								{#each data.auditLogs as log (log.id)}
									<tr class="hover:bg-surface-subtle/60">
										<td class="px-4 py-2.5 whitespace-nowrap text-ink-muted tabular-nums">
											{formatUKDate(log.occurredAt)} {log.occurredAt.toISOString().slice(11, 16)}
										</td>
										<td class="px-4 py-2.5">
											<StatusPill tone={severityTone(log.severity)} label={log.severity} />
										</td>
										<td class="px-4 py-2.5 font-mono text-[11px] text-pine-dark">{log.eventType}</td>
										<td class="px-4 py-2.5 font-medium text-ink-primary">{log.actorName}</td>
										<td class="px-4 py-2.5 text-ink-muted">{log.branch}</td>
										<td class="px-4 py-2.5 text-ink-primary">{log.detail}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			</Tabs.Content>
		{/if}
	</Tabs.Root>
</div>
