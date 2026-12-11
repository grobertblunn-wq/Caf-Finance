import { DATABASE_URL } from '$app/env/private';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { resolvePostgresSsl } from './ssl';

const databaseUrl = DATABASE_URL ?? process.env.DATABASE_URL;

if (!databaseUrl) {
	console.warn(
		'[db] DATABASE_URL is not configured yet. Database queries will fail until DATABASE_URL is set.'
	);
}

const client = postgres(databaseUrl ?? 'postgresql://postgres:postgres@127.0.0.1:5432/postgres', {
	prepare: false,
	ssl: resolvePostgresSsl(databaseUrl),
	max: 5,
	idle_timeout: 20
});

export const db = drizzle(client, { schema });
export { schema };
export type Database = typeof db;
export type * from './schema';
