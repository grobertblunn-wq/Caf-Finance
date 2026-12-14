<script lang="ts">
	import { Copy, Plus, RotateCcw, Save, Sparkles, Trash2 } from '@lucide/svelte';
	import { Button } from '#lib/components/ui/button';
	import { sumDayNumbers } from '#lib/domain/calculations';
	import { DAY_KEYS, type DayKey } from '#lib/domain/types';
	import { formatGBP, formatNumber } from '#lib/format';
	import {
		ROTA_DAYS,
		ROTA_ROLE_PRESETS,
		classifyShiftTone,
		type EditableRotaRow,
		type RotaComputedSummary
	} from './rota-helpers';

	interface Props {
		weekEnding: string;
		dayDates: Record<DayKey, string>;
		rows: EditableRotaRow[];
		summary: RotaComputedSummary;
		saving: boolean;
		canWdb: boolean;
		onUpdateMeta: (
			rowId: string,
			patch: Partial<Pick<EditableRotaRow, 'staffName' | 'roleLabel' | 'contractHrs'>>
		) => void;
		onUpdateShift: (rowId: string, day: DayKey, shiftText: string) => void;
		onUpdateHours: (
			rowId: string,
			field: 'forecastHrs' | 'actualHrs',
			day: DayKey,
			value: number
		) => void;
		onAddStaffRow: () => void;
		onRemoveStaffRow: (row: EditableRotaRow) => void;
		onSaveRota: () => void;
		onRequestCopyPrev: () => void;
		onRequestReset: () => void;
		onOpenAiDraft: () => void;
	}

	let {
		weekEnding,
		dayDates,
		rows,
		summary,
		saving,
		canWdb,
		onUpdateMeta,
		onUpdateShift,
		onUpdateHours,
		onAddStaffRow,
		onRemoveStaffRow,
		onSaveRota,
		onRequestCopyPrev,
		onRequestReset,
		onOpenAiDraft
	}: Props = $props();

	function parseNumberInput(event: Event): number {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
	}
</script>

