import { defineEnvVars } from '@sveltejs/kit/env';

const optionalString = (value: string | undefined): string | undefined => value;

export const variables = defineEnvVars({
	DATABASE_URL: {
		schema: optionalString,
		description: 'Supabase PostgreSQL Transaction Pooler connection string (port 6543)'
	},
	BETTER_AUTH_SECRET: {
		schema: optionalString,
		description: 'Cryptographic secret used by Better Auth for session signing'
	},
	BETTER_AUTH_URL: {
		schema: optionalString,
		description: 'Canonical base URL for Better Auth'
	},
	URL: {
		schema: optionalString,
		description: 'Netlify production deployment URL'
	},
	DEPLOY_PRIME_URL: {
		schema: optionalString,
		description: 'Netlify deploy preview URL'
	},
	GEMINI_SCANNER_API_KEY: {
		schema: optionalString,
		description: 'Google AI Studio API key for Close Day Z-read and invoice vision scanning (server-only)'
	},
	SUPABASE_URL: {
		schema: optionalString,
		description: 'Optional Supabase project URL for storing invoice photos/PDFs in Supabase Storage'
	},
	SUPABASE_SERVICE_ROLE_KEY: {
		schema: optionalString,
		description: 'Optional Supabase service role key for server-side invoice file storage'
	},
	SUPABASE_INVOICE_BUCKET: {
		schema: optionalString,
		description: 'Optional Supabase Storage bucket name for supplier invoices (defaults to supplier-invoices)'
	}
});
