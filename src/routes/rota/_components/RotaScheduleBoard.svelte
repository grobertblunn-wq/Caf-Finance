<script lang="ts">
	import { Download, Edit3, Printer, Sparkles, Users } from '@lucide/svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import { sumDayNumbers } from '#lib/domain/calculations';
	import { DAY_KEYS, type BranchId, type DayKey } from '#lib/domain/types';
	import { downloadFile, formatNumber, toCsv } from '#lib/format';
	import {
		ROTA_DAYS,
		SHIFT_LEGEND,
		classifyShiftTone,
		isCurrentUserRow,
		type EditableRotaRow,
		type RotaComputedSummary
	} from './rota-helpers';

	interface Props {
		branchId: BranchId;
		branchName: string;
		weekEnding: string;
		dayDates: Record<DayKey, string>;
		rows: readonly EditableRotaRow[];
		summary: RotaComputedSummary;
		currentUser: { id: string; name: string; displayName?: string } | null;
		canExport: boolean;
		canManage: boolean;
		onSwitchToEdit: () => void;
		onOpenAiDraft: () => void;
	}

	let {
		branchId,
		branchName,
		weekEnding,
		dayDates,
		rows,
		summary,
		currentUser,
		canExport,
		canManage,
		onSwitchToEdit,
		onOpenAiDraft
	}: Props = $props();

	const serverExportUrl = $derived(
		`/api/export/rota?week=${encodeURIComponent(weekEnding)}&branch=${encodeURIComponent(branchId)}&format=csv`
	);

	function handlePrintBoard() {
		if (typeof window !== 'undefined') {
			window.print();
		}
	}

	function handleStaffBoardCsv() {
		const csvRows = rows.map((r) => ({
			Branch: branchName,
			WeekEnding: weekEnding,
			StaffName: r.staffName,
			Role: r.roleLabel,
			Mon: r.shifts.Mon || '—',
			Tue: r.shifts.Tue || '—',
			Wed: r.shifts.Wed || '—',
			Thu: r.shifts.Thu || '—',
			Fri: r.shifts.Fri || '—',
			Sat: r.shifts.Sat || '—',
			Sun: r.shifts.Sun || '—',
			WeeklyHrs: sumDayNumbers(r.actualHrs) || sumDayNumbers(r.forecastHrs)
		}));
		downloadFile(toCsv(csvRows), `Rota_${branchId}_WE_${weekEnding}.csv`);
	}
</script>

