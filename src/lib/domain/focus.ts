import type { AndonDomain, AndonSeverity, AndonSignal } from './andon';
import type { AppRole } from './types';

export type FocusPillar = 'people' | 'resources' | 'finance';

export interface RankedFocusItem {
	signal: AndonSignal;
	pillar: FocusPillar;
	priorityScore: number;
	priorityRankLabel: 'Urgent · Safety' | 'High · Money & Cash' | 'Medium · Daily Ops' | 'Low · Improvements';
}

const DOMAIN_BASE_SCORE: Record<AndonDomain, number> = {
	safety: 100,
	compliance: 90,
	finance: 75,
	books: 70,
	trading: 60,
	labour: 55
};

const SEVERITY_MULTIPLIER: Record<AndonSeverity, number> = {
	critical: 2,
	caution: 1,
	ok: 0
};

export function mapDomainToPillar(domain: AndonDomain): FocusPillar {
	if (domain === 'safety' || domain === 'compliance' || domain === 'labour') return 'people';
	if (domain === 'finance' || domain === 'books' || domain === 'trading') return 'finance';
	return 'resources';
}

export function scoreSignalPriority(signal: AndonSignal): number {
	const sev = SEVERITY_MULTIPLIER[signal.effectiveSeverity];
	if (sev === 0) return 0;
	const base = DOMAIN_BASE_SCORE[signal.domain] ?? 50;
	return base * sev;
}

export function rankLabelForScore(score: number): RankedFocusItem['priorityRankLabel'] {
	if (score >= 160) return 'Urgent · Safety';
	if (score >= 110) return 'High · Money & Cash';
	if (score >= 70) return 'Medium · Daily Ops';
	return 'Low · Improvements';
}

/**
 * Routes and ranks signals for a specific user role so each persona sees
 * only the issues they own, ordered by resolution priority.
 *
 * - Staff: only floor-actionable `Staff` signals (no finance/manager noise).
 * - Manager: `Staff` and `Branch Manager` signals (never Owner-only finance/leases).
 * - Owner/Admin: all `Owner / Admin` signals plus escalated `critical` operational signals.
 */
export function buildRoleFocusQueue(
	signals: readonly AndonSignal[],
	role: AppRole,
	options: { includeResolved?: boolean } = {}
): RankedFocusItem[] {
	const { includeResolved = false } = options;

	return signals
		.filter((s) => {
			if (!includeResolved && s.effectiveSeverity === 'ok') return false;
			if (role === 'staff') {
				return s.ownerRole === 'Staff';
			}
			if (role === 'manager') {
				return s.ownerRole === 'Staff' || s.ownerRole === 'Branch Manager';
			}
			// Owner / Admin sees strategic/financial signals + critical floor escalations
			return s.ownerRole === 'Owner / Admin' || s.effectiveSeverity === 'critical';
		})
		.map((signal) => {
			const priorityScore = scoreSignalPriority(signal);
			return {
				signal,
				pillar: mapDomainToPillar(signal.domain),
				priorityScore,
				priorityRankLabel: rankLabelForScore(priorityScore)
			};
		})
		.sort((a, b) => b.priorityScore - a.priorityScore || a.signal.title.localeCompare(b.signal.title));
}

/**
 * Evaluates a stock item against its reorder point & par level (Pillar 2).
 */
export function evaluateStockLevelSignal(input: {
	branchId: string;
	periodKey: string;
	belowReorderCount: number;
	outOfStockCount: number;
	totalTrackedItems: number;
}): AndonSignal {
	const { branchId, periodKey, belowReorderCount, outOfStockCount, totalTrackedItems } = input;
	let severity: AndonSeverity = 'ok';
	let triggerSummary = `All ${totalTrackedItems} tracked stock items are well stocked.`;
	let actionPlan = 'No restock needed.';

	if (outOfStockCount > 0) {
		severity = 'critical';
		triggerSummary = `${outOfStockCount} stock item${outOfStockCount === 1 ? ' is' : 's are'} out of stock.`;
		actionPlan = 'Order replacement stock now or take affected menu items off sale.';
	} else if (belowReorderCount > 0) {
		severity = 'caution';
		triggerSummary = `${belowReorderCount} stock item${belowReorderCount === 1 ? ' is' : 's are'} running low.`;
		actionPlan = 'Check low stock items and place a top-up order before the next shift.';
	}

	return {
		id: 'stock_reorder_levels',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Stock Levels',
		metricValue:
			outOfStockCount > 0
				? `${outOfStockCount} Out of Stock`
				: belowReorderCount > 0
					? `${belowReorderCount} Low`
					: `${totalTrackedItems} Healthy`,
		thresholdLabel: 'Nothing out of stock · all items above minimum',
		severity,
		effectiveSeverity: severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Review Stock',
		canAcknowledge: true,
		resolution: null
	};
}

/**
 * Evaluates upcoming lease / contract renewal or break-clause deadlines (Pillar 2 — Owner only).
 */
export function evaluateCommitmentRadarSignal(input: {
	branchId: string;
	periodKey: string;
	urgentWithin30Days: number;
	upcomingWithin90Days: number;
	nextTitle?: string;
}): AndonSignal {
	const { branchId, periodKey, urgentWithin30Days, upcomingWithin90Days, nextTitle } = input;
	let severity: AndonSeverity = 'ok';
	let triggerSummary = 'No lease or contract renewals coming up in the next 90 days.';
	let actionPlan = 'No action needed.';

	if (urgentWithin30Days > 0) {
		severity = 'critical';
		triggerSummary = `${urgentWithin30Days} lease or contract${urgentWithin30Days === 1 ? ' is' : 's are'} due within 30 days${nextTitle ? ` (${nextTitle})` : ''}.`;
		actionPlan = 'Check the notice period now so it does not auto-renew by mistake.';
	} else if (upcomingWithin90Days > 0) {
		severity = 'caution';
		triggerSummary = `${upcomingWithin90Days} lease or contract${upcomingWithin90Days === 1 ? '' : 's'} renewing within 90 days${nextTitle ? ` (${nextTitle})` : ''}.`;
		actionPlan = 'Get competing quotes and prepare to negotiate renewal terms.';
	}

	return {
		id: 'commitment_renewal_radar',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId,
		periodKey,
		title: 'Leases & Contract Renewals',
		metricValue:
			urgentWithin30Days > 0
				? `${urgentWithin30Days} Due Soon (<30d)`
				: upcomingWithin90Days > 0
					? `${upcomingWithin90Days} Upcoming (<90d)`
					: 'Clear',
		thresholdLabel: 'Flagged 90 days before renewal or break date',
		severity,
		effectiveSeverity: severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance',
		actionLabel: 'Open Commitments',
		canAcknowledge: true,
		resolution: null
	};
}