<datalist id="rota-role-presets">
	{#each ROTA_ROLE_PRESETS as preset (preset)}
		<option value={preset}></option>
	{/each}
</datalist>

<div class="space-y-4">
	<!-- Editor Toolbar -->
	<div
		class="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs"
	>
		<div class="flex flex-wrap items-center gap-2">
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
				variant="outline"
				onclick={onAddStaffRow}
				class="h-8 border-border-strong bg-surface-tint text-xs font-semibold text-pine-dark hover:bg-surface-banner"
			>
				<Plus class="size-3.5" />
				Add Staff Row
			</Button>

			<Button
				type="button"
				size="sm"
				variant="outline"
				onclick={onRequestCopyPrev}
				class="h-8 border-border-sage text-xs font-semibold text-ink-primary hover:bg-surface-tint"
			>
				<Copy class="size-3.5 text-sage-accent" />
				Copy Previous Week
			</Button>

			<Button
				type="button"
				size="sm"
				variant="outline"
				onclick={onRequestReset}
				class="h-8 border-status-danger/45 text-xs font-semibold text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
			>
				<RotateCcw class="size-3.5" />
				Reset Rota
			</Button>
		</div>

		<div class="flex flex-wrap items-center gap-2">
			{#if canWdb}
				<a
					href={`/wdb?week=${encodeURIComponent(weekEnding)}`}
					class="inline-flex h-8 items-center rounded-md border border-border-sage bg-surface-subtle px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
				>
					Open Linked WDB
				</a>
			{/if}
			<Button
				type="button"
				size="sm"
				disabled={saving}
				onclick={onSaveRota}
				class="h-8 bg-sage-accent text-white hover:bg-sage-hover"
			>
				<Save class="size-3.5" />
				{saving ? 'Saving…' : 'Save Rota'}
			</Button>
		</div>
	</div>

	<!-- 3-Row Per-Staff Interactive Grid -->
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-2 border-b border-border-sage bg-surface-subtle px-5 py-3"
		>
			<div>
				<h2 class="text-sm font-bold text-ink-primary">Edit Shifts, Forecast &amp; Actual Hours</h2>
				<p class="text-xs text-ink-muted">
					Type shifts like <code class="rounded-sm bg-surface-tint px-1">08:00-16:00</code> or
					<code class="rounded-sm bg-surface-tint px-1">9-3</code> to auto-fill hours; use
					<code class="rounded-sm bg-surface-tint px-1">OFF</code>,
					<code class="rounded-sm bg-surface-tint px-1">HOL</code>, or
					<code class="rounded-sm bg-surface-tint px-1">SICK</code> for non-working days. Roles containing
					"Clean" or "Train" are excluded from Operational Hours.
				</p>
			</div>
		</div>

		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[960px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="w-48 px-3 py-2.5 text-left font-semibold">Staff Member &amp; Role</th>
						<th class="w-24 px-2 py-2.5 text-left font-semibold">Row</th>
						{#each ROTA_DAYS as day (day.key)}
							<th class="px-1.5 py-2.5 text-center font-semibold">
								<div>{day.key}</div>
								<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
							</th>
						{/each}
						<th class="w-24 bg-pine-dark px-2.5 py-2.5 text-right font-bold">Total</th>
					</tr>
				</thead>

				{#if rows.length === 0}
					<tbody>
						<tr>
							<td colspan={10} class="px-6 py-10 text-center text-xs text-ink-muted">
								No staff rows yet. Click <strong>Add Staff Row</strong> or
								<strong>Copy Previous Week</strong> above to get started.
							</td>
						</tr>
					</tbody>
				{:else}
					<tbody class="divide-y divide-border-sage">
						{#each rows as row (row.id)}
							{@const rowFcTotal = sumDayNumbers(row.forecastHrs)}
							{@const rowAcTotal = sumDayNumbers(row.actualHrs)}
							<!-- Row 1 of 3: Shift String -->
							<tr class="border-t-2 border-border-mid bg-white">
								<td
									rowspan={3}
									class="border-r border-border-sage bg-surface-subtle/60 p-2 align-top"
								>
									<div class="space-y-1.5">
										<input
											type="text"
											value={row.staffName}
											oninput={(e) =>
												onUpdateMeta(row.id, {
													staffName: (e.currentTarget as HTMLInputElement).value
												})}
											placeholder="Staff full name"
											aria-label="Staff name"
											class="w-full rounded-sm border border-border-mid bg-white px-2 py-1 text-xs font-bold text-ink-primary focus:border-sage-accent focus:outline-none"
										/>
										<div class="flex gap-1.5">
											<input
												type="text"
												list="rota-role-presets"
												value={row.roleLabel}
												oninput={(e) =>
													onUpdateMeta(row.id, {
														roleLabel: (e.currentTarget as HTMLInputElement).value
													})}
												placeholder="Role"
												aria-label={`${row.staffName} role`}
												class="w-full rounded-sm border border-border-mid bg-white px-2 py-1 text-[11px] text-ink-muted focus:border-sage-accent focus:outline-none"
											/>
											<input
												type="number"
												step="0.5"
												min="0"
												value={row.contractHrs}
												oninput={(e) => onUpdateMeta(row.id, { contractHrs: parseNumberInput(e) })}
												title="Contracted weekly hours"
												aria-label={`${row.staffName} contract hours`}
												class="w-16 rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-[11px] tabular-nums focus:border-sage-accent focus:outline-none"
											/>
										</div>
										<div class="flex items-center justify-between pt-0.5">
											<span class="text-[10px] text-ink-muted">
												Contract {formatNumber(row.contractHrs, 1)}h
											</span>
											<button
												type="button"
												onclick={() => onRemoveStaffRow(row)}
												class="no-print inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold text-ink-primary hover:bg-status-danger hover:text-white"
												title="Remove staff row"
											>
												<Trash2 class="size-3" />
												Remove
											</button>
										</div>
									</div>
								</td>
								<td class="px-2 py-1.5 text-[11px] font-semibold text-pine-dark">Shift</td>
								{#each DAY_KEYS as d (d)}
									{@const toneMeta = classifyShiftTone(row.shifts[d] ?? '')}
									<td class="p-1">
										<input
											type="text"
											value={row.shifts[d] ?? ''}
											oninput={(e) =>
												onUpdateShift(row.id, d, (e.currentTarget as HTMLInputElement).value)}
											placeholder="08:00-16:00"
											aria-label={`${row.staffName} ${d} shift`}
											class="w-full rounded-sm border px-1.5 py-1 text-center text-[11px] font-semibold focus:border-sage-accent focus:outline-none {toneMeta.tone ===
											'empty'
												? 'border-border-mid bg-cell-editable text-ink-primary'
												: toneMeta.badgeClass}"
										/>
									</td>
								{/each}
								<td class="bg-surface-subtle px-2.5 py-1.5 text-right text-[11px] text-ink-muted">
									{row.roleLabel}
								</td>
							</tr>

							<!-- Row 2 of 3: Forecast Hrs -->
							<tr class="bg-surface-subtle/30">
								<td class="px-2 py-1 text-[11px] text-ink-muted">Forecast Hrs</td>
								{#each DAY_KEYS as d (d)}
									<td class="p-1">
										<input
											type="number"
											step="0.25"
											min="0"
											max="24"
											value={row.forecastHrs[d]}
											oninput={(e) => onUpdateHours(row.id, 'forecastHrs', d, parseNumberInput(e))}
											aria-label={`${row.staffName} ${d} forecast hours`}
											class="w-full rounded-sm border border-border-sage bg-cell-editable px-1.5 py-1 text-right text-[11px] tabular-nums focus:border-sage-accent focus:outline-none"
										/>
									</td>
								{/each}
								<td class="bg-surface-subtle px-2.5 py-1 text-right font-semibold tabular-nums">
									{formatNumber(rowFcTotal, 1)}h
								</td>
							</tr>

							<!-- Row 3 of 3: Actual Hrs -->
							<tr class="bg-white">
								<td class="px-2 py-1 text-[11px] font-semibold text-sage-accent">Actual Hrs</td>
								{#each DAY_KEYS as d (d)}
									<td class="p-1">
										<input
											type="number"
											step="0.25"
											min="0"
											max="24"
											value={row.actualHrs[d]}
											oninput={(e) => onUpdateHours(row.id, 'actualHrs', d, parseNumberInput(e))}
											aria-label={`${row.staffName} ${d} actual hours`}
											class="w-full rounded-sm border border-border-mid bg-cell-editable px-1.5 py-1 text-right text-[11px] font-semibold text-ink-primary tabular-nums focus:border-sage-accent focus:outline-none"
										/>
									</td>
								{/each}
								<td
									class="bg-surface-tint px-2.5 py-1 text-right font-bold text-pine-dark tabular-nums"
								>
									{formatNumber(rowAcTotal, 1)}h
								</td>
							</tr>
						{/each}
					</tbody>
				{/if}

				<!-- 7 Summary Footer Rows -->
				<tfoot class="divide-y divide-border-sage border-t-2 border-pine-mid">
					<tr class="bg-surface-subtle">
						<td colspan={2} class="px-3 py-2 font-semibold text-ink-primary">
							1. Total Forecast Hours
						</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right font-semibold tabular-nums">
								{formatNumber(summary.forecastByDay[d], 1)}h
							</td>
						{/each}
						<td class="bg-surface-tint px-2.5 py-2 text-right font-bold tabular-nums">
							{formatNumber(summary.totalForecastHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-white">
						<td colspan={2} class="px-3 py-2 font-bold text-ink-primary">
							2. Total Actual Hours
						</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right font-bold tabular-nums">
								{formatNumber(summary.actualByDay[d], 1)}h
							</td>
						{/each}
						<td
							class="bg-surface-tint px-2.5 py-2 text-right font-bold text-pine-dark tabular-nums"
						>
							{formatNumber(summary.totalActualHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-surface-subtle/60 text-ink-muted">
						<td colspan={2} class="px-3 py-1.5">3. Less Cleaning Hours</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-1.5 text-right tabular-nums">
								{formatNumber(summary.cleaningByDay[d], 1)}h
							</td>
						{/each}
						<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
							{formatNumber(summary.totalCleaningHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-surface-subtle/60 text-ink-muted">
						<td colspan={2} class="px-3 py-1.5">4. Less Training Hours</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-1.5 text-right tabular-nums">
								{formatNumber(summary.trainingByDay[d], 1)}h
							</td>
						{/each}
						<td class="bg-surface-subtle px-2.5 py-1.5 text-right font-semibold tabular-nums">
							{formatNumber(summary.totalTrainingHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-surface-tint font-bold text-pine-dark">
						<td colspan={2} class="px-3 py-2">5. Operational Labour Hours (Net)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right tabular-nums">
								{formatNumber(summary.operationalByDay[d], 1)}h
							</td>
						{/each}
						<td class="bg-pine-dark px-2.5 py-2 text-right text-white tabular-nums">
							{formatNumber(summary.totalOperationalHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-white">
						<td colspan={2} class="px-3 py-2 font-medium text-ink-muted">
							6. Daily Gross Sales (Linked WDB)
						</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(summary.salesByDay[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-2.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(summary.totalGrossSales)}
						</td>
					</tr>

					<tr class="bg-surface-banner font-bold text-pine-dark">
						<td colspan={2} class="px-3 py-2.5">7. Sales / Operational Man-Hr</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2.5 text-right tabular-nums">
								{summary.salesPerManHrByDay[d] > 0 ? formatGBP(summary.salesPerManHrByDay[d]) : '—'}
							</td>
						{/each}
						<td class="bg-pine-mid px-2.5 py-2.5 text-right text-mint-light tabular-nums">
							{summary.weeklySalesPerManHr > 0 ? formatGBP(summary.weeklySalesPerManHr) : '—'}
						</td>
					</tr>
				</tfoot>
			</table>
		</div>
	</div>
</div>
