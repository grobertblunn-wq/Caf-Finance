<script lang="ts">
	import { ArrowLeft, CheckCircle2, Printer, ShieldAlert } from '@lucide/svelte';
	import { getReadingDateForDay } from '$lib/domain/calculations';
	import { DAY_KEYS, type DayKey, type ShiftSlot } from '$lib/domain/types';
	import { formatTemp, formatUKDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type TempReading = PageProps['data']['readings'][number];

	const branchName = $derived(
		data.branch?.name ?? (data.branchId === 'shawlands' ? 'Shawlands' : 'Battlefield')
	);
	const companyName = $derived(
		data.branch?.companyName ??
			(data.branchId === 'shawlands'
				? 'Spill The Beans Shawlands Ltd'
				: 'Spill The Beans Battlefield Ltd')
	);
	const premisesAddress = $derived(data.branch?.premises ?? `${branchName}, Glasgow`);
	const weekEndSunday = $derived(getReadingDateForDay(data.weekCommencing, 'Sun'));

	const readingsBySlot = $derived.by(() => {
		const map: Record<string, TempReading> = {};
		for (const r of data.readings) {
			map[`${r.dayKey}|${r.shift}|${r.unitId}`] = r;
		}
		return map;
	});

	const matrixRows = $derived.by(() => {
		const rows: Array<{ day: DayKey; shift: ShiftSlot; dateIso: string }> = [];
		for (const day of DAY_KEYS) {
			const dateIso = getReadingDateForDay(data.weekCommencing, day);
			rows.push({ day, shift: 'AM', dateIso });
			rows.push({ day, shift: 'PM', dateIso });
		}
		return rows;
	});

	function formatShortDate(iso: string): string {
		const [, m, d] = iso.split('-');
		return `${d}/${m}`;
	}
</script>

<svelte:head>
	<title>EHO Cold Storage Record — WC {data.weekCommencing} ({branchName})</title>
</svelte:head>

<div
	class="print-landscape min-h-screen bg-canvas p-4 text-ink-primary sm:p-6 print:bg-white print:p-0"
>
	<!-- Non-Printing Toolbar -->
	<div
		class="no-print mx-auto mb-4 flex max-w-[1180px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-sage bg-white px-4 py-3 shadow-xs"
	>
		<a
			href={`/fridge?week=${encodeURIComponent(data.weekCommencing)}`}
			class="inline-flex items-center gap-2 rounded-xl border border-border-sage bg-surface-subtle px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors hover:bg-surface-tint"
		>
			<ArrowLeft class="size-4 text-sage-accent" />
			<span>Back to Fridge Checks</span>
		</a>

		<div class="flex items-center gap-2.5">
			<span class="hidden text-xs text-ink-muted sm:inline">
				Formatted for A4 Landscape · FSS CookSafe EHO Inspection Sheet
			</span>
			<button
				type="button"
				onclick={() => window.print()}
				class="inline-flex items-center gap-2 rounded-xl bg-sage-accent px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sage-hover"
			>
				<Printer class="size-4" />
				<span>Print / Save PDF</span>
			</button>
		</div>
	</div>

	<!-- Printable A4 Landscape Sheet -->
	<main
		class="mx-auto max-w-[1180px] space-y-4 rounded-2xl border border-border-sage bg-white p-5 shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none"
	>
		<!-- Branded Deep Espresso-Pine EHO Header -->
		<header
			class="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-pine-dark px-5 py-3.5 text-white print:rounded-lg"
		>
			<div>
				<p class="text-[10px] font-bold tracking-widest text-mint-soft uppercase">
					Food Standards Scotland · CookSafe CCP-04 Official Temperature Record
				</p>
				<h1 class="mt-0.5 text-lg font-bold tracking-tight text-white">
					{companyName} — Cold Storage Monitoring Sheet
				</h1>
				<p class="mt-0.5 text-xs text-mint-light">
					Premises: {premisesAddress}
					{#if data.branch?.localEho}
						· Local Authority: {data.branch.localEho}
					{/if}
				</p>
			</div>

			<div class="rounded-lg border border-sage-bright/50 bg-pine-mid px-4 py-2 text-right">
				<p class="text-[10px] font-semibold tracking-wider text-mint-soft uppercase">
					Week Commencing
				</p>
				<p class="text-sm font-bold text-white tabular-nums">
					{formatUKDate(data.weekCommencing)} – {formatUKDate(weekEndSunday)}
				</p>
				<p class="text-[10px] text-mint-soft/85">
					Logged: {data.readings.length} / {data.units.length * 14} slots
				</p>
			</div>
		</header>

		<!-- Threshold Reference Strip -->
		<div
			class="grid grid-cols-3 gap-2 rounded-lg border border-border-sage bg-surface-tint px-3 py-2 text-[11px]"
		>
			<div>
				<strong class="text-pine-dark">Food Fridges:</strong>
				<span class="text-ink-muted"> Target 0°C–5°C · Legal Critical &gt; 8°C</span>
			</div>
			<div>
				<strong class="text-pine-dark">Drinks Chillers:</strong>
				<span class="text-ink-muted"> Target 0°C–8°C · Critical &gt; 10°C</span>
			</div>
			<div>
				<strong class="text-pine-dark">Freezers:</strong>
				<span class="text-ink-muted"> Target ≤ −18°C · Critical &gt; −15°C</span>
			</div>
		</div>

		<!-- Full 14-Row × N-Unit Matrix -->
		<section>
			<table class="print-eho-table w-full border-collapse text-left text-[11px]">
				<thead>
					<tr class="bg-table-head text-white">
						<th class="border border-pine-dark px-2 py-1.5 font-bold whitespace-nowrap">
							Day / Shift
						</th>
						{#each data.units as unit (unit.id)}
							<th class="border border-pine-dark px-1.5 py-1.5 text-center align-top">
								<div class="font-bold text-mint-light">{unit.code}</div>
								<div class="text-[9px] font-normal text-mint-soft/90">{unit.name}</div>
								<div class="text-[9px] text-mint-soft/75">
									{unit.type === 'freezer'
										? `≤${unit.targetMax}°C`
										: `${unit.targetMin}–${unit.targetMax}°C`}
								</div>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each matrixRows as row (`${row.day}-${row.shift}`)}
						<tr class={row.shift === 'PM' ? 'bg-surface-subtle/60' : 'bg-white'}>
							<td
								class="border border-border-mid px-2 py-1 font-semibold whitespace-nowrap text-ink-primary"
							>
								<span class="inline-block w-8 font-bold">{row.day}</span>
								<span class="inline-block w-6 text-sage-accent">{row.shift}</span>
								<span class="text-[10px] font-normal text-ink-muted tabular-nums">
									{formatShortDate(row.dateIso)}
								</span>
							</td>

							{#each data.units as unit (unit.id)}
								{@const reading = readingsBySlot[`${row.day}|${row.shift}|${unit.id}`]}
								<td
									class={[
										'border border-border-mid px-1.5 py-1 text-center align-middle',
										reading?.status === 'critical'
											? 'bg-status-danger-soft text-status-danger'
											: reading?.status === 'caution'
												? 'bg-status-warn-soft text-status-warn'
												: reading?.status === 'pass'
													? 'bg-status-pass-soft/50 text-ink-primary'
													: 'text-ink-light'
									]}
								>
									{#if reading}
										<div class="font-bold tabular-nums">{formatTemp(reading.tempC)}</div>
										<div class="text-[9px] leading-tight text-ink-muted">
											{reading.initials} · {reading.recordedTime}
											{#if reading.status !== 'pass'}
												<strong
													class={reading.status === 'critical'
														? 'text-status-danger'
														: 'text-status-warn'}
												>
													[{reading.status === 'critical' ? 'CRIT' : 'CAUT'}]
												</strong>
											{/if}
										</div>
									{:else}
										<span class="text-[10px] text-ink-light/60">—</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</section>

		<!-- HACCP Principle 5: Corrective Actions Summary -->
		<section class="print-avoid-break space-y-1.5">
			<div class="flex items-center gap-2 rounded-md bg-surface-banner px-3 py-1.5">
				<ShieldAlert class="size-3.5 text-pine-dark" />
				<h2 class="text-xs font-bold tracking-wide text-pine-dark uppercase">
					HACCP Principle 5 — Corrective Actions Log ({data.correctiveActions.length})
				</h2>
			</div>

			{#if data.correctiveActions.length === 0}
				<p
					class="rounded-md border border-border-sage bg-surface-subtle px-3 py-2 text-[11px] text-ink-muted"
				>
					No out-of-range temperatures or corrective actions recorded for WC {formatUKDate(
						data.weekCommencing
					)}.
				</p>
			{:else}
				<table class="print-eho-table w-full border-collapse text-left text-[10px]">
					<thead>
						<tr class="bg-table-head text-white">
							<th class="border border-pine-dark px-2 py-1 font-semibold">Date / Shift</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Unit</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Temp</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Action Taken</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Recheck</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Discarded</th>
							<th class="border border-pine-dark px-2 py-1 font-semibold">Initials</th>
						</tr>
					</thead>
					<tbody>
						{#each data.correctiveActions as ca (ca.id)}
							<tr>
								<td class="border border-border-mid px-2 py-1 whitespace-nowrap">
									{formatUKDate(ca.incidentDate)} ({ca.dayKey}
									{ca.shift})
								</td>
								<td class="border border-border-mid px-2 py-1 font-semibold">
									{ca.unitNameSnapshot}
								</td>
								<td class="border border-border-mid px-2 py-1 font-bold text-status-danger">
									{formatTemp(ca.recordedTempC)}
								</td>
								<td class="border border-border-mid px-2 py-1">{ca.actionTaken}</td>
								<td class="border border-border-mid px-2 py-1 whitespace-nowrap">
									{ca.recheckTempC ? `${ca.recheckTempC}°C` : '—'}
									{ca.recheckTime ? `@ ${ca.recheckTime}` : ''}
								</td>
								<td class="border border-border-mid px-2 py-1 font-semibold">
									{ca.foodDiscarded ? 'YES' : 'No'}
								</td>
								<td class="border border-border-mid px-2 py-1 font-bold">{ca.signedByInitials}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>

		<!-- HACCP Principle 6: Probe Calibration & Manager Sign-Off Block -->
		<section
			class="print-avoid-break grid grid-cols-1 gap-3 rounded-xl border border-border-mid bg-surface-subtle p-3.5 sm:grid-cols-2"
		>
			<div class="space-y-1.5">
				<h2 class="text-xs font-bold tracking-wide text-pine-dark uppercase">
					Weekly Probe Calibration Check
				</h2>
				<p class="text-[11px] text-ink-muted">
					Ice-water check: <strong class="text-ink-primary">0°C (±1°C)</strong> · Boiling-water
					check: <strong class="text-ink-primary">100°C (±1°C)</strong>
				</p>
				<div class="flex items-center gap-2 pt-1 text-xs">
					{#if data.verification}
						<CheckCircle2
							class={data.verification.probeCalibrated
								? 'size-4 text-status-pass'
								: 'size-4 text-status-warn'}
						/>
						<span class="font-bold text-ink-primary">
							Probe Calibration Confirmed: {data.verification.probeCalibrated ? 'YES' : 'NO'}
						</span>
					{:else}
						<span class="inline-block size-3.5 rounded-xs border border-pine-dark"></span>
						<span class="text-ink-primary">Probe Calibrated: [ ] Yes &nbsp; [ ] No</span>
					{/if}
				</div>
				{#if data.verification?.notes}
					<p class="pt-1 text-[11px] text-ink-primary">
						<strong>Audit Notes:</strong>
						{data.verification.notes}
					</p>
				{/if}
			</div>

			<div
				class="space-y-1.5 border-t border-border-mid pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4"
			>
				<h2 class="text-xs font-bold tracking-wide text-pine-dark uppercase">
					HACCP Principle 6 — Manager Verification Sign-Off
				</h2>
				{#if data.verification}
					<p class="text-xs text-ink-primary">
						Digitally Verified By:
						<strong class="font-bold text-pine-dark">{data.verification.managerName}</strong>
					</p>
					<p class="text-[11px] text-ink-muted">
						Timestamp: {formatUKDate(data.verification.signedAt, { includeTime: true })}
					</p>
					<p class="text-[10px] text-status-pass">
						Record locked &amp; audited in Spill The Beans Operations Hub.
					</p>
				{:else}
					<div class="grid grid-cols-2 gap-3 pt-2 text-[11px] text-ink-muted">
						<div>
							<p>Manager Name / Signature:</p>
							<div class="mt-5 border-b border-pine-dark"></div>
						</div>
						<div>
							<p>Date Signed:</p>
							<div class="mt-5 border-b border-pine-dark"></div>
						</div>
					</div>
				{/if}
			</div>
		</section>

		<footer class="flex items-center justify-between pt-1 text-[10px] text-ink-light">
			<span>{companyName} · Retain EHO cold storage logs for minimum 12 months.</span>
			<span>
				Generated {formatUKDate(data.printedAt, { includeTime: true })} by {data.printedBy}
			</span>
		</footer>
	</main>
</div>
