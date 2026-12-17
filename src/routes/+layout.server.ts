import { DEFAULT_ANDON_THRESHOLDS, summarizeAndonBoard } from '#lib/domain/andon';
import { getAllowedFinanceTabs, hasPermission } from '#lib/permissions';
import { toStoreActor } from '#lib/server/auth/guards';
import { andonStore, branchesStore, checksStore, settingsStore } from '#lib/server/stores';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const user = locals.user;
	const session = locals.session;
	const activeBranch = locals.activeBranch;
	const org = await settingsStore.getOrganisationSettings();

	const orgSummary = {
		orgName: org.orgName,
		tagline: org.tagline,
		currencyCode: org.currencyCode,
		currencySymbol: org.currencySymbol,
		locale: org.locale,
		exportPrefix: org.exportPrefix,
		complianceFramework: org.complianceFramework,
		handbookVersion: org.handbookVersion,
		certificationValidityDays: org.certificationValidityDays
	};

	if (!user || !session) {
		const emptyBoard = summarizeAndonBoard([]);
		return {
			user: null,
			session: null,
			activeBranch,
			org: orgSummary,
			branches: [],
			fridgeAlertCount: 0,
			openIssues: [],
			andon: {
				thresholds: DEFAULT_ANDON_THRESHOLDS,
				signals: [],
				navCounts: emptyBoard.navCounts,
				totalCritical: 0,
				totalCaution: 0,
				totalActive: 0,
				totalControls: 0,
				canResolve: false
			},
			navPermissions: {
				canFinance: false,
				canFinancePnl: false,
				canWdb: false,
				canProcurement: false,
				canRota: false,
				canFridge: false,
				canChecks: false,
				canManual: false,
				canSignoff: false,
				canTraining: false,
				canTeam: false,
				canManageBranches: false,
				canSettings: false,
				canAuditLog: false
			}
		};
	}

	const actor = toStoreActor(user);

	const [branches, andonData, openIssues] = await Promise.all([
		branchesStore.listBranches(actor),
		andonStore.getAndonBoard(actor, activeBranch),
		hasPermission(user, 'checks', 'inspect')
			? checksStore.listOpenTaskIssues(actor).catch(() => [])
			: Promise.resolve([])
	]);

	const allowedFinanceTabs = getAllowedFinanceTabs(user);

	return {
		user,
		session: {
			id: session.id,
			userId: session.userId,
			expiresAt: session.expiresAt,
			impersonatedBy: session.impersonatedBy
		},
		activeBranch,
		org: orgSummary,
		branches: branches.map((b) => ({
			id: b.id,
			name: b.name,
			location: b.location
		})),
		fridgeAlertCount: andonData.fridgeAlertCount,
		openIssues,
		andon: {
			thresholds: andonData.thresholds,
			signals: andonData.signals,
			navCounts: andonData.board.navCounts,
			totalCritical: andonData.board.totalCritical,
			totalCaution: andonData.board.totalCaution,
			totalActive: andonData.board.totalActive,
			totalControls: andonData.board.totalControls,
			canResolve: hasPermission(user, 'andon', 'resolve')
		},
		navPermissions: {
			canFinance: allowedFinanceTabs.length > 0,
			canFinancePnl: hasPermission(user, 'finance', 'pnl'),
			canWdb: hasPermission(user, 'wdb', 'read'),
			canProcurement: hasPermission(user, 'procurement', 'read'),
			canRota: hasPermission(user, 'rota', 'view'),
			canFridge: hasPermission(user, 'fridge', 'read'),
			canChecks: hasPermission(user, 'checks', 'read'),
			canManual: hasPermission(user, 'manual', 'read'),
			canSignoff: hasPermission(user, 'signoff', 'read'),
			canTraining: hasPermission(user, 'manual', 'read') || hasPermission(user, 'signoff', 'read'),
			canTeam: hasPermission(user, 'team', 'read'),
			canManageBranches: hasPermission(user, 'branches', 'manage'),
			canSettings: hasPermission(user, 'settings', 'manage'),
			canAuditLog: hasPermission(user, 'auditLog', 'read')
		}
	};
};
