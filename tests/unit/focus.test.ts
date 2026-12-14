import { describe, expect, it } from 'vitest';
import {
	buildRoleFocusQueue,
	evaluateCommitmentRadarSignal,
	evaluateStockLevelSignal
} from '../../src/lib/domain/focus';
import type { AndonSignal } from '../../src/lib/domain/andon';

function mockSignal(overrides: Partial<AndonSignal>): AndonSignal {
	return {
		id: 'sig',
		domain: 'safety',
		navSection: 'checks',
		scope: 'branch',
		branchId: 'battlefield',
		periodKey: '2026-12-14',
		title: 'Test Signal',
		metricValue: '1',
		thresholdLabel: '0',
		severity: 'caution',
		effectiveSeverity: 'caution',
		triggerSummary: 'summary',
		actionPlan: 'plan',
		ownerRole: 'Branch Manager',
		actionHref: '/checks',
		actionLabel: 'Open',
		canAcknowledge: true,
		resolution: null,
		...overrides
	};
}

describe('Focus & Priority Rules Engine', () => {
	it('ranks critical safety signals ahead of finance and operational caution signals', () => {
		const signals = [
			mockSignal({ id: 'labour', domain: 'labour', effectiveSeverity: 'caution', ownerRole: 'Owner / Admin' }),
			mockSignal({ id: 'finance', domain: 'finance', effectiveSeverity: 'critical', ownerRole: 'Owner / Admin' }),
			mockSignal({ id: 'safety', domain: 'safety', effectiveSeverity: 'critical', ownerRole: 'Staff' })
		];

		const ownerQueue = buildRoleFocusQueue(signals, 'admin');
		expect(ownerQueue.map((item) => item.signal.id)).toEqual(['safety', 'finance', 'labour']);
		expect(ownerQueue[0].priorityRankLabel).toBe('P1 · Safety / Statutory');
	});

	it('routes signals cleanly by role so staff and managers never see owner-only financial signals', () => {
		const signals = [
			mockSignal({ id: 'staff_task', domain: 'safety', effectiveSeverity: 'caution', ownerRole: 'Staff' }),
			mockSignal({ id: 'mgr_stock', domain: 'trading', effectiveSeverity: 'caution', ownerRole: 'Branch Manager' }),
			mockSignal({ id: 'owner_lease', domain: 'finance', effectiveSeverity: 'critical', ownerRole: 'Owner / Admin' })
		];

		expect(buildRoleFocusQueue(signals, 'staff').map((i) => i.signal.id)).toEqual(['staff_task']);
		expect(buildRoleFocusQueue(signals, 'manager').map((i) => i.signal.id)).toEqual([
			'staff_task',
			'mgr_stock'
		]);
		// Owner sees Owner/Admin signals + critical escalations, not routine manager cautions
		expect(buildRoleFocusQueue(signals, 'admin').map((i) => i.signal.id)).toEqual(['owner_lease']);
	});

	it('evaluates stock reorder & commitment radar signals accurately', () => {
		const stock = evaluateStockLevelSignal({
			branchId: 'battlefield',
			periodKey: '2026-12-14',
			belowReorderCount: 3,
			outOfStockCount: 1,
			totalTrackedItems: 40
		});
		expect(stock.severity).toBe('critical');
		expect(stock.ownerRole).toBe('Branch Manager');

		const lease = evaluateCommitmentRadarSignal({
			branchId: 'all',
			periodKey: '2026-12-14',
			urgentWithin30Days: 1,
			upcomingWithin90Days: 2,
			nextTitle: 'Battlefield Premises Lease'
		});
		expect(lease.severity).toBe('critical');
		expect(lease.ownerRole).toBe('Owner / Admin');
		expect(lease.triggerSummary).toContain('Battlefield Premises Lease');
	});
});
