import { error } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';
import type { AndonThresholds } from '#lib/domain/andon';
import type { SupplierGroup } from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type BankClassificationRuleRow,
	type OrgSupplierRow,
	type OrganisationSettingsRow
} from '#lib/server/db';
import { writeAuditLog } from './audit';
import type { StoreActor } from './types';

export const DEFAULT_DECLARATION_POINTS: readonly string[] = [
	'I have read and understood the Health & Safety & Food Safety Handbook, including cold storage critical limits and mandatory corrective action procedures.',
	'I understand allergen declaration laws, cross-contamination controls (dedicated equipment & clean utensils), and the strict zero-guess allergen policy.',
	'I will report any vomiting, diarrhoea, or foodborne illness immediately and will NOT return to food handling duties until cleared per statutory rules.',
	'I know the location of my site fire assembly point, fire extinguishers, utility shut-offs, safety data sheets, first aid kit, and appointed first aider.',
	'I understand that accurate scheduled checks, clean-as-you-go sanitising, and honest incident reporting are mandatory conditions of working on shift.'
];

export const FALLBACK_ORGANISATION_SETTINGS: OrganisationSettingsRow = {
	id: 'default',
	orgName: 'Spill The Beans',
	tagline: 'Operations & Finance Hub',
	currencyCode: 'GBP',
	currencySymbol: '£',
	locale: 'en-GB',
	exportPrefix: 'OPS',
	complianceFramework: 'Food Standards Scotland · CookSafe',
	handbookVersion: 'v3.0 (2026)',
	declarationPoints: [...DEFAULT_DECLARATION_POINTS],
	certificationValidityDays: 365,
	defaultBankAccount: '',
	defaultForecastLevers: {},
	andonThresholds: {},
	skillGradeConfig: {},
	updatedAt: new Date()
};

export interface UpdateOrganisationSettingsInput {
	orgName?: string;
	tagline?: string;
	currencyCode?: string;
	currencySymbol?: string;
	locale?: string;
	exportPrefix?: string;
	complianceFramework?: string;
	handbookVersion?: string;
	declarationPoints?: string[];
	certificationValidityDays?: number;
	defaultBankAccount?: string;
	defaultForecastLevers?: Record<string, number | string | boolean>;
	andonThresholds?: Partial<AndonThresholds>;
}

/**
 * Safe unauthenticated read of organisation-wide settings (falls back gracefully if table not yet seeded).
 */
export async function getOrganisationSettings(): Promise<OrganisationSettingsRow> {
	try {
		const [row] = await db
			.select()
			.from(schema.organisationSettings)
			.where(eq(schema.organisationSettings.id, 'default'))
			.limit(1);

		if (row) {
			return {
				...row,
				declarationPoints:
					row.declarationPoints && row.declarationPoints.length > 0
						? row.declarationPoints
						: [...DEFAULT_DECLARATION_POINTS],
				andonThresholds: row.andonThresholds ?? {},
				skillGradeConfig: row.skillGradeConfig ?? {}
			};
		}

		const [inserted] = await db
			.insert(schema.organisationSettings)
			.values({
				id: 'default',
				orgName: FALLBACK_ORGANISATION_SETTINGS.orgName,
				tagline: FALLBACK_ORGANISATION_SETTINGS.tagline,
				currencyCode: FALLBACK_ORGANISATION_SETTINGS.currencyCode,
				currencySymbol: FALLBACK_ORGANISATION_SETTINGS.currencySymbol,
				locale: FALLBACK_ORGANISATION_SETTINGS.locale,
				exportPrefix: FALLBACK_ORGANISATION_SETTINGS.exportPrefix,
				complianceFramework: FALLBACK_ORGANISATION_SETTINGS.complianceFramework,
				handbookVersion: FALLBACK_ORGANISATION_SETTINGS.handbookVersion,
				declarationPoints: [...DEFAULT_DECLARATION_POINTS],
				certificationValidityDays: 365,
				defaultBankAccount: '',
				defaultForecastLevers: {},
				andonThresholds: {},
				skillGradeConfig: {}
			})
			.onConflictDoNothing()
			.returning();

		return inserted ?? FALLBACK_ORGANISATION_SETTINGS;
	} catch {
		return FALLBACK_ORGANISATION_SETTINGS;
	}
}

