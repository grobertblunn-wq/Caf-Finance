import { formatGBP, formatPct } from '#lib/format';
import { round2 } from './calculations';

export type AndonSeverity = 'ok' | 'caution' | 'critical';
export type AndonDomain = 'safety' | 'compliance' | 'trading' | 'labour' | 'finance' | 'books';
export type AndonNavSection = 'checks' | 'wdb' | 'rota' | 'training' | 'finance';
export type AndonResolutionStatus = 'acknowledged' | 'resolved' | 'snoozed';

export interface AndonResolutionInfo {
	id: string;
	status: AndonResolutionStatus;
	severityAtLog: 'caution' | 'critical';
	actionTaken: string;
	ownerName: string;
	snoozeUntil: string | null;
	loggedByName: string;
	updatedAt: string;
}

export interface AndonSignal {
	id: string;
	domain: AndonDomain;
	navSection: AndonNavSection;
	scope: 'branch' | 'company';
	branchId: string;
	periodKey: string;
	title: string;
	metricValue: string;
	thresholdLabel: string;
	severity: AndonSeverity;
	effectiveSeverity: AndonSeverity;
	triggerSummary: string;
	actionPlan: string;
	ownerRole: 'Staff' | 'Branch Manager' | 'Owner / Admin';
	actionHref: string;
	actionLabel: string;
	canAcknowledge: boolean;
	resolution: AndonResolutionInfo | null;
}

export interface AndonThresholds {
	foodGpCautionPct: number;
	foodGpCriticalPct: number;
	menuTargetGpPct: number;
	cashVarianceCautionGbp: number;
	cashVarianceCriticalGbp: number;
	wastageCautionPct: number;
	wastageCriticalPct: number;
	refundCautionPct: number;
	refundCriticalPct: number;
	salesPerManHrCautionGbp: number;
	salesPerManHrCriticalGbp: number;
	rotaHoursOverCautionHrs: number;
	rotaHoursOverCriticalHrs: number;
	primeCostCautionPct: number;
	primeCostCriticalPct: number;
	cogsMaxPct: number;
	labourMaxPct: number;
	rentMaxPct: number;
	utilitiesMaxPct: number;
	minCashBufferGbp: number;
	criticalCashBufferGbp: number;
	supplierCreepCautionPct: number;
	supplierCreepCriticalPct: number;
	supplierCreepMinInvoices: number;
	certExpiringSoonDays: number;
}

export const DEFAULT_ANDON_THRESHOLDS: AndonThresholds = {
	foodGpCautionPct: 70,
	foodGpCriticalPct: 65,
	menuTargetGpPct: 75,
	cashVarianceCautionGbp: 5,
	cashVarianceCriticalGbp: 20,
	wastageCautionPct: 1.5,
	wastageCriticalPct: 2.5,
	refundCautionPct: 0.75,
	refundCriticalPct: 1.5,
	salesPerManHrCautionGbp: 45,
	salesPerManHrCriticalGbp: 35,
	rotaHoursOverCautionHrs: 2,
	rotaHoursOverCriticalHrs: 6,
	primeCostCautionPct: 65,
	primeCostCriticalPct: 70,
	cogsMaxPct: 32,
	labourMaxPct: 35,
	rentMaxPct: 12,
	utilitiesMaxPct: 6,
	minCashBufferGbp: 5000,
	criticalCashBufferGbp: 2000,
	supplierCreepCautionPct: 10,
	supplierCreepCriticalPct: 15,
	supplierCreepMinInvoices: 4,
	certExpiringSoonDays: 30
};

export function mergeAndonThresholds(
	overrides?: Partial<Record<keyof AndonThresholds, unknown>> | Partial<AndonThresholds> | null
): AndonThresholds {
	const result: AndonThresholds = { ...DEFAULT_ANDON_THRESHOLDS };
	if (!overrides) return result;

	for (const key of Object.keys(DEFAULT_ANDON_THRESHOLDS) as (keyof AndonThresholds)[]) {
		const raw = overrides[key];
		const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : Number.NaN;
		if (Number.isFinite(num) && num >= 0) {
			result[key] = round2(num);
		}
	}

	// Ensure min invoices is a sensible positive integer
	result.supplierCreepMinInvoices = Math.max(2, Math.round(result.supplierCreepMinInvoices));
	result.certExpiringSoonDays = Math.max(7, Math.round(result.certExpiringSoonDays));
	return result;
}

function makeSignal(
	base: Omit<AndonSignal, 'effectiveSeverity' | 'resolution'>
): AndonSignal {
	return {
		...base,
		effectiveSeverity: base.severity,
		resolution: null
	};
}

// ============================================================================
// 1. Cold Storage Temps (Safety)
// ============================================================================

