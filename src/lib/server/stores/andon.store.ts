import { error } from '@sveltejs/kit';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
	applyResolutionToSignal,
	computeSupplierScorecards,
	evaluateCashRunwaySignal,
	evaluateCashVarianceSignal,
	evaluateCertificationsSignal,
	evaluateColdStorageSignal,
	evaluateDebtAmortisationSignal,
	evaluateFoodGpSignal,
	evaluateBooksIntegritySignal,
	evaluateMenuMarginsSignal,
	evaluatePrimeCostSignal,
	evaluateRefundsSignal,
	evaluateRotaLabourSignal,
	evaluateShiftChecksSignal,
	evaluateSupplierCreepSignal,
	evaluateWastageSignal,
	evaluateWdbHygieneSignal,
	mergeAndonThresholds,
	summarizeAndonBoard,
	type AndonBoardSummary,
	type AndonResolutionInfo,
	type AndonResolutionStatus,
	type AndonSignal,
	type AndonThresholds,
	type SupplierInvoiceEventInput
} from '#lib/domain/andon';
import {
	computeMenuMargins,
	parseNumeric,
	round2,
	simulateDebtPayoff,
	snapToMondayISO,
	snapToSundayISO,
	sumDayNumbers
} from '#lib/domain/calculations';
import type { BranchId } from '#lib/domain/types';
import { getAllowedFinanceTabs, hasPermission } from '#lib/permissions';
import { assertStoreAccess } from '#lib/server/auth/guards';
import { db, schema, type AndonResolutionRow } from '#lib/server/db';
import {
	DEFAULT_FORECAST_LEVERS,
	computeForecastProjection,
	type ForecastBaseMonth,
	type ForecastLevers
} from '../../../routes/finance/finance-meta';
import { writeAuditLog } from './audit';
import * as checksStore from './checks.store';
import * as fridgeStore from './fridge.store';
import * as hsStore from './hs.store';
import * as settingsStore from './settings.store';
import type { StoreActor } from './types';
import * as wdbStore from './wdb.store';

export interface AndonBoardData {
	thresholds: AndonThresholds;
	signals: AndonSignal[];
	board: AndonBoardSummary;
	fridgeAlertCount: number;
}

export interface ResolveAndonSignalInput {
	signalId: string;
	branchId: string;
	periodKey: string;
	status: AndonResolutionStatus;
	severityAtLog: 'caution' | 'critical';
	actionTaken: string;
	ownerName?: string;
	snoozeDays?: number;
}

const PARTIAL_TTM_MONTHS = new Set(['2025-10', '2026-11']);

function toResolutionInfo(row: AndonResolutionRow): AndonResolutionInfo {
	return {
		id: row.id,
		status:
			row.status === 'resolved' || row.status === 'snoozed' ? row.status : 'acknowledged',
		severityAtLog: row.severityAtLog === 'critical' ? 'critical' : 'caution',
		actionTaken: row.actionTaken,
		ownerName: row.ownerName,
		snoozeUntil: row.snoozeUntil ? row.snoozeUntil.toISOString() : null,
		loggedByName: row.loggedByName,
		updatedAt: row.updatedAt.toISOString()
	};
}