export async function updateOrganisationSettings(
	actor: StoreActor,
	input: UpdateOrganisationSettingsInput
): Promise<OrganisationSettingsRow> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });

	const current = await getOrganisationSettings();

	const nextOrgName = input.orgName !== undefined ? input.orgName.trim() : current.orgName;
	if (!nextOrgName) error(400, 'Organisation name cannot be empty');

	const nextValidity =
		input.certificationValidityDays !== undefined
			? Math.max(30, Math.min(3650, Math.round(input.certificationValidityDays)))
			: current.certificationValidityDays;

	const nextExportPrefix =
		input.exportPrefix !== undefined
			? input.exportPrefix
					.trim()
					.toUpperCase()
					.replace(/[^A-Z0-9_-]/g, '')
					.slice(0, 12) || 'OPS'
			: current.exportPrefix;

	const [updated] = await db
		.insert(schema.organisationSettings)
		.values({
			id: 'default',
			orgName: nextOrgName,
			tagline: input.tagline !== undefined ? input.tagline.trim() || current.tagline : current.tagline,
			currencyCode:
				input.currencyCode !== undefined
					? input.currencyCode.trim().toUpperCase().slice(0, 6) || current.currencyCode
					: current.currencyCode,
			currencySymbol:
				input.currencySymbol !== undefined
					? input.currencySymbol.trim().slice(0, 4) || current.currencySymbol
					: current.currencySymbol,
			locale: input.locale !== undefined ? input.locale.trim() || current.locale : current.locale,
			exportPrefix: nextExportPrefix,
			complianceFramework:
				input.complianceFramework !== undefined
					? input.complianceFramework.trim() || current.complianceFramework
					: current.complianceFramework,
			handbookVersion:
				input.handbookVersion !== undefined
					? input.handbookVersion.trim() || current.handbookVersion
					: current.handbookVersion,
			declarationPoints:
				input.declarationPoints !== undefined
					? input.declarationPoints.map((s) => s.trim()).filter(Boolean)
					: current.declarationPoints,
			certificationValidityDays: nextValidity,
			defaultBankAccount:
				input.defaultBankAccount !== undefined
					? input.defaultBankAccount.trim()
					: current.defaultBankAccount,
			defaultForecastLevers:
				input.defaultForecastLevers !== undefined
					? input.defaultForecastLevers
					: current.defaultForecastLevers,
			andonThresholds:
				input.andonThresholds !== undefined
					? input.andonThresholds
					: current.andonThresholds ?? {},
			updatedAt: new Date()
		})
		.onConflictDoUpdate({
			target: schema.organisationSettings.id,
			set: {
				orgName: nextOrgName,
				tagline:
					input.tagline !== undefined ? input.tagline.trim() || current.tagline : current.tagline,
				currencyCode:
					input.currencyCode !== undefined
						? input.currencyCode.trim().toUpperCase().slice(0, 6) || current.currencyCode
						: current.currencyCode,
				currencySymbol:
					input.currencySymbol !== undefined
						? input.currencySymbol.trim().slice(0, 4) || current.currencySymbol
						: current.currencySymbol,
				locale:
					input.locale !== undefined ? input.locale.trim() || current.locale : current.locale,
				exportPrefix: nextExportPrefix,
				complianceFramework:
					input.complianceFramework !== undefined
						? input.complianceFramework.trim() || current.complianceFramework
						: current.complianceFramework,
				handbookVersion:
					input.handbookVersion !== undefined
						? input.handbookVersion.trim() || current.handbookVersion
						: current.handbookVersion,
				declarationPoints:
					input.declarationPoints !== undefined
						? input.declarationPoints.map((s) => s.trim()).filter(Boolean)
						: current.declarationPoints,
				certificationValidityDays: nextValidity,
				defaultBankAccount:
					input.defaultBankAccount !== undefined
						? input.defaultBankAccount.trim()
						: current.defaultBankAccount,
				defaultForecastLevers:
					input.defaultForecastLevers !== undefined
						? input.defaultForecastLevers
						: current.defaultForecastLevers,
				andonThresholds:
					input.andonThresholds !== undefined
						? input.andonThresholds
						: current.andonThresholds ?? {},
				updatedAt: new Date()
			}
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'org_settings_updated',
		severity: 'admin',
		branch: 'all',
		targetName: updated.orgName,
		detail: `Updated organisation settings (${updated.orgName})`
	});

	return updated;
}

// ============================================================================
// Organisation Suppliers Master Data
// ============================================================================

export async function listOrgSuppliers(activeOnly = true): Promise<OrgSupplierRow[]> {
	try {
		const query = db
			.select()
			.from(schema.orgSuppliers)
			.orderBy(
				asc(schema.orgSuppliers.supplierGroup),
				asc(schema.orgSuppliers.sortOrder),
				asc(schema.orgSuppliers.name)
			);

		if (activeOnly) {
			return await db
				.select()
				.from(schema.orgSuppliers)
				.where(eq(schema.orgSuppliers.active, true))
				.orderBy(
					asc(schema.orgSuppliers.supplierGroup),
					asc(schema.orgSuppliers.sortOrder),
					asc(schema.orgSuppliers.name)
				);
		}
		return await query;
	} catch {
		return [];
	}
}

