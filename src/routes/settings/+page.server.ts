import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import {
	DEFAULT_ANDON_THRESHOLDS,
	mergeAndonThresholds,
	type AndonThresholds
} from '#lib/domain/andon';
import type { AuditSeverity, BranchScope, SupplierGroup } from '#lib/domain/types';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, settingsStore, teamStore, tillsStore } from '#lib/server/stores';
import { DEFAULT_FORECAST_LEVERS } from '../finance/finance-meta';
import type { Actions, PageServerLoad } from './$types';

const brandingSchema = z.object({
	orgName: z.string().trim().min(2, 'Organisation name must be at least 2 characters'),
	tagline: z.string().trim().min(2, 'Tagline is required'),
	currencyCode: z.string().trim().min(3).max(6),
	currencySymbol: z.string().trim().min(1).max(4),
	locale: z.string().trim().min(2).max(16),
	exportPrefix: z.string().trim().min(1).max(12),
	defaultBankAccount: z.string().trim().max(32)
});

const complianceSchema = z.object({
	complianceFramework: z.string().trim().min(2, 'Compliance framework label is required'),
	handbookVersion: z.string().trim().min(1, 'Handbook version is required'),
	certificationValidityDays: z.coerce.number().int().min(30).max(3650),
	declarationPointsRaw: z.string().trim().min(5, 'At least one declaration point is required')
});

function mapActionError(action: string, err: unknown) {
	if (isHttpError(err)) {
		return fail(err.status, {
			action,
			error: err.body?.message ?? 'Action could not be completed'
		});
	}
	return fail(400, {
		action,
		error: err instanceof Error ? err.message : 'An unexpected error occurred'
	});
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'settings', 'manage', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);
	const canViewAudit = hasPermission(ctx.user, 'auditLog', 'read');

	const tabParam = url.searchParams.get('tab') ?? 'branding';
	const severityParam = url.searchParams.get('severity') ?? '';
	const branchParam = url.searchParams.get('branch') ?? '';
	const searchParam = url.searchParams.get('q') ?? '';

	const [settings, suppliers, bankRules, branches, tillDevices] = await Promise.all([
		settingsStore.getOrganisationSettings(),
		settingsStore.listOrgSuppliers(false),
		settingsStore.listBankClassificationRules(false),
		branchesStore.listBranches(actor),
		tillsStore.listTillDevices(actor)
	]);

	const validSeverities = new Set<AuditSeverity>(['info', 'warning', 'security', 'admin']);
	const validBranches = new Set<BranchScope>(['all', ...branches.map((b) => b.id)]);

	const auditLogs = canViewAudit
		? await teamStore.listAuditLogs(actor, {
				severity: validSeverities.has(severityParam as AuditSeverity)
					? (severityParam as AuditSeverity)
					: undefined,
				branch: validBranches.has(branchParam as BranchScope)
					? (branchParam as BranchScope)
					: undefined,
				search: searchParam.trim() || undefined,
				limit: 200
			})
		: [];

	const initialTab: 'branding' | 'compliance' | 'finance' | 'thresholds' | 'tills' | 'audit' =
		tabParam === 'compliance' ||
		tabParam === 'finance' ||
		tabParam === 'thresholds' ||
		tabParam === 'andon' ||
		tabParam === 'tills' ||
		(tabParam === 'audit' && canViewAudit)
			? (tabParam === 'andon'
					? 'thresholds'
					: (tabParam as 'compliance' | 'finance' | 'thresholds' | 'tills' | 'audit'))
			: 'branding';

	const mergedForecastLevers = {
		...DEFAULT_FORECAST_LEVERS,
		...(settings.defaultForecastLevers ?? {})
	};

	const andonThresholds = mergeAndonThresholds(settings.andonThresholds);

	return {
		settings,
		mergedForecastLevers,
		andonThresholds,
		suppliers,
		bankRules,
		tillDevices,
		branches: branches.map((b) => ({ id: b.id, name: b.name })),
		canViewAudit,
		auditLogs,
		auditFilters: {
			severity: severityParam,
			branch: branchParam,
			q: searchParam
		},
		initialTab
	};
};

