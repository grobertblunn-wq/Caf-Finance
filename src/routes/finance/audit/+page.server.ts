import { fail } from '@sveltejs/kit';
import { parseNumeric, round2 } from '#lib/domain/calculations';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore, settingsStore } from '#lib/server/stores';
import { parseBankStatementCsv } from '../finance-meta';
import type { Actions, PageServerLoad } from './$types';

export interface BankStatementAuditRow {
	id: string;
	fileName: string;
	accountNumber: string;
	statementDate: string;
	periodStart: string;
	periodEnd: string;
	prevBalance: number;
	paidIn: number;
	withdrawn: number;
	newBalance: number;
	expectedClose: number;
	pennyVariance: number;
	chainOk: boolean;
	txnCount: number;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'audit', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const [auditData, bankRules, wdbData, payrollData] = await Promise.all([
		financeStore.getAuditAndStatementsData(actor),
		settingsStore.listBankClassificationRules(true),
		hasPermission(ctx.user, 'finance', 'wdbAnalytics')
			? financeStore.getHistoricalWdbAnalytics(actor)
			: Promise.resolve(null),
		hasPermission(ctx.user, 'finance', 'payroll')
			? financeStore.getPayrollData(actor)
			: Promise.resolve(null)
	]);

	let prevClosing: number | null = null;
	const statements: BankStatementAuditRow[] = auditData.statements.map((s) => {
		const prevBalance = parseNumeric(s.prevBalance);
		const paidIn = parseNumeric(s.paidIn);
		const withdrawn = parseNumeric(s.withdrawn);
		const newBalance = parseNumeric(s.newBalance);
		const expectedClose = round2(prevBalance + paidIn - withdrawn);
		const pennyVariance = round2(newBalance - expectedClose);
		const chainOk = prevClosing === null || Math.abs(prevBalance - prevClosing) < 0.005;
		prevClosing = newBalance;

		return {
			id: s.id,
			fileName: s.fileName,
			accountNumber: s.accountNumber,
			statementDate: s.statementDate,
			periodStart: s.periodStart,
			periodEnd: s.periodEnd,
			prevBalance,
			paidIn,
			withdrawn,
			newBalance,
			expectedClose,
			pennyVariance,
			chainOk,
			txnCount: s.txnCount
		};
	});

	const wdbAudit = wdbData
		? {
				totalWeeks: wdbData.weeks.length,
				salesWeeks: wdbData.weeks.filter((w) => w.hasSales).length,
				goodsRows: wdbData.goodsReceived.length,
				pettyCashRows: wdbData.pettyCash.length
			}
		: null;

	const payrollAudit = payrollData
		? {
				totalRuns: payrollData.runs.length,
				verifiedRuns: payrollData.runs.filter((r) => r.status === 'VERIFIED').length,
				duplicateOrDraftRuns: payrollData.runs.filter((r) => r.status !== 'VERIFIED').length,
				staffLines: payrollData.staffLines.length,
				holidayStaff: payrollData.holidayBalances.length
			}
		: null;

	return {
		canImportBankCsv: hasPermission(ctx.user, 'finance', 'importBankCsv'),
		bankRules: bankRules.map((r) => ({
			matchPattern: r.matchPattern,
			direction: r.direction,
			flowType: r.flowType,
			category: r.category,
			subcat: r.subcat,
			supplier: r.supplier,
			costBehavior: r.costBehavior
		})),
		statements,
		excludedFiles: auditData.excludedFiles,
		checks: auditData.checks.map((c) => ({
			id: c.id,
			name: c.name,
			status: c.status,
			detail: c.detail
		})),
		wdbAudit,
		payrollAudit
	};
};

export const actions: Actions = {
	importCsv: async ({ request, locals }) => {
		const ctx = requirePermission(locals, 'finance', 'importBankCsv');
		const actor = toStoreActor(ctx.user);
		const fd = await request.formData();

		const csvText = String(fd.get('csvText') ?? '').trim();
		const stmtLabel = String(fd.get('stmtLabel') ?? '').trim();

		if (!csvText) {
			return fail(400, { error: 'Paste or upload a bank CSV statement before importing.' });
		}

		const bankRules = await settingsStore.listBankClassificationRules(true);
		const parsed = parseBankStatementCsv(csvText, stmtLabel, bankRules);
		if (parsed.length === 0) {
			return fail(400, {
				error:
					'Could not parse any transactions. Expected CSV headers including Date, Description, and Value (or PaidIn/Withdrawn).'
			});
		}

		const res = await financeStore.importBankTransactions(actor, parsed);
		return {
			success: `Bank CSV import complete: ${res.insertedCount} new transactions inserted, ${res.skippedCount} existing duplicates skipped.`
		};
	}
};
