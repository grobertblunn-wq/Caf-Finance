import 'dotenv/config';
import { eq, gte, like, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../src/lib/server/db/schema';
import { resolvePostgresSsl } from '../src/lib/server/db/ssl';

const E2E_FRIDGE_WEEK = '2099-01-05';

function parseSinceArg(argv: readonly string[]): Date | null {
	const idx = argv.indexOf('--since');
	if (idx === -1 || !argv[idx + 1]) return null;
	const parsed = new Date(argv[idx + 1]);
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function main(): Promise<void> {
	const dbUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
	if (!dbUrl) {
		throw new Error('Missing DIRECT_URL or DATABASE_URL in .env');
	}

	const since = parseSinceArg(process.argv.slice(2));
	const client = postgres(dbUrl, {
		ssl: resolvePostgresSsl(dbUrl),
		max: 2,
		prepare: false,
		fetch_types: false,
		max_pipeline: 0
	});
	const db = drizzle(client, { schema });

	try {
		const deletedCa = await db
			.delete(schema.correctiveActions)
			.where(
				or(
					eq(schema.correctiveActions.weekCommencing, E2E_FRIDGE_WEEK),
					like(schema.correctiveActions.actionTaken, '[E2E]%')
				)
			)
			.returning({ id: schema.correctiveActions.id });

		const deletedReadings = await db
			.delete(schema.tempReadings)
			.where(eq(schema.tempReadings.weekCommencing, E2E_FRIDGE_WEEK))
			.returning({ id: schema.tempReadings.id });

		const deletedVerifs = await db
			.delete(schema.weeklyTempVerifications)
			.where(eq(schema.weeklyTempVerifications.weekCommencing, E2E_FRIDGE_WEEK))
			.returning({ id: schema.weeklyTempVerifications.id });

		const deletedUsers = await db
			.delete(schema.user)
			.where(like(schema.user.email, 'e2e-%@spillthebeans.test'))
			.returning({ id: schema.user.id });

		let deletedQuizCount = 0;
		let deletedAuditCount = 0;
		if (since) {
			const deletedQuizzes = await db
				.delete(schema.quizAttempts)
				.where(gte(schema.quizAttempts.completedAt, since))
				.returning({ id: schema.quizAttempts.id });
			deletedQuizCount = deletedQuizzes.length;

			const deletedAudits = await db
				.delete(schema.auditLogs)
				.where(gte(schema.auditLogs.occurredAt, since))
				.returning({ id: schema.auditLogs.id });
			deletedAuditCount = deletedAudits.length;
		}

		console.log(
			`[cleanup-e2e] Cleaned users=${deletedUsers.length}, tempReadings=${deletedReadings.length}, correctiveActions=${deletedCa.length}, verifications=${deletedVerifs.length}, quizAttempts=${deletedQuizCount}, auditLogs=${deletedAuditCount}`
		);
	} finally {
		await client.end();
	}
}

main().catch((err) => {
	console.error('[cleanup-e2e] Failed:', err);
	process.exit(1);
});
