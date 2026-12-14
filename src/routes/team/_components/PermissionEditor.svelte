<script lang="ts">
	import {
		CONFIGURABLE_PERMISSION_GROUPS,
		hasDefaultRolePermission,
		hasPermission,
		type AppRole,
		type PermissionSubject
	} from '#lib/permissions';

	interface Props {
		currentUser: PermissionSubject | null | undefined;
		targetRole: AppRole;
		customPermissions?: Record<string, boolean> | null;
	}

	let { currentUser, targetRole, customPermissions = null }: Props = $props();

	const visibleGroups = $derived(
		CONFIGURABLE_PERMISSION_GROUPS.map((group) => ({
			...group,
			items: group.items.filter((item) =>
				hasPermission(currentUser, item.resource, item.action)
			)
		})).filter((group) => group.items.length > 0)
	);

	function isItemEnabled(
		resource: (typeof CONFIGURABLE_PERMISSION_GROUPS)[number]['items'][number]['resource'],
		action: (typeof CONFIGURABLE_PERMISSION_GROUPS)[number]['items'][number]['action']
	): boolean {
		return hasPermission(
			{
				role: targetRole,
				active: true,
				branchAccess: 'all',
				customPermissions
			},
			resource,
			action
		);
	}
</script>

{#if visibleGroups.length > 0 && targetRole !== 'admin'}
	<input type="hidden" name="hasPermissionEditor" value="1" />
	<div class="rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] p-3.5">
		<div class="mb-2.5 flex items-center justify-between gap-2">
			<div>
				<p class="text-xs font-semibold tracking-wide text-[#17221D] uppercase">
					Functionality Access
				</p>
				<p class="text-[11px] text-[#4C6158]">
					Toggle which areas this {targetRole} account can see and use.
				</p>
			</div>
		</div>

		<div class="grid gap-3 sm:grid-cols-2">
			{#each visibleGroups as group (group.id)}
				<div class="rounded-lg border border-[#D5E2DC] bg-white p-2.5">
					<p class="mb-1.5 text-xs font-semibold text-[#2E6F56]">{group.label}</p>
					<div class="space-y-1">
						{#each group.items as item (`${item.resource}:${item.action}`)}
							{@const checked = isItemEnabled(item.resource, item.action)}
							{@const isDefault = hasDefaultRolePermission(targetRole, item.resource, item.action)}
							<label
								class="flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-xs text-[#17221D] hover:bg-[#EAF2EE]"
							>
								<span class="flex items-center gap-2">
									<input
										type="checkbox"
										name={`perm_${item.resource}_${item.action}`}
										{checked}
										class="h-3.5 w-3.5 rounded border-[#BACDC4] text-[#2E6F56] focus:ring-[#2E6F56]"
									/>
									<span>{item.label}</span>
								</span>
								{#if checked !== isDefault}
									<span
										class="rounded bg-[#EAF2EE] px-1.5 py-0.5 text-[10px] font-medium text-[#2E6F56]"
									>
										{checked ? 'Granted' : 'Hidden'}
									</span>
								{/if}
							</label>
						{/each}
					</div>
				</div>
			{/each}
		</div>
	</div>
{/if}
