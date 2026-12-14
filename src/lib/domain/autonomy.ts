import type { AppRole } from './types';

export type CompetencyTier = 'onboarding' | 'independent' | 'mentor';
export type DutyRequirementLevel = 'guidance' | 'operational' | 'statutory';
export type DutyPresentationMode = 'guided' | 'compact' | 'collapsed_optional';

export interface DutyPresentation {
	mode: DutyPresentationMode;
	requiredToSignOff: boolean;
	showStepByStepByDefault: boolean;
	showTutorialPrompt: boolean;
	canSuggestEdit: boolean;
	canAuthorPlaybook: boolean;
}

/**
 * Resolves how a duty should be presented to a team member based on their
 * Earned Autonomy tier and the duty's requirement level.
 *
 * - `onboarding`: full guided steps & tutorials for all duties.
 * - `independent`: compact high-trust sign-off for statutory/operational duties;
 *   `guidance`-only duties are collapsed and optional so veterans aren't micromanaged.
 * - `mentor`: same high-trust view as `independent`, plus playbook authoring rights.
 */
export function resolveDutyPresentation(
	tier: CompetencyTier,
	requirementLevel: DutyRequirementLevel
): DutyPresentation {
	if (tier === 'onboarding') {
		return {
			mode: 'guided',
			requiredToSignOff: true,
			showStepByStepByDefault: true,
			showTutorialPrompt: true,
			canSuggestEdit: true,
			canAuthorPlaybook: false
		};
	}

	const isMentor = tier === 'mentor';
	if (requirementLevel === 'guidance') {
		return {
			mode: 'collapsed_optional',
			requiredToSignOff: false,
			showStepByStepByDefault: false,
			showTutorialPrompt: false,
			canSuggestEdit: true,
			canAuthorPlaybook: isMentor
		};
	}

	return {
		mode: 'compact',
		requiredToSignOff: true,
		showStepByStepByDefault: false,
		showTutorialPrompt: false,
		canSuggestEdit: true,
		canAuthorPlaybook: isMentor
	};
}

export function canAuthorDutyPlaybook(role: AppRole, tier: CompetencyTier): boolean {
	if (role === 'admin' || role === 'manager') return true;
	return tier === 'mentor';
}

export interface InventoryRecord {
	id: string;
	branchId: string;
	name: string;
	sku: string;
	category: string;
	unitOfMeasure: string;
	currentQty: number;
	parLevel: number;
	reorderPoint: number;
	supplierId: string | null;
	unitCostGbp: number | null;
}

export type ManagerInventoryView = Omit<InventoryRecord, 'supplierId' | 'unitCostGbp'>;

/**
 * Enforces the role data boundary at the domain layer:
 * Managers see stock quantities, par levels, and reorder points,
 * but NEVER supplier identity or unit cost figures.
 */
export function sanitizeInventoryForRole(
	item: InventoryRecord,
	role: AppRole
): InventoryRecord | ManagerInventoryView {
	if (role === 'admin') return item;
	const { supplierId: _s, unitCostGbp: _c, ...safe } = item;
	return safe;
}
