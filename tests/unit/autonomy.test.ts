import { describe, expect, it } from 'vitest';
import {
	canAuthorDutyPlaybook,
	resolveDutyPresentation,
	sanitizeInventoryForRole,
	type InventoryRecord
} from '../../src/lib/domain/autonomy';

describe('Earned Autonomy domain rules', () => {
	it('gives onboarding staff full guided steps and tutorials on all duties', () => {
		for (const level of ['guidance', 'operational', 'statutory'] as const) {
			const res = resolveDutyPresentation('onboarding', level);
			expect(res.mode).toBe('guided');
			expect(res.requiredToSignOff).toBe(true);
			expect(res.showStepByStepByDefault).toBe(true);
			expect(res.showTutorialPrompt).toBe(true);
			expect(res.canAuthorPlaybook).toBe(false);
		}
	});

	it('collapses guidance-only duties for independent and mentor staff', () => {
		for (const tier of ['independent', 'mentor'] as const) {
			const res = resolveDutyPresentation(tier, 'guidance');
			expect(res.mode).toBe('collapsed_optional');
			expect(res.requiredToSignOff).toBe(false);
			expect(res.showStepByStepByDefault).toBe(false);
			expect(res.canSuggestEdit).toBe(true);
			expect(res.canAuthorPlaybook).toBe(tier === 'mentor');
		}
	});

	it('keeps statutory and operational duties compact (high-trust) for experienced staff', () => {
		const res = resolveDutyPresentation('independent', 'statutory');
		expect(res.mode).toBe('compact');
		expect(res.requiredToSignOff).toBe(true);
		expect(res.showStepByStepByDefault).toBe(false);
	});

	it('grants playbook authoring rights to mentors, managers, and admins only', () => {
		expect(canAuthorDutyPlaybook('staff', 'onboarding')).toBe(false);
		expect(canAuthorDutyPlaybook('staff', 'independent')).toBe(false);
		expect(canAuthorDutyPlaybook('staff', 'mentor')).toBe(true);
		expect(canAuthorDutyPlaybook('manager', 'independent')).toBe(true);
		expect(canAuthorDutyPlaybook('admin', 'independent')).toBe(true);
	});

	it('strips supplierId and unitCostGbp from inventory records for non-admin roles', () => {
		const sample: InventoryRecord = {
			id: 'inv-1',
			branchId: 'battlefield',
			name: 'Whole Milk 2L',
			sku: 'MLK-2L',
			category: 'Dairy',
			unitOfMeasure: 'bottle',
			currentQty: 14,
			parLevel: 24,
			reorderPoint: 10,
			supplierId: 'sup-123',
			unitCostGbp: 1.45
		};

		const ownerView = sanitizeInventoryForRole(sample, 'admin');
		expect('unitCostGbp' in ownerView && ownerView.unitCostGbp).toBe(1.45);
		expect('supplierId' in ownerView && ownerView.supplierId).toBe('sup-123');

		const managerView = sanitizeInventoryForRole(sample, 'manager');
		expect('unitCostGbp' in managerView).toBe(false);
		expect('supplierId' in managerView).toBe(false);
		expect(managerView.currentQty).toBe(14);
		expect(managerView.parLevel).toBe(24);
	});
});
