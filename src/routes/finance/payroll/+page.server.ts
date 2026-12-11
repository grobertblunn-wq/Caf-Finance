import { parseNumeric } from '#lib/domain/calculations';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { financeStore } from '#lib/server/stores';
import type { PageServerLoad } from './$types';

export interface PayrollRunView {
	id: string;
	taxYear: string;
	period: string;
	sourceFile: string;
	status: string;
	statusNote: string;
	payDate: string;
	staffCount: number;
	workedHours: number;
	holidayHours: number;
	holidayPay: number;
	grossPay: number;
	incomeTax: number;
	employeeNi: number;
	employerNi: number;
	employerPension: number;
	netPay: number;
	hmrcLiability: number;
	totalEmployerCost: number;
	matchedBankAmount: number | null;
}

export interface PayrollStaffLineView {
	id: string;
	payrollRunId: string;
	payDate: string;
	taxYear: string;
	period: string;
	runStatus: string;
	employeeName: string;
	role: string;
	workedHours: number;
	holidayHours: number;
	rate: number;
	grossPay: number;
	incomeTax: number;
	employeeNi: number;
	employerNi: number;
	employeePension: number;
	employerPension: number;
	netPay: number;
	totalEmployerCost: number;
}

export interface HolidayBalanceView {
	id: string;
	employeeName: string;
	taxYear: string;
	carryOverHrs: number;
	ytdHrs: number;
	holAccruedHrs: number;
	holTakenHrs: number;
	holBalanceHrs: number;
	latestRate: number;
	estLiability: number;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const ctx = requirePermission(locals, 'finance', 'payroll', url.pathname + url.search);
	const actor = toStoreActor(ctx.user);

	const data = await financeStore.getPayrollData(actor);

	const runs: PayrollRunView[] = data.runs.map((r) => ({
		id: r.id,
		taxYear: r.taxYear,
		period: r.period,
		sourceFile: r.sourceFile,
		status: r.status,
		statusNote: r.statusNote,
		payDate: r.payDate,
		staffCount: r.staffCount,
		workedHours: parseNumeric(r.workedHours),
		holidayHours: parseNumeric(r.holidayHours),
		holidayPay: parseNumeric(r.holidayPay),
		grossPay: parseNumeric(r.grossPay),
		incomeTax: parseNumeric(r.incomeTax),
		employeeNi: parseNumeric(r.employeeNi),
		employerNi: parseNumeric(r.employerNi),
		employerPension: parseNumeric(r.employerPension),
		netPay: parseNumeric(r.netPay),
		hmrcLiability: parseNumeric(r.hmrcLiability),
		totalEmployerCost: parseNumeric(r.totalEmployerCost),
		matchedBankAmount: r.matchedBankAmount !== null ? parseNumeric(r.matchedBankAmount) : null
	}));

	const runById = new Map(runs.map((r) => [r.id, r]));

	const staffLines: PayrollStaffLineView[] = data.staffLines.map((l) => {
		const run = runById.get(l.payrollRunId);
		return {
			id: l.id,
			payrollRunId: l.payrollRunId,
			payDate: run?.payDate ?? '',
			taxYear: run?.taxYear ?? '',
			period: run?.period ?? '',
			runStatus: run?.status ?? 'VERIFIED',
			employeeName: l.employeeName,
			role: l.role,
			workedHours: parseNumeric(l.workedHours),
			holidayHours: parseNumeric(l.holidayHours),
			rate: parseNumeric(l.rate),
			grossPay: parseNumeric(l.grossPay),
			incomeTax: parseNumeric(l.incomeTax),
			employeeNi: parseNumeric(l.employeeNi),
			employerNi: parseNumeric(l.employerNi),
			employeePension: parseNumeric(l.employeePension),
			employerPension: parseNumeric(l.employerPension),
			netPay: parseNumeric(l.netPay),
			totalEmployerCost: parseNumeric(l.totalEmployerCost)
		};
	});

	const holidayBalances: HolidayBalanceView[] = data.holidayBalances.map((h) => ({
		id: h.id,
		employeeName: h.employeeName,
		taxYear: h.taxYear,
		carryOverHrs: parseNumeric(h.carryOverHrs),
		ytdHrs: parseNumeric(h.ytdHrs),
		holAccruedHrs: parseNumeric(h.holAccruedHrs),
		holTakenHrs: parseNumeric(h.holTakenHrs),
		holBalanceHrs: parseNumeric(h.holBalanceHrs),
		latestRate: parseNumeric(h.latestRate),
		estLiability: parseNumeric(h.estLiability)
	}));

	const taxYears = [...new Set(runs.map((r) => r.taxYear))].sort((a, b) => b.localeCompare(a));

	return {
		taxYears,
		runs,
		staffLines,
		holidayBalances
	};
};
