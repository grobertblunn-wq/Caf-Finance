<script lang="ts">
	import { enhance } from '$app/forms';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	let activeTab = $state<'stock' | 'commitments' | 'intel'>('stock');

	const lowStockCount = $derived(
		data.inventory.filter((item) => item.currentQty <= item.reorderPoint).length
	);
</script>

<div class="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
	<header class="rounded-2xl bg-gradient-to-r from-[#17231E] via-[#23372F] to-[#2E4A3E] p-6 text-white shadow-sm">
		<p class="text-xs font-semibold tracking-widest text-[#C9E0D3] uppercase">
			Pillar 2 · Resources &amp; Offerings
		</p>
		<div class="mt-1 flex flex-wrap items-end justify-between gap-4">
			<div>
				<h1 class="text-2xl font-bold tracking-tight">
					{data.canCost ? 'Resources, Stock & Commitments' : 'Floor Stock & Par Levels'}
				</h1>
				<p class="mt-1 text-sm text-[#D7EFE3]">
					{data.canCost
						? 'Holdings, supplier unit costs, leases & contracts, and competitor price intelligence.'
						: 'Track stock quantities against par levels and flag low items for replenishment.'}
				</p>
			</div>
			<div class="flex gap-3 text-sm">
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/70 px-4 py-2">
					<span class="block text-xs text-[#C9E0D3]">Tracked Items</span>
					<span class="text-lg font-bold">{data.inventory.length}</span>
				</div>
				<div class="rounded-xl border border-[#4A9477]/40 bg-[#1C2B25]/70 px-4 py-2">
					<span class="block text-xs text-[#C9E0D3]">Below Reorder</span>
					<span class="text-lg font-bold {lowStockCount > 0 ? 'text-amber-300' : 'text-[#B4DEC9]'}">
						{lowStockCount}
					</span>
				</div>
			</div>
		</div>
	</header>

	{#if data.canCommitments || data.canMarketIntel}
		<nav class="flex flex-wrap gap-2 border-b border-[#D5E2DC] pb-3">
			<button
				type="button"
				onclick={() => (activeTab = 'stock')}
				class="rounded-lg px-4 py-2 text-sm font-medium transition {activeTab === 'stock'
					? 'bg-[#2E6F56] text-white'
					: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
			>
				Stock &amp; Holdings
			</button>
			{#if data.canCommitments}
				<button
					type="button"
					onclick={() => (activeTab = 'commitments')}
					class="rounded-lg px-4 py-2 text-sm font-medium transition {activeTab === 'commitments'
						? 'bg-[#2E6F56] text-white'
						: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
				>
					Leases &amp; Commitments ({data.commitments.length})
				</button>
			{/if}
			{#if data.canMarketIntel}
				<button
					type="button"
					onclick={() => (activeTab = 'intel')}
					class="rounded-lg px-4 py-2 text-sm font-medium transition {activeTab === 'intel'
						? 'bg-[#2E6F56] text-white'
						: 'bg-[#EAF2EE] text-[#17221D] hover:bg-[#D5E2DC]'}"
				>
					Price &amp; Market Intel ({data.observations.length})
				</button>
			{/if}
		</nav>
	{/if}

	{#if activeTab === 'stock'}
		<section class="space-y-4">
			<div class="overflow-hidden rounded-xl border border-[#D5E2DC] bg-white shadow-xs">
				<table class="w-full text-left text-sm">
					<thead class="bg-[#1C2B25] text-xs tracking-wider text-[#C9E0D3] uppercase">
						<tr>
							<th class="px-4 py-3">Item</th>
							<th class="px-4 py-3">Category</th>
							<th class="px-4 py-3">Current Qty</th>
							<th class="px-4 py-3">Par / Reorder</th>
							{#if data.canCost}
								<th class="px-4 py-3">Unit Cost</th>
							{/if}
							<th class="px-4 py-3 text-right">Quick Count</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-[#D5E2DC]">
						{#if data.inventory.length === 0}
							<tr>
								<td colspan={data.canCost ? 6 : 5} class="px-4 py-8 text-center text-[#4C6158]">
									No stock items tracked yet. Add your first item below.
								</td>
							</tr>
						{:else}
							{#each data.inventory as item (item.id)}
								{@const isLow = item.currentQty <= item.reorderPoint}
								<tr class="hover:bg-[#F4F8F6]">
									<td class="px-4 py-3 font-medium text-[#17221D]">
										{item.name}
										{#if isLow}
											<span class="ml-2 rounded-full bg-[#FEF4E2] px-2 py-0.5 text-xs font-semibold text-[#B86E08]">
												Low
											</span>
										{/if}
									</td>
									<td class="px-4 py-3 text-[#4C6158]">{item.category}</td>
									<td class="px-4 py-3 font-semibold text-[#17221D]">
										{item.currentQty} {item.unitOfMeasure}
									</td>
									<td class="px-4 py-3 text-[#4C6158]">
										Par {item.parLevel} · Reorder {item.reorderPoint}
									</td>
									{#if data.canCost}
										<td class="px-4 py-3 font-medium text-[#17221D]">
											{'unitCostGbp' in item && item.unitCostGbp !== null
												? `£${item.unitCostGbp.toFixed(2)}`
												: '—'}
										</td>
									{/if}
									<td class="px-4 py-3 text-right">
										<form method="POST" action="?/updateCount" use:enhance class="inline-flex items-center gap-2">
											<input type="hidden" name="itemId" value={item.id} />
											<input
												type="number"
												step="0.5"
												min="0"
												name="currentQty"
												value={item.currentQty}
												class="w-20 rounded-lg border border-[#BACDC4] bg-[#EEF5FF] px-2 py-1 text-right text-sm"
											/>
											<button
												type="submit"
												class="rounded-lg bg-[#2E6F56] px-3 py-1 text-xs font-semibold text-white hover:bg-[#235844]"
											>
												Save
											</button>
										</form>
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>

			<form
				method="POST"
				action="?/addInventoryItem"
				use:enhance
				class="grid gap-3 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 sm:grid-cols-6"
			>
				<input name="name" required placeholder="Item name (e.g. Whole Milk 2L)" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm sm:col-span-2" />
				<input name="category" placeholder="Category" value="General" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<input name="parLevel" type="number" step="0.5" placeholder="Par level" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<input name="reorderPoint" type="number" step="0.5" placeholder="Reorder pt" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				{#if data.canCost}
					<input name="unitCostGbp" type="number" step="0.01" placeholder="Unit £" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				{/if}
				<button type="submit" class="rounded-lg bg-[#2E6F56] px-4 py-2 text-sm font-semibold text-white hover:bg-[#235844]">
					+ Add Stock Item
				</button>
			</form>
		</section>
	{/if}

	{#if activeTab === 'commitments' && data.canCommitments}
		<section class="space-y-4">
			<div class="overflow-hidden rounded-xl border border-[#D5E2DC] bg-white shadow-xs">
				<table class="w-full text-left text-sm">
					<thead class="bg-[#1C2B25] text-xs tracking-wider text-[#C9E0D3] uppercase">
						<tr>
							<th class="px-4 py-3">Commitment</th>
							<th class="px-4 py-3">Counterparty</th>
							<th class="px-4 py-3">Category</th>
							<th class="px-4 py-3">Monthly Cost</th>
							<th class="px-4 py-3">Renewal / Break</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-[#D5E2DC]">
						{#if data.commitments.length === 0}
							<tr>
								<td colspan="5" class="px-4 py-8 text-center text-[#4C6158]">
									No leases or recurring commitments tracked yet.
								</td>
							</tr>
						{:else}
							{#each data.commitments as c (c.id)}
								<tr class="hover:bg-[#F4F8F6]">
									<td class="px-4 py-3 font-medium text-[#17221D]">{c.title}</td>
									<td class="px-4 py-3 text-[#4C6158]">{c.counterparty}</td>
									<td class="px-4 py-3 uppercase text-xs text-[#3E6B58]">{c.category}</td>
									<td class="px-4 py-3 font-semibold text-[#17221D]">£{Number(c.monthlyCostGbp).toFixed(2)}/mo</td>
									<td class="px-4 py-3 text-[#4C6158]">
										{c.renewalDate ?? '—'}
										{#if c.breakClauseDate}
											<span class="ml-2 text-xs text-[#B86E08]">(Break: {c.breakClauseDate})</span>
										{/if}
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>

			<form
				method="POST"
				action="?/addCommitment"
				use:enhance
				class="grid gap-3 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 sm:grid-cols-6"
			>
				<input name="title" required placeholder="Title (e.g. Battlefield Lease)" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm sm:col-span-2" />
				<input name="counterparty" required placeholder="Landlord / Provider" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<select name="category" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm">
					<option value="lease">Lease</option>
					<option value="utility">Utility</option>
					<option value="insurance">Insurance</option>
					<option value="equipment_finance">Equipment</option>
					<option value="software">Software</option>
					<option value="other">Other</option>
				</select>
				<input name="monthlyCostGbp" type="number" step="0.01" placeholder="£ / month" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<input name="renewalDate" type="date" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<button type="submit" class="rounded-lg bg-[#2E6F56] px-4 py-2 text-sm font-semibold text-white hover:bg-[#235844] sm:col-span-2">
					+ Add Commitment
				</button>
			</form>
		</section>
	{/if}

	{#if activeTab === 'intel' && data.canMarketIntel}
		<section class="space-y-4">
			<div class="overflow-hidden rounded-xl border border-[#D5E2DC] bg-white shadow-xs">
				<table class="w-full text-left text-sm">
					<thead class="bg-[#1C2B25] text-xs tracking-wider text-[#C9E0D3] uppercase">
						<tr>
							<th class="px-4 py-3">Source</th>
							<th class="px-4 py-3">Supplier / Competitor</th>
							<th class="px-4 py-3">Item</th>
							<th class="px-4 py-3">Observed Price</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-[#D5E2DC]">
						{#if data.observations.length === 0}
							<tr>
								<td colspan="4" class="px-4 py-8 text-center text-[#4C6158]">
									No price observations logged yet. Log competitor or supplier prices below.
								</td>
							</tr>
						{:else}
							{#each data.observations as obs (obs.id)}
								<tr class="hover:bg-[#F4F8F6]">
									<td class="px-4 py-3 text-xs uppercase text-[#3E6B58]">{obs.source.replace('_', ' ')}</td>
									<td class="px-4 py-3 font-medium text-[#17221D]">{obs.entityName}</td>
									<td class="px-4 py-3 text-[#4C6158]">{obs.itemLabel}</td>
									<td class="px-4 py-3 font-semibold text-[#17221D]">
										£{Number(obs.observedPriceGbp).toFixed(2)} / {obs.unitLabel}
									</td>
								</tr>
							{/each}
						{/if}
					</tbody>
				</table>
			</div>

			<form
				method="POST"
				action="?/addObservation"
				use:enhance
				class="grid gap-3 rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-4 sm:grid-cols-5"
			>
				<select name="source" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm">
					<option value="competitor_scrape">Competitor</option>
					<option value="supplier_invoice">Supplier Invoice</option>
					<option value="market_benchmark">Market Benchmark</option>
					<option value="manual">Manual</option>
				</select>
				<input name="entityName" required placeholder="Competitor / Supplier" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<input name="itemLabel" required placeholder="Item (e.g. Flat White)" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<input name="observedPriceGbp" type="number" step="0.01" required placeholder="Price £" class="rounded-lg border border-[#BACDC4] bg-white px-3 py-2 text-sm" />
				<button type="submit" class="rounded-lg bg-[#2E6F56] px-4 py-2 text-sm font-semibold text-white hover:bg-[#235844]">
					+ Log Price
				</button>
			</form>
		</section>
	{/if}
</div>
