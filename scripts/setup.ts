import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const ENV_TEST_PATH = path.join(ROOT, '.env.test');
const ENV_EXAMPLE_PATH = path.join(ROOT, '.env.example');
const CONTAINER_NAME = 'caf-finance-db';
const PG_PORT = 5433;
const LOCAL_DB_URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/caf_finance`;
const TEST_DB_URL = `postgresql://postgres:postgres@localhost:${PG_PORT}/caf_finance_test`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function run(cmd: string, inherit = true): { ok: boolean; output: string } {
	const res = spawnSync(cmd, {
		cwd: ROOT,
		shell: true,
		stdio: inherit ? 'inherit' : 'pipe',
		encoding: 'utf8'
	});
	return {
		ok: res.status === 0,
		output: (res.stdout ?? '') + (res.stderr ?? '')
	};
}

function ensureEnvFile() {
	if (fs.existsSync(ENV_PATH)) {
		console.log('✓ .env already exists');
		return;
	}

	if (!fs.existsSync(ENV_EXAMPLE_PATH)) {
		throw new Error('Missing .env.example in repository root');
	}

	const secret = randomBytes(32).toString('hex');
	const content = fs
		.readFileSync(ENV_EXAMPLE_PATH, 'utf8')
		.replace(
			/DATABASE_URL=".*"/,
			`DATABASE_URL="${LOCAL_DB_URL}"`
		)
		.replace(
			/DIRECT_URL=".*"/,
			`DIRECT_URL="${LOCAL_DB_URL}"`
		)
		.replace('replace-with-64-char-random-hex-secret', secret);

	fs.writeFileSync(ENV_PATH, content, 'utf8');
	console.log('✓ Created .env with generated BETTER_AUTH_SECRET and local Postgres URL');
}

function ensureTestEnvFile() {
	if (fs.existsSync(ENV_TEST_PATH)) {
		console.log('✓ .env.test already exists');
		return;
	}

	const secret = randomBytes(32).toString('hex');
	const content = fs
		.readFileSync(ENV_EXAMPLE_PATH, 'utf8')
		.replace(/DATABASE_URL=".*"/, `DATABASE_URL="${TEST_DB_URL}"`)
		.replace(/DIRECT_URL=".*"/, `DIRECT_URL="${TEST_DB_URL}"`)
		.replace('replace-with-64-char-random-hex-secret', secret);

	fs.writeFileSync(ENV_TEST_PATH, content, 'utf8');
	console.log('✓ Created .env.test with generated BETTER_AUTH_SECRET and test Postgres URL');
}

async function ensureDocker(): Promise<boolean> {
	const check = run('docker --version', false);
	if (!check.ok) {
		console.error('✗ Docker is not installed.');
		if (process.platform === 'win32') {
			console.error('  Install it with: winget install Docker.DockerDesktop');
		} else if (process.platform === 'darwin') {
			console.error('  Install it with: brew install --cask docker');
		} else {
			console.error('  Install Docker Engine / Docker Desktop for your Linux distribution.');
		}
		console.error('  Then start Docker and re-run: npm run setup');
		return false;
	}

	let info = run('docker info', false);
	if (!info.ok) {
		console.log('→ Docker daemon is not running. Attempting to start Docker...');
		if (process.platform === 'win32') {
			const dockerDesktopPath = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
			if (fs.existsSync(dockerDesktopPath)) {
				const child = spawn(dockerDesktopPath, [], { detached: true, stdio: 'ignore' });
				child.unref();
			} else {
				console.error('✗ Could not find Docker Desktop.exe. Please start Docker Desktop manually.');
				return false;
			}
		} else if (process.platform === 'darwin') {
			run('open -a Docker', false);
		} else {
			run('systemctl start docker', false);
		}

		console.log('→ Waiting for Docker daemon to become ready...');
		for (let i = 0; i < 60; i++) {
			info = run('docker info', false);
			if (info.ok) {
				break;
			}
			await sleep(2000);
		}

		if (!info.ok) {
			console.error('✗ Timed out waiting for Docker to start. Please start Docker manually and re-run: npm run setup');
			return false;
		}
	}

	console.log('✓ Docker is running');
	return true;
}

async function ensurePostgresContainer() {
	const existing = run(`docker ps -a --filter "name=^/${CONTAINER_NAME}$" --format "{{.Names}}"`, false);
	const exists = existing.output.trim() === CONTAINER_NAME;

	if (!exists) {
		console.log(`→ Creating Postgres container "${CONTAINER_NAME}"...`);
		const created = run(
			`docker run -d --name ${CONTAINER_NAME} -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=caf_finance -p ${PG_PORT}:5432 postgres:16-alpine`
		);
		if (!created.ok) {
			throw new Error('Failed to create Postgres container');
		}
	} else {
		const running = run(`docker ps --filter "name=^/${CONTAINER_NAME}$" --format "{{.Names}}"`, false);
		if (running.output.trim() !== CONTAINER_NAME) {
			console.log(`→ Starting existing Postgres container "${CONTAINER_NAME}"...`);
			const started = run(`docker start ${CONTAINER_NAME}`);
			if (!started.ok) {
				throw new Error('Failed to start Postgres container');
			}
		} else {
			console.log(`✓ Postgres container "${CONTAINER_NAME}" is already running`);
		}
	}

	console.log('→ Waiting for Postgres to accept connections...');
	for (let i = 0; i < 30; i++) {
		const ready = run(`docker exec ${CONTAINER_NAME} pg_isready -U postgres`, false);
		if (ready.ok) {
			console.log('✓ Postgres is ready');
			return;
		}
		await sleep(1000);
	}
	throw new Error('Timed out waiting for Postgres to become ready');
}

async function main() {
	console.log('=== Spill The Beans — First-Time Local & Test Setup ===\n');
	ensureEnvFile();
	ensureTestEnvFile();

	if (!(await ensureDocker())) {
		process.exit(1);
	}

	await ensurePostgresContainer();

	console.log('→ Ensuring test database "caf_finance_test" exists...');
	run(
		`docker exec ${CONTAINER_NAME} psql -U postgres -tc "SELECT 1 FROM pg_database WHERE datname = 'caf_finance_test'" | grep -q 1 || docker exec ${CONTAINER_NAME} psql -U postgres -c "CREATE DATABASE caf_finance_test;"`,
		false
	);

	console.log('→ Running database migrations & seeding café data...');
	const migrated = run('npm run db:deploy');
	if (!migrated.ok) {
		throw new Error('Database migration / seed failed');
	}

	console.log('→ Installing Playwright Chromium browser...');
	run('npx playwright install chromium');

	console.log('\n✓ Setup complete!');
	console.log('  Run `npm run dev` and open http://localhost:5173');
	console.log('  Run `npm run test:unit` or `npm run test:e2e` for tests');
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
