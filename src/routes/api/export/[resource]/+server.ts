import { error } from '@sveltejs/kit';
import { fromPence } from '#lib/domain/calculations';
import type { AuditSeverity, BranchId, BranchScope } from '#lib/domain/types';
import { toCsv } from '#lib/format';
import { canAccessBranch, hasPermission } from '#lib/permissions';
import { requireApiAuth, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, checksStore, financeStore, fridgeStore, settingsStore, teamStore, wdbStore } from '#lib/server/stores';
import type { RequestHandler } from './$types';

async function resolveRequestedBranch(
	userBranchAccess: BranchScope,
	activeBranch: BranchId,
	param: string | null
): Promise<BranchId> {
	if (!param) return activeBranch;
	const normalized = param.trim().toLowerCase();
	if (!(await branchesStore.branchExists(normalized))) {
		error(400, 'Invalid branch filter');
	}
	if (!canAccessBranch({ branchAccess: userBranchAccess, active: true }, normalized)) {
		error(403, `Branch access denied for ${normalized}`);
	}
	return normalized;
}

function buildExportResponse(
	prefix: string,
	resource: string,
	format: 'csv' | 'json',
	rows: readonly Record<string, unknown>[]
): Response {
	const dateStamp = new Date().toISOString().slice(0, 10);
	const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '') || 'OPS';
	const safeName = resource.replace(/[^a-z0-9-_]/gi, '_');

	if (format === 'json') {
		return new Response(JSON.stringify(rows, null, 2), {
			status: 200,
			headers: {
				'content-type': 'application/json; charset=utf-8',
				'content-disposition': `attachment; filename="${safePrefix}_${safeName}_${dateStamp}.json"`,
				'cache-control': 'no-store'
			}
		});
	}

	const csv = toCsv(rows);
	return new Response(csv, {
		status: 200,
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${safePrefix}_${safeName}_${dateStamp}.csv"`,
			'cache-control': 'no-store'
		}
	});
}

