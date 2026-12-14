import type { AndonDomain, AndonSeverity, AndonSignal } from './andon';
import type { AppRole } from './types';

export type FocusPillar = 'people' | 'resources' | 'finance';

export interface RankedFocusItem {
	signal: AndonSignal;
	pillar: FocusPillar;
	priorityScore: number;
	priorityRankLabel: 'P1 · Safety / Statutory' | 'P2 · Margin / Cashflow' | 'P3 · Operations' | 'P4 · Optimisation';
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
	if (score >= 160) return 'P1 · Safety / Statutory';
	if (score >= 110) return 'P2 · Margin / Cashflow';
	if (score >= 70) return 'P3 · Operations';
	return 'P4 · Optimisation';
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
	let triggerSummary = `All ${totalTrackedItems} tracked stock items are above reorder point.`;
	let actionPlan = 'No replenishment action required.';

	if (outOfStockCount > 0) {
		severity = 'critical';
		triggerSummary = `${outOfStockCount} stock item${outOfStockCount === 1 ? '' : 's'} out of stock.`;
		actionPlan = 'Trigger emergency replenishment or update affected offerings immediately.';
	} else if (belowReorderCount > 0) {
		severity = 'caution';
		triggerSummary = `${belowReorderCount} stock item${belowReorderCount === 1 ? '' : 's'} below reorder point.`;
		actionPlan = 'Review par levels and place replenishment order before next service.';
	}

	return {
		id: 'stock_reorder_levels',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Stock & Par Levels',
		metricValue:
			outOfStockCount > 0
				? `${outOfStockCount} Out of Stock`
				: belowReorderCount > 0
					? `${belowReorderCount} Low`
					: `${totalTrackedItems} Healthy`,
		thresholdLabel: '0 out-of-stock · all items ≥ reorder point',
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
	let triggerSummary = 'No lease or contract renewals within the next 90 days.';
	let actionPlan = 'No action required.';

	if (urgentWithin30Days > 0) {
		severity = 'critical';
		triggerSummary = `${urgentWithin30Days} commitment${urgentWithin30Days === 1 ? '' : 's'} due within 30 days${nextTitle ? ` (${nextTitle})` : ''}.`;
		actionPlan = 'Review notice period / break clause immediately to avoid unwanted auto-renewal.';
	} else if (upcomingWithin90Days > 0) {
		severity = 'caution';
		triggerSummary = `${upcomingWithin90Days} commitment${upcomingWithin90Days === 1 ? '' : 's'} renewing within 90 days${nextTitle ? ` (${nextTitle})` : ''}.`;
		actionPlan = 'Benchmark competing quotes and prepare renewal negotiation.';
	}

	return {
		id: 'commitment_renewal_radar',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId,
		periodKey,
		title: 'Leases & Contract Radar',
		metricValue:
			urgentWithin30Days > 0
				? `${urgentWithin30Days} Urgent (<30d)`
				: upcomingWithin90Days > 0
					? `${upcomingWithin90Days} Upcoming (<90d)`
					: 'Clear',
		thresholdLabel: '90-day advance notice on renewals & break clauses',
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