export async function getAndonBoard(
	actor: StoreActor,
	branchId: BranchId
): Promise<AndonBoardData> {
	assertStoreAccess(actor, { resource: 'andon', action: 'read' });

	const todayIso = new Date().toISOString().slice(0, 10);
	const weekCommencing = snapToMondayISO(todayIso);
	const currentSunday = snapToSundayISO(todayIso);

	const canFridge = Boolean(branchId) && hasPermission(actor, 'fridge', 'read');
	const canChecks = Boolean(branchId) && hasPermission(actor, 'checks', 'read');
	const canSignoff = Boolean(branchId) && hasPermission(actor, 'signoff', 'read');
	const canWdb = Boolean(branchId) && hasPermission(actor, 'wdb', 'read');
	const canRota = Boolean(branchId) && hasPermission(actor, 'rota', 'view');

	const canFinPnl = hasPermission(actor, 'finance', 'pnl');
	const canFinForecast = hasPermission(actor, 'finance', 'forecast');
	const canFinDrivers = hasPermission(actor, 'finance', 'drivers');
	const canFinMenu = hasPermission(actor, 'finance', 'menu');
	const canFinSuppliers = hasPermission(actor, 'finance', 'suppliers');
	const canFinDebt = hasPermission(actor, 'finance', 'debt');
	const canFinAudit = hasPermission(actor, 'finance', 'audit');
	const canFinBookkeeping = hasPermission(actor, 'finance', 'bookkeeping');
	const canFinWdbAnalytics = hasPermission(actor, 'finance', 'wdbAnalytics');

	const needBankStatements = canFinPnl || canFinForecast || canFinAudit;
	const needBankTransactions = canFinDrivers || canFinSuppliers;
	const needDebts = canFinDebt || canFinForecast;

	const [
		orgSettings,
		fridgeSummary,
		fridgeWeek,
		checksDashboard,
		signoffs,
		latestWdbRow,
		bankStatements,
		bankTransactions,
		forecastMonths,
		debts,
		menuItems,
		goodsRows,
		pettyCashRows,
		verificationChecks,
		tbAgg,
		resolutions
	] = await Promise.all([
		settingsStore.getOrganisationSettings(),
		canFridge ? fridgeStore.getTodayFridgeSummary(actor, branchId) : Promise.resolve(null),
		canFridge ? fridgeStore.getFridgeWeekData(actor, branchId, weekCommencing) : Promise.resolve(null),
		canChecks ? checksStore.getChecksDashboard(actor, branchId, todayIso) : Promise.resolve(null),
		canSignoff ? hsStore.listSignoffs(actor, branchId) : Promise.resolve([]),
		canWdb ? wdbStore.getLatestWdbSummaryForHome(actor, branchId) : Promise.resolve(null),
		needBankStatements
			? db.select().from(schema.bankStatements).orderBy(asc(schema.bankStatements.periodStart))
			: Promise.resolve([]),
		needBankTransactions
			? db
					.select()
					.from(schema.bankTransactions)
					.orderBy(asc(schema.bankTransactions.txnDate), asc(schema.bankTransactions.externalTxnId))
			: Promise.resolve([]),
		canFinForecast
			? db.select().from(schema.forecastMonths).orderBy(asc(schema.forecastMonths.month))
			: Promise.resolve([]),
		needDebts ? db.select().from(schema.companyDebts) : Promise.resolve([]),
		canFinMenu
			? db.select().from(schema.menuItems).where(eq(schema.menuItems.active, true))
			: Promise.resolve([]),
		canFinSuppliers ? db.select().from(schema.wdbGoodsReceived) : Promise.resolve([]),
		canFinSuppliers && canFinWdbAnalytics
			? db.select().from(schema.wdbPettyCash)
			: Promise.resolve([]),
		canFinBookkeeping || canFinAudit
			? db.select().from(schema.verificationChecks)
			: Promise.resolve([]),
		canFinBookkeeping
			? db
					.select({
						debitPence: sql<number>`coalesce(sum(${schema.journalLines.debitPence}), 0)::int`,
						creditPence: sql<number>`coalesce(sum(${schema.journalLines.creditPence}), 0)::int`
					})
					.from(schema.journalLines)
					.innerJoin(
						schema.journalEntries,
						eq(schema.journalLines.journalEntryId, schema.journalEntries.id)
					)
					.where(inArray(schema.journalEntries.book, ['accrual', 'both']))
			: Promise.resolve([]),
		db
			.select()
			.from(schema.andonResolutions)
			.where(
				branchId
					? inArray(schema.andonResolutions.branchId, [branchId, 'company'])
					: eq(schema.andonResolutions.branchId, 'company')
			)
			.catch(() => [] as AndonResolutionRow[])
	]);

	const thresholds = mergeAndonThresholds(orgSettings.andonThresholds);
	const rawSignals: AndonSignal[] = [];

	// 1. Cold Storage & HACCP
	if (fridgeSummary) {
		rawSignals.push(
			evaluateColdStorageSignal({
				branchId,
				periodKey: todayIso,
				totalUnits: fridgeSummary.totalUnits,
				amLogged: fridgeSummary.amLogged,
				pmLogged: fridgeSummary.pmLogged,
				criticalCount: fridgeSummary.criticalCount,
				cautionCount: fridgeSummary.cautionCount,
				weekVerified: Boolean(fridgeWeek?.verification)
			})
		);
	}

	// 2. Recurring Shift Checks
	if (checksDashboard) {
		rawSignals.push(
			evaluateShiftChecksSignal({
				branchId,
				periodKey: todayIso,
				totalActiveTemplates: checksDashboard.summary.totalActiveTemplates,
				completedTodayCount: checksDashboard.summary.completedTodayCount,
				pendingVerificationCount: checksDashboard.summary.pendingVerificationCount,
				attentionCount: checksDashboard.summary.attentionCount,
				reworkCount: checksDashboard.summary.reworkCount,
				awaitingInspectionCount: checksDashboard.summary.awaitingInspectionCount
			})
		);
	}

	// 3. Staff Certifications
	if (canSignoff) {
		const nowMs = Date.now();
		const validityMs = Math.max(30, orgSettings.certificationValidityDays) * 86_400_000;
		const soonMs = thresholds.certExpiringSoonDays * 86_400_000;
		let verifiedCount = 0;
		let pendingCount = 0;
		let expiringSoonCount = 0;
		let expiredCount = 0;

		for (const row of signoffs) {
			if (!row.verifiedAt) {
				pendingCount++;
				continue;
			}
			verifiedCount++;
			const exp = row.expiresAt ?? new Date(row.declaredAt.getTime() + validityMs);
			const rem = exp.getTime() - nowMs;
			if (rem <= 0) expiredCount++;
			else if (rem <= soonMs) expiringSoonCount++;
		}

		rawSignals.push(
			evaluateCertificationsSignal({
				branchId,
				periodKey: todayIso.slice(0, 7),
				totalSignoffs: signoffs.length,
				verifiedCount,
				pendingCount,
				expiringSoonCount,
				expiredCount,
				thresholds
			})
		);
	}

	// 4–9. WDB Trading & Rota Signals
	let latestWdbDetail: Awaited<ReturnType<typeof wdbStore.getWdbWeekDetail>> | null = null;
	if (canWdb && latestWdbRow) {
		latestWdbDetail = await wdbStore.getWdbWeekDetail(actor, branchId, latestWdbRow.weekEnding);
	}

	if (canWdb) {
		if (latestWdbDetail) {
			const c = latestWdbDetail.computed;
			const periodKey = latestWdbDetail.week.weekEnding;
			const hasSales = c.grossSales > 0;
			const categoryDelta = sumDayNumbers(c.daily.categoryCheck);
			const hourlyDelta = sumDayNumbers(c.daily.hourlyCheck);
			const hasCategoryData = Math.abs(categoryDelta + c.grossSales) > 0.01;
			const hasHourlyData = Math.abs(hourlyDelta + c.grossSales) > 0.01;

			rawSignals.push(
				evaluateCashVarianceSignal({
					branchId,
					periodKey,
					cashVariance: c.cashVariance,
					hasSales,
					thresholds
				}),
				evaluateWdbHygieneSignal({
					branchId,
					periodKey,
					unclassifiedPettyCash: c.expensesMissingClassification,
					categoryDelta,
					hourlyDelta,
					hasCategoryData,
					hasHourlyData
				}),
				evaluateFoodGpSignal({
					branchId,
					periodKey,
					netSales: c.netSales,
					foodGpPct: c.foodGpPct,
					thresholds
				}),
				evaluateWastageSignal({
					branchId,
					periodKey,
					grossSales: c.grossSales,
					wastageSalesVal: c.wastageSalesVal,
					thresholds
				}),
				evaluateRefundsSignal({
					branchId,
					periodKey,
					grossSales: c.grossSales,
					refundValue: c.refundValue,
					refundCount: c.refundCount,
					thresholds
				}),
				evaluateRotaLabourSignal({
					branchId,
					periodKey,
					forecastHrs: c.rotaForecastHrs,
					actualHrs: c.rotaActualHrs,
					operationalHrs: c.rotaOperationalHrs,
					grossSales: c.grossSales,
					thresholds
				})
			);
		} else {
			rawSignals.push(
				evaluateCashVarianceSignal({
					branchId,
					periodKey: currentSunday,
					cashVariance: 0,
					hasSales: false,
					thresholds
				}),
				evaluateFoodGpSignal({
					branchId,
					periodKey: currentSunday,
					netSales: 0,
					foodGpPct: 0,
					thresholds
				})
			);
		}
	} else if (canRota) {
		// Fallback if user has rota:view without wdb:read
		const [currWeek] = await db
			.select()
			.from(schema.wdbWeeks)
			.where(and(eq(schema.wdbWeeks.branchId, branchId), eq(schema.wdbWeeks.weekEnding, currentSunday)))
			.limit(1);
		if (currWeek) {
			const rotaRows = await db
				.select()
				.from(schema.rotaEntries)
				.where(eq(schema.rotaEntries.wdbWeekId, currWeek.id));
			let forecastHrs = 0;
			let actualHrs = 0;
			for (const r of rotaRows) {
				forecastHrs += sumDayNumbers(r.forecastHrs);
				actualHrs += sumDayNumbers(r.actualHrs);
			}
			rawSignals.push(
				evaluateRotaLabourSignal({
					branchId,
					periodKey: currentSunday,
					forecastHrs: round2(forecastHrs),
					actualHrs: round2(actualHrs),
					operationalHrs: round2(actualHrs),
					grossSales: 0,
					thresholds
				})
			);
		}
	}

	// 10. Cash Buffer & 12M Runway Trough (Finance)
	const latestStmtPeriod =
		bankStatements.length > 0
			? bankStatements[bankStatements.length - 1].periodEnd
			: todayIso.slice(0, 7);

	if (canFinPnl || canFinForecast) {
		const closingBalance =
			bankStatements.length > 0
				? parseNumeric(bankStatements[bankStatements.length - 1].newBalance)
				: 0;

		let lowestForecastTrough: number | null = null;
		let lowestTroughMonth: string | null = null;

		if (canFinForecast && forecastMonths.length > 0) {
			const activeDebtMonthly = round2(
				debts
					.filter((d) => d.includeInForecast)
					.reduce((s, d) => s + parseNumeric(d.monthlyPayment), 0)
			);
			const levers: ForecastLevers = {
				...DEFAULT_FORECAST_LEVERS,
				...(orgSettings.defaultForecastLevers as Partial<ForecastLevers>),
				...(activeDebtMonthly > 0 ? { debtServiceMonthly: activeDebtMonthly } : {})
			};
			const baseMonths: ForecastBaseMonth[] = forecastMonths.map((m) => ({
				month: m.month,
				seasonalityIdx: parseNumeric(m.seasonalityIdx),
				openingBalance: parseNumeric(m.openingBalance),
				projectedRevenue: parseNumeric(m.projectedRevenue),
				cogsAndPackaging: parseNumeric(m.cogsAndPackaging),
				payroll: parseNumeric(m.payroll),
				rent: parseNumeric(m.rent),
				utilitiesAndWaste: parseNumeric(m.utilitiesAndWaste),
				hmrcAndVat: parseNumeric(m.hmrcAndVat),
				feesAndOpEx: parseNumeric(m.feesAndOpEx),
				directorTakeHome: parseNumeric(m.directorTakeHome)
			}));
			const projected = computeForecastProjection(baseMonths, levers);
			if (projected.length > 0) {
				let minRow = projected[0];
				for (const row of projected) {
					if (row.closingBalance < minRow.closingBalance) minRow = row;
				}
				lowestForecastTrough = minRow.closingBalance;
				lowestTroughMonth = minRow.month;
			}
		}

		rawSignals.push(
			evaluateCashRunwaySignal({
				periodKey: latestStmtPeriod,
				closingBalance,
				lowestForecastTrough,
				lowestTroughMonth,
				thresholds
			})
		);
	}

	// 11. Prime Cost (COGS + Labour)
	if (canFinDrivers) {
		let ttmRevenue = 0;
		let ttmCogs = 0;
		let ttmLabour = 0;
		for (const tx of bankTransactions) {
			if (PARTIAL_TTM_MONTHS.has(tx.month)) continue;
			if (tx.flowType === 'Operating Income') {
				ttmRevenue += parseNumeric(tx.paidIn);
			} else if (tx.flowType === 'Operating Expense') {
				const cat = tx.category.toLowerCase();
				const amt = parseNumeric(tx.withdrawn);
				if (cat.includes('cogs') || cat.includes('packaging')) ttmCogs += amt;
				else if (cat.includes('payroll') || cat.includes('wage')) ttmLabour += amt;
			}
		}
		const cogsPct = ttmRevenue > 0 ? round2((ttmCogs / ttmRevenue) * 100) : 0;
		const labourPct = ttmRevenue > 0 ? round2((ttmLabour / ttmRevenue) * 100) : 0;
		rawSignals.push(
			evaluatePrimeCostSignal({
				periodKey: latestStmtPeriod,
				cogsPct,
				labourPct,
				thresholds
			})
		);
	}

	// 12. Menu Margin Health
	if (canFinMenu) {
		let gpSum = 0;
		let belowTargetCount = 0;
		let severeBleedCount = 0;
		const severeFloor = Math.max(0, thresholds.menuTargetGpPct - 15);
		for (const m of menuItems) {
			const res = computeMenuMargins(
				parseNumeric(m.menuPriceIncVat),
				parseNumeric(m.estIngredientCost),
				true,
				thresholds.menuTargetGpPct
			);
			gpSum += res.gpPct;
			if (res.gpPct < thresholds.menuTargetGpPct) belowTargetCount++;
			if (res.gpPct < severeFloor) severeBleedCount++;
		}
		const avgGpPct = menuItems.length > 0 ? round2(gpSum / menuItems.length) : 0;
		rawSignals.push(
			evaluateMenuMarginsSignal({
				periodKey: todayIso.slice(0, 7),
				totalItems: menuItems.length,
				belowTargetCount,
				severeBleedCount,
				avgGpPct,
				thresholds
			})
		);
	}

	// 13. Supplier Price Creep
	if (canFinSuppliers) {
		const events: SupplierInvoiceEventInput[] = [];
		for (const tx of bankTransactions) {
			const amt = parseNumeric(tx.withdrawn);
			if (amt <= 0 || tx.flowType !== 'Operating Expense') continue;
			if (tx.category === 'Payroll & Wages' || tx.category === 'Taxes & HMRC') continue;
			events.push({
				id: `bank-${tx.id}`,
				date: tx.txnDate,
				source: 'Bank',
				supplier: tx.supplier || 'Unknown Supplier',
				category: tx.category,
				description: tx.description,
				amount: amt
			});
		}
		for (const g of goodsRows) {
			const amt = parseNumeric(g.totalAmount);
			if (amt <= 0) continue;
			events.push({
				id: `wdb-${g.id}`,
				date: g.weekEnding,
				source: 'WDB Goods',
				supplier: g.supplier,
				category: g.supplierGroup === 'food' ? 'WDB Food Goods' : 'WDB Non-Food Goods',
				description: `WDB WE ${g.weekEnding}`,
				amount: amt
			});
		}
		for (const p of pettyCashRows) {
			const amt = parseNumeric(p.cost);
			if (amt <= 0) continue;
			events.push({
				id: `pc-${p.id}`,
				date: p.entryDate || p.weekEnding,
				source: 'Petty Cash',
				supplier: p.category ? `Petty Cash: ${p.category}` : 'Petty Cash Misc',
				category: p.category || 'Petty Cash',
				description: p.description,
				amount: amt
			});
		}
		const scorecards = computeSupplierScorecards(events);
		rawSignals.push(
			evaluateSupplierCreepSignal({
				periodKey: latestStmtPeriod,
				scorecards,
				thresholds
			})
		);
	}

	// 14. Debt Amortisation & APR
	if (canFinDebt) {
		const parsedDebts = debts.map((d) => ({
			id: d.id,
			creditor: d.creditor,
			balance: parseNumeric(d.balance),
			monthlyPayment: parseNumeric(d.monthlyPayment),
			apr: parseNumeric(d.apr),
			priority: d.priority,
			includeInForecast: d.includeInForecast
		}));
		const totalDebt = round2(parsedDebts.reduce((s, d) => s + d.balance, 0));
		const weightedApr =
			totalDebt > 0
				? round2(parsedDebts.reduce((s, d) => s + d.balance * d.apr, 0) / totalDebt)
				: 0;
		const sim = simulateDebtPayoff(parsedDebts, 0, 'avalanche', 60);
		rawSignals.push(
			evaluateDebtAmortisationSignal({
				periodKey: todayIso.slice(0, 7),
				totalDebt,
				weightedApr,
				monthsToPayoff: sim.monthsToPayoff,
				negativeAmortizationCreditors: sim.negativeAmortizationCreditors
			})
		);
	}

	// 15. Books & Audit Integrity
	if (canFinAudit || canFinBookkeeping) {
		let prevClose: number | null = null;
		let allStatementsPennyExact = true;
		for (const s of bankStatements) {
			const prev = parseNumeric(s.prevBalance);
			const paidIn = parseNumeric(s.paidIn);
			const withdrawn = parseNumeric(s.withdrawn);
			const close = parseNumeric(s.newBalance);
			const expected = round2(prev + paidIn - withdrawn);
			const pennyVar = Math.abs(round2(close - expected));
			const chainOk = prevClose === null || Math.abs(prev - prevClose) < 0.005;
			if (pennyVar >= 0.005 || !chainOk) {
				allStatementsPennyExact = false;
			}
			prevClose = close;
		}
		const failedChecks = verificationChecks.filter(
			(c) => c.status !== 'PASS' && c.status !== 'WARN'
		).length;
		const warnChecks = verificationChecks.filter((c) => c.status === 'WARN').length;
		const totalDr = tbAgg[0]?.debitPence ?? 0;
		const totalCr = tbAgg[0]?.creditPence ?? 0;
		const trialBalanceBalanced = !canFinBookkeeping || totalDr === totalCr;

		rawSignals.push(
			evaluateBooksIntegritySignal({
				periodKey: latestStmtPeriod,
				statementCount: bankStatements.length,
				allStatementsPennyExact,
				trialBalanceBalanced,
				failedChecks,
				warnChecks
			})
		);
	}

	// Overlay closed-loop resolutions
	const resMap = new Map<string, AndonResolutionRow>();
	for (const r of resolutions) {
		resMap.set(`${r.signalId}|${r.branchId}|${r.periodKey}`, r);
	}

	const signals = rawSignals.map((sig) => {
		const row = resMap.get(`${sig.id}|${sig.branchId}|${sig.periodKey}`) ?? null;
		return applyResolutionToSignal(sig, row ? toResolutionInfo(row) : null);
	});

	const board = summarizeAndonBoard(signals);

	return {
		thresholds,
		signals,
		board,
		fridgeAlertCount: fridgeSummary?.alertCount ?? 0
	};
}