export async function createOrgSupplier(
	actor: StoreActor,
	input: { name: string; supplierGroup: SupplierGroup; sortOrder?: number }
): Promise<OrgSupplierRow> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const name = input.name.trim();
	if (!name) error(400, 'Supplier name is required');

	const [existing] = await db
		.select({ id: schema.orgSuppliers.id })
		.from(schema.orgSuppliers)
		.where(eq(schema.orgSuppliers.name, name))
		.limit(1);
	if (existing) error(409, `Supplier "${name}" already exists`);

	const [created] = await db
		.insert(schema.orgSuppliers)
		.values({
			name,
			supplierGroup: input.supplierGroup,
			sortOrder: input.sortOrder ?? 100,
			active: true
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'org_supplier_created',
		severity: 'admin',
		branch: 'all',
		targetName: created.name,
		detail: `Added ${created.supplierGroup} supplier "${created.name}"`
	});

	return created;
}

export async function toggleOrgSupplier(
	actor: StoreActor,
	id: string,
	active: boolean
): Promise<OrgSupplierRow> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const [updated] = await db
		.update(schema.orgSuppliers)
		.set({ active })
		.where(eq(schema.orgSuppliers.id, id))
		.returning();
	if (!updated) error(404, 'Supplier not found');
	return updated;
}

export async function deleteOrgSupplier(actor: StoreActor, id: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const [deleted] = await db
		.delete(schema.orgSuppliers)
		.where(eq(schema.orgSuppliers.id, id))
		.returning();
	if (!deleted) error(404, 'Supplier not found');

	await writeAuditLog({
		actor,
		eventType: 'org_supplier_deleted',
		severity: 'admin',
		branch: 'all',
		targetName: deleted.name,
		detail: `Removed supplier "${deleted.name}"`
	});
}

// ============================================================================
// Bank CSV Classification Rules
// ============================================================================

export async function listBankClassificationRules(
	activeOnly = true
): Promise<BankClassificationRuleRow[]> {
	try {
		if (activeOnly) {
			return await db
				.select()
				.from(schema.bankClassificationRules)
				.where(eq(schema.bankClassificationRules.active, true))
				.orderBy(
					asc(schema.bankClassificationRules.priority),
					asc(schema.bankClassificationRules.matchPattern)
				);
		}
		return await db
			.select()
			.from(schema.bankClassificationRules)
			.orderBy(
				asc(schema.bankClassificationRules.priority),
				asc(schema.bankClassificationRules.matchPattern)
			);
	} catch {
		return [];
	}
}

export async function createBankClassificationRule(
	actor: StoreActor,
	input: {
		matchPattern: string;
		direction: 'inflow' | 'outflow';
		flowType: string;
		category: string;
		subcat?: string;
		supplier?: string;
		costBehavior?: string;
		priority?: number;
	}
): Promise<BankClassificationRuleRow> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const matchPattern = input.matchPattern.trim().toUpperCase();
	if (!matchPattern) error(400, 'Match pattern is required');
	if (!input.category.trim()) error(400, 'Category is required');

	const [created] = await db
		.insert(schema.bankClassificationRules)
		.values({
			matchPattern,
			direction: input.direction,
			flowType: input.flowType.trim(),
			category: input.category.trim(),
			subcat: (input.subcat ?? '').trim(),
			supplier: (input.supplier ?? '').trim(),
			costBehavior: (input.costBehavior ?? 'Variable').trim() || 'Variable',
			priority: Math.max(1, Math.round(input.priority ?? 100)),
			active: true
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'bank_rule_created',
		severity: 'admin',
		branch: 'all',
		targetName: created.matchPattern,
		detail: `Added bank classification rule "${created.matchPattern}" -> ${created.category}`
	});

	return created;
}

export async function deleteBankClassificationRule(actor: StoreActor, id: string): Promise<void> {
	assertStoreAccess(actor, { resource: 'settings', action: 'manage' });
	const [deleted] = await db
		.delete(schema.bankClassificationRules)
		.where(eq(schema.bankClassificationRules.id, id))
		.returning();
	if (!deleted) error(404, 'Classification rule not found');

	await writeAuditLog({
		actor,
		eventType: 'bank_rule_deleted',
		severity: 'admin',
		branch: 'all',
		targetName: deleted.matchPattern,
		detail: `Deleted bank classification rule "${deleted.matchPattern}"`
	});
}
