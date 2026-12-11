import { asc, eq, inArray } from 'drizzle-orm';
import type { BranchId } from '$lib/domain/types';
import { getAllowedBranches } from '$lib/permissions';
import { assertStoreAccess } from '$lib/server/auth/guards';
import { db, schema, type BranchRow } from '$lib/server/db';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';

export async function listBranches(actor: StoreActor): Promise<BranchRow[]> {
	assertStoreAccess(actor);
	const allowed = getAllowedBranches(actor);
	return db
		.select()
		.from(schema.branches)
		.where(inArray(schema.branches.id, allowed))
		.orderBy(asc(schema.branches.id));
}

export async function getBranchById(
	actor: StoreActor,
	branchId: BranchId
): Promise<BranchRow | null> {
	assertStoreAccess(actor, { branchId });
	const [row] = await db
		.select()
		.from(schema.branches)
		.where(eq(schema.branches.id, branchId))
		.limit(1);
	return row ?? null;
}

export async function updateBranchQuickRef(
	actor: StoreActor,
	branchId: BranchId,
	patch: Partial<
		Pick<
			BranchRow,
			| 'premises'
			| 'firstAider'
			| 'fireAssembly'
			| 'shutoffs'
			| 'localEho'
			| 'nearestAe'
			| 'gasEmergency'
		>
	>
): Promise<BranchRow> {
	assertStoreAccess(actor, { roles: ['admin', 'manager'], branchId });

	const [updated] = await db
		.update(schema.branches)
		.set({
			...patch,
			updatedAt: new Date()
		})
		.where(eq(schema.branches.id, branchId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'branch_quickref_updated',
		severity: 'admin',
		branch: branchId,
		targetName: branchId,
		detail: `Updated site emergency & quick-reference details for ${branchId}`
	});

	return updated;
}

export async function recordBranchSwitch(actor: StoreActor, targetBranch: BranchId): Promise<void> {
	assertStoreAccess(actor, { branchId: targetBranch });
	await writeAuditLog({
		actor,
		eventType: 'branch_switch',
		severity: 'info',
		branch: targetBranch,
		targetName: targetBranch,
		detail: `Switched active workspace branch to ${targetBranch}`
	});
}