export async function resolveAndonSignal(
	actor: StoreActor,
	input: ResolveAndonSignalInput
): Promise<AndonResolutionInfo> {
	if (input.branchId === 'company') {
		assertStoreAccess(actor, { resource: 'andon', action: 'resolve' });
		if (getAllowedFinanceTabs(actor).length === 0) {
			error(403, 'Forbidden: company-wide finance alerts require finance access');
		}
	} else {
		assertStoreAccess(actor, {
			resource: 'andon',
			action: 'resolve',
			branchId: input.branchId
		});
	}

	const actionTaken = input.actionTaken.trim();
	if (actionTaken.length < 3) {
		error(400, 'Please enter at least 3 characters describing the action taken or reason.');
	}

	const snoozeUntil =
		input.status === 'snoozed'
			? new Date(Date.now() + Math.max(1, Math.min(30, input.snoozeDays ?? 7)) * 86_400_000)
			: null;

	const now = new Date();
	const [saved] = await db
		.insert(schema.andonResolutions)
		.values({
			signalId: input.signalId.trim(),
			branchId: input.branchId.trim(),
			periodKey: input.periodKey.trim(),
			status: input.status,
			severityAtLog: input.severityAtLog,
			actionTaken,
			ownerName: (input.ownerName ?? actor.name).trim(),
			snoozeUntil,
			loggedByUserId: actor.id,
			loggedByName: actor.name,
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: [
				schema.andonResolutions.signalId,
				schema.andonResolutions.branchId,
				schema.andonResolutions.periodKey
			],
			set: {
				status: input.status,
				severityAtLog: input.severityAtLog,
				actionTaken,
				ownerName: (input.ownerName ?? actor.name).trim(),
				snoozeUntil,
				loggedByUserId: actor.id,
				loggedByName: actor.name,
				updatedAt: now
			}
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'andon_resolved',
		severity: 'info',
		branch: input.branchId === 'company' ? 'all' : input.branchId,
		targetName: `${input.signalId} (${input.periodKey})`,
		detail: `Marked alert "${input.signalId}" as ${input.status.toUpperCase()} — ${actionTaken}`
	});

	return toResolutionInfo(saved);
}

export async function reopenAndonSignal(
	actor: StoreActor,
	resolutionId: string
): Promise<void> {
	assertStoreAccess(actor, { resource: 'andon', action: 'resolve' });

	const [existing] = await db
		.select()
		.from(schema.andonResolutions)
		.where(eq(schema.andonResolutions.id, resolutionId))
		.limit(1);

	if (!existing) {
		error(404, 'Alert record not found');
	}

	if (existing.branchId === 'company') {
		if (getAllowedFinanceTabs(actor).length === 0) {
			error(403, 'Forbidden: company-wide finance alerts require finance access');
		}
	} else {
		assertStoreAccess(actor, {
			resource: 'andon',
			action: 'resolve',
			branchId: existing.branchId
		});
	}

	await db.delete(schema.andonResolutions).where(eq(schema.andonResolutions.id, resolutionId));

	await writeAuditLog({
		actor,
		eventType: 'andon_reopened',
		severity: 'info',
		branch: existing.branchId === 'company' ? 'all' : existing.branchId,
		targetName: `${existing.signalId} (${existing.periodKey})`,
		detail: `Reopened alert "${existing.signalId}" for period ${existing.periodKey}`
	});
}
