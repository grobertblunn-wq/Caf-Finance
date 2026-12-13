<script lang="ts">
	import { enhance } from '$app/forms';
	import {
		AlertCircle,
		CheckCircle2,
		MapPin,
		Pencil,
		Plus,
		ShieldAlert,
		Trash2
	} from '@lucide/svelte';
	import ContextStatBar from '#lib/components/ContextStatBar.svelte';
	import StatusPill from '#lib/components/StatusPill.svelte';
	import { Button } from '#lib/components/ui/button';
	import * as Dialog from '#lib/components/ui/dialog';
	import { Input } from '#lib/components/ui/input';
	import { Label } from '#lib/components/ui/label';
	import { slugifyBranchName } from '#lib/permissions';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	type BranchStat = PageProps['data']['branches'][number];

	let createOpen = $state(false);
	let createName = $state('');
	let createSlug = $state('');
	let createSlugManual = $state(false);
	let createShowEmergency = $state(false);

	let editTarget = $state<BranchStat | null>(null);
	let deleteTarget = $state<BranchStat | null>(null);
	let deleteForceConfirm = $state(false);

	$effect(() => {
		if (form?.success) {
			createOpen = false;
			editTarget = null;
			deleteTarget = null;
			deleteForceConfirm = false;
		}
	});

	function openCreateDialog(): void {
		createName = '';
		createSlug = '';
		createSlugManual = false;
		createShowEmergency = false;
		createOpen = true;
	}

	function handleCreateNameInput(value: string): void {
		createName = value;
		if (!createSlugManual) {
			createSlug = slugifyBranchName(value);
		}
	}

	function openDeleteDialog(branch: BranchStat): void {
		deleteForceConfirm = false;
		deleteTarget = branch;
	}

	const totalBranches = $derived(data.branches.length);
	const totalAssignedUsers = $derived(data.branches.reduce((sum, b) => sum + b.userCount, 0));
	const totalOperationalRecords = $derived(
		data.branches.reduce((sum, b) => sum + b.totalOperationalRecords, 0)
	);
	const isOnlyBranch = $derived(data.branches.length <= 1);
</script>

<svelte:head>
	<title>Branch Management — Spill The Beans</title>
</svelte:head>

