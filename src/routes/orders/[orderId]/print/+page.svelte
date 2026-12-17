<script lang="ts">
	import { parseNumeric } from '#lib/domain/calculations';
	import { formatGBP } from '#lib/format';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const accountRef = $derived(
		data.supplier?.accountRefs?.[data.po.branchId] || ''
	);
</script>

<svelte:head>
	<title>{data.po.poNumber} · {data.org.orgName} Purchase Order</title>
</svelte:head>

<div class="mx-auto max-w-[210mm] bg-white p-8 text-[#17221D] print:p-0">
	<div class="mb-4 flex items-center justify-end gap-2 print:hidden">
		<a
			href="/orders"
			class="rounded-md border border-[#D5E2DC] px-3 py-1.5 text-sm font-medium text-[#17221D] hover:bg-[#F4F8F6]"
		>
			Back to Orders
		</a>
		<button
			type="button"
			onclick={() => window.print()}
			class="rounded-md bg-[#2E6F56] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#235844]"
		>
			Print / Save PDF
		</button>
	</div>

	<!-- Deep Espresso-Pine Header Banner -->
	<div
		class="rounded-xl bg-gradient-to-r from-[#17231E] via-[#23372F] to-[#2E4A3E] p-6 text-white"
	>
		<div class="flex items-start justify-between gap-4">
			<div>
				<p class="text-xs font-semibold tracking-widest text-[#C9E0D3] uppercase">
					Purchase Order
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight">{data.org.orgName}</h1>
				<p class="mt-0.5 text-sm text-[#D7EFE3]">
					{data.branch?.name ?? data.po.branchId} · {data.branch?.premises ?? data.branch?.location ?? ''}
				</p>
			</div>
			<div class="text-right">
				<div class="inline-block rounded-lg border border-[#4A9477] bg-[#1C2B25] px-3 py-1.5 font-mono text-lg font-bold">
					{data.po.poNumber}
				</div>
				<p class="mt-2 text-xs text-[#C9E0D3]">
					Created: {new Date(data.po.createdAt).toLocaleDateString('en-GB')}
				</p>
				{#if data.po.expectedDeliveryDate}
					<p class="text-xs font-semibold text-white">
						Requested Delivery: {data.po.expectedDeliveryDate}
					</p>
				{/if}
			</div>
		</div>
	</div>

	<!-- Supplier & Delivery Metadata -->
	<div class="mt-6 grid grid-cols-2 gap-4">
		<div class="rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] p-4">
			<p class="text-[11px] font-semibold tracking-wider text-[#3E6B58] uppercase">Supplier</p>
			<p class="mt-1 text-base font-bold text-[#17221D]">{data.supplier?.name ?? 'Supplier'}</p>
			{#if data.supplier?.orderContactName}
				<p class="text-xs text-[#4C6158]">Attn: {data.supplier.orderContactName}</p>
			{/if}
			{#if data.supplier?.orderPhone}
				<p class="text-xs text-[#4C6158]">Tel / WhatsApp: {data.supplier.orderPhone}</p>
			{/if}
			{#if accountRef}
				<p class="mt-1 text-xs font-semibold text-[#2E6F56]">Account Ref: {accountRef}</p>
			{/if}
		</div>

		<div class="rounded-lg border border-[#D5E2DC] bg-[#F4F8F6] p-4">
			<p class="text-[11px] font-semibold tracking-wider text-[#3E6B58] uppercase">Deliver To</p>
			<p class="mt-1 text-base font-bold text-[#17221D]">
				{data.org.orgName} — {data.branch?.name ?? data.po.branchId}
			</p>
			<p class="text-xs text-[#4C6158]">{data.branch?.premises || data.branch?.location || ''}</p>
			<p class="mt-1 text-xs text-[#4C6158]">Ordered by: {data.po.createdByName || 'Manager'}</p>
		</div>
	</div>

	<!-- Order Lines Table -->
	<div class="mt-6 overflow-hidden rounded-lg border border-[#D5E2DC]">
		<table class="w-full border-collapse text-sm">
			<thead>
				<tr class="bg-[#1C2B25] text-left text-xs font-semibold tracking-wider text-[#D7EFE3] uppercase">
					<th class="px-3 py-2.5">SKU</th>
					<th class="px-3 py-2.5">Item Description</th>
					<th class="px-3 py-2.5">Pack</th>
					<th class="px-3 py-2.5 text-right">Qty</th>
					<th class="px-3 py-2.5 text-right">Est. Unit</th>
					<th class="px-3 py-2.5 text-right">Est. Total</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-[#D5E2DC]">
				{#each data.lines as line (line.id)}
					<tr>
						<td class="px-3 py-2 font-mono text-xs text-[#4C6158]">{line.supplierSku || '—'}</td>
						<td class="px-3 py-2 font-medium text-[#17221D]">{line.itemName}</td>
						<td class="px-3 py-2 text-xs text-[#4C6158]">{line.packDescription || '—'}</td>
						<td class="px-3 py-2 text-right font-semibold">{parseNumeric(line.orderedQty)}</td>
						<td class="px-3 py-2 text-right text-[#4C6158]">
							{formatGBP(parseNumeric(line.unitPriceGbp))}
						</td>
						<td class="px-3 py-2 text-right font-semibold">
							{formatGBP(parseNumeric(line.lineTotalGbp))}
						</td>
					</tr>
				{/each}
			</tbody>
			<tfoot class="bg-[#F4F8F6] text-sm">
				<tr>
					<td colspan="5" class="px-3 py-2 text-right font-medium text-[#4C6158]">Estimated Net</td>
					<td class="px-3 py-2 text-right font-semibold">
						{formatGBP(parseNumeric(data.po.estimatedNetGbp))}
					</td>
				</tr>
				<tr>
					<td colspan="5" class="px-3 py-2 text-right font-medium text-[#4C6158]">Estimated VAT</td>
					<td class="px-3 py-2 text-right font-semibold">
						{formatGBP(parseNumeric(data.po.estimatedVatGbp))}
					</td>
				</tr>
				<tr class="border-t border-[#BACDC4] bg-[#EAF2EE]">
					<td colspan="5" class="px-3 py-2.5 text-right font-bold text-[#17231E]">
						Estimated Total (inc. VAT)
					</td>
					<td class="px-3 py-2.5 text-right text-base font-bold text-[#17231E]">
						{formatGBP(parseNumeric(data.po.estimatedGrossGbp))}
					</td>
				</tr>
			</tfoot>
		</table>
	</div>

	{#if data.po.notes}
		<div class="mt-4 rounded-lg border border-[#D5E2DC] bg-[#EAF2EE] p-3 text-xs text-[#17221D]">
			<span class="font-semibold text-[#2E6F56]">Delivery Notes:</span>
			{data.po.notes}
		</div>
	{/if}

	<!-- Back-of-house Delivery Check Footer -->
	<div class="mt-8 grid grid-cols-3 gap-4 border-t border-[#D5E2DC] pt-4 text-xs text-[#4C6158]">
		<div>
			<p class="font-semibold text-[#17221D]">Received By (Signature)</p>
			<div class="mt-6 border-b border-[#BACDC4]"></div>
		</div>
		<div>
			<p class="font-semibold text-[#17221D]">CookSafe Chilled / Frozen Temp (°C)</p>
			<div class="mt-6 border-b border-[#BACDC4]"></div>
		</div>
		<div>
			<p class="font-semibold text-[#17221D]">Short / Damaged / Credit Note Ref</p>
			<div class="mt-6 border-b border-[#BACDC4]"></div>
		</div>
	</div>
</div>
