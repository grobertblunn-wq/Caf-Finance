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
	let triggerSummary = `All ${totalUnits} cold units in CookSafe range (${amLogged}/${totalUnits} AM, ${pmLogged}/${totalUnits} PM logged).`;
	let actionPlan = 'Continue standard AM and PM temperature checks.';

	if (criticalCount > 0) {
		severity = 'critical';
		triggerSummary = `${criticalCount} critical HACCP limit breach${criticalCount === 1 ? '' : 'es'} today.`;
		actionPlan =
			'Move high-risk food to a compliant fridge, log HACCP Principle 5 corrective action, and recheck probe temp within 30 minutes (discard if >8°C for >4h).';
	} else if (cautionCount > 0) {
		severity = 'caution';
		triggerSummary = `${cautionCount} cold unit${cautionCount === 1 ? '' : 's'} above target band (in caution zone).`;
		actionPlan =
			'Check door seals, reduce door-open time, log corrective action, and recheck in 30 minutes.';
	} else if (totalUnits > 0 && amLogged < totalUnits) {
		severity = 'caution';
		triggerSummary = `AM cold storage check incomplete (${amLogged}/${totalUnits} units logged today).`;
		actionPlan = 'Log remaining AM fridge & freezer temperatures immediately.';
	} else if (!weekVerified) {
		severity = 'caution';
		triggerSummary = 'Weekly EHO cold storage sheet awaiting manager verification.';
		actionPlan = 'Review weekly temp log, confirm probe calibration, and sign off the sheet.';
	}

	return makeSignal({
		id: 'cold_storage_temps',
		domain: 'safety',
		navSection: 'checks',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Cold Storage & HACCP',
		metricValue:
			criticalCount > 0 || cautionCount > 0
				? `${criticalCount + cautionCount} Alert${criticalCount + cautionCount === 1 ? '' : 's'}`
				: `AM ${amLogged}/${totalUnits} · PM ${pmLogged}/${totalUnits}`,
		thresholdLabel: '0 alerts · 100% AM/PM logged & weekly verified',
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: criticalCount > 0 || (totalUnits > 0 && amLogged < totalUnits) ? 'Staff' : 'Branch Manager',
		actionHref: '/fridge',
		actionLabel: 'Open Cold Storage',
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
			? `All ${completedTodayCount}/${totalActiveTemplates} recurring checks completed and verified.`
			: 'No active check templates scheduled.';
	let actionPlan = 'No action required.';

	if (reworkCount > 0) {
		severity = 'critical';
		triggerSummary = `${reworkCount} task${reworkCount === 1 ? ' requires' : 's require'} rework after inspection.`;
		actionPlan = 'Review inspector notes on /checks, redo the task, and resubmit for inspection.';
	} else if (attentionCount > 0) {
		severity = 'critical';
		triggerSummary = `${attentionCount} shift check${attentionCount === 1 ? '' : 's'} logged caution or fail today.`;
		actionPlan =
			'Inspect the failed check item, verify corrective action is completed, and re-log once safe.';
	} else if (totalActiveTemplates > 0 && completedTodayCount < totalActiveTemplates) {
		severity = 'caution';
		const remaining = totalActiveTemplates - completedTodayCount;
		triggerSummary = `${remaining} recurring check${remaining === 1 ? '' : 's'} still pending today (${completedTodayCount}/${totalActiveTemplates}).`;
		actionPlan = 'Complete outstanding opening, mid-shift, or closing checks before shift end.';
	} else if (awaitingInspectionCount > 0 || pendingVerificationCount > 0) {
		severity = 'caution';
		const count = awaitingInspectionCount > 0 ? awaitingInspectionCount : pendingVerificationCount;
		triggerSummary = `${count} completed task${count === 1 ? '' : 's'} awaiting inspection sign-off.`;
		actionPlan = 'Review queued tasks on /checks (Inspections tab) and record verdict.';
	}

	return makeSignal({
		id: 'shift_checks',
		domain: 'safety',
		navSection: 'checks',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Recurring Shift Checks',
		metricValue: `${completedTodayCount}/${totalActiveTemplates} Done`,
		thresholdLabel: '100% completed · 0 attention · verified',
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
		actionLabel: 'Open Checks',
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
	let triggerSummary = `${verifiedCount}/${totalSignoffs} staff compliance declarations valid and verified.`;
	let actionPlan = 'No action required.';

	if (expiredCount > 0) {
		severity = 'critical';
		triggerSummary = `${expiredCount} staff compliance certification${expiredCount === 1 ? ' has' : 's have'} expired.`;
		actionPlan =
			'Have affected staff retake handbook quizzes and submit a fresh declaration before their next shift.';
	} else if (expiringSoonCount > 0 || pendingCount > 0) {
		severity = 'caution';
		const parts: string[] = [];
		if (pendingCount > 0) parts.push(`${pendingCount} awaiting manager verification`);
		if (expiringSoonCount > 0)
			parts.push(`${expiringSoonCount} expiring within ${thresholds.certExpiringSoonDays} days`);
		triggerSummary = `${parts.join(' · ')}.`;
		actionPlan =
			pendingCount > 0
				? 'Verify pending staff declarations and schedule renewals for expiring certifications.'
				: 'Schedule refresher training & re-declaration before expiry.';
	}

	return makeSignal({
		id: 'staff_certifications',
		domain: 'compliance',
		navSection: 'training',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Staff Certifications',
		metricValue:
			expiredCount > 0
				? `${expiredCount} Expired`
				: pendingCount > 0
					? `${pendingCount} Pending`
					: expiringSoonCount > 0
						? `${expiringSoonCount} Expiring`
						: `${verifiedCount}/${totalSignoffs} Valid`,
		thresholdLabel: `0 expired · renew <${thresholds.certExpiringSoonDays}d`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/training?tab=certifications',
		actionLabel: 'Review Certifications',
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
		? `Cash banked aligns with expected till cash within ±${formatGBP(thresholds.cashVarianceCautionGbp)}.`
		: 'No sales recorded yet for this week.';
	let actionPlan = 'No action required.';

	if (hasSales && absVar >= thresholds.cashVarianceCriticalGbp) {
		severity = 'critical';
		triggerSummary =
			cashVariance < 0
				? `Cash shortage of ${formatGBP(absVar)} exceeds critical threshold (${formatGBP(thresholds.cashVarianceCriticalGbp)}).`
				: `Cash overage of ${formatGBP(absVar)} exceeds critical threshold (${formatGBP(thresholds.cashVarianceCriticalGbp)}).`;
		actionPlan =
			'Recount safe & till floats immediately, verify PDQ card settlement batch, and inspect petty cash receipts before banking.';
	} else if (hasSales && absVar >= thresholds.cashVarianceCautionGbp) {
		severity = 'caution';
		triggerSummary = `Till cash variance of ${formatGBP(cashVariance, { signed: true })} exceeds ±${formatGBP(thresholds.cashVarianceCautionGbp)} tolerance.`;
		actionPlan =
			'Check till Z-read, unlogged petty cash slips, and voucher redemptions before signing off week.';
	}

	return makeSignal({
		id: 'wdb_cash_variance',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Till Cash Variance',
		metricValue: hasSales ? formatGBP(cashVariance, { signed: true }) : 'No Sales',
		thresholdLabel: `±${formatGBP(thresholds.cashVarianceCautionGbp)} (crit ±${formatGBP(thresholds.cashVarianceCriticalGbp)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Reconcile Cash-Up',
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
	categoryDelta: number;
	hourlyDelta: number;
	hasCategoryData: boolean;
	hasHourlyData: boolean;
}): AndonSignal {
	const {
		branchId,
		periodKey,
		unclassifiedPettyCash,
		categoryDelta,
		hourlyDelta,
		hasCategoryData,
		hasHourlyData
	} = input;

	const catOff = hasCategoryData && Math.abs(categoryDelta) >= 0.01;
	const hrOff = hasHourlyData && Math.abs(hourlyDelta) >= 0.01;
	const issues: string[] = [];
	if (unclassifiedPettyCash > 0) {
		issues.push(`${unclassifiedPettyCash} untagged petty cash receipt${unclassifiedPettyCash === 1 ? '' : 's'}`);
	}
	if (catOff) issues.push(`Category Δ ${formatGBP(categoryDelta, { signed: true })}`);
	if (hrOff) issues.push(`Hourly Δ ${formatGBP(hourlyDelta, { signed: true })}`);

	const severity: AndonSeverity = issues.length > 0 ? 'caution' : 'ok';

	return makeSignal({
		id: 'wdb_hygiene',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Trading Book Hygiene',
		metricValue: issues.length === 0 ? 'Clean' : `${issues.length} Issue${issues.length === 1 ? '' : 's'}`,
		thresholdLabel: '0 untagged receipts · £0.00 cross-check Δ',
		severity,
		triggerSummary:
			issues.length > 0
				? `${issues.join(' · ')} — distorts True Food GP% and sales analysis.`
				: 'Petty cash tagged and category/hourly breakdowns balance to Gross Sales.',
		actionPlan:
			issues.length > 0
				? 'Tag Food Stock (Yes/No) on petty cash items and align Category & Hourly tabs with Z-read Gross Sales.'
				: 'No action required.',
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Fix Trading Entries',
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
		? `True Food & Drink GP% (${formatPct(foodGpPct)}) meets or exceeds ${formatPct(thresholds.foodGpCautionPct)} target.`
		: 'No net sales logged yet for this week.';
	let actionPlan = 'No action required.';

	if (hasSales && foodGpPct < thresholds.foodGpCriticalPct) {
		severity = 'critical';
		triggerSummary = `Food & Drink GP% dropped to ${formatPct(foodGpPct)} (below critical ${formatPct(thresholds.foodGpCriticalPct)} floor).`;
		actionPlan =
			'Verify opening/closing stock counts, audit Goods Received invoices for price spikes, and review wastage/unlogged drinks.';
	} else if (hasSales && foodGpPct < thresholds.foodGpCautionPct) {
		severity = 'caution';
		triggerSummary = `Food & Drink GP% is ${formatPct(foodGpPct)} (below ${formatPct(thresholds.foodGpCautionPct)} target).`;
		actionPlan =
			'Check closing stock valuation, portion control, and recent supplier cost increases.';
	}

	return makeSignal({
		id: 'wdb_food_gp',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'True Food & Drink GP%',
		metricValue: hasSales ? formatPct(foodGpPct) : 'No Sales',
		thresholdLabel: `≥ ${formatPct(thresholds.foodGpCautionPct, 0)} (crit <${formatPct(thresholds.foodGpCriticalPct, 0)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Inspect Stock & GP',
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
	let triggerSummary = `Wastage is ${formatPct(pct)} of gross sales (${formatGBP(wastageSalesVal)}).`;
	let actionPlan = 'No action required.';

	if (grossSales > 0 && pct > thresholds.wastageCriticalPct) {
		severity = 'critical';
		triggerSummary = `Wastage hit ${formatPct(pct)} (${formatGBP(wastageSalesVal)}) — exceeds critical ${formatPct(thresholds.wastageCriticalPct)} cap.`;
		actionPlan =
			'Audit top wasted SKUs, cut afternoon bake/prep par levels immediately, and tighten FIFO stock rotation.';
	} else if (grossSales > 0 && pct > thresholds.wastageCautionPct) {
		severity = 'caution';
		triggerSummary = `Wastage is ${formatPct(pct)} (${formatGBP(wastageSalesVal)}) — above ${formatPct(thresholds.wastageCautionPct)} target.`;
		actionPlan = 'Review high-waste categories and adjust next-week pastry/deli ordering.';
	}

	return makeSignal({
		id: 'wdb_wastage',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Wastage Rate',
		metricValue: grossSales > 0 ? formatPct(pct) : formatGBP(wastageSalesVal),
		thresholdLabel: `≤ ${formatPct(thresholds.wastageCautionPct)} (crit >${formatPct(thresholds.wastageCriticalPct)})`,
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
	let triggerSummary = `Refunds at ${formatPct(pct)} of gross sales (${refundCount} refunds, ${formatGBP(refundValue)}).`;
	let actionPlan = 'No action required.';

	if (grossSales > 0 && pct > thresholds.refundCriticalPct) {
		severity = 'critical';
		triggerSummary = `Refund rate reached ${formatPct(pct)} (${formatGBP(refundValue)}) — exceeds critical ${formatPct(thresholds.refundCriticalPct)} limit.`;
		actionPlan =
			'Audit till refund reasons & staff IDs, verify card terminal reversals, and retrain on order accuracy.';
	} else if (grossSales > 0 && pct > thresholds.refundCautionPct) {
		severity = 'caution';
		triggerSummary = `Refund rate is ${formatPct(pct)} (${formatGBP(refundValue)}) — above ${formatPct(thresholds.refundCautionPct)} target.`;
		actionPlan = 'Spot-check refund log entries for recurring quality or till-entry errors.';
	}

	return makeSignal({
		id: 'wdb_refunds',
		domain: 'trading',
		navSection: 'wdb',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Refunds Rate',
		metricValue: grossSales > 0 ? formatPct(pct) : formatGBP(refundValue),
		thresholdLabel: `≤ ${formatPct(thresholds.refundCautionPct)} (crit >${formatPct(thresholds.refundCriticalPct)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Branch Manager',
		actionHref: '/wdb',
		actionLabel: 'Audit Refunds',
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
			`Sales/Op Hr (${formatGBP(salesPerManHr)}/hr) below critical ${formatGBP(thresholds.salesPerManHrCriticalGbp)}/hr`
		);
	} else if (hasEfficiency && salesPerManHr < thresholds.salesPerManHrCautionGbp) {
		severity = 'caution';
		reasons.push(
			`Sales/Op Hr (${formatGBP(salesPerManHr)}/hr) below ${formatGBP(thresholds.salesPerManHrCautionGbp)}/hr target`
		);
	}

	if (hrsVar > thresholds.rotaHoursOverCriticalHrs) {
		severity = 'critical';
		reasons.push(`Actual rota +${hrsVar.toFixed(1)}h over forecast`);
	} else if (hrsVar > thresholds.rotaHoursOverCautionHrs) {
		if (severity === 'ok') severity = 'caution';
		reasons.push(`Actual rota +${hrsVar.toFixed(1)}h over forecast`);
	}

	return makeSignal({
		id: 'rota_labour',
		domain: 'labour',
		navSection: 'rota',
		scope: 'branch',
		branchId,
		periodKey,
		title: 'Rota Hours & Sales/Man-Hr',
		metricValue: hasEfficiency
			? `${formatGBP(salesPerManHr)}/hr`
			: `${actualHrs.toFixed(1)}h vs ${forecastHrs.toFixed(1)}h`,
		thresholdLabel: `≥ ${formatGBP(thresholds.salesPerManHrCautionGbp)}/hr · ≤ +${thresholds.rotaHoursOverCautionHrs}h var`,
		severity,
		triggerSummary:
			reasons.length > 0
				? `${reasons.join(' · ')}.`
				: hasEfficiency
					? `${formatGBP(salesPerManHr)}/hr operational productivity and ${hrsVar >= 0 ? '+' : ''}${hrsVar.toFixed(1)}h rota variance within control.`
					: `${actualHrs.toFixed(1)}h actual vs ${forecastHrs.toFixed(1)}h forecast within tolerance.`,
		actionPlan:
			severity === 'ok'
				? 'No action required.'
				: 'Trim low-volume shoulder-hour shifts on next week’s rota and review early-close staffing.',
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
	let triggerSummary = `Reconciled cash (${formatGBP(closingBalance)})${lowestForecastTrough !== null ? ` and 12M forecast trough (${formatGBP(lowestForecastTrough)})` : ''} stay above ${formatGBP(thresholds.minCashBufferGbp)} buffer.`;
	let actionPlan = 'No action required.';

	const troughIsNegative = lowestForecastTrough !== null && lowestForecastTrough < 0;
	const troughBelowBuffer =
		lowestForecastTrough !== null && lowestForecastTrough < thresholds.minCashBufferGbp;

	if (closingBalance < thresholds.criticalCashBufferGbp || troughIsNegative) {
		severity = 'critical';
		triggerSummary = troughIsNegative
			? `12M forecast projects cash trough of ${formatGBP(lowestForecastTrough ?? 0)}${lowestTroughMonth ? ` in ${lowestTroughMonth}` : ''}.`
			: `Reconciled bank balance (${formatGBP(closingBalance)}) is below critical ${formatGBP(thresholds.criticalCashBufferGbp)} floor.`;
		actionPlan =
			'Freeze non-essential capex, model rota/COGS/director-draw levers in 12M Forecast, and protect VAT/rent quarter reserves.';
	} else if (closingBalance < thresholds.minCashBufferGbp || troughBelowBuffer) {
		severity = 'caution';
		triggerSummary =
			closingBalance < thresholds.minCashBufferGbp
				? `Reconciled cash (${formatGBP(closingBalance)}) is below ${formatGBP(thresholds.minCashBufferGbp)} target buffer.`
				: `12M forecast dips to ${formatGBP(lowestForecastTrough ?? 0)}${lowestTroughMonth ? ` (${lowestTroughMonth})` : ''} — below ${formatGBP(thresholds.minCashBufferGbp)} buffer.`;
		actionPlan =
			'Review quarterly rent/HMRC timing in 12M Forecast and tighten weekly COGS & rota discipline.';
	}

	return makeSignal({
		id: 'cash_runway',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Cash Buffer & 12M Runway',
		metricValue:
			lowestForecastTrough !== null && lowestForecastTrough < closingBalance
				? `Trough ${formatGBP(lowestForecastTrough)}`
				: formatGBP(closingBalance),
		thresholdLabel: `≥ ${formatGBP(thresholds.minCashBufferGbp)} (crit <${formatGBP(thresholds.criticalCashBufferGbp)} / <£0 trough)`,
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
	let triggerSummary = `TTM Prime Cost is ${formatPct(primeCostPct)} (${formatPct(cogsPct)} COGS + ${formatPct(labourPct)} Labour) — below ${formatPct(thresholds.primeCostCautionPct)} rule.`;
	let actionPlan = 'No action required.';

	if (primeCostPct > thresholds.primeCostCriticalPct) {
		severity = 'critical';
		triggerSummary = `Prime Cost hit ${formatPct(primeCostPct)} (${formatPct(cogsPct)} COGS + ${formatPct(labourPct)} Labour) — exceeds critical ${formatPct(thresholds.primeCostCriticalPct)} ceiling.`;
		actionPlan =
			'Execute dual turnaround: reprice below-target menu items (+4–6%) and trim unproductive shoulder-hour rota shifts (−5–10%).';
	} else if (primeCostPct > thresholds.primeCostCautionPct) {
		severity = 'caution';
		triggerSummary = `Prime Cost is ${formatPct(primeCostPct)} (${formatPct(cogsPct)} COGS + ${formatPct(labourPct)} Labour) — above ${formatPct(thresholds.primeCostCautionPct)} target.`;
		actionPlan =
			'Audit top food/milk supplier creep and tighten rota hours against hourly sales heatmap.';
	}

	return makeSignal({
		id: 'prime_cost',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Prime Cost (COGS + Labour)',
		metricValue: formatPct(primeCostPct),
		thresholdLabel: `≤ ${formatPct(thresholds.primeCostCautionPct)} (crit >${formatPct(thresholds.primeCostCriticalPct)})`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/drivers',
		actionLabel: 'Inspect Cost Drivers',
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
	let triggerSummary = `All ${totalItems} active menu items meet the ${formatPct(thresholds.menuTargetGpPct, 0)} GP target (avg ${formatPct(avgGpPct)}).`;
	let actionPlan = 'No action required.';

	if (totalItems > 0 && (severeBleedCount > 0 || belowShare > 0.25)) {
		severity = 'critical';
		triggerSummary = `${belowTargetCount}/${totalItems} menu items are below ${formatPct(thresholds.menuTargetGpPct, 0)} GP (${severeBleedCount} below ${formatPct(Math.max(0, thresholds.menuTargetGpPct - 15), 0)}).`;
		actionPlan =
			'Reprice worst-margin items toward suggested net-of-VAT price or re-engineer portion/ingredient specs.';
	} else if (belowTargetCount > 0) {
		severity = 'caution';
		triggerSummary = `${belowTargetCount}/${totalItems} menu items sit below ${formatPct(thresholds.menuTargetGpPct, 0)} GP target (avg ${formatPct(avgGpPct)}).`;
		actionPlan = 'Review suggested repricing in Menu & Margins before next print run.';
	}

	return makeSignal({
		id: 'menu_margins',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Menu Margin Health',
		metricValue:
			belowTargetCount > 0
				? `${belowTargetCount}/${totalItems} Below Target`
				: `${formatPct(avgGpPct)} Avg GP`,
		thresholdLabel: `Items ≥ ${formatPct(thresholds.menuTargetGpPct, 0)} GP`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/menu',
		actionLabel: 'Reprice Menu Items',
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
	let triggerSummary = `No tracked suppliers (≥${thresholds.supplierCreepMinInvoices} orders) show ≥+${thresholds.supplierCreepCautionPct}% order inflation.`;
	let actionPlan = 'No action required.';

	if (criticalList.length > 0) {
		severity = 'critical';
		const top = [...criticalList].sort((a, b) => b.creepPct - a.creepPct)[0];
		triggerSummary = `${criticalList.length} supplier${criticalList.length === 1 ? '' : 's'} ≥+${thresholds.supplierCreepCriticalPct}% (led by ${top.supplier} at +${top.creepPct.toFixed(1)}%).`;
		actionPlan =
			'Pull invoice timeline, request 2 competing wholesale quotes, and update affected Menu ingredient costs.';
	} else if (cautionList.length > 0) {
		severity = 'caution';
		const top = [...cautionList].sort((a, b) => b.creepPct - a.creepPct)[0];
		triggerSummary = `${cautionList.length} supplier${cautionList.length === 1 ? '' : 's'} between +${thresholds.supplierCreepCautionPct}% and +${thresholds.supplierCreepCriticalPct}% (top: ${top.supplier} +${top.creepPct.toFixed(1)}%).`;
		actionPlan = 'Inspect recent order basket vs unit price increases in Supplier Timeline.';
	}

	return makeSignal({
		id: 'supplier_creep',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Supplier Price Creep',
		metricValue:
			criticalList.length > 0
				? `${criticalList.length} Critical`
				: cautionList.length > 0
					? `${cautionList.length} Caution`
					: '0 Alerts',
		thresholdLabel: `< +${thresholds.supplierCreepCautionPct}% (crit ≥+${thresholds.supplierCreepCriticalPct}%, ≥${thresholds.supplierCreepMinInvoices} orders)`,
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/suppliers',
		actionLabel: 'Inspect Suppliers',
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
			? `Debt schedule amortising cleanly (${monthsToPayoff ?? '—'} mo payoff, ${formatPct(weightedApr)} avg APR).`
			: 'No active company debt balance.';
	let actionPlan = 'No action required.';

	if (negativeAmortizationCreditors.length > 0) {
		severity = 'critical';
		triggerSummary = `Monthly payment does not cover interest on ${negativeAmortizationCreditors.join(', ')}.`;
		actionPlan =
			'Increase monthly payment above interest floor or negotiate APR reduction immediately.';
	} else if (totalDebt > 0 && (weightedApr > 12 || monthsToPayoff === null)) {
		severity = 'caution';
		triggerSummary =
			monthsToPayoff === null
				? `Active debt (${formatGBP(totalDebt)}) does not clear within 60-month horizon at current minimum payments.`
				: `Weighted APR (${formatPct(weightedApr)}) exceeds 12% threshold.`;
		actionPlan =
			'Allocate extra monthly Avalanche budget toward highest-APR facility or refinance.';
	}

	return makeSignal({
		id: 'debt_amortisation',
		domain: 'finance',
		navSection: 'finance',
		scope: 'company',
		branchId: 'company',
		periodKey,
		title: 'Debt Interest & Repayment',
		metricValue:
			negativeAmortizationCreditors.length > 0
				? `${negativeAmortizationCreditors.length} Interest Uncovered`
				: monthsToPayoff !== null
					? `${monthsToPayoff}m Payoff`
					: '60m+ Horizon',
		thresholdLabel: 'Payments cover interest · APR ≤ 12% · ≤ 60m payoff',
		severity,
		triggerSummary,
		actionPlan,
		ownerRole: 'Owner / Admin',
		actionHref: '/finance/debt',
		actionLabel: 'Review Debt Schedule',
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

	if (!allStatementsPennyExact) issues.push('bank statement penny/chain break');
	if (!trialBalanceBalanced) issues.push('Trial Balance out of balance');
	if (failedChecks > 0) issues.push(`${failedChecks} failed GL check${failedChecks === 1 ? '' : 's'}`);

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
		title: 'Books & Reconciliation Integrity',
		metricValue:
			issues.length > 0
				? `${issues.length} Break${issues.length === 1 ? '' : 's'}`
				: warnChecks > 0
					? `${warnChecks} Warn`
					: `${statementCount} Stmts Exact`,
		thresholdLabel: '100% penny exact · TB balanced · 0 failed checks',
		severity,
		triggerSummary:
			issues.length > 0
				? `Accounting integrity break detected: ${issues.join(', ')}.`
				: warnChecks > 0
					? `${warnChecks} verification check warning${warnChecks === 1 ? '' : 's'} in Double-Entry Books.`
					: `${statementCount} statements penny-exact, Trial Balance balanced, and GL checks passing.`,
		actionPlan:
			issues.length > 0
				? 'Do not publish figures until statement chain and Trial Balance equilibrium are reconciled.'
				: warnChecks > 0
					? 'Inspect WARN items in Double-Entry Books verification tab.'
					: 'No action required.',
		ownerRole: 'Owner / Admin',
		actionHref: !allStatementsPennyExact ? '/finance/audit' : '/finance/bookkeeping',
		actionLabel: !allStatementsPennyExact ? 'Open Audit Register' : 'Open Books Verification',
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