export function evaluateColdStorageSignal(input: {
	branchId: string;
	periodKey: string;
	totalUnits: number;
	amLogged: number;
	pmLogged: number;
	criticalCount: number;
	cautionCount: number;
	weekVerified: boolean;
}): AndonSignal {
	const {
		branchId,
		periodKey,
		totalUnits,
		amLogged,
		pmLogged,
		criticalCount,
		cautionCount,
		weekVerified
	} = input;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `All ${totalUnits} fridges & freezers are at a safe temperature (${amLogged}/${totalUnits} morning, ${pmLogged}/${totalUnits} afternoon logged).`;
	let actionPlan = 'Keep logging morning and afternoon temperatures as normal.';

	if (criticalCount > 0) {
		severity = 'critical';
		triggerSummary = `${criticalCount} fridge or freezer ${criticalCount === 1 ? 'is' : 'are'} outside safe temperature limits today.`;
		actionPlan =
			'Move chilled food to a working fridge, log the action taken, and recheck the temperature in 30 minutes (discard high-risk food if above 8°C for over 4 hours).';
	} else if (cautionCount > 0) {
		severity = 'caution';
		triggerSummary = `${cautionCount} fridge or freezer ${cautionCount === 1 ? 'is' : 'are'} running slightly warm.`;
		actionPlan =
			'Check door seals, keep the door closed, log what you checked, and recheck in 30 minutes.';
	} else if (totalUnits > 0 && amLogged < totalUnits) {
		severity = 'caution';
		triggerSummary = `Morning temperature checks not finished yet (${amLogged} of ${totalUnits} logged today).`;
		actionPlan = 'Log the remaining morning fridge and freezer temperatures now.';
	} else if (!weekVerified) {
		severity = 'caution';
		triggerSummary = 'This week’s temperature log still needs manager sign-off.';
		actionPlan = 'Review this week’s temperatures, confirm the thermometer check, and sign off the sheet.';
	}

	return makeSignal({
		id: 'cold_storage_temps',
		domain: 'safety',
		navSection: 'checks',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Fridge & Freezer Temps',
		metricValue:
			criticalCount > 0 || cautionCount > 0
				? `${criticalCount + cautionCount} Alert${criticalCount + cautionCount === 1 ? '' : 's'}`
				: `AM ${amLogged}/${totalUnits} · PM ${pmLogged}/${totalUnits}`,
		thresholdLabel: 'All in safe range · morning & afternoon logged · signed off weekly',
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: criticalCount > 0 || (totalUnits > 0 && amLogged < totalUnits) ? 'Staff' : 'Branch Manager',
		actionHref: '/fridge',
		actionLabel: 'Open Fridge Temps',
		canAcknowledge: false
	});
}

// ============================================================================
// 2. Shift Checks (Safety)
// ============================================================================

export function evaluateShiftChecksSignal(input: {
	branchId: string;
	periodKey: string;
	totalActiveTemplates: number;
	completedTodayCount: number;
	pendingVerificationCount: number;
	attentionCount: number;
	reworkCount?: number;
	awaitingInspectionCount?: number;
}): AndonSignal {
	const {
		branchId,
		periodKey,
		totalActiveTemplates,
		completedTodayCount,
		pendingVerificationCount,
		attentionCount
	} = input;
	const reworkCount = input.reworkCount ?? 0;
	const awaitingInspectionCount = input.awaitingInspectionCount ?? 0;

	let severity: AndonSeverity = 'ok';
	let triggerSummary =
		totalActiveTemplates > 0
			? `All ${completedTodayCount} of ${totalActiveTemplates} daily shift checks are done and signed off.`
			: 'No daily shift checks scheduled.';
	let actionPlan = 'No action needed.';

	if (reworkCount > 0) {
		severity = 'critical';
		triggerSummary = `${reworkCount} shift task${reworkCount === 1 ? ' needs' : 's need'} to be redone after a check.`;
		actionPlan = 'Read the manager notes in Shift Tasks, redo the task, and submit it again.';
	} else if (attentionCount > 0) {
		severity = 'critical';
		triggerSummary = `${attentionCount} shift check${attentionCount === 1 ? '' : 's'} flagged an issue today.`;
		actionPlan =
			'Look into the flagged check, fix the issue, and log it again once sorted.';
	} else if (totalActiveTemplates > 0 && completedTodayCount < totalActiveTemplates) {
		severity = 'caution';
		const remaining = totalActiveTemplates - completedTodayCount;
		triggerSummary = `${remaining} shift check${remaining === 1 ? '' : 's'} still to do today (${completedTodayCount} of ${totalActiveTemplates} done).`;
		actionPlan = 'Finish the remaining opening, mid-shift, or closing checks before the end of shift.';
	} else if (awaitingInspectionCount > 0 || pendingVerificationCount > 0) {
		severity = 'caution';
		const count = awaitingInspectionCount > 0 ? awaitingInspectionCount : pendingVerificationCount;
		triggerSummary = `${count} finished task${count === 1 ? ' is' : 's are'} waiting for manager sign-off.`;
		actionPlan = 'Open Shift Tasks (Inspections tab) to review and sign off completed work.';
	}

	return makeSignal({
		id: 'shift_checks',
		domain: 'safety',
		navSection: 'checks',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Daily Shift Checks',
		metricValue: `${completedTodayCount}/${totalActiveTemplates} Done`,
		thresholdLabel: 'All completed · no issues · signed off',
		severity,
		triggerSummary,
		actionPlan,
		ownerRole:
			reworkCount === 0 &&
			attentionCount === 0 &&
			(awaitingInspectionCount > 0 || pendingVerificationCount > 0)
				? 'Branch Manager'
				: 'Staff',
		actionHref: '/checks',
		actionLabel: 'Open Shift Tasks',
		canAcknowledge: false
	});
}

// ============================================================================
// 3. Staff Certifications (Compliance)
// ============================================================================

