import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { E2E_META_PATH } from './global-setup';

export default async function globalTeardown(): Promise<void> {
	let since: string | null = null;
	if (fs.existsSync(E2E_META_PATH)) {
		try {
			const parsed = JSON.parse(fs.readFileSync(E2E_META_PATH, 'utf8')) as { startedAt?: string };
			since = parsed.startedAt ?? null;
		} catch {
			since = null;
		}
	}

	const scriptPath = path.resolve(import.meta.dirname, '../../scripts/cleanup-e2e.ts');
	const tsxCli = path.resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs');
	const args = [tsxCli, scriptPath];
	if (since) {
		args.push('--since', since);
	}

	execFileSync(process.execPath, args, {
		cwd: path.resolve(import.meta.dirname, '../..'),
		stdio: 'inherit'
	});
}
