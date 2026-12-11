import { getAllowedFinanceTabs, hasPermission } from '$lib/permissions';
import { toStoreActor } from '$lib/server/auth/guards';
import { branchesStore, fridgeStore } from '$lib/server/stores';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const user = locals.user;
	const session = locals.session;
	const activeBranch = locals.activeBranch;

	if (!user || !session) {
		return {
			user: null,
			session: null,
			activeBranch,
			branches: [],
			fridgeAlertCount: 0,
			navPermissions: {
				canFinance: false,
				canFinancePnl: false,
				canWdb: false,
				canRota: false,
				canFridge: false,
				canManual: false,
				canSignoff: false,
				canTeam: false,
				canAuditLog: false
			}
		};
	}

	const actor = toStoreActor(user);

	const [branches, fridgeSummary] = await Promise.all([
		branchesStore.listBranches(actor),
		hasPermission(user, 'fridge', 'read')
			? fridgeStore.getTodayFridgeSummary(actor, activeBranch)
			: Promise.resolve(null)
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
		branches: branches.map((b) => ({
			id: b.id,
			name: b.name,
			location: b.location
		})),
		fridgeAlertCount: fridgeSummary?.alertCount ?? 0,
		navPermissions: {
			canFinance: allowedFinanceTabs.length > 0,
			canFinancePnl: hasPermission(user, 'finance', 'pnl'),
			canWdb: hasPermission(user, 'wdb', 'read'),
			canRota: hasPermission(user, 'rota', 'view'),
			canFridge: hasPermission(user, 'fridge', 'read'),
			canManual: hasPermission(user, 'manual', 'read'),
			canSignoff: hasPermission(user, 'signoff', 'read'),
			canTeam: hasPermission(user, 'team', 'read'),
			canAuditLog: hasPermission(user, 'auditLog', 'read')
		}
	};
};
