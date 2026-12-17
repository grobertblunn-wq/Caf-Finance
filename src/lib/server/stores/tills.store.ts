import { createHash, randomBytes } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';
import {
	checkBranchHintMismatch,
	mergeTillZReportIntoDailyFigures,
	resolveDateToWdbSlot,
	type TillZReportPayload
} from '#lib/domain/till-sync';
import type { BranchId } from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import { db, schema, type TillDeviceRow } from '#lib/server/db';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';
import { applyTillZReportDay } from './wdb.store';

export const TILL_TOKEN_PREFIX = 'stb_till_';

export function hashTillToken(rawToken: string): string {
	return createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function generateTillToken(): { plainToken: string; tokenPrefix: string; tokenHash: string } {
	const secret = randomBytes(32).toString('base64url');
	const plainToken = `${TILL_TOKEN_PREFIX}${secret}`;
	const tokenPrefix = plainToken.slice(0, 15);
	const tokenHash = hashTillToken(plainToken);
	return { plainToken, tokenPrefix, tokenHash };
}

export interface TillDeviceWithBranch extends TillDeviceRow {
	branchName: string;
}

export async function listTillDevices(actor: StoreActor): Promise<TillDeviceWithBranch[]> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const rows = await db
		.select({
			device: schema.tillDevices,
			branchName: schema.branches.name
		})
		.from(schema.tillDevices)
		.innerJoin(schema.branches, eq(schema.tillDevices.branchId, schema.branches.id))
		.orderBy(desc(schema.tillDevices.createdAt));

	return rows.map((r) => ({ ...r.device, branchName: r.branchName }));
}

export async function createTillDevice(
	actor: StoreActor,
	input: { branchId: BranchId; name: string }
): Promise<{ device: TillDeviceRow; plainToken: string }> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });

	const [branch] = await db
		.select({ id: schema.branches.id, name: schema.branches.name })
		.from(schema.branches)
		.where(eq(schema.branches.id, input.branchId))
		.limit(1);

	if (!branch) {
		error(400, `Branch "${input.branchId}" does not exist`);
	}

	const { plainToken, tokenPrefix, tokenHash } = generateTillToken();
	const now = new Date();

	const [device] = await db
		.insert(schema.tillDevices)
		.values({
			branchId: branch.id,
			name: input.name.trim(),
			tokenPrefix,
			tokenHash,
			active: true,
			createdByUserId: actor.id,
			createdAt: now,
			updatedAt: now
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'till_device_created',
		severity: 'security',
		branch: branch.id,
		targetName: device.name,
		detail: `Issued till API token (${tokenPrefix}...) bound to branch "${branch.name}" (${branch.id})`
	});

	return { device, plainToken };
}

export async function setTillDeviceActive(
	actor: StoreActor,
	deviceId: string,
	active: boolean
): Promise<TillDeviceRow> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });

	const [updated] = await db
		.update(schema.tillDevices)
		.set({ active, updatedAt: new Date() })
		.where(eq(schema.tillDevices.id, deviceId))
		.returning();

	if (!updated) error(404, 'Till device not found');

	await writeAuditLog({
		actor,
		eventType: active ? 'till_device_reactivated' : 'till_device_revoked',
		severity: 'security',
		branch: updated.branchId,
		targetName: updated.name,
		detail: `${active ? 'Reactivated' : 'Revoked'} till token (${updated.tokenPrefix}...)`
	});

	return updated;
}

export async function deleteTillDevice(actor: StoreActor, deviceId: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });

	const [deleted] = await db
		.delete(schema.tillDevices)
		.where(eq(schema.tillDevices.id, deviceId))
		.returning();

	if (!deleted) error(404, 'Till device not found');

	await writeAuditLog({
		actor,
		eventType: 'till_device_deleted',
		severity: 'security',
		branch: deleted.branchId,
		targetName: deleted.name,
		detail: `Deleted till device & token (${deleted.tokenPrefix}...)`
	});
}

export async function authenticateTillToken(
	rawToken: string
): Promise<{ device: TillDeviceRow; branchName: string } | null> {
	const trimmed = rawToken.trim();
	if (!trimmed.startsWith(TILL_TOKEN_PREFIX) || trimmed.length < 24) {
		return null;
	}

	const hash = hashTillToken(trimmed);
	const [row] = await db
		.select({
			device: schema.tillDevices,
			branchName: schema.branches.name
		})
		.from(schema.tillDevices)
		.innerJoin(schema.branches, eq(schema.tillDevices.branchId, schema.branches.id))
		.where(eq(schema.tillDevices.tokenHash, hash))
		.limit(1);

	if (!row || !row.device.active) {
		return null;
	}

	return row;
}

export async function ingestTillZReport(
	device: TillDeviceRow,
	branchName: string,
	payload: TillZReportPayload
): Promise<{
	branchId: string;
	branchName: string;
	date: string;
	weekEnding: string;
	dayKey: string;
	weekGrossSales: number;
	warning: string | null;
}> {
	const mismatch = checkBranchHintMismatch(device.branchId, branchName, payload.branchHint);
	if (mismatch) {
		await db
			.update(schema.tillDevices)
			.set({
				lastSeenAt: new Date(),
				lastSyncStatus: 'rejected',
				lastSyncMessage: mismatch,
				updatedAt: new Date()
			})
			.where(eq(schema.tillDevices.id, device.id));

		error(409, mismatch);
	}

	const { weekEnding, dayKey } = resolveDateToWdbSlot(payload.date);

	const { weekEnding: savedWe, computed } = await applyTillZReportDay({
		branchId: device.branchId,
		weekEnding,
		dayKey,
		tillName: device.name,
		mergeFn: (existing) => mergeTillZReportIntoDailyFigures(existing, dayKey, payload)
	});

	const syncSummary = `Synced ${payload.date} (${dayKey}) -> WE ${savedWe} | VAT £${payload.salesVat.toFixed(2)}, Non-VAT £${payload.salesNonVat.toFixed(2)}, Card £${payload.cardTakings.toFixed(2)}`;

	await db
		.update(schema.tillDevices)
		.set({
			...(payload.hostname ? { hostname: payload.hostname } : {}),
			...(payload.macAddress ? { macAddress: payload.macAddress } : {}),
			lastSeenAt: new Date(),
			lastSyncStatus: 'ok',
			lastSyncMessage: syncSummary,
			updatedAt: new Date()
		})
		.where(eq(schema.tillDevices.id, device.id));

	await db.insert(schema.auditLogs).values({
		id: crypto.randomUUID(),
		occurredAt: new Date(),
		eventType: 'till_zreport_synced',
		severity: 'info',
		actorUserId: null,
		actorName: `Till: ${device.name}`,
		actorRole: 'integration',
		branch: device.branchId,
		targetName: `${payload.date} (WE ${savedWe})`,
		detail: syncSummary,
		metadata: {
			deviceId: device.id,
			hostname: payload.hostname ?? device.hostname,
			zNumber: payload.zNumber ?? null,
			sourceFile: payload.sourceFile ?? null
		}
	});

	return {
		branchId: device.branchId,
		branchName,
		date: payload.date,
		weekEnding: savedWe,
		dayKey,
		weekGrossSales: computed.grossSales,
		warning: null
	};
}
