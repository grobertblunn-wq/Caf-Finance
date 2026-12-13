<script lang="ts">
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { ArrowLeft, Download, Printer } from '@lucide/svelte';
	import { formatUKDate } from '#lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selectedTemplateId = $state('');
	let fromDate = $state('');
	let toDate = $state('');

	$effect(() => {
		selectedTemplateId = data.selectedTemplateId;
		fromDate = data.fromDate;
		toDate = data.toDate;
	});

	function applyFilters(): void {
		const params = new SvelteURLSearchParams();
		if (selectedTemplateId) params.set('templateId', selectedTemplateId);
		if (fromDate) params.set('from', fromDate);
		if (toDate) params.set('to', toDate);
		const qs = params.toString();
		goto(`/checks/print${qs ? `?${qs}` : ''}`);
	}

	const exportHref = $derived.by(() => {
		const params = new SvelteURLSearchParams({ branch: data.branchId });
		if (selectedTemplateId) params.set('templateId', selectedTemplateId);
		if (fromDate) params.set('from', fromDate);
		if (toDate) params.set('to', toDate);
		return `/api/export/checks?${params.toString()}`;
	});
</script>

<svelte:head>
	<title>Task Audit Report — {data.branch?.name ?? data.branchId}</title>
</svelte:head>

