<script lang="ts">
	import { Clock, Save } from '@lucide/svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { round2, sumDayNumbers, type WdbComputedTotals } from '$lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type DayNumberMap, type WdbHourlySales } from '$lib/domain/types';
	import { formatGBP, formatNumber } from '$lib/format';
	import {
		WDB_DAYS,
		getDailyOperationalHours,
		type SerializedRotaSummaryRow
	} from './wdb-constants';

	interface Props {
		weekEnding: string;
		dayDates: Record<DayKey, string>;
		hourlySlots: readonly string[];
		hourlySales: WdbHourlySales;
		forecastSales: DayNumberMap;
		computed: WdbComputedTotals;
		rotaEntries: readonly SerializedRotaSummaryRow[];
		canEdit: boolean;
		canRota: boolean;
		saving: boolean;
		onUpdateHourly: (slot: string, day: DayKey, value: number) => void;
		onUpdateForecast: (day: DayKey, value: number) => void;
		onSaveHourly: () => void;
	}

	let {
		weekEnding,
		dayDates,
		hourlySlots,
		hourlySales,
		forecastSales,
		computed,
		rotaEntries,
		canEdit,
		canRota,
		saving,
		onUpdateHourly,
		onUpdateForecast,
		onSaveHourly
	}: Props = $props();

	function parseInput(event: Event): number {
		const target = event.currentTarget as HTMLInputElement;
		const parsed = Number.parseFloat(target.value);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	const hourlyTotalsByDay = $derived.by(() => {
		const out: Record<DayKey, number> = {
			Mon: 0,
			Tue: 0,
			Wed: 0,
			Thu: 0,
			Fri: 0,
			Sat: 0,
			Sun: 0
		};
		for (const slot of hourlySlots) {
			const row = hourlySales[slot];
			if (!row) continue;
			for (const d of DAY_KEYS) {
				out[d] = round2(out[d] + (row[d] ?? 0));
			}
		}
		return out;
	});

	const weeklyHourlyTotal = $derived(sumDayNumbers(hourlyTotalsByDay));
	const weeklyHourlyCheck = $derived(sumDayNumbers(computed.daily.hourlyCheck));
	const weeklyForecast = $derived(sumDayNumbers(forecastSales));
	const dailyOpHrs = $derived(getDailyOperationalHours(rotaEntries));
</script>

<div class="space-y-5">
	<div class="overflow-hidden rounded-2xl border border-border-sage bg-white shadow-xs">
		<div
			class="flex flex-wrap items-center justify-between gap-3 border-b border-border-sage bg-surface-subtle px-5 py-3.5"
		>
			<div>
				<div class="flex flex-wrap items-center gap-2">
					<Clock class="size-4 text-sage-accent" />
					<h2 class="text-sm font-bold text-ink-primary">
						Hourly Sales Trading Profile ({hourlySlots.length} Time Bands)
					</h2>
					<StatusPill
						tone={Math.abs(weeklyHourlyCheck) < 0.01
							? 'pass'
							: weeklyHourlyTotal === 0
								? 'neutral'
								: 'caution'}
						label={Math.abs(weeklyHourlyCheck) < 0.01
							? 'MATCHES GROSS SALES'
							: weeklyHourlyTotal === 0
								? 'No Hourly Data'
								: `Hourly Δ ${formatGBP(weeklyHourlyCheck, { signed: true })}`}
					/>
				</div>
				<p class="mt-0.5 text-xs text-ink-muted">
					Hourly till takings vs daily forecast and auto-linked operational labour hours from Staff
					Rota.
				</p>
			</div>

			<div class="no-print flex flex-wrap items-center gap-2">
				{#if canRota}
					<a
						href={`/rota?week=${weekEnding}`}
						class="inline-flex h-8 items-center rounded-md border border-border-sage bg-white px-3 text-xs font-semibold text-ink-primary hover:bg-surface-tint"
					>
						Edit Rota Hours
					</a>
				{/if}
				{#if canEdit}
					<Button
						type="button"
						size="sm"
						disabled={saving}
						onclick={onSaveHourly}
						class="bg-sage-accent text-white hover:bg-sage-hover"
					>
						<Save class="size-4" />
						{saving ? 'Saving…' : 'Save Hourly & Forecast'}
					</Button>
				{/if}
			</div>
		</div>

		<div class="overflow-x-auto">
			<table class="print-eho-table w-full min-w-[820px] border-collapse text-xs">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="w-44 px-3.5 py-2.5 text-left font-semibold">Time Band</th>
						{#each WDB_DAYS as day (day.key)}
							<th class="px-2 py-2.5 text-right font-semibold">
								<div>{day.key}</div>
								<div class="text-[10px] font-normal text-mint-soft">{dayDates[day.key]}</div>
							</th>
						{/each}
						<th class="w-28 bg-pine-dark px-3.5 py-2.5 text-right font-bold">Week Total</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-border-sage">
					{#each hourlySlots as slot (slot)}
						{@const row = hourlySales[slot]}
						<tr>
							<td class="px-3.5 py-1.5 font-medium text-ink-primary">{slot}</td>
							{#each DAY_KEYS as d (d)}
								<td class="p-1">
									<input
										type="number"
										step="0.01"
										disabled={!canEdit}
										value={row?.[d] ?? 0}
										oninput={(e) => onUpdateHourly(slot, d, parseInput(e))}
										aria-label={`${slot} ${d}`}
										class="w-full rounded-sm border border-border-mid bg-cell-editable px-2 py-1 text-right text-xs tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
									/>
								</td>
							{/each}
							<td class="bg-surface-subtle px-3.5 py-1.5 text-right font-semibold tabular-nums">
								{formatGBP(sumDayNumbers(row))}
							</td>
						</tr>
					{/each}

					<!-- Summary & Cross-Check Footer Rows -->
					<tr class="bg-surface-tint font-bold">
						<td class="px-3.5 py-2 text-pine-dark">Hourly Sum</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-pine-dark tabular-nums">
								{formatGBP(hourlyTotalsByDay[d])}
							</td>
						{/each}
						<td class="bg-pine-dark px-3.5 py-2 text-right text-white tabular-nums">
							{formatGBP(weeklyHourlyTotal)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 text-ink-muted">WBD Gross Sales (Reference)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right text-ink-muted tabular-nums">
								{formatGBP(computed.daily.grossSales[d])}
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(computed.grossSales)}
						</td>
					</tr>

					<tr class="bg-surface-subtle font-bold">
						<td class="px-3.5 py-2 text-ink-primary">Hourly Check (Hourly − Gross Sales)</td>
						{#each DAY_KEYS as d (d)}
							{@const delta = computed.daily.hourlyCheck[d]}
							<td
								class="px-2 py-2 text-right tabular-nums {Math.abs(delta) < 0.01
									? 'text-status-pass'
									: 'text-status-warn'}"
							>
								{formatGBP(delta, { signed: true })}
							</td>
						{/each}
						<td
							class="px-3.5 py-2 text-right tabular-nums {Math.abs(weeklyHourlyCheck) < 0.01
								? 'bg-status-pass-soft text-status-pass'
								: 'bg-status-warn-soft text-status-warn'}"
						>
							{formatGBP(weeklyHourlyCheck, { signed: true })}
						</td>
					</tr>

					<tr class="bg-surface-banner">
						<td
							colspan={9}
							class="px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-pine-dark uppercase"
						>
							Daily Forecast &amp; Linked Rota Labour Productivity
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-primary">Daily Sales Forecast (£)</td>
						{#each DAY_KEYS as d (d)}
							<td class="p-1">
								<input
									type="number"
									step="0.01"
									disabled={!canEdit}
									value={forecastSales[d]}
									oninput={(e) => onUpdateForecast(d, parseInput(e))}
									aria-label={`Forecast sales ${d}`}
									class="w-full rounded-sm border border-border-mid bg-cell-editable px-2 py-1 text-right text-xs font-medium tabular-nums focus:border-sage-accent focus:outline-none disabled:opacity-70"
								/>
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-semibold tabular-nums">
							{formatGBP(weeklyForecast)}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 font-medium text-ink-muted">Variance vs Forecast</td>
						{#each DAY_KEYS as d (d)}
							{@const v = round2(computed.daily.grossSales[d] - forecastSales[d])}
							<td
								class="px-2 py-2 text-right font-semibold tabular-nums {v >= 0
									? 'text-status-pass'
									: 'text-status-danger'}"
							>
								{formatGBP(v, { signed: true })}
							</td>
						{/each}
						<td
							class="bg-surface-subtle px-3.5 py-2 text-right font-bold tabular-nums {computed.grossSales -
								weeklyForecast >=
							0
								? 'text-status-pass'
								: 'text-status-danger'}"
						>
							{formatGBP(computed.grossSales - weeklyForecast, { signed: true })}
						</td>
					</tr>

					<tr>
						<td class="px-3.5 py-2 text-ink-primary">Operational Labour Hrs (Synced from Rota)</td>
						{#each DAY_KEYS as d (d)}
							<td class="px-2 py-2 text-right font-medium text-ink-primary tabular-nums">
								{formatNumber(dailyOpHrs[d], 1)}h
							</td>
						{/each}
						<td class="bg-surface-subtle px-3.5 py-2 text-right font-bold tabular-nums">
							{formatNumber(computed.rotaOperationalHrs, 1)}h
						</td>
					</tr>

					<tr class="bg-surface-tint">
						<td class="px-3.5 py-2 font-bold text-sage-accent">Sales / Operational Man-Hr</td>
						{#each DAY_KEYS as d (d)}
							{@const sm = dailyOpHrs[d] > 0 ? computed.daily.grossSales[d] / dailyOpHrs[d] : 0}
							<td class="px-2 py-2 text-right font-semibold text-sage-accent tabular-nums">
								{sm > 0 ? formatGBP(sm) : '—'}
							</td>
						{/each}
						<td class="bg-pine-mid px-3.5 py-2 text-right font-bold text-mint-light tabular-nums">
							{computed.salesPerManHr > 0 ? formatGBP(computed.salesPerManHr) : '—'}
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</div>
</div>