export const actions: Actions = {
	saveBranding: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const parsed = brandingSchema.safeParse({
			orgName: String(fd.get('orgName') ?? ''),
			tagline: String(fd.get('tagline') ?? ''),
			currencyCode: String(fd.get('currencyCode') ?? 'GBP'),
			currencySymbol: String(fd.get('currencySymbol') ?? '£'),
			locale: String(fd.get('locale') ?? 'en-GB'),
			exportPrefix: String(fd.get('exportPrefix') ?? 'OPS'),
			defaultBankAccount: String(fd.get('defaultBankAccount') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'saveBranding',
				error: parsed.error.issues[0]?.message ?? 'Invalid branding fields'
			});
		}

		try {
			await settingsStore.updateOrganisationSettings(actor, parsed.data);
			return {
				action: 'saveBranding',
				success: 'Saved organisation branding & locale settings.'
			};
		} catch (err) {
			return mapActionError('saveBranding', err);
		}
	},

	saveCompliance: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const parsed = complianceSchema.safeParse({
			complianceFramework: String(fd.get('complianceFramework') ?? ''),
			handbookVersion: String(fd.get('handbookVersion') ?? ''),
			certificationValidityDays: fd.get('certificationValidityDays'),
			declarationPointsRaw: String(fd.get('declarationPointsRaw') ?? '')
		});

		if (!parsed.success) {
			return fail(400, {
				action: 'saveCompliance',
				error: parsed.error.issues[0]?.message ?? 'Invalid compliance settings'
			});
		}

		const declarationPoints = parsed.data.declarationPointsRaw
			.split(/\r?\n/)
			.map((l) => l.trim())
			.filter(Boolean);

		if (declarationPoints.length === 0) {
			return fail(400, {
				action: 'saveCompliance',
				error: 'Please enter at least one compliance declaration bullet point.'
			});
		}

		try {
			await settingsStore.updateOrganisationSettings(actor, {
				complianceFramework: parsed.data.complianceFramework,
				handbookVersion: parsed.data.handbookVersion,
				certificationValidityDays: parsed.data.certificationValidityDays,
				declarationPoints
			});
			return {
				action: 'saveCompliance',
				success: 'Saved compliance framework & staff certification rules.'
			};
		} catch (err) {
			return mapActionError('saveCompliance', err);
		}
	},

	saveForecastDefaults: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const num = (key: string, fallback: number) => {
			const v = Number(fd.get(key));
			return Number.isFinite(v) ? v : fallback;
		};

		try {
			await settingsStore.updateOrganisationSettings(actor, {
				defaultForecastLevers: {
					...DEFAULT_FORECAST_LEVERS,
					cogsPct: num('cogsPct', DEFAULT_FORECAST_LEVERS.cogsPct),
					quarterlyRent: num('quarterlyRent', DEFAULT_FORECAST_LEVERS.quarterlyRent),
					electricityMonthly: num('electricityMonthly', DEFAULT_FORECAST_LEVERS.electricityMonthly),
					utilitiesOtherMonthly: num(
						'utilitiesOtherMonthly',
						DEFAULT_FORECAST_LEVERS.utilitiesOtherMonthly
					),
					directorDrawMonthly: num(
						'directorDrawMonthly',
						DEFAULT_FORECAST_LEVERS.directorDrawMonthly
					),
					hmrcPayeMonthly: num('hmrcPayeMonthly', DEFAULT_FORECAST_LEVERS.hmrcPayeMonthly)
				}
			});
			return {
				action: 'saveForecastDefaults',
				success: 'Saved baseline cashflow forecast assumptions.'
			};
		} catch (err) {
			return mapActionError('saveForecastDefaults', err);
		}
	},

	createSupplier: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const name = String(fd.get('name') ?? '').trim();
		const supplierGroup = (String(fd.get('supplierGroup') ?? 'food') === 'nonfood'
			? 'nonfood'
			: 'food') as SupplierGroup;

		try {
			const created = await settingsStore.createOrgSupplier(actor, { name, supplierGroup });
			return {
				action: 'createSupplier',
				success: `Added supplier "${created.name}".`
			};
		} catch (err) {
			return mapActionError('createSupplier', err);
		}
	},

	toggleSupplier: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '');
		const active = String(fd.get('active') ?? '') === 'true';

		try {
			await settingsStore.toggleOrgSupplier(actor, id, active);
			return {
				action: 'toggleSupplier',
				success: `Supplier ${active ? 'activated' : 'archived'}.`
			};
		} catch (err) {
			return mapActionError('toggleSupplier', err);
		}
	},

	deleteSupplier: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '');

		try {
			await settingsStore.deleteOrgSupplier(actor, id);
			return { action: 'deleteSupplier', success: 'Removed supplier.' };
		} catch (err) {
			return mapActionError('deleteSupplier', err);
		}
	},

	createBankRule: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const direction = String(fd.get('direction') ?? 'outflow') === 'inflow' ? 'inflow' : 'outflow';
		const priority = Number(fd.get('priority') ?? 100);

		try {
			const created = await settingsStore.createBankClassificationRule(actor, {
				matchPattern: String(fd.get('matchPattern') ?? ''),
				direction,
				flowType: String(fd.get('flowType') ?? 'Operating Expense'),
				category: String(fd.get('category') ?? ''),
				subcat: String(fd.get('subcat') ?? ''),
				supplier: String(fd.get('supplier') ?? ''),
				costBehavior: String(fd.get('costBehavior') ?? 'Variable'),
				priority: Number.isFinite(priority) ? priority : 100
			});
			return {
				action: 'createBankRule',
				success: `Added bank import rule "${created.matchPattern}".`
			};
		} catch (err) {
			return mapActionError('createBankRule', err);
		}
	},

	deleteBankRule: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '');

		try {
			await settingsStore.deleteBankClassificationRule(actor, id);
			return { action: 'deleteBankRule', success: 'Removed bank classification rule.' };
		} catch (err) {
			return mapActionError('deleteBankRule', err);
		}
	},

	saveAndonThresholds: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const next: Partial<AndonThresholds> = {};
		for (const key of Object.keys(DEFAULT_ANDON_THRESHOLDS) as (keyof AndonThresholds)[]) {
			const raw = fd.get(key);
			if (raw !== null && String(raw).trim() !== '') {
				const parsed = Number(raw);
				if (Number.isFinite(parsed) && parsed >= 0) {
					next[key] = parsed;
				}
			}
		}
		const validated = mergeAndonThresholds(next);

		try {
			await settingsStore.updateOrganisationSettings(actor, {
				andonThresholds: validated
			});
			return {
				action: 'saveAndonThresholds',
				success: 'Saved alert thresholds & target bands.'
			};
		} catch (err) {
			return mapActionError('saveAndonThresholds', err);
		}
	},

	resetAndonThresholds: async ({ locals }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);

		try {
			await settingsStore.updateOrganisationSettings(actor, {
				andonThresholds: {}
			});
			return {
				action: 'resetAndonThresholds',
				success: 'Reset alert thresholds to defaults.'
			};
		} catch (err) {
			return mapActionError('resetAndonThresholds', err);
		}
	},

	createTillDevice: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const branchId = String(fd.get('branchId') ?? '').trim();
		const name = String(fd.get('name') ?? '').trim();

		if (!branchId) {
			return fail(400, { action: 'createTillDevice', error: 'Please select a branch (e.g. Battlefield or Shawlands).' });
		}
		if (name.length < 2) {
			return fail(400, { action: 'createTillDevice', error: 'Till name must be at least 2 characters.' });
		}

		try {
			const { device, plainToken } = await tillsStore.createTillDevice(actor, { branchId, name });
			return {
				action: 'createTillDevice',
				success: `Issued till token for "${device.name}". Copy it now — it will not be shown again.`,
				createdTillToken: plainToken,
				createdTillName: device.name,
				createdTillBranchId: device.branchId
			};
		} catch (err) {
			return mapActionError('createTillDevice', err);
		}
	},

	toggleTillDevice: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '');
		const active = String(fd.get('active') ?? '') === 'true';

		try {
			const updated = await tillsStore.setTillDeviceActive(actor, id, active);
			return {
				action: 'toggleTillDevice',
				success: `${active ? 'Reactivated' : 'Revoked'} till token for "${updated.name}".`
			};
		} catch (err) {
			return mapActionError('toggleTillDevice', err);
		}
	},

	deleteTillDevice: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'settings', 'manage');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();
		const id = String(fd.get('id') ?? '');

		try {
			await tillsStore.deleteTillDevice(actor, id);
			return { action: 'deleteTillDevice', success: 'Deleted till device and revoked its token.' };
		} catch (err) {
			return mapActionError('deleteTillDevice', err);
		}
	}
};
