import { randomUUID } from 'node:crypto';
import { db, schema } from '#lib/server/db';
import type { AuditLogInput } from './types';

export async function writeAuditLog(input: AuditLogInput): Promise<void> {
	await db.insert(schema.auditLogs).values({
		id: `aud_${randomUUID()}`,
		occurredAt: new Date(),
		eventType: input.eventType,
		severity: input.severity ?? 'info',
		actorUserId: input.actor.id,
		actorName: input.actor.name,
		actorRole: input.actor.role,
		branch: input.branch ?? input.actor.branchAccess,
		targetName: input.targetName ?? null,
		detail: input.detail,
		metadata: input.metadata ?? null
	});
}
