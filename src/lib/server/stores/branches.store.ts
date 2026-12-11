import { error } from '@sveltejs/kit';
import { asc, eq, sql } from 'drizzle-orm';
import type { BranchId } from '#lib/domain/types';
import { isValidBranchSlug, slugifyBranchName } from '#lib/permissions';
import { assertStoreAccess } from '#lib/server/auth/guards';
import { db, schema, type BranchRow } from '#lib/server/db';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';

export interface PublicBranchSummary {
	id: string;
	name: string;
	companyName: string;
	location: string;
}

export interface BranchRecordCounts {
	coldUnits: number;
	tempReadings: number;
	correctiveActions: number;
	weeklyTempVerifications: number;
	staffSignoffs: number;
	wdbWeeks: number;
	wdbPettyCash: number;
	wdbGoodsReceived: number;
	rotaEntries: number;
}

export interface BranchWithStats extends BranchRow {
	userCount: number;
	recordCounts: BranchRecordCounts;
	totalOperationalRecords: number;
}

export interface CreateBranchInput {
	id?: string;
	name: string;
	companyName: string;
	location: string;
	premises?: string;
	firstAider?: string;
	fireAssembly?: string;
	shutoffs?: string;
	localEho?: string;
	nearestAe?: string;
	gasEmergency?: string;
}

export interface UpdateBranchInput {
	name: string;
	companyName: string;
	location: string;
	premises?: string;
	firstAider?: string;
	fireAssembly?: string;
	shutoffs?: string;
	localEho?: string;
	nearestAe?: string;
	gasEmergency?: string;
}

const DEFAULT_EMERGENCY_PLACEHOLDER = 'TBC — update in Branches';

/**
 * Unauthenticated branch list for sign-in / sign-up screens.
 */
export async function listPublicBranches(): Promise<PublicBranchSummary[]> {
	return db
		.select({
			id: schema.branches.id,
			name: schema.branches.name,
			companyName: schema.branches.companyName,
			location: schema.branches.location
		})
		.from(schema.branches)
		.orderBy(asc(schema.branches.name));
}

export async function listBranchIds(): Promise<BranchId[]> {
	const rows = await db
		.select({ id: schema.branches.id })
		.from(schema.branches)
		.orderBy(asc(schema.branches.id));
	return rows.map((r) => r.id);
}

export async function branchExists(branchId: string): Promise<boolean> {
	const clean = branchId.trim().toLowerCase();
	if (!clean || clean === 'all') return false;
	const [row] = await db
		.select({ id: schema.branches.id })
		.from(schema.branches)
		.where(eq(schema.branches.id, clean))
		.limit(1);
	return Boolean(row);
}