<div class="min-h-screen bg-canvas p-4 text-ink-primary sm:p-8 print:bg-white print:p-0">
	<div class="mx-auto max-w-6xl space-y-5">
		<!-- Screen-Only Controls -->
		<div class="no-print flex flex-col gap-3 rounded-2xl border border-border-sage bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
			<div class="flex flex-wrap items-center gap-2">
				<a
					href="/checks"
					class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
				>
					<ArrowLeft class="size-3.5" />
					Back to Tasks
				</a>

				<select
					aria-label="Filter by task"
					bind:value={selectedTemplateId}
					onchange={applyFilters}
					class="h-9 rounded-xl border border-border-mid bg-surface-subtle px-3 text-xs font-medium"
				>
					<option value="">All Tasks &amp; Checks</option>
					{#each data.templates as tpl (tpl.id)}
						<option value={tpl.id}>{tpl.title}</option>
					{/each}
				</select>

				<input
					type="date"
					aria-label="From date"
					bind:value={fromDate}
					onchange={applyFilters}
					class="h-9 rounded-xl border border-border-mid bg-surface-subtle px-2.5 text-xs"
				/>
				<span class="text-xs text-ink-muted">to</span>
				<input
					type="date"
					aria-label="To date"
					bind:value={toDate}
					onchange={applyFilters}
					class="h-9 rounded-xl border border-border-mid bg-surface-subtle px-2.5 text-xs"
				/>
			</div>

			<div class="flex items-center gap-2">
				<a
					href={exportHref}
					class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-sage-accent/50 bg-white px-3.5 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
				>
					<Download class="size-3.5" />
					Download CSV
				</a>
				<button
					type="button"
					onclick={() => window.print()}
					class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sage-accent px-4 text-xs font-semibold text-white hover:bg-sage-hover"
				>
					<Printer class="size-3.5" />
					Print / Save PDF
				</button>
			</div>
		</div>

		<!-- Printable Espresso-Pine Audit Header -->
		<header class="rounded-2xl border border-pine-light bg-pine-dark p-6 text-white print:rounded-none">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
				<div>
					<p class="text-[11px] font-semibold tracking-widest text-mint-soft uppercase">
						{data.org.orgName} · {data.org.complianceFramework}
					</p>
					<h1 class="mt-1 text-xl font-bold text-white">
						Audited Operations &amp; Safety Report
					</h1>
					<p class="mt-1 text-xs text-mint-soft">
						Scope: <strong class="text-white">{data.selectedTemplateTitle}</strong>
						{#if fromDate || toDate}
							· Period: {fromDate ? formatUKDate(fromDate) : 'Earliest'} to {toDate ? formatUKDate(toDate) : 'Latest'}
						{/if}
					</p>
				</div>

				<div class="rounded-xl border border-sage-bright/30 bg-pine-mid px-4 py-2.5 text-xs">
					<p class="font-bold text-white">{data.branch?.name ?? data.branchId}</p>
					<p class="text-mint-soft">{data.branch?.premises ?? data.branch?.location ?? ''}</p>
					<p class="mt-1 text-[11px] text-mint-soft">
						Generated {formatUKDate(data.generatedAt.slice(0, 10))} · {data.auditRows.length} records
					</p>
				</div>
			</div>
		</header>

		<!-- Audit Table -->
		<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs print:rounded-none print:shadow-none">
			<table class="w-full border-collapse text-left text-xs">
				<thead>
					<tr class="bg-table-head text-[10px] font-bold tracking-wider text-mint-light uppercase">
						<th class="px-3 py-2.5">Date / Time</th>
						<th class="px-3 py-2.5">Task</th>
						<th class="px-3 py-2.5">Done By</th>
						<th class="px-3 py-2.5">Outcome &amp; Readings</th>
						<th class="px-3 py-2.5">Inspection</th>
						<th class="px-3 py-2.5">Corrective Action / Issue Resolution</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					{#each data.auditRows as row (row.completionId)}
						<tr class="align-top">
							<td class="px-3 py-2.5 whitespace-nowrap tabular-nums">
								<p class="font-semibold text-ink-primary">{formatUKDate(row.checkDate)}</p>
								<p class="text-[11px] text-ink-muted">
									{row.completedAt.slice(11, 16)}
									{row.shiftSlot !== 'ANY' ? ` · ${row.shiftSlot}` : ''}
								</p>
							</td>
							<td class="px-3 py-2.5">
								<p class="font-bold text-ink-primary">{row.taskTitle}</p>
								<p class="text-[11px] text-ink-muted">{row.category}</p>
							</td>
							<td class="px-3 py-2.5 font-medium text-ink-primary">
								{row.completedByName}
							</td>
							<td class="px-3 py-2.5">
								<span class="inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold text-ink-primary uppercase {row.status === 'pass'
									? 'border-status-pass/50 bg-status-pass-soft'
									: row.status === 'caution'
										? 'border-status-warn/55 bg-status-warn-soft'
										: 'border-status-danger/55 bg-status-danger-soft'}">
									{row.status}
								</span>
								{#if row.numericValue !== null}
									<span class="ml-1 font-mono font-semibold text-ink-primary">
										{row.numericValue}{row.unitLabel}
									</span>
								{/if}
								{#if row.notes}
									<p class="mt-1 text-[11px] text-ink-muted">{row.notes}</p>
								{/if}
							</td>
							<td class="px-3 py-2.5">
								{#if row.inspectedByName}
									<p class="font-semibold text-ink-primary">{row.inspectedByName}</p>
									<p class="text-[11px] text-ink-muted">
										{row.inspectionVerdict ?? 'Verified'}
										{#if row.inspectedAt}
											· {formatUKDate(row.inspectedAt.slice(0, 10))}
										{/if}
									</p>
									{#if row.inspectionNotes}
										<p class="mt-0.5 text-[11px] text-ink-muted">{row.inspectionNotes}</p>
									{/if}
								{:else}
									<span class="text-[11px] text-ink-muted">Not required (skill exempt)</span>
								{/if}
							</td>
							<td class="px-3 py-2.5">
								{#if row.correctiveAction}
									<p class="font-medium text-status-danger">{row.correctiveAction}</p>
								{/if}
								{#if row.issueStatus}
									<p class="mt-0.5 text-[11px] text-ink-primary">
										Issue: <strong class="uppercase">{row.issueStatus}</strong>
										{#if row.issueResolvedBy}
											by {row.issueResolvedBy}
										{/if}
										{#if row.issueResolutionNote}
											— {row.issueResolutionNote}
										{/if}
									</p>
								{/if}
								{#if !row.correctiveAction && !row.issueStatus}
									<span class="text-ink-muted">—</span>
								{/if}
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="6" class="px-4 py-8 text-center text-ink-muted">
								No task records found for this filter.
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
</div>
