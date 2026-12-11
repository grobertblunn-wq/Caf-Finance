import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function runStep(label: string, cmd: string): void {
	console.log(`→ ${label}...`);
	const res = spawnSync(cmd, {
		cwd: ROOT,
		shell: true,
		stdio: 'inherit',
		env: process.env
	});
	if (res.status !== 0) {
		throw new Error(`${label} failed with exit code ${res.status ?? 1}`);
	}
}

function main(): void {
	const dbUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
	if (!dbUrl) {
		console.log('→ Skipping db:deploy — no DIRECT_URL or DATABASE_URL configured.');
		return;
	}

	runStep('Applying Drizzle database migrations', 'npx drizzle-kit migrate');

	if (process.env.SKIP_LEGACY_SEED === 'true') {
		console.log('→ Skipping legacy data seed (SKIP_LEGACY_SEED=true).');
		return;
	}

	runStep('Seeding café operational & financial data (idempotent)', 'npx tsx scripts/migrate-legacy-data.ts');
	console.log('✓ db:deploy complete.');
}

try {
	main();
} catch (err) {
	console.error('✗ db:deploy failed:', err);
	process.exit(1);
}