<div class="space-y-6">
	<!-- Header Banner -->
	<section
		class="rounded-3xl border border-pine-light bg-linear-to-r from-pine-dark via-pine-mid to-pine-light p-6 text-white shadow-md"
	>
		<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<p class="text-xs font-semibold tracking-wider text-mint-soft uppercase">
					Multi-Site Organisation Configuration
				</p>
				<h1 class="mt-1 text-2xl font-bold tracking-tight text-white">Branches</h1>
				<p class="mt-1 text-sm text-mint-soft">
					Add, configure, or remove café sites dynamically. Every branch maintains its own Weekly Day
					Books, rotas, CookSafe fridge units, and staff sign-offs.
				</p>
			</div>

			<Button
				type="button"
				onclick={openCreateDialog}
				class="bg-sage-accent text-white hover:bg-sage-hover"
			>
				<Plus class="size-4" />
				<span>Add Branch</span>
			</Button>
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

	<!-- Quiet Context Strip -->
	<ContextStatBar
		items={[
			{
				label: 'Active Branches',
				value: String(totalBranches),
				subtext: 'Active café locations'
			},
			{
				label: 'Branch-Assigned Staff',
				value: String(totalAssignedUsers),
				subtext: 'Staff & managers assigned to a specific branch'
			},
			{
				label: 'Operational Records',
				value: totalOperationalRecords.toLocaleString('en-GB'),
				subtext: 'WDB weeks, rotas, cold units, readings & sign-offs'
			}
		]}
	/>

	<!-- Branch Cards Grid -->
	<div class="grid gap-5 lg:grid-cols-2">
		{#each data.branches as branch (branch.id)}
			{@const isActive = data.activeBranch === branch.id}
			{@const blockedByUsers = branch.userCount > 0}
			{@const deleteBlocked = isOnlyBranch || blockedByUsers}
			<article
				class="flex flex-col justify-between rounded-2xl border border-border-sage bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
			>
				<div>
					<div class="flex items-start justify-between gap-3">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h2 class="text-lg font-bold text-ink-primary">{branch.name}</h2>
								<span
									class="rounded-md border border-border-sage bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-sage-muted"
								>
									{branch.id}
								</span>
								{#if isActive}
									<StatusPill tone="pass" label="Active Workspace" />
								{/if}
							</div>
							<p class="mt-1 text-sm font-medium text-ink-muted">{branch.companyName}</p>
							<p class="mt-0.5 inline-flex items-center gap-1.5 text-xs text-ink-muted">
								<MapPin class="size-3.5 text-sage-accent" />
								<span>{branch.location}</span>
							</p>
						</div>

						<div class="flex shrink-0 items-center gap-1.5">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onclick={() => {
									editTarget = branch;
								}}
								class="border-border-mid text-ink-primary hover:bg-surface-tint"
							>
								<Pencil class="size-3.5" />
								<span>Edit</span>
							</Button>

							<Button
								type="button"
								variant="outline"
								size="sm"
								onclick={() => openDeleteDialog(branch)}
								class="border-status-danger/40 text-status-danger hover:border-status-danger hover:bg-status-danger hover:text-white"
							>
								<Trash2 class="size-3.5" />
								<span>Delete</span>
							</Button>
						</div>
					</div>

					<!-- Operational Stats -->
					<div class="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
						<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
							<p class="text-[11px] font-medium text-ink-muted">Users</p>
							<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
								{branch.userCount}
							</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
							<p class="text-[11px] font-medium text-ink-muted">WDB Weeks</p>
							<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
								{branch.recordCounts.wdbWeeks}
							</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
							<p class="text-[11px] font-medium text-ink-muted">Cold Units</p>
							<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
								{branch.recordCounts.coldUnits}
							</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
							<p class="text-[11px] font-medium text-ink-muted">Readings</p>
							<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
								{branch.recordCounts.tempReadings}
							</p>
						</div>
						<div class="rounded-xl border border-border-sage bg-surface-subtle px-3 py-2">
							<p class="text-[11px] font-medium text-ink-muted">Rota Rows</p>
							<p class="mt-0.5 text-sm font-bold text-ink-primary tabular-nums">
								{branch.recordCounts.rotaEntries}
							</p>
						</div>
					</div>

					<!-- Emergency / Quick-Ref Summary -->
					<dl class="mt-4 grid gap-x-4 gap-y-1.5 border-t border-border-sage pt-3 text-xs sm:grid-cols-2">
						<div class="truncate">
							<dt class="inline font-semibold text-ink-muted">Premises: </dt>
							<dd class="inline text-ink-primary">{branch.premises}</dd>
						</div>
						<div class="truncate">
							<dt class="inline font-semibold text-ink-muted">First Aider: </dt>
							<dd class="inline text-ink-primary">{branch.firstAider}</dd>
						</div>
						<div class="truncate">
							<dt class="inline font-semibold text-ink-muted">Fire Point: </dt>
							<dd class="inline text-ink-primary">{branch.fireAssembly}</dd>
						</div>
						<div class="truncate">
							<dt class="inline font-semibold text-ink-muted">Local EHO: </dt>
							<dd class="inline text-ink-primary">{branch.localEho}</dd>
						</div>
					</dl>
				</div>

				{#if deleteBlocked}
					<p class="mt-3 text-[11px] text-ink-muted">
						{#if isOnlyBranch}
							At least one branch must remain active.
						{:else if blockedByUsers}
							{branch.userCount} assigned user{branch.userCount === 1 ? '' : 's'} must be reassigned in
							<a href="/team" class="font-semibold text-sage-accent underline">Team &amp; Roles</a> before
							deletion.
						{/if}
					</p>
				{/if}
			</article>
		{/each}
	</div>
</div>

<!-- MODAL 1: ADD BRANCH -->
<Dialog.Root bind:open={createOpen}>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title class="text-pine-dark">Add New Branch</Dialog.Title>
			<Dialog.Description>
				Create a new café location. Its short code is used in records and exports.
			</Dialog.Description>
		</Dialog.Header>

		<form method="POST" action="?/createBranch" use:enhance class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-branch-name">Branch display name</Label>
					<Input
						id="create-branch-name"
						name="name"
						required
						placeholder="e.g. West End"
						value={createName}
						oninput={(e) => handleCreateNameInput((e.currentTarget as HTMLInputElement).value)}
					/>
				</div>
				<div class="space-y-1.5">
					<Label for="create-branch-slug">Branch Code (lowercase)</Label>
					<Input
						id="create-branch-slug"
						name="id"
						required
						pattern="[a-z0-9]+(-[a-z0-9]+)*"
						placeholder="e.g. west-end"
						value={createSlug}
						oninput={(e) => {
							createSlugManual = true;
							createSlug = (e.currentTarget as HTMLInputElement).value.toLowerCase();
						}}
					/>
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				<div class="space-y-1.5">
					<Label for="create-company-name">Company / Legal name</Label>
					<Input
						id="create-company-name"
						name="companyName"
						required
						placeholder="e.g. Spill The Beans West End Ltd"
					/>
				</div>
				<div class="space-y-1.5">
					<Label for="create-location">Location</Label>
					<Input
						id="create-location"
						name="location"
						required
						placeholder="e.g. Byres Road, Glasgow"
					/>
				</div>
			</div>

			<div>
				<button
					type="button"
					onclick={() => (createShowEmergency = !createShowEmergency)}
					class="text-xs font-semibold text-sage-accent hover:text-sage-hover hover:underline"
				>
					{createShowEmergency ? 'Hide' : 'Show'} optional H&amp;S &amp; emergency quick-reference fields
				</button>
			</div>

			{#if createShowEmergency}
				<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<div class="space-y-1.5">
						<Label for="create-premises">Premises address</Label>
						<Input id="create-premises" name="premises" placeholder="Full trading premises address" />
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="space-y-1.5">
							<Label for="create-first-aider">Lead First Aider</Label>
							<Input id="create-first-aider" name="firstAider" placeholder="Name & role" />
						</div>
						<div class="space-y-1.5">
							<Label for="create-fire">Fire Assembly Point</Label>
							<Input id="create-fire" name="fireAssembly" placeholder="Assembly location" />
						</div>
						<div class="space-y-1.5">
							<Label for="create-shutoffs">Utility Shutoffs</Label>
							<Input id="create-shutoffs" name="shutoffs" placeholder="Water / Gas / Electric" />
						</div>
						<div class="space-y-1.5">
							<Label for="create-eho">Local EHO</Label>
							<Input id="create-eho" name="localEho" placeholder="Environmental Health Office" />
						</div>
						<div class="space-y-1.5">
							<Label for="create-ae">Nearest A&amp;E</Label>
							<Input id="create-ae" name="nearestAe" placeholder="Hospital A&E" />
						</div>
						<div class="space-y-1.5">
							<Label for="create-gas">Gas Emergency</Label>
							<Input id="create-gas" name="gasEmergency" value="0800 111 999" />
						</div>
					</div>
				</div>
			{/if}

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (createOpen = false)}>Cancel</Button>
				<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
					Create Branch
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<!-- MODAL 2: EDIT BRANCH -->
<Dialog.Root
	open={Boolean(editTarget)}
	onOpenChange={(open) => {
		if (!open) editTarget = null;
	}}
>
	<Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
		{#if editTarget}
			<Dialog.Header>
				<Dialog.Title class="text-pine-dark">Edit {editTarget.name}</Dialog.Title>
				<Dialog.Description>
					Update branch details and emergency contacts. Branch code:
					<span class="font-mono font-semibold">{editTarget.id}</span>
				</Dialog.Description>
			</Dialog.Header>

			<form method="POST" action="?/updateBranch" use:enhance class="space-y-4">
				<input type="hidden" name="branchId" value={editTarget.id} />

				<div class="grid gap-3 sm:grid-cols-2">
					<div class="space-y-1.5">
						<Label for="edit-branch-name">Branch display name</Label>
						<Input id="edit-branch-name" name="name" required value={editTarget.name} />
					</div>
					<div class="space-y-1.5">
						<Label for="edit-location">Location</Label>
						<Input id="edit-location" name="location" required value={editTarget.location} />
					</div>
				</div>

				<div class="space-y-1.5">
					<Label for="edit-company-name">Company / Legal name</Label>
					<Input
						id="edit-company-name"
						name="companyName"
						required
						value={editTarget.companyName}
					/>
				</div>

				<div class="space-y-3 rounded-xl border border-border-sage bg-surface-subtle p-3.5">
					<p class="text-xs font-semibold text-pine-dark">H&amp;S &amp; Emergency Quick Reference</p>
					<div class="space-y-1.5">
						<Label for="edit-premises">Premises</Label>
						<Input id="edit-premises" name="premises" value={editTarget.premises} />
					</div>
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="space-y-1.5">
							<Label for="edit-first-aider">Lead First Aider</Label>
							<Input id="edit-first-aider" name="firstAider" value={editTarget.firstAider} />
						</div>
						<div class="space-y-1.5">
							<Label for="edit-fire">Fire Assembly Point</Label>
							<Input id="edit-fire" name="fireAssembly" value={editTarget.fireAssembly} />
						</div>
						<div class="space-y-1.5">
							<Label for="edit-shutoffs">Utility Shutoffs</Label>
							<Input id="edit-shutoffs" name="shutoffs" value={editTarget.shutoffs} />
						</div>
						<div class="space-y-1.5">
							<Label for="edit-eho">Local EHO</Label>
							<Input id="edit-eho" name="localEho" value={editTarget.localEho} />
						</div>
						<div class="space-y-1.5">
							<Label for="edit-ae">Nearest A&amp;E</Label>
							<Input id="edit-ae" name="nearestAe" value={editTarget.nearestAe} />
						</div>
						<div class="space-y-1.5">
							<Label for="edit-gas">Gas Emergency</Label>
							<Input id="edit-gas" name="gasEmergency" value={editTarget.gasEmergency} />
						</div>
					</div>
				</div>

				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (editTarget = null)}>Cancel</Button>
					<Button type="submit" class="bg-sage-accent text-white hover:bg-sage-hover">
						Save Changes
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<!-- MODAL 3: DELETE BRANCH -->
<Dialog.Root
	open={Boolean(deleteTarget)}
	onOpenChange={(open) => {
		if (!open) {
			deleteTarget = null;
			deleteForceConfirm = false;
		}
	}}
>
	<Dialog.Content class="sm:max-w-md">
		{#if deleteTarget}
			{@const blockedByLast = isOnlyBranch}
			{@const blockedByUsers = deleteTarget.userCount > 0}
			{@const hasRecords = deleteTarget.totalOperationalRecords > 0}
			<Dialog.Header>
				<Dialog.Title class="text-status-danger">Delete {deleteTarget.name}?</Dialog.Title>
				<Dialog.Description>
					Deleting branch <span class="font-mono font-semibold">{deleteTarget.id}</span> cannot be
					undone.
				</Dialog.Description>
			</Dialog.Header>

			{#if blockedByLast}
				<div
					class="flex items-start gap-2.5 rounded-xl border border-status-warn/55 bg-status-warn-soft p-3.5 text-xs font-medium text-ink-primary"
				>
					<ShieldAlert class="mt-0.5 size-4 shrink-0 text-status-warn" />
					<span>You cannot delete the last remaining branch in the workspace.</span>
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (deleteTarget = null)}>
						Close
					</Button>
				</Dialog.Footer>
			{:else if blockedByUsers}
				<div
					class="flex items-start gap-2.5 rounded-xl border border-status-warn/55 bg-status-warn-soft p-3.5 text-xs font-medium text-ink-primary"
				>
					<ShieldAlert class="mt-0.5 size-4 shrink-0 text-status-warn" />
					<span>
						{deleteTarget.userCount} user account{deleteTarget.userCount === 1 ? ' is' : 's are'} still
						assigned to {deleteTarget.name}. Please reassign them in
						<a href="/team" class="font-semibold underline">Team &amp; Roles</a> first.
					</span>
				</div>
				<Dialog.Footer>
					<Button type="button" variant="outline" onclick={() => (deleteTarget = null)}>
						Close
					</Button>
				</Dialog.Footer>
			{:else}
				<form method="POST" action="?/deleteBranch" use:enhance class="space-y-4">
					<input type="hidden" name="branchId" value={deleteTarget.id} />

					{#if hasRecords}
						<div
							class="space-y-2 rounded-xl border border-status-danger/50 bg-status-danger-soft p-3.5 text-xs text-ink-primary"
						>
							<p class="font-semibold">
								This branch contains {deleteTarget.totalOperationalRecords.toLocaleString('en-GB')}
								operational record(s):
							</p>
							<ul class="list-disc space-y-0.5 pl-4">
								{#if deleteTarget.recordCounts.wdbWeeks > 0}
									<li>{deleteTarget.recordCounts.wdbWeeks} Weekly Day Book week(s)</li>
								{/if}
								{#if deleteTarget.recordCounts.coldUnits > 0}
									<li>{deleteTarget.recordCounts.coldUnits} Fridge / Freezer unit(s)</li>
								{/if}
								{#if deleteTarget.recordCounts.tempReadings > 0}
									<li>{deleteTarget.recordCounts.tempReadings} Temperature reading(s)</li>
								{/if}
								{#if deleteTarget.recordCounts.rotaEntries > 0}
									<li>{deleteTarget.recordCounts.rotaEntries} Rota entry row(s)</li>
								{/if}
								{#if deleteTarget.recordCounts.staffSignoffs > 0}
									<li>{deleteTarget.recordCounts.staffSignoffs} Staff sign-off(s)</li>
								{/if}
							</ul>
							<label class="mt-2 flex items-start gap-2 pt-1 font-semibold">
								<input
									type="checkbox"
									name="force"
									bind:checked={deleteForceConfirm}
									class="mt-0.5 accent-status-danger"
								/>
								<span>
									I understand this will permanently delete all operational data for {deleteTarget.name}.
								</span>
							</label>
						</div>
					{:else}
						<p class="text-sm text-ink-muted">
							This branch has no assigned users or operational records and can be safely removed.
						</p>
					{/if}

					<Dialog.Footer>
						<Button type="button" variant="outline" onclick={() => (deleteTarget = null)}>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={hasRecords && !deleteForceConfirm}
							class="bg-status-danger text-white hover:bg-status-danger/90 disabled:opacity-50"
						>
							Delete Branch
						</Button>
					</Dialog.Footer>
				</form>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
