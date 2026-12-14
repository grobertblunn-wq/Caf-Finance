import { execSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const CONTAINER = 'caf-finance-db';
const DOCKER_DESKTOP = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';

function tryStart() {
	execSync(`docker start ${CONTAINER}`, { stdio: 'inherit' });
}

function isDockerReady() {
	try {
		execSync('docker info', { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

if (isDockerReady()) {
	tryStart();
	process.exit(0);
}

if (process.platform === 'win32' && existsSync(DOCKER_DESKTOP)) {
	console.log('Docker is not running. Starting Docker Desktop...');
	spawn(DOCKER_DESKTOP, [], { detached: true, stdio: 'ignore' }).unref();

	const deadline = Date.now() + 90_000;
	while (Date.now() < deadline) {
		await new Promise((r) => setTimeout(r, 2000));
		if (isDockerReady()) {
			tryStart();
			process.exit(0);
		}
	}
	console.error('Timed out waiting for Docker Desktop to start.');
	process.exit(1);
} else {
	console.error('Docker is not running. Please start Docker and try again.');
	process.exit(1);
}