export async function listBranches(actor: StoreActor): Promise<BranchRow[]> {
	assertStoreAccess(actor);
	if (actor.branchAccess === 'all') {
		return db.select().from(schema.branches).orderBy(asc(schema.branches.name));
	}
	if (!actor.branchAccess) return [];
	return db
		.select()
		.from(schema.branches)
		.where(eq(schema.branches.id, actor.branchAccess))
		.orderBy(asc(schema.branches.name));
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

function toCountMap(rows: { branchId: string; count: number }[]): Map<string, number> {
	const map = new Map<string, number>();
	for (const r of rows) {
		map.set(r.branchId, r.count);
	}
	return map;
}

export async function listBranchesWithStats(actor: StoreActor): Promise<BranchWithStats[]> {
	assertStoreAccess(actor, { resource: 'branches', action: 'manage' });

	const [
		branches,
		userCounts,
		coldUnitCounts,
		tempReadingCounts,
		correctiveCounts,
		verifCounts,
		signoffCounts,
		wdbWeekCounts,
		pettyCashCounts,
		goodsCounts,
		rotaCounts
	] = await Promise.all([
		db.select().from(schema.branches).orderBy(asc(schema.branches.name)),
		db
			.select({ branchId: schema.user.branchAccess, count: sql<number>`count(*)::int` })
			.from(schema.user)
			.groupBy(schema.user.branchAccess),
		db
			.select({ branchId: schema.coldUnits.branchId, count: sql<number>`count(*)::int` })
			.from(schema.coldUnits)
			.groupBy(schema.coldUnits.branchId),
		db
			.select({ branchId: schema.tempReadings.branchId, count: sql<number>`count(*)::int` })
			.from(schema.tempReadings)
			.groupBy(schema.tempReadings.branchId),
		db
			.select({ branchId: schema.correctiveActions.branchId, count: sql<number>`count(*)::int` })
			.from(schema.correctiveActions)
			.groupBy(schema.correctiveActions.branchId),
		db
			.select({
				branchId: schema.weeklyTempVerifications.branchId,
				count: sql<number>`count(*)::int`
			})
			.from(schema.weeklyTempVerifications)
			.groupBy(schema.weeklyTempVerifications.branchId),
		db
			.select({ branchId: schema.staffSignoffs.branchId, count: sql<number>`count(*)::int` })
			.from(schema.staffSignoffs)
			.groupBy(schema.staffSignoffs.branchId),
		db
			.select({ branchId: schema.wdbWeeks.branchId, count: sql<number>`count(*)::int` })
			.from(schema.wdbWeeks)
			.groupBy(schema.wdbWeeks.branchId),
		db
			.select({ branchId: schema.wdbPettyCash.branchId, count: sql<number>`count(*)::int` })
			.from(schema.wdbPettyCash)
			.groupBy(schema.wdbPettyCash.branchId),
		db
			.select({ branchId: schema.wdbGoodsReceived.branchId, count: sql<number>`count(*)::int` })
			.from(schema.wdbGoodsReceived)
			.groupBy(schema.wdbGoodsReceived.branchId),
		db
			.select({ branchId: schema.rotaEntries.branchId, count: sql<number>`count(*)::int` })
			.from(schema.rotaEntries)
			.groupBy(schema.rotaEntries.branchId)
	]);

	const usersMap = toCountMap(userCounts);
	const coldMap = toCountMap(coldUnitCounts);
	const tempMap = toCountMap(tempReadingCounts);
	const corrMap = toCountMap(correctiveCounts);
	const verifMap = toCountMap(verifCounts);
	const signoffMap = toCountMap(signoffCounts);
	const wdbMap = toCountMap(wdbWeekCounts);
	const pcMap = toCountMap(pettyCashCounts);
	const goodsMap = toCountMap(goodsCounts);
	const rotaMap = toCountMap(rotaCounts);

	return branches.map((b) => {
		const recordCounts: BranchRecordCounts = {
			coldUnits: coldMap.get(b.id) ?? 0,
			tempReadings: tempMap.get(b.id) ?? 0,
			correctiveActions: corrMap.get(b.id) ?? 0,
			weeklyTempVerifications: verifMap.get(b.id) ?? 0,
			staffSignoffs: signoffMap.get(b.id) ?? 0,
			wdbWeeks: wdbMap.get(b.id) ?? 0,
			wdbPettyCash: pcMap.get(b.id) ?? 0,
			wdbGoodsReceived: goodsMap.get(b.id) ?? 0,
			rotaEntries: rotaMap.get(b.id) ?? 0
		};

		const totalOperationalRecords = Object.values(recordCounts).reduce((sum, n) => sum + n, 0);

		return {
			...b,
			userCount: usersMap.get(b.id) ?? 0,
			recordCounts,
			totalOperationalRecords
		};
	});
}

export async function createBranch(actor: StoreActor, input: CreateBranchInput): Promise<BranchRow> {
	assertStoreAccess(actor, { resource: 'branches', action: 'manage' });

	const name = input.name.trim();
	const companyName = input.companyName.trim();
	const location = input.location.trim();

	if (!name) error(400, 'Branch name is required');
	if (!companyName) error(400, 'Company name is required');
	if (!location) error(400, 'Location is required');

	const rawSlug = input.id?.trim().toLowerCase() || slugifyBranchName(name);
	if (!isValidBranchSlug(rawSlug)) {
		error(
			400,
			'Branch slug ID must contain only lowercase letters, numbers, and single hyphens (and cannot be "all")'
		);
	}

	const [existing] = await db
		.select({ id: schema.branches.id })
		.from(schema.branches)
		.where(eq(schema.branches.id, rawSlug))
		.limit(1);

	if (existing) {
		error(409, `A branch with slug ID "${rawSlug}" already exists`);
	}

	const [created] = await db
		.insert(schema.branches)
		.values({
			id: rawSlug,
			name,
			companyName,
			location,
			premises: input.premises?.trim() || `${companyName}, ${location}`,
			firstAider: input.firstAider?.trim() || DEFAULT_EMERGENCY_PLACEHOLDER,
			fireAssembly: input.fireAssembly?.trim() || DEFAULT_EMERGENCY_PLACEHOLDER,
			shutoffs: input.shutoffs?.trim() || DEFAULT_EMERGENCY_PLACEHOLDER,
			localEho: input.localEho?.trim() || DEFAULT_EMERGENCY_PLACEHOLDER,
			nearestAe: input.nearestAe?.trim() || DEFAULT_EMERGENCY_PLACEHOLDER,
			gasEmergency: input.gasEmergency?.trim() || '0800 111 999'
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'branch_created',
		severity: 'admin',
		branch: created.id,
		targetName: created.name,
		detail: `Created branch "${created.name}" (${created.id}) — ${created.companyName}`
	});

	return created;
}

export async function updateBranch(
	actor: StoreActor,
	branchId: BranchId,
	input: UpdateBranchInput
): Promise<BranchRow> {
	assertStoreAccess(actor, { resource: 'branches', action: 'manage' });

	const name = input.name.trim();
	const companyName = input.companyName.trim();
	const location = input.location.trim();

	if (!name) error(400, 'Branch name is required');
	if (!companyName) error(400, 'Company name is required');
	if (!location) error(400, 'Location is required');

	const [existing] = await db
		.select()
		.from(schema.branches)
		.where(eq(schema.branches.id, branchId))
		.limit(1);

	if (!existing) {
		error(404, `Branch "${branchId}" not found`);
	}

	const [updated] = await db
		.update(schema.branches)
		.set({
			name,
			companyName,
			location,
			premises: input.premises?.trim() || existing.premises,
			firstAider: input.firstAider?.trim() || existing.firstAider,
			fireAssembly: input.fireAssembly?.trim() || existing.fireAssembly,
			shutoffs: input.shutoffs?.trim() || existing.shutoffs,
			localEho: input.localEho?.trim() || existing.localEho,
			nearestAe: input.nearestAe?.trim() || existing.nearestAe,
			gasEmergency: input.gasEmergency?.trim() || existing.gasEmergency,
			updatedAt: new Date()
		})
		.where(eq(schema.branches.id, branchId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'branch_updated',
		severity: 'admin',
		branch: updated.id,
		targetName: updated.name,
		detail: `Updated branch "${updated.name}" (${updated.id})`
	});

	return updated;
}

export async function deleteBranch(
	actor: StoreActor,
	branchId: BranchId,
	options?: { force?: boolean }
): Promise<{ deletedId: string; deletedName: string; deletedOperationalRecords: number }> {
	assertStoreAccess(actor, { resource: 'branches', action: 'manage' });

	const [target] = await db
		.select()
		.from(schema.branches)
		.where(eq(schema.branches.id, branchId))
		.limit(1);

	if (!target) {
		error(404, `Branch "${branchId}" not found`);
	}

	const [{ count: totalBranches }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.branches);

	if ((totalBranches ?? 0) <= 1) {
		error(400, 'Cannot delete the last remaining branch.');
	}

	const [{ count: assignedUsers }] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(schema.user)
		.where(eq(schema.user.branchAccess, branchId));

	if ((assignedUsers ?? 0) > 0) {
		error(
			400,
			`Cannot delete branch while ${assignedUsers} user(s) are assigned to it. Reassign them in Team & Roles first.`
		);
	}

	const counts = await Promise.all([
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.coldUnits)
			.where(eq(schema.coldUnits.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.tempReadings)
			.where(eq(schema.tempReadings.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.correctiveActions)
			.where(eq(schema.correctiveActions.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.weeklyTempVerifications)
			.where(eq(schema.weeklyTempVerifications.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.staffSignoffs)
			.where(eq(schema.staffSignoffs.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.wdbWeeks)
			.where(eq(schema.wdbWeeks.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.wdbPettyCash)
			.where(eq(schema.wdbPettyCash.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.wdbGoodsReceived)
			.where(eq(schema.wdbGoodsReceived.branchId, branchId)),
		db
			.select({ count: sql<number>`count(*)::int` })
			.from(schema.rotaEntries)
			.where(eq(schema.rotaEntries.branchId, branchId))
	]);

	const totalOperationalRecords = counts.reduce((sum, [row]) => sum + (row?.count ?? 0), 0);

	if (totalOperationalRecords > 0 && !options?.force) {
		error(
			409,
			`Branch "${target.name}" has ${totalOperationalRecords} operational record(s). Confirm force deletion to permanently remove all branch data.`
		);
	}

	await db.transaction(async (tx) => {
		await tx.delete(schema.correctiveActions).where(eq(schema.correctiveActions.branchId, branchId));
		await tx.delete(schema.tempReadings).where(eq(schema.tempReadings.branchId, branchId));
		await tx
			.delete(schema.weeklyTempVerifications)
			.where(eq(schema.weeklyTempVerifications.branchId, branchId));
		await tx.delete(schema.coldUnits).where(eq(schema.coldUnits.branchId, branchId));
		await tx.delete(schema.staffSignoffs).where(eq(schema.staffSignoffs.branchId, branchId));
		await tx.delete(schema.wdbPettyCash).where(eq(schema.wdbPettyCash.branchId, branchId));
		await tx.delete(schema.wdbGoodsReceived).where(eq(schema.wdbGoodsReceived.branchId, branchId));
		await tx.delete(schema.rotaEntries).where(eq(schema.rotaEntries.branchId, branchId));
		await tx.delete(schema.wdbWeeks).where(eq(schema.wdbWeeks.branchId, branchId));
		await tx.delete(schema.branches).where(eq(schema.branches.id, branchId));
	});

	await writeAuditLog({
		actor,
		eventType: 'branch_deleted',
		severity: 'admin',
		branch: 'all',
		targetName: target.name,
		detail: `Deleted branch "${target.name}" (${target.id})${totalOperationalRecords > 0 ? ` along with ${totalOperationalRecords} operational record(s)` : ''}`
	});

	return {
		deletedId: target.id,
		deletedName: target.name,
		deletedOperationalRecords: totalOperationalRecords
	};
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
