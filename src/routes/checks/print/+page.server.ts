import { requireActiveBranch, requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, checksStore, settingsStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'checks', 'read', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);
	const branchId = requireActiveBranch(ctx);

	const templateId = url.searchParams.get('templateId')?.trim() || '';
	const fromDate = url.searchParams.get('from')?.trim() || '';
	const toDate = url.searchParams.get('to')?.trim() || '';

	const [branch, org, templates, auditRows] = await Promise.all([
		branchesStore.getBranchById(actor, branchId),
		settingsStore.getOrganisationSettings(),
		checksStore.listCheckTemplates(actor, branchId, true),
		checksStore.getTaskAuditReport(actor, {
			branchId,
			templateId: templateId || undefined,
			fromDate: fromDate || undefined,
			toDate: toDate || undefined,
			limit: 300
		})
	]);

	const selectedTemplate = templateId
		? templates.find((t) => t.id === templateId) ?? null
		: null;

	return {
		branchId,
		branch,
		org: {
			orgName: org.orgName,
			complianceFramework: org.complianceFramework
		},
		templates,
		selectedTemplateId: templateId,
		selectedTemplateTitle: selectedTemplate?.title ?? 'All Tasks & Checks',
		fromDate,
		toDate,
		auditRows,
		generatedAt: new Date().toISOString()
	};
};
