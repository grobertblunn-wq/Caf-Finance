import path from 'node:path';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import betterTailwindcss from 'eslint-plugin-better-tailwindcss';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import wcag3 from './scripts/eslint-wcag3-apca.js';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{
		ignores: ['docs/**', 'drizzle/**']
	},
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	prettier,
	...svelte.configs.prettier,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node }
		},
		rules: {
			'no-undef': 'off',
			'svelte/no-navigation-without-resolve': 'off',
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		files: ['**/*.{svelte,ts,js}'],
		plugins: {
			'better-tailwindcss': betterTailwindcss
		},
		settings: {
			'better-tailwindcss': {
				entryPoint: 'src/app.css'
			}
		},
		rules: {
			'better-tailwindcss/enforce-consistent-class-order': 'error',
			'better-tailwindcss/no-duplicate-classes': 'error',
			'better-tailwindcss/no-unnecessary-whitespace': 'error',
			'better-tailwindcss/no-conflicting-classes': 'error',
			'better-tailwindcss/no-unknown-classes': [
				'error',
				{
					ignore: [
						'^cn-.*',
						'^no-print$',
						'^print-only$',
						'^print-portrait$',
						'^print-landscape$',
						'^print-avoid-break$',
						'^print-page-break$',
						'^print-eho-table$'
					]
				}
			]
		}
	},
	{
		// WCAG 3 APCA Perceptual Contrast enforced as error across the entire app
		files: ['src/**/*.{svelte,ts,js}'],
		plugins: {
			wcag3
		},
		rules: {
			'wcag3/apca-contrast': ['error', { minLc: 75 }]
		}
	},
	{
		// Store-Only DB Boundary: forbid direct DB/ORM imports outside stores, auth, and db layers
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['src/lib/server/stores/**', 'src/lib/server/auth/**', 'src/lib/server/db/**'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: 'drizzle-orm',
							message:
								'Direct Drizzle ORM imports are restricted to src/lib/server/stores/**, src/lib/server/auth/**, and src/lib/server/db/**.'
						},
						{
							name: 'postgres',
							message:
								'Direct postgres driver imports are restricted to src/lib/server/stores/**, src/lib/server/auth/**, and src/lib/server/db/**.'
						},
						{
							name: '$lib/server/db',
							message:
								'Import from a server store ($lib/server/stores/*) rather than $lib/server/db directly.'
						},
						{
							name: '#lib/server/db',
							message:
								'Import from a server store (#lib/server/stores/*) rather than #lib/server/db directly.'
						}
					],
					patterns: [
						{
							group: [
								'drizzle-orm/*',
								'$lib/server/db/*',
								'#lib/server/db/*',
								'**/server/db',
								'**/server/db/*'
							],
							message:
								'Direct DB/ORM imports are forbidden outside src/lib/server/{stores,auth,db}/**.'
						}
					]
				}
			]
		}
	}
);
