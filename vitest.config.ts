import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		alias: {
			$lib: path.resolve(import.meta.dirname, 'src/lib'),
			'#lib': path.resolve(import.meta.dirname, 'src/lib')
		}
	},
	test: {
		include: ['tests/unit/**/*.test.ts'],
		environment: 'node',
		globals: false
	}
});