<div class="space-y-4">
	<!-- Legend & Board Actions -->
	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-2">
			<span class="text-xs font-bold tracking-wide text-ink-muted uppercase">Shift Key:</span>
			{#each SHIFT_LEGEND as item (item.tone)}
				<span
					class="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold {item.cls}"
				>
					<span>{item.title}</span>
					<span class="opacity-75">({item.hint})</span>
				</span>
			{/each}
		</div>

		<div class="no-print flex flex-wrap items-center gap-2">
			{#if canExport}
				<a
					href={serverExportUrl}
					class="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-sage bg-surface-subtle px-3 text-xs font-semibold text-ink-primary transition hover:bg-surface-tint"
				>
					<Download class="size-3.5 text-sage-accent" />
					Export CSV
				</a>
			{:else}
				<Button
					type="button"
					size="sm"
					variant="outline"
					onclick={handleStaffBoardCsv}
					class="h-8 border-border-sage bg-surface-subtle text-xs font-semibold text-ink-primary hover:bg-surface-tint"
				>
					<Download class="size-3.5 text-sage-accent" />
					Export Board CSV
				</Button>
			{/if}

			<Button
				type="button"
				size="sm"
				variant="outline"
				onclick={handlePrintBoard}
				class="h-8 border-border-sage bg-white text-xs font-semibold text-ink-primary hover:bg-surface-tint"
			>
				<Printer class="size-3.5 text-sage-accent" />
				Print Board
			</Button>

			{#if canManage}
				<Button
					type="button"
					size="sm"
					onclick={onOpenAiDraft}
					class="h-8 bg-pine-dark text-xs font-semibold text-white hover:bg-pine-mid"
				>
					<Sparkles class="size-3.5 text-mint-light" />
					Draft with AI
				</Button>

				<Button
					type="button"
					size="sm"
					onclick={onSwitchToEdit}
					class="h-8 bg-sage-accent text-xs font-semibold text-white hover:bg-sage-hover"
				>
					<Edit3 class="size-3.5" />
					Build / Edit Rota
				</Button>
			{/if}
		</div>
	</div>

	<!-- Color-Coded Schedule Board Table -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<div class="flex items-center gap-2">
				<Users class="size-4 text-sage-accent" />
				<h2 class="text-sm font-bold text-ink-primary">
					{branchName} Weekly Shift Schedule Board
				</h2>
			</div>
			<span class="text-xs font-medium text-ink-muted">
				{rows.length} team member{rows.length === 1 ? '' : 's'} listed
			</span>
		</div>

		{#if rows.length === 0}
			<div class="px-6 py-14 text-center">
				<p class="text-sm font-semibold text-ink-primary">
					No shifts published for W/E {weekEnding} yet.
				</p>
				<p class="mt-1 text-xs text-ink-muted">
					{#if canManage}
						Switch to Edit Shifts &amp; Hours to add staff or copy the previous week's schedule.
					{:else}
						Check back once your branch manager publishes this week's rota, or pick a saved week
						above.
					{/if}
				</p>
				{#if canManage}
					<Button
						type="button"
						size="sm"
						onclick={onSwitchToEdit}
						class="no-print mt-4 bg-sage-accent text-white hover:bg-sage-hover"
					>
						Build This Week’s Rota
					</Button>
				{/if}
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="print-eho-table w-full min-w-[880px] border-collapse text-xs">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="w-48 px-3.5 py-2.5 text-left font-semibold">Team Member</th>
							<th class="w-28 px-2.5 py-2.5 text-left font-semibold">Role</th>
							{#each ROTA_DAYS as day (day.key)}
								<th class="px-2 py-2.5 text-center font-semibold">
									<div>{day.key}</div>
									<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
								</th>
							{/each}
							<th class="w-24 bg-pine-dark px-3 py-2.5 text-right font-bold">Total Hrs</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-border-sage">
						{#each rows as row (row.id)}
							{@const isMe = isCurrentUserRow(row, currentUser)}
							{@const rowActual = sumDayNumbers(row.actualHrs)}
							{@const rowForecast = sumDayNumbers(row.forecastHrs)}
							{@const displayHrs = rowActual > 0 ? rowActual : rowForecast}
							<tr class={isMe ? 'bg-surface-tint/90' : 'hover:bg-surface-subtle/50'}>
								<td class="px-3.5 py-2.5">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="font-semibold text-ink-primary">{row.staffName}</span>
										{#if isMe}
											<StatusPill tone="pass" label="You" />
										{/if}
									</div>
									{#if row.contractHrs > 0}
										<div class="mt-0.5 text-[10px] text-ink-muted">
											Contract: {formatNumber(row.contractHrs, 1)}h
										</div>
									{/if}
								</td>
								<td class="px-2.5 py-2.5 text-ink-muted">{row.roleLabel}</td>
								{#each DAY_KEYS as d (d)}
									{@const shiftText = row.shifts[d] ?? ''}
									{@const toneMeta = classifyShiftTone(shiftText)}
									{@const hrs = row.actualHrs[d] > 0 ? row.actualHrs[d] : row.forecastHrs[d]}
									<td class="px-1.5 py-2 text-center">
										{#if shiftText.trim()}
											<div
												class="inline-flex min-w-[78px] flex-col items-center justify-center rounded-lg border px-2 py-1 text-[11px] font-semibold {toneMeta.badgeClass}"
											>
												<span class="leading-tight">{shiftText}</span>
												{#if hrs > 0}
													<span class="text-[10px] font-normal opacity-80">
														{formatNumber(hrs, 1)}h · {toneMeta.label}
													</span>
												{:else if toneMeta.tone !== 'empty'}
													<span class="text-[10px] font-normal opacity-80">{toneMeta.label}</span>
												{/if}
											</div>
										{:else if hrs > 0}
											<div
												class="inline-flex min-w-[72px] flex-col items-center justify-center rounded-lg border border-border-sage bg-surface-subtle px-2 py-1 text-[11px] font-semibold text-ink-primary"
											>
												<span>{formatNumber(hrs, 1)}h</span>
											</div>
										{:else}
											<span class="text-ink-muted">—</span>
										{/if}
									</td>
								{/each}
								<td
									class="bg-surface-subtle px-3 py-2.5 text-right font-bold text-pine-dark tabular-nums"
								>
									{formatNumber(displayHrs, 1)}h
								</td>
							</tr>
						{/each}
					</tbody>
					<tfoot>
						<tr class="border-t-2 border-border-strong bg-surface-tint font-bold text-pine-dark">
							<td colspan={2} class="px-3.5 py-2.5">Scheduled Staff On Shift (Headcount)</td>
							{#each DAY_KEYS as d (d)}
								<td class="px-2 py-2.5 text-center tabular-nums">
									{summary.headcountByDay[d]} staff
								</td>
							{/each}
							<td class="bg-pine-dark px-3 py-2.5 text-right text-white tabular-nums">
								{formatNumber(summary.totalActualHrs || summary.totalForecastHrs, 1)}h
							</td>
						</tr>
					</tfoot>
				</table>
			</div>
		{/if}
	</div>
</div>
