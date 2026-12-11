import fs from 'node:fs';
import path from 'node:path';

export const E2E_META_PATH = path.resolve(import.meta.dirname, '../../test-results/e2e-meta.json');

export default async function globalSetup(): Promise<void> {
	fs.mkdirSync(path.dirname(E2E_META_PATH), { recursive: true });
	const startedAt = new Date(Date.now() - 2000).toISOString();
	fs.writeFileSync(E2E_META_PATH, JSON.stringify({ startedAt }, null, 2), 'utf8');
}