export const GET: RequestHandler = async ({ locals, params, url }) => {
	const ctx = requireApiAuth(locals);
	const actor = toStoreActor(ctx.user);
	const resource = params.resource;
	const formatParam = (url.searchParams.get('format') ?? 'csv').toLowerCase();
	const format: 'csv' | 'json' = formatParam === 'json' ? 'json' : 'csv';
	const org = await settingsStore.getOrganisationSettings();
	const exportPrefix = org.exportPrefix || 'OPS';

	switch (resource) {
		case 'audit-logs': {
			if (!hasPermission(ctx.user, 'auditLog', 'export')) {
				error(403, 'Forbidden: audit log export requires admin privileges');
			}
			const severityParam = url.searchParams.get('severity') || undefined;
			const branchParam = url.searchParams.get('branch') || undefined;
			const search = url.searchParams.get('q') || undefined;
			const validSeverities = new Set<AuditSeverity>(['info', 'warning', 'security', 'admin']);
			const branchIds = await branchesStore.listBranchIds();
			const validBranches = new Set<BranchScope>(['all', ...branchIds]);

			const logs = await teamStore.listAuditLogs(actor, {
				severity:
					severityParam && validSeverities.has(severityParam as AuditSeverity)
						? (severityParam as AuditSeverity)
						: undefined,
				branch:
					branchParam && validBranches.has(branchParam as BranchScope)
						? (branchParam as BranchScope)
						: undefined,
				search,
				limit: 1000
			});

			const rows = logs.map((l) => ({
				id: l.id,
				occurredAt: l.occurredAt.toISOString(),
				severity: l.severity,
				eventType: l.eventType,
				actorName: l.actorName,
				actorRole: l.actorRole,
				branch: l.branch,
				targetName: l.targetName ?? '',
				detail: l.detail
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'team': {
			if (!hasPermission(ctx.user, 'team', 'read')) {
				error(403, 'Forbidden: missing team:read permission');
			}
			const users = await teamStore.listUsers(actor);
			const rows = users.map((u) => ({
				id: u.id,
				name: u.name,
				displayName: u.displayName,
				email: u.email,
				role: u.role,
				branchAccess: u.branchAccess,
				jobTitle: u.jobTitle,
				phone: u.phone,
				active: u.active,
				createdAt: u.createdAt.toISOString()
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'checks': {
			if (!hasPermission(ctx.user, 'checks', 'read')) {
				error(403, 'Forbidden: missing checks read permission');
			}
			const branchId = await resolveRequestedBranch(
				ctx.user.branchAccess,
				ctx.activeBranch,
				url.searchParams.get('branch')
			);
			const templateId = url.searchParams.get('templateId') || undefined;
			const fromDate = url.searchParams.get('from') || undefined;
			const toDate = url.searchParams.get('to') || undefined;
			const auditRows = await checksStore.getTaskAuditReport(actor, {
				branchId,
				templateId,
				fromDate,
				toDate,
				limit: 1000
			});
			return buildExportResponse(exportPrefix, `task_audit_${branchId}`, format, auditRows as unknown as Record<string, unknown>[]);
		}

		case 'wdb-weekly': {
			const canFin =
				hasPermission(ctx.user, 'finance', 'wdbAnalytics') &&
				hasPermission(ctx.user, 'finance', 'export');
			const canWdb = hasPermission(ctx.user, 'wdb', 'export');
			if (!canFin && !canWdb) {
				error(403, 'Forbidden: missing WDB export permission');
			}
			const branchParam = url.searchParams.get('branch');
			const branchFilter =
				branchParam === 'all' && ctx.user.branchAccess === 'all'
					? undefined
					: await resolveRequestedBranch(ctx.user.branchAccess, ctx.activeBranch, branchParam);

			const weeks = canFin
				? (await financeStore.getHistoricalWdbAnalytics(actor, branchFilter)).weeks
				: await wdbStore.listWdbWeeks(actor, branchFilter ?? ctx.activeBranch, 200);

			const rows = weeks.map((w) => ({
				branch: w.branchId,
				weekStart: w.weekStart,
				weekEnding: w.weekEnding,
				month: w.month,
				source: w.source,
				grossSales: w.grossSales,
				netSales: w.netSales,
				vatAmount: w.vatAmount,
				cardTakings: w.cardTakings,
				pettyCash: w.pettyCash,
				cashToBank: w.cashToBank,
				actualCashBanked: w.actualCashBanked,
				cashVariance: w.cashVariance,
				foodPurchases: w.foodPurchases,
				foodUsage: w.foodUsage,
				nonFoodPurchases: w.nonFoodPurchases,
				foodGpPct: w.foodGpPct,
				wastageSalesVal: w.wastageSalesVal,
				refundCount: w.refundCount,
				refundValue: w.refundValue,
				rotaForecastHrs: w.rotaForecastHrs,
				rotaActualHrs: w.rotaActualHrs,
				rotaOperationalHrs: w.rotaOperationalHrs
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'petty-cash': {
			const canFin =
				hasPermission(ctx.user, 'finance', 'wdbAnalytics') &&
				hasPermission(ctx.user, 'finance', 'export');
			const canWdb = hasPermission(ctx.user, 'wdb', 'export');
			if (!canFin && !canWdb) {
				error(403, 'Forbidden: missing petty cash export permission');
			}
			const branchParam = url.searchParams.get('branch');
			const weekParam = url.searchParams.get('week');

			if (weekParam && canWdb) {
				const branchId = await resolveRequestedBranch(
					ctx.user.branchAccess,
					ctx.activeBranch,
					branchParam
				);
				const detail = await wdbStore.getWdbWeekDetail(actor, branchId, weekParam);
				const rows = detail.pettyCash.map((p) => ({
					branch: p.branchId,
					weekEnding: p.weekEnding,
					dayKey: p.dayKey,
					entryDate: p.entryDate ?? '',
					receiptNo: p.receiptNo,
					description: p.description,
					category: p.category,
					foodStock: p.foodStock,
					cost: p.cost
				}));
				return buildExportResponse(exportPrefix, resource, format, rows);
			}

			const branchFilter =
				branchParam === 'all' && ctx.user.branchAccess === 'all'
					? undefined
					: await resolveRequestedBranch(ctx.user.branchAccess, ctx.activeBranch, branchParam);
			const analytics = await financeStore.getHistoricalWdbAnalytics(actor, branchFilter);
			const rows = analytics.pettyCash.map((p) => ({
				branch: p.branchId,
				weekEnding: p.weekEnding,
				dayKey: p.dayKey,
				entryDate: p.entryDate ?? '',
				receiptNo: p.receiptNo,
				description: p.description,
				category: p.category,
				foodStock: p.foodStock,
				cost: p.cost
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'menu': {
			if (
				!hasPermission(ctx.user, 'finance', 'menu') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing menu export permission');
			}
			const items = await financeStore.listMenuItems(actor);
			const rows = items.map((m) => ({
				category: m.category,
				item: m.item,
				variant: m.variant,
				menuPriceIncVat: m.menuPriceIncVat,
				estIngredientCost: m.estIngredientCost,
				primarySupplier: m.primarySupplier,
				dietaryNotes: m.dietaryNotes,
				priceAuditNote: m.priceAuditNote,
				active: m.active
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'debt': {
			if (
				!hasPermission(ctx.user, 'finance', 'debt') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing debt export permission');
			}
			const debts = await financeStore.listCompanyDebts(actor);
			const rows = debts.map((d) => ({
				creditor: d.creditor,
				category: d.category,
				balance: d.balance,
				monthlyPayment: d.monthlyPayment,
				apr: d.apr,
				priority: d.priority,
				status: d.status,
				includeInForecast: d.includeInForecast,
				notes: d.notes
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'payroll-runs': {
			if (
				!hasPermission(ctx.user, 'finance', 'payroll') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing payroll export permission');
			}
			const payroll = await financeStore.getPayrollData(actor);
			const rows = payroll.runs.map((r) => ({
				payDate: r.payDate,
				taxYear: r.taxYear,
				period: r.period,
				status: r.status,
				staffCount: r.staffCount,
				workedHours: r.workedHours,
				grossPay: r.grossPay,
				employerNi: r.employerNi,
				employerPension: r.employerPension,
				totalEmployerCost: r.totalEmployerCost,
				netPay: r.netPay,
				hmrcLiability: r.hmrcLiability
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'payroll-staff': {
			if (
				!hasPermission(ctx.user, 'finance', 'payroll') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing payroll export permission');
			}
			const payroll = await financeStore.getPayrollData(actor);
			const runById = new Map(payroll.runs.map((r) => [r.id, r]));
			const rows = payroll.staffLines.map((line) => {
				const run = runById.get(line.payrollRunId);
				return {
					payDate: run?.payDate ?? '',
					taxYear: run?.taxYear ?? '',
					employeeName: line.employeeName,
					role: line.role,
					grossPay: line.grossPay,
					incomeTax: line.incomeTax,
					employeeNi: line.employeeNi,
					employerNi: line.employerNi,
					employeePension: line.employeePension,
					employerPension: line.employerPension,
					netPay: line.netPay,
					totalEmployerCost: line.totalEmployerCost
				};
			});
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'ledger': {
			if (
				!hasPermission(ctx.user, 'finance', 'ledger') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing ledger export permission');
			}
			const filters = {
				month: url.searchParams.get('month') || undefined,
				monthFrom: url.searchParams.get('monthFrom') || undefined,
				monthTo: url.searchParams.get('monthTo') || undefined,
				category: url.searchParams.get('category') || undefined,
				subcat: url.searchParams.get('subcat') || undefined,
				flowType: url.searchParams.get('flowType') || undefined,
				supplier: url.searchParams.get('supplier') || undefined,
				search: url.searchParams.get('q') || undefined
			};

			const allItems = [];
			let pageNum = 1;
			const pageSize = 250;
			while (pageNum <= 25) {
				const res = await financeStore.queryBankLedger(actor, {
					...filters,
					page: pageNum,
					pageSize
				});
				allItems.push(...res.items);
				if (allItems.length >= res.totalCount || res.items.length < pageSize) break;
				pageNum++;
			}

			const rows = allItems.map((t) => ({
				externalTxnId: t.externalTxnId,
				txnDate: t.txnDate,
				month: t.month,
				stmtLabel: t.stmtLabel,
				description: t.description,
				paidIn: t.paidIn,
				withdrawn: t.withdrawn,
				balance: t.balance,
				flowType: t.flowType,
				category: t.category,
				subcat: t.subcat,
				supplier: t.supplier,
				costBehavior: t.costBehavior
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'trial-balance': {
			if (
				!hasPermission(ctx.user, 'finance', 'bookkeeping') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing bookkeeping export permission');
			}
			const book = url.searchParams.get('book') === 'cash' ? 'cash' : 'accrual';
			const data = await financeStore.getBookkeepingData(actor, { book, page: 1, pageSize: 10 });
			const rows = data.trialBalance.map((tb) => ({
				book,
				code: tb.code,
				accountName: tb.accountName,
				type: tb.type,
				normalBalance: tb.normalBalance,
				accountGroup: tb.accountGroup,
				totalDebit: fromPence(tb.totalDebitPence).toFixed(2),
				totalCredit: fromPence(tb.totalCreditPence).toFixed(2),
				closingDebit: fromPence(tb.closingDebitPence).toFixed(2),
				closingCredit: fromPence(tb.closingCreditPence).toFixed(2)
			}));
			return buildExportResponse(exportPrefix, `${resource}_${book}`, format, rows);
		}

		case 'journal': {
			if (
				!hasPermission(ctx.user, 'finance', 'bookkeeping') ||
				!hasPermission(ctx.user, 'finance', 'export')
			) {
				error(403, 'Forbidden: missing bookkeeping export permission');
			}
			const book = url.searchParams.get('book') === 'cash' ? 'cash' : 'accrual';
			const rows: Record<string, unknown>[] = [];
			let pageNum = 1;
			const pageSize = 200;
			while (pageNum <= 30) {
				const data = await financeStore.getBookkeepingData(actor, {
					book,
					page: pageNum,
					pageSize
				});
				for (const je of data.journalEntries) {
					for (const line of je.lines) {
						rows.push({
							journalCode: je.journalCode,
							entryDate: je.entryDate,
							source: je.source,
							book: je.book,
							reference: je.reference,
							memo: je.memo,
							lineNo: line.lineNo,
							accountCode: line.accountCode,
							description: line.description,
							debit: fromPence(line.debitPence).toFixed(2),
							credit: fromPence(line.creditPence).toFixed(2)
						});
					}
				}
				if (data.journalEntries.length < pageSize) break;
				pageNum++;
			}
			return buildExportResponse(exportPrefix, `${resource}_${book}`, format, rows);
		}

		case 'verification': {
			const canBk = hasPermission(ctx.user, 'finance', 'bookkeeping');
			const canAudit = hasPermission(ctx.user, 'finance', 'audit');
			if ((!canBk && !canAudit) || !hasPermission(ctx.user, 'finance', 'export')) {
				error(403, 'Forbidden: missing verification export permission');
			}
			const checks = canAudit
				? (await financeStore.getAuditAndStatementsData(actor)).checks
				: (await financeStore.getBookkeepingData(actor, { page: 1, pageSize: 10 })).checks;

			const rows = checks.map((c) => ({
				id: c.id,
				category: c.category,
				name: c.name,
				status: c.status,
				expected: c.expected,
				actual: c.actual,
				variance: c.variance,
				detail: c.detail
			}));
			return buildExportResponse(exportPrefix, resource, format, rows);
		}

		case 'rota': {
			if (!hasPermission(ctx.user, 'rota', 'export')) {
				error(403, 'Forbidden: missing rota export permission');
			}
			const branchId = await resolveRequestedBranch(
				ctx.user.branchAccess,
				ctx.activeBranch,
				url.searchParams.get('branch')
			);
			const weekParam = url.searchParams.get('week') || undefined;
			const rota = await wdbStore.getRotaWeek(actor, branchId, weekParam);
			const rows = rota.entries.map((e) => ({
				branch: e.branchId,
				weekEnding: e.weekEnding,
				staffName: e.staffName,
				role: e.roleLabel,
				contractHrs: e.contractHrs,
				monShift: e.shifts.Mon,
				tueShift: e.shifts.Tue,
				wedShift: e.shifts.Wed,
				thuShift: e.shifts.Thu,
				friShift: e.shifts.Fri,
				satShift: e.shifts.Sat,
				sunShift: e.shifts.Sun,
				monActualHrs: e.actualHrs.Mon,
				tueActualHrs: e.actualHrs.Tue,
				wedActualHrs: e.actualHrs.Wed,
				thuActualHrs: e.actualHrs.Thu,
				friActualHrs: e.actualHrs.Fri,
				satActualHrs: e.actualHrs.Sat,
				sunActualHrs: e.actualHrs.Sun
			}));
			return buildExportResponse(exportPrefix, `${resource}_${branchId}_${rota.week.weekEnding}`, format, rows);
		}

		case 'fridge-readings': {
			if (!hasPermission(ctx.user, 'fridge', 'export')) {
				error(403, 'Forbidden: missing fridge export permission');
			}
			const branchId = await resolveRequestedBranch(
				ctx.user.branchAccess,
				ctx.activeBranch,
				url.searchParams.get('branch')
			);
			const weekParam = url.searchParams.get('week') || undefined;
			const fridge = await fridgeStore.getFridgeWeekData(actor, branchId, weekParam);
			const unitById = new Map(fridge.units.map((u) => [u.id, u]));
			const rows = fridge.readings.map((r) => {
				const unit = unitById.get(r.unitId);
				return {
					branch: r.branchId,
					weekCommencing: r.weekCommencing,
					readingDate: r.readingDate,
					dayKey: r.dayKey,
					shift: r.shift,
					unitCode: unit?.code ?? '',
					unitName: unit?.name ?? '',
					unitType: unit?.type ?? '',
					tempC: r.tempC,
					status: r.status,
					recordedTime: r.recordedTime,
					initials: r.initials,
					loggedAt: r.loggedAt.toISOString()
				};
			});
			return buildExportResponse(exportPrefix, `${resource}_${branchId}_${fridge.weekCommencing}`, format, rows);
		}

		default:
			error(404, `Unknown export resource: ${resource}`);
	}
};