export function evaluateCertificationsSignal(input: {
	branchId: string;
	periodKey: string;
	totalSignoffs: number;
	verifiedCount: number;
	pendingCount: number;
	expiringSoonCount: number;
	expiredCount: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const {
		branchId,
		periodKey,
		totalSignoffs,
		verifiedCount,
		pendingCount,
		expiringSoonCount,
		expiredCount,
		thresholds
	} = input;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `${verifiedCount} of ${totalSignoffs} staff training sign-offs are up to date.`;
	let actionPlan = 'No action needed.';

	if (expiredCount > 0) {
		severity = 'critical';
		triggerSummary = `${expiredCount} staff training sign-off${expiredCount === 1 ? ' has' : 's have'} expired.`;
		actionPlan =
			'Ask affected staff to retake the handbook quizzes and sign off again before their next shift.';
	} else if (expiringSoonCount > 0 || pendingCount > 0) {
		severity = 'caution';
		const parts: string[] = [];
		if (pendingCount > 0) parts.push(`${pendingCount} waiting for manager sign-off`);
		if (expiringSoonCount > 0)
			parts.push(`${expiringSoonCount} expiring within ${thresholds.certExpiringSoonDays} days`);
		triggerSummary = `${parts.join(' · ')}.`;
		actionPlan =
			pendingCount > 0
				? 'Approve pending staff sign-offs and book renewals for anyone expiring soon.'
				: 'Book refresher training and re-sign-off before expiry.';
	}

	return makeSignal({
		id: 'staff_certifications',
		domain: 'compliance',
		navSection: 'training',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Staff Training Sign-Offs',
		metricValue:
			expiredCount > 0
				? `${expiredCount} Expired`
				: pendingCount > 0
					? `${pendingCount} Waiting`
					: expiringSoonCount > 0
						? `${expiringSoonCount} Expiring Soon`
						: `${verifiedCount}/${totalSignoffs} Up to Date`,
		thresholdLabel: `None expired · renew ${thresholds.certExpiringSoonDays} days before expiry`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/training?tab=certifications',
		actionLabel: 'Review Training',
		canAcknowledge: true
	});
}

// ============================================================================
// 4. Cash Variance (Trading)
// ============================================================================

export function evaluateCashVarianceSignal(input: {
	branchId: string;
	periodKey: string;
	cashVariance: number;
	hasSales: boolean;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { branchId, periodKey, cashVariance, hasSales, thresholds } = input;
	const absVar = Math.abs(cashVariance);

	let severity: AndonSeverity = 'ok';
	let triggerSummary = hasSales
		? `Cash counted matches till sales within ±${formatGBP(thresholds.cashVarianceCautionGbp)}.`
		: 'No sales recorded yet for this week.';
	let actionPlan = 'No action needed.';

	if (hasSales && absVar >= thresholds.cashVarianceCriticalGbp) {
		severity = 'critical';
		triggerSummary =
			cashVariance < 0
				? `Cash is short by ${formatGBP(absVar)} (urgent limit is ${formatGBP(thresholds.cashVarianceCriticalGbp)}).`
				: `Cash is over by ${formatGBP(absVar)} (urgent limit is ${formatGBP(thresholds.cashVarianceCriticalGbp)}).`;
		actionPlan =
			'Recount the safe and till floats now, check the card machine totals, and check petty cash receipts before banking.';
	} else if (hasSales && absVar >= thresholds.cashVarianceCautionGbp) {
		severity = 'caution';
		triggerSummary = `Till cash is off by ${formatGBP(cashVariance, { signed: true })} (target is within ±${formatGBP(thresholds.cashVarianceCautionGbp)}).`;
		actionPlan =
			'Check the end-of-day till report, any unlogged petty cash slips, and voucher totals before signing off the week.';
	}

	return makeSignal({
		id: 'wdb_cash_variance',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Till Cash Difference',
		metricValue: hasSales ? formatGBP(cashVariance, { signed: true }) : 'No Sales',
		thresholdLabel: `Within ±${formatGBP(thresholds.cashVarianceCautionGbp)} (urgent at ±${formatGBP(thresholds.cashVarianceCriticalGbp)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Check Cash-Up',
		canAcknowledge: true
	});
}

// ============================================================================
// 5. WDB Hygiene (Trading)
// ============================================================================

export function evaluateWdbHygieneSignal(input: {
	branchId: string;
	periodKey: string;
	unclassifiedPettyCash: number;
	categoryDelta?: number;
	hourlyDelta?: number;
	hasCategoryData?: boolean;
	hasHourlyData?: boolean;
}): AndonSignal {
	const { branchId, periodKey, unclassifiedPettyCash } = input;
	const untagged = Math.max(0, Math.round(unclassifiedPettyCash));
	const severity: AndonSeverity = untagged > 0 ? 'caution' : 'ok';

	return makeSignal({
		id: 'wdb_hygiene',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Petty Cash Tagging',
		metricValue: untagged === 0 ? 'All tagged' : `${untagged} untagged`,
		thresholdLabel: '0 untagged receipts',
		severity,
		triggerSummary:
			untagged > 0
				? `${untagged} petty cash receipt${untagged === 1 ? ' needs' : 's need'} marking as Food Stock (Yes or No) so your food margin is accurate.`
				: 'All petty cash receipts are tagged.',
		actionPlan:
			untagged > 0
				? 'Mark each receipt as Food Stock (Yes or No) in Petty Cash.'
				: 'No action needed.',
		ownerRole: 'Branch Manager',
		actionHref: '/wdb?tab=expenses',
		actionLabel: 'Tag Receipts',
		canAcknowledge: true
	});
}

// ============================================================================
// 6. Weekly Food & Drink GP% (Trading)
// ============================================================================

export function evaluateFoodGpSignal(input: {
	branchId: string;
	periodKey: string;
	netSales: number;
	foodGpPct: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { branchId, periodKey, netSales, foodGpPct, thresholds } = input;
	const hasSales = netSales > 0;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = hasSales
		? `Food & drink profit margin (${formatPct(foodGpPct)}) is at or above the ${formatPct(thresholds.foodGpCautionPct)} target.`
		: 'No sales logged yet for this week.';
	let actionPlan = 'No action needed.';

	if (hasSales && foodGpPct < thresholds.foodGpCriticalPct) {
		severity = 'critical';
		triggerSummary = `Food & drink profit margin dropped to ${formatPct(foodGpPct)} (urgent floor is ${formatPct(thresholds.foodGpCriticalPct)}).`;
		actionPlan =
			'Double-check opening and closing stock counts, check delivery invoices for price rises, and look for unlogged wastage or staff drinks.';
	} else if (hasSales && foodGpPct < thresholds.foodGpCautionPct) {
		severity = 'caution';
		triggerSummary = `Food & drink profit margin is ${formatPct(foodGpPct)} (below the ${formatPct(thresholds.foodGpCautionPct)} target).`;
		actionPlan =
			'Check closing stock count, portion sizes, and recent supplier price rises.';
	}

	return makeSignal({
		id: 'wdb_food_gp',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Food & Drink Profit Margin',
		metricValue: hasSales ? formatPct(foodGpPct) : 'No Sales',
		thresholdLabel: `At least ${formatPct(thresholds.foodGpCautionPct, 0)} (urgent below ${formatPct(thresholds.foodGpCriticalPct, 0)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Check Stock & Margin',
		canAcknowledge: true
	});
}

// ============================================================================
// 7. Wastage % of Gross Sales (Trading)
// ============================================================================

export function evaluateWastageSignal(input: {
	branchId: string;
	periodKey: string;
	grossSales: number;
	wastageSalesVal: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { branchId, periodKey, grossSales, wastageSalesVal, thresholds } = input;
	const pct = grossSales > 0 ? round2((wastageSalesVal / grossSales) * 100) : 0;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `Food wastage is ${formatPct(pct)} of sales (${formatGBP(wastageSalesVal)}).`;
	let actionPlan = 'No action needed.';

	if (grossSales > 0 && pct > thresholds.wastageCriticalPct) {
		severity = 'critical';
		triggerSummary = `Food wastage hit ${formatPct(pct)} (${formatGBP(wastageSalesVal)}) — over the ${formatPct(thresholds.wastageCriticalPct)} urgent limit.`;
		actionPlan =
			'Check the most wasted items, bake or prep less in the afternoon, and make sure oldest stock is used first.';
	} else if (grossSales > 0 && pct > thresholds.wastageCautionPct) {
		severity = 'caution';
		triggerSummary = `Food wastage is ${formatPct(pct)} (${formatGBP(wastageSalesVal)}) — above the ${formatPct(thresholds.wastageCautionPct)} target.`;
		actionPlan = 'Check which items are being binned most and trim next week’s pastry and deli orders.';
	}

	return makeSignal({
		id: 'wdb_wastage',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Food Wastage',
		metricValue: grossSales > 0 ? formatPct(pct) : formatGBP(wastageSalesVal),
		thresholdLabel: `Under ${formatPct(thresholds.wastageCautionPct)} of sales (urgent over ${formatPct(thresholds.wastageCriticalPct)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Review Wastage Log',
		canAcknowledge: true
	});
}

// ============================================================================
// 8. Refunds % of Gross Sales (Trading)
// ============================================================================

export function evaluateRefundsSignal(input: {
	branchId: string;
	periodKey: string;
	grossSales: number;
	refundValue: number;
	refundCount: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { branchId, periodKey, grossSales, refundValue, refundCount, thresholds } = input;
	const pct = grossSales > 0 ? round2((refundValue / grossSales) * 100) : 0;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `Refunds are ${formatPct(pct)} of sales (${refundCount} refunds, ${formatGBP(refundValue)}).`;
	let actionPlan = 'No action needed.';

	if (grossSales > 0 && pct > thresholds.refundCriticalPct) {
		severity = 'critical';
		triggerSummary = `Refunds reached ${formatPct(pct)} (${formatGBP(refundValue)}) — over the ${formatPct(thresholds.refundCriticalPct)} urgent limit.`;
		actionPlan =
			'Check refund reasons on the till, match card refunds against the terminal, and coach staff on order accuracy.';
	} else if (grossSales > 0 && pct > thresholds.refundCautionPct) {
		severity = 'caution';
		triggerSummary = `Refunds are ${formatPct(pct)} (${formatGBP(refundValue)}) — above the ${formatPct(thresholds.refundCautionPct)} target.`;
		actionPlan = 'Check the refund log for repeated food quality or till mistakes.';
	}

	return makeSignal({
		id: 'wdb_refunds',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Refunds',
		metricValue: grossSales > 0 ? formatPct(pct) : formatGBP(refundValue),
		thresholdLabel: `Under ${formatPct(thresholds.refundCautionPct)} of sales (urgent over ${formatPct(thresholds.refundCriticalPct)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Check Refunds',
		canAcknowledge: true
	});
}

// ============================================================================
// 9. Rota & Labour Productivity (Labour)
// ============================================================================

export function evaluateRotaLabourSignal(input: {
	branchId: string;
	periodKey: string;
	forecastHrs: number;
	actualHrs: number;
	operationalHrs: number;
	grossSales: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const {
		branchId,
		periodKey,
		forecastHrs,
		actualHrs,
		operationalHrs,
		grossSales,
		thresholds
	} = input;

	const hrsVar = round2(actualHrs - forecastHrs);
	const salesPerManHr = operationalHrs > 0 && grossSales > 0 ? round2(grossSales / operationalHrs) : 0;
	const hasEfficiency = operationalHrs > 0 && grossSales > 0;

	let severity: AndonSeverity = 'ok';
	const reasons: string[] = [];

	if (hasEfficiency && salesPerManHr < thresholds.salesPerManHrCriticalGbp) {
		severity = 'critical';
		reasons.push(
			`Sales per staff hour (${formatGBP(salesPerManHr)}/hr) is below the ${formatGBP(thresholds.salesPerManHrCriticalGbp)}/hr urgent minimum`
		);
	} else if (hasEfficiency && salesPerManHr < thresholds.salesPerManHrCautionGbp) {
		severity = 'caution';
		reasons.push(
			`Sales per staff hour (${formatGBP(salesPerManHr)}/hr) is below the ${formatGBP(thresholds.salesPerManHrCautionGbp)}/hr target`
		);
	}

	if (hrsVar > thresholds.rotaHoursOverCriticalHrs) {
		severity = 'critical';
		reasons.push(`Worked ${hrsVar.toFixed(1)} hrs over planned rota`);
	} else if (hrsVar > thresholds.rotaHoursOverCautionHrs) {
		if (severity === 'ok') severity = 'caution';
		reasons.push(`Worked ${hrsVar.toFixed(1)} hrs over planned rota`);
	}

	return makeSignal({
		id: 'rota_labour',
		domain: 'labour',
		navSection: 'rota',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Rota Hours & Sales per Hour',
		metricValue: hasEfficiency
			? `${formatGBP(salesPerManHr)}/hr`
			: `${actualHrs.toFixed(1)}h vs ${forecastHrs.toFixed(1)}h`,
		thresholdLabel: `At least ${formatGBP(thresholds.salesPerManHrCautionGbp)}/hr · within +${thresholds.rotaHoursOverCautionHrs} hrs of plan`,
		severity,
		triggerSummary:
			reasons.length > 0
				? `${reasons.join(' · ')}.`
				: hasEfficiency
					? `${formatGBP(salesPerManHr)} sales per staff hour and ${hrsVar >= 0 ? '+' : ''}${hrsVar.toFixed(1)} hrs vs planned rota — on track.`
					: `${actualHrs.toFixed(1)} hrs worked vs ${forecastHrs.toFixed(1)} hrs planned — on track.`,
		actionPlan:
			severity === 'ok'
				? 'No action needed.'
				: 'Trim quiet early-morning or late-afternoon shifts on next week’s rota.',
		ownerRole: 'Branch Manager',
		actionHref: '/rota',
		actionLabel: 'Adjust Rota',
		canAcknowledge: true
	});
}

// ============================================================================
// 10. Cash Buffer & 12M Runway Trough (Finance)
// ============================================================================

export function evaluateCashRunwaySignal(input: {
	periodKey: string;
	closingBalance: number;
	lowestForecastTrough: number | null;
	lowestTroughMonth?: string | null;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { periodKey, closingBalance, lowestForecastTrough, lowestTroughMonth, thresholds } = input;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `Bank balance (${formatGBP(closingBalance)})${lowestForecastTrough !== null ? ` and lowest 12-month forecast balance (${formatGBP(lowestForecastTrough)})` : ''} stay above your ${formatGBP(thresholds.minCashBufferGbp)} safety buffer.`;
	let actionPlan = 'No action needed.';

	const troughIsNegative = lowestForecastTrough !== null && lowestForecastTrough < 0;
	const troughBelowBuffer =
		lowestForecastTrough !== null && lowestForecastTrough < thresholds.minCashBufferGbp;

	if (closingBalance < thresholds.criticalCashBufferGbp || troughIsNegative) {
		severity = 'critical';
		triggerSummary = troughIsNegative
			? `12-month forecast drops below £0 to ${formatGBP(lowestForecastTrough ?? 0)}${lowestTroughMonth ? ` in ${lowestTroughMonth}` : ''}.`
			: `Bank balance (${formatGBP(closingBalance)}) is below the ${formatGBP(thresholds.criticalCashBufferGbp)} urgent safety floor.`;
		actionPlan =
			'Hold off on non-essential spending, test wage, stock, and owner-draw changes in the 12-Month Forecast, and ring-fence VAT and rent cash.';
	} else if (closingBalance < thresholds.minCashBufferGbp || troughBelowBuffer) {
		severity = 'caution';
		triggerSummary =
			closingBalance < thresholds.minCashBufferGbp
				? `Bank balance (${formatGBP(closingBalance)}) is below your ${formatGBP(thresholds.minCashBufferGbp)} safety buffer.`
				: `12-month forecast dips to ${formatGBP(lowestForecastTrough ?? 0)}${lowestTroughMonth ? ` in ${lowestTroughMonth}` : ''} — below your ${formatGBP(thresholds.minCashBufferGbp)} safety buffer.`;
		actionPlan =
			'Check upcoming quarterly rent and HMRC tax dates in the 12-Month Forecast and keep a tight eye on weekly stock and rota hours.';
	}

	return makeSignal({
		id: 'cash_runway',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Bank Cash & 12-Month Outlook',
		metricValue:
			lowestForecastTrough !== null && lowestForecastTrough < closingBalance
				? `Lowest ${formatGBP(lowestForecastTrough)}`
				: formatGBP(closingBalance),
		thresholdLabel: `Stay above ${formatGBP(thresholds.minCashBufferGbp)} (urgent below ${formatGBP(thresholds.criticalCashBufferGbp)} or under £0)`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/forecast',
		actionLabel: 'Open Cash Forecast',
		canAcknowledge: true
	});
}

// ============================================================================
// 11. Prime Cost = COGS + Labour % (Finance)
// ============================================================================

export function evaluatePrimeCostSignal(input: {
	periodKey: string;
	cogsPct: number;
	labourPct: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { periodKey, cogsPct, labourPct, thresholds } = input;
	const primeCostPct = round2(cogsPct + labourPct);

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `Food + staff costs over the last 12 months are ${formatPct(primeCostPct)} of sales (${formatPct(cogsPct)} stock + ${formatPct(labourPct)} wages) — under the ${formatPct(thresholds.primeCostCautionPct)} target.`;
	let actionPlan = 'No action needed.';

	if (primeCostPct > thresholds.primeCostCriticalPct) {
		severity = 'critical';
		triggerSummary = `Food + staff costs hit ${formatPct(primeCostPct)} of sales (${formatPct(cogsPct)} stock + ${formatPct(labourPct)} wages) — over the ${formatPct(thresholds.primeCostCriticalPct)} urgent limit.`;
		actionPlan =
			'Raise prices on low-margin menu items (+4–6%) and trim quiet-hour shifts on the rota (−5–10%).';
	} else if (primeCostPct > thresholds.primeCostCautionPct) {
		severity = 'caution';
		triggerSummary = `Food + staff costs are ${formatPct(primeCostPct)} of sales (${formatPct(cogsPct)} stock + ${formatPct(labourPct)} wages) — above the ${formatPct(thresholds.primeCostCautionPct)} target.`;
		actionPlan =
			'Check food and milk suppliers for price rises and match rota hours more closely to busiest sales hours.';
	}

	return makeSignal({
		id: 'prime_cost',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Food & Staff Costs Combined',
		metricValue: formatPct(primeCostPct),
		thresholdLabel: `Under ${formatPct(thresholds.primeCostCautionPct)} of sales (urgent over ${formatPct(thresholds.primeCostCriticalPct)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/drivers',
		actionLabel: 'Check Cost Breakdown',
		canAcknowledge: true
	});
}

// ============================================================================
// 12. Menu Margins Below Target (Finance)
// ============================================================================

export function evaluateMenuMarginsSignal(input: {
	periodKey: string;
	totalItems: number;
	belowTargetCount: number;
	severeBleedCount: number;
	avgGpPct: number;
	thresholds: AndonThresholds;
}): AndonSignal {
	const { periodKey, totalItems, belowTargetCount, severeBleedCount, avgGpPct, thresholds } = input;
	const belowShare = totalItems > 0 ? belowTargetCount / totalItems : 0;

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `All ${totalItems} menu items meet the ${formatPct(thresholds.menuTargetGpPct, 0)} profit margin target (average ${formatPct(avgGpPct)}).`;
	let actionPlan = 'No action needed.';

	if (totalItems > 0 && (severeBleedCount > 0 || belowShare > 0.25)) {
		severity = 'critical';
		triggerSummary = `${belowTargetCount} of ${totalItems} menu items are below the ${formatPct(thresholds.menuTargetGpPct, 0)} margin target (${severeBleedCount} below ${formatPct(Math.max(0, thresholds.menuTargetGpPct - 15), 0)}).`;
		actionPlan =
			'Increase prices on the lowest-margin items or adjust portion sizes and ingredient costs.';
	} else if (belowTargetCount > 0) {
		severity = 'caution';
		triggerSummary = `${belowTargetCount} of ${totalItems} menu items are below the ${formatPct(thresholds.menuTargetGpPct, 0)} margin target (average ${formatPct(avgGpPct)}).`;
		actionPlan = 'Check suggested price updates in Menu Margins before your next menu print.';
	}

	return makeSignal({
		id: 'menu_margins',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Menu Profit Margins',
		metricValue:
			belowTargetCount > 0
				? `${belowTargetCount}/${totalItems} Below Target`
				: `${formatPct(avgGpPct)} Avg Margin`,
		thresholdLabel: `Each item at least ${formatPct(thresholds.menuTargetGpPct, 0)} margin`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/menu',
		actionLabel: 'Review Menu Prices',
		canAcknowledge: true
	});
}

// ============================================================================
// 13. Supplier Price Creep (Finance)
// ============================================================================

export interface SupplierInvoiceEventInput {
	id: string;
	date: string;
	source: 'Bank' | 'WDB Goods' | 'Petty Cash';
	supplier: string;
	category: string;
	description: string;
	amount: number;
}

export interface SupplierScorecardRow {
	supplier: string;
	primarySource: string;
	category: string;
	totalSpend: number;
	invoiceCount: number;
	avgOrder: number;
	latestAmount: number;
	priorAvg: number;
	creepPct: number;
	latestDate: string;
}

export function computeSupplierScorecards(
	events: readonly SupplierInvoiceEventInput[]
): SupplierScorecardRow[] {
	const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
	const bySupplier = new Map<string, SupplierInvoiceEventInput[]>();
	for (const ev of sorted) {
		const list = bySupplier.get(ev.supplier) ?? [];
		list.push(ev);
		bySupplier.set(ev.supplier, list);
	}

	const scorecards: SupplierScorecardRow[] = [];
	for (const [supplier, list] of bySupplier.entries()) {
		const totalSpend = round2(list.reduce((s, e) => s + e.amount, 0));
		const invoiceCount = list.length;
		const avgOrder = invoiceCount > 0 ? round2(totalSpend / invoiceCount) : 0;
		const latest = list[list.length - 1];
		const recentSlice = list.slice(-Math.min(3, list.length));
		const priorSlice = list.slice(0, Math.max(0, list.length - recentSlice.length));
		const recentAvg =
			recentSlice.reduce((s, e) => s + e.amount, 0) / Math.max(1, recentSlice.length);
		const priorAvg =
			priorSlice.length > 0
				? round2(priorSlice.reduce((s, e) => s + e.amount, 0) / priorSlice.length)
				: avgOrder;
		const creepPct =
			priorAvg > 0 && priorSlice.length > 0 ? round2(((recentAvg - priorAvg) / priorAvg) * 100) : 0;

		scorecards.push({
			supplier,
			primarySource: latest.source,
			category: latest.category,
			totalSpend,
			invoiceCount,
			avgOrder,
			latestAmount: latest.amount,
			priorAvg,
			creepPct,
			latestDate: latest.date
		});
	}

	scorecards.sort((a, b) => b.totalSpend - a.totalSpend);
	return scorecards;
}

export function evaluateSupplierCreepSignal(input: {
	periodKey: string;
	scorecards: readonly SupplierScorecardRow[];
	thresholds: AndonThresholds;
}): AndonSignal {
	const { periodKey, scorecards, thresholds } = input;
	const eligible = scorecards.filter((s) => s.invoiceCount >= thresholds.supplierCreepMinInvoices);
	const criticalList = eligible.filter((s) => s.creepPct >= thresholds.supplierCreepCriticalPct);
	const cautionList = eligible.filter(
		(s) =>
			s.creepPct >= thresholds.supplierCreepCautionPct &&
			s.creepPct < thresholds.supplierCreepCriticalPct
	);

	let severity: AndonSeverity = 'ok';
	let triggerSummary = `No regular suppliers (${thresholds.supplierCreepMinInvoices}+ orders) have increased by ${thresholds.supplierCreepCautionPct}% or more.`;
	let actionPlan = 'No action needed.';

	if (criticalList.length > 0) {
		severity = 'critical';
		const top = [...criticalList].sort((a, b) => b.creepPct - a.creepPct)[0];
		triggerSummary = `${criticalList.length} supplier${criticalList.length === 1 ? ' is' : 's are'} up by ${thresholds.supplierCreepCriticalPct}%+ (highest: ${top.supplier} at +${top.creepPct.toFixed(1)}%).`;
		actionPlan =
			'Check recent invoices, get 2 competing wholesale quotes, and update affected ingredient costs in Menu Margins.';
	} else if (cautionList.length > 0) {
		severity = 'caution';
		const top = [...cautionList].sort((a, b) => b.creepPct - a.creepPct)[0];
		triggerSummary = `${cautionList.length} supplier${cautionList.length === 1 ? ' is' : 's are'} up ${thresholds.supplierCreepCautionPct}%–${thresholds.supplierCreepCriticalPct}% (highest: ${top.supplier} at +${top.creepPct.toFixed(1)}%).`;
		actionPlan = 'Check whether recent orders were simply larger or if unit prices went up.';
	}

	return makeSignal({
		id: 'supplier_creep',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Supplier Price Rises',
		metricValue:
			criticalList.length > 0
				? `${criticalList.length} Urgent`
				: cautionList.length > 0
					? `${cautionList.length} Rising`
					: '0 Alerts',
		thresholdLabel: `Under +${thresholds.supplierCreepCautionPct}% (urgent at +${thresholds.supplierCreepCriticalPct}%+, ${thresholds.supplierCreepMinInvoices}+ orders)`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/suppliers',
		actionLabel: 'Check Suppliers',
		canAcknowledge: true
	});
}

// ============================================================================
// 14. Debt Amortisation & APR (Finance)
// ============================================================================

export function evaluateDebtAmortisationSignal(input: {
	periodKey: string;
	totalDebt: number;
	weightedApr: number;
	monthsToPayoff: number | null;
	negativeAmortizationCreditors: readonly string[];
}): AndonSignal {
	const { periodKey, totalDebt, weightedApr, monthsToPayoff, negativeAmortizationCreditors } = input;

	let severity: AndonSeverity = 'ok';
	let triggerSummary =
		totalDebt > 0
			? `Loans are paying down on schedule (${monthsToPayoff ?? '—'} months to clear, ${formatPct(weightedApr)} average interest rate).`
			: 'No active company debt.';
	let actionPlan = 'No action needed.';

	if (negativeAmortizationCreditors.length > 0) {
		severity = 'critical';
		triggerSummary = `Monthly payment is smaller than the monthly interest on ${negativeAmortizationCreditors.join(', ')}.`;
		actionPlan =
			'Increase the monthly payment so the balance goes down, or ask the lender for a lower interest rate.';
	} else if (totalDebt > 0 && (weightedApr > 12 || monthsToPayoff === null)) {
		severity = 'caution';
		triggerSummary =
			monthsToPayoff === null
				? `Current debt (${formatGBP(totalDebt)}) will take more than 5 years to pay off at current monthly payments.`
				: `Average interest rate (${formatPct(weightedApr)}) is above 12%.`;
		actionPlan =
			'Put extra monthly repayment toward the highest-interest debt first, or look into refinancing.';
	}

	return makeSignal({
		id: 'debt_amortisation',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Loans & Interest',
		metricValue:
			negativeAmortizationCreditors.length > 0
				? `${negativeAmortizationCreditors.length} Growing`
				: monthsToPayoff !== null
					? `${monthsToPayoff} mo to clear`
					: '5+ yrs to clear',
		thresholdLabel: 'Payments beat interest · rate under 12% · clears within 5 years',
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/debt',
		actionLabel: 'Review Loans',
		canAcknowledge: true
	});
}

// ============================================================================
// 15. Books & Audit Integrity (Books)
// ============================================================================

export function evaluateBooksIntegritySignal(input: {
	periodKey: string;
	statementCount: number;
	allStatementsPennyExact: boolean;
	trialBalanceBalanced: boolean;
	failedChecks: number;
	warnChecks: number;
}): AndonSignal {
	const {
		periodKey,
		statementCount,
		allStatementsPennyExact,
		trialBalanceBalanced,
		failedChecks,
		warnChecks
	} = input;

	let severity: AndonSeverity = 'ok';
	const issues: string[] = [];

	if (!allStatementsPennyExact) issues.push('bank statement balances do not match');
	if (!trialBalanceBalanced) issues.push('accounts do not balance');
	if (failedChecks > 0) issues.push(`${failedChecks} failed bookkeeping check${failedChecks === 1 ? '' : 's'}`);

	if (issues.length > 0) {
		severity = 'critical';
	} else if (warnChecks > 0) {
		severity = 'caution';
	}

	return makeSignal({
		id: 'books_integrity',
		domain: 'books',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Bank & Accounts Match',
		metricValue:
			issues.length > 0
				? `${issues.length} Issue${issues.length === 1 ? '' : 's'}`
				: warnChecks > 0
					? `${warnChecks} Warning${warnChecks === 1 ? '' : 's'}`
					: `${statementCount} Statements Matched`,
		thresholdLabel: 'Statements match to the penny · accounts balanced · 0 failed checks',
		severity,
		triggerSummary:
			issues.length > 0
				? `Accounts mismatch found: ${issues.join(', ')}.`
				: warnChecks > 0
					? `${warnChecks} warning${warnChecks === 1 ? '' : 's'} in Accounting Books.`
					: `All ${statementCount} bank statements match to the penny and all bookkeeping checks pass.`,
		actionPlan:
			issues.length > 0
				? 'Fix the statement or balance mismatch before sharing or filing figures.'
				: warnChecks > 0
					? 'Review the warning items in Accounting Books.'
					: 'No action needed.',
		ownerRole: 'Owner / Admin',
		actionHref: !allStatementsPennyExact ? '/finance/audit' : '/finance/bookkeeping',
		actionLabel: !allStatementsPennyExact ? 'Open Statement Check' : 'Open Accounting Books',
		canAcknowledge: false
	});
}

// ============================================================================
// Resolution Overlay & Board Summarizer (Phase 4)
// ============================================================================

export function applyResolutionToSignal(
	signal: AndonSignal,
	resolution: AndonResolutionInfo | null,
	now: Date = new Date()
): AndonSignal {
	if (signal.severity === 'ok' || !resolution) {
		return { ...signal, effectiveSeverity: signal.severity, resolution: null };
	}

	// Escalation safeguard: a caution acknowledgement cannot silence a newly escalated critical breach
	if (resolution.severityAtLog === 'caution' && signal.severity === 'critical') {
		return {
			...signal,
			effectiveSeverity: 'critical',
			resolution
		};
	}

	// Snooze expiry safeguard
	if (resolution.status === 'snoozed' && resolution.snoozeUntil) {
		const until = new Date(resolution.snoozeUntil);
		if (!Number.isNaN(until.getTime()) && until.getTime() <= now.getTime()) {
			return {
				...signal,
				effectiveSeverity: signal.severity,
				resolution: null
			};
		}
	}

	return {
		...signal,
		effectiveSeverity: 'ok',
		resolution
	};
}

export interface AndonNavCount {
	critical: number;
	caution: number;
	total: number;
}

export interface AndonBoardSummary {
	critical: AndonSignal[];
	caution: AndonSignal[];
	acknowledged: AndonSignal[];
	ok: AndonSignal[];
	totalCritical: number;
	totalCaution: number;
	totalActive: number;
	totalControls: number;
	navCounts: Record<AndonNavSection, AndonNavCount>;
}

export function summarizeAndonBoard(signals: readonly AndonSignal[]): AndonBoardSummary {
	const critical: AndonSignal[] = [];
	const caution: AndonSignal[] = [];
	const acknowledged: AndonSignal[] = [];
	const ok: AndonSignal[] = [];

	const navCounts: Record<AndonNavSection, AndonNavCount> = {
		checks: { critical: 0, caution: 0, total: 0 },
		wdb: { critical: 0, caution: 0, total: 0 },
		rota: { critical: 0, caution: 0, total: 0 },
		training: { critical: 0, caution: 0, total: 0 },
		finance: { critical: 0, caution: 0, total: 0 }
	};

	for (const s of signals) {
		if (s.effectiveSeverity === 'critical') {
			critical.push(s);
			navCounts[s.navSection].critical += 1;
			navCounts[s.navSection].total += 1;
		} else if (s.effectiveSeverity === 'caution') {
			caution.push(s);
			navCounts[s.navSection].caution += 1;
			navCounts[s.navSection].total += 1;
		} else if (s.resolution !== null) {
			acknowledged.push(s);
		} else {
			ok.push(s);
		}
	}

	return {
		critical,
		caution,
		acknowledged,
		ok,
		totalCritical: critical.length,
		totalCaution: caution.length,
		totalActive: critical.length + caution.length,
		totalControls: signals.length,
		navCounts
	};
}
