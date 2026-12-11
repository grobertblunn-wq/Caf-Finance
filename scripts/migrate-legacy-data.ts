import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from 'better-auth/crypto';
import { parse } from 'csv-parse/sync';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
	DEFAULT_COLD_UNITS,
	DEFAULT_WDB_HOUR_SLOTS,
	emptyDayNumbers,
	parseNumeric,
	toNumericString,
	toPence
} from '../src/lib/domain/calculations';
import {
	computePettyCashRowHash,
	extractRawDataFromDashboardHtml,
	mapLegacyBranchId,
	mapSupplierGroup,
	normalizeDayKey,
	transformDailyArraysToFigures,
	transformGeneralJournalRows,
	transformHourlyGridToMap,
	transformLegacyAuditEntry,
	transformLegacyProfile,
	transformRotaStaffRows,
	type LegacyAuditEntryInput,
	type LegacyProfileInput,
	type RawGeneralJournalCsvRow
} from '../src/lib/domain/migration-transforms';
import type { BranchId, ManualCallout, ManualSpec } from '../src/lib/domain/types';
import * as schema from '../src/lib/server/db/schema';
import { resolvePostgresSsl } from '../src/lib/server/db/ssl';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '..');
const EXPORTS_DIR = path.join(WORKSPACE_ROOT, 'data', '04_Exports_and_Data');
const HS_DIR = path.join(WORKSPACE_ROOT, 'data', '05_Health_and_Safety');
const LEGACY_DASHBOARD_HTML = path.join(
	WORKSPACE_ROOT,
	'data',
	'legacy',
	'business-dashboard.html'
);

const dbUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!dbUrl) {
	throw new Error('Missing DIRECT_URL or DATABASE_URL in .env');
}

const pgClient = postgres(dbUrl, { ssl: resolvePostgresSsl(dbUrl), max: 3 });
const db = drizzle(pgClient, { schema });

function readCsv<T extends Record<string, string>>(fileName: string): T[] {
	const fullPath = path.join(EXPORTS_DIR, fileName);
	const content = fs.readFileSync(fullPath, 'utf8');
	return parse(content, {
		columns: true,
		bom: true,
		skip_empty_lines: true
	}) as T[];
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		out.push(items.slice(i, i + size));
	}
	return out;
}

interface HsStateFile {
	quickRef: {
		premises: string;
		firstAider: string;
		fireAssembly: string;
		shutoffs: string;
		localEho: string;
		nearestAe: string;
		gasEmergency: string;
	};
	manuals: Array<{
		id: string;
		code: string;
		title: string;
		subtitle: string;
		category: string;
		standard: string;
		version: string;
		effectiveDate: string;
		nextReviewDate: string;
		readMinutes: number;
		passMark: number;
		mandatoryRoles: string[];
		chapters: Array<{
			id: string;
			title: string;
			summary: string;
			specs?: ManualSpec[];
			steps?: string[];
			callout?: ManualCallout | null;
		}>;
		quiz?: Array<{
			q: string;
			options: string[];
			answer: number;
			explain: string;
		}>;
	}>;
	signoffs?: Array<{
		branch?: string;
		staffName: string;
		role: string;
		handbookVersion?: string;
		sectionsPassed?: string[];
		declaredAt: string;
		verifiedBy?: string;
		verifiedAt?: string;
	}>;
}

async function main(): Promise<void> {
	const startedAt = Date.now();
	console.log('=== Spill The Beans: Idempotent Legacy Data Migration ===');

	// ------------------------------------------------------------------------
	// 1. Read all read-only source files up front
	// ------------------------------------------------------------------------
	const hsState = JSON.parse(
		fs.readFileSync(path.join(HS_DIR, 'hs_state.json'), 'utf8')
	) as HsStateFile;

	const profilesFile = JSON.parse(
		fs.readFileSync(path.join(HS_DIR, 'access_profiles.json'), 'utf8')
	) as { profiles: LegacyProfileInput[] };

	const auditFile = JSON.parse(
		fs.readFileSync(path.join(HS_DIR, 'access_audit_log.json'), 'utf8')
	) as { entries: LegacyAuditEntryInput[] };

	const rawDashboard = extractRawDataFromDashboardHtml(
		fs.readFileSync(LEGACY_DASHBOARD_HTML, 'utf8')
	);

	const statementsCsv = readCsv<Record<string, string>>('Spill_The_Beans_Statements_Audit.csv');
	const txnsCsv = readCsv<Record<string, string>>('Spill_The_Beans_Transactions_Reconciled.csv');
	const coaCsv = readCsv<Record<string, string>>('Spill_The_Beans_Chart_Of_Accounts.csv');
	const gjCsv = readCsv<RawGeneralJournalCsvRow & Record<string, string>>(
		'Spill_The_Beans_General_Journal.csv'
	);
	const checksCsv = readCsv<Record<string, string>>('Spill_The_Beans_Verification_Audit.csv');
	const wdbWeeklyCsv = readCsv<Record<string, string>>('Spill_The_Beans_WDB_Weekly.csv');
	const wdbGoodsCsv = readCsv<Record<string, string>>('Spill_The_Beans_WDB_GoodsReceived.csv');
	const wdbPettyCsv = readCsv<Record<string, string>>('Spill_The_Beans_WDB_PettyCash.csv');
	const payrollRunsCsv = readCsv<Record<string, string>>('Spill_The_Beans_Payroll_Runs.csv');
	const payrollStaffCsv = readCsv<Record<string, string>>('Spill_The_Beans_Payroll_Staff.csv');
	const menuCsv = readCsv<Record<string, string>>('Spill_The_Beans_Menu_Costing.csv');
	const debtCsv = readCsv<Record<string, string>>('Spill_The_Beans_Company_Debt.csv');
	const forecastCsv = readCsv<Record<string, string>>('Spill_The_Beans_12M_Forecast_New_Menu.csv');
	const trialBalanceCsv = readCsv<Record<string, string>>('Spill_The_Beans_Trial_Balance.csv');

	// ------------------------------------------------------------------------
	// 2. Seed Branches (Battlefield & Shawlands) + Cold Units (20)
	// ------------------------------------------------------------------------
	const qr = hsState.quickRef;
	await db
		.insert(schema.branches)
		.values([
			{
				id: 'battlefield',
				name: 'Battlefield',
				companyName: 'Spill The Beans Battlefield Ltd',
				location: 'Battlefield, Glasgow',
				premises: qr.premises,
				firstAider: qr.firstAider,
				fireAssembly: qr.fireAssembly,
				shutoffs: qr.shutoffs,
				localEho: qr.localEho,
				nearestAe: qr.nearestAe,
				gasEmergency: qr.gasEmergency
			},
			{
				id: 'shawlands',
				name: 'Shawlands',
				companyName: 'Spill The Beans Shawlands Ltd',
				location: 'Shawlands, Glasgow',
				premises: 'Spill The Beans Shawlands Ltd, Shawlands, Glasgow',
				firstAider: qr.firstAider,
				fireAssembly: 'Shawlands Cross / Pollokshaws Rd Assembly Point',
				shutoffs: qr.shutoffs,
				localEho: qr.localEho,
				nearestAe: qr.nearestAe,
				gasEmergency: qr.gasEmergency
			}
		])
		.onConflictDoNothing({ target: schema.branches.id });

	// Remove temporary starter 'main' branch from fresh setups if it has no real user or operational data
	const [mainBranch] = await db
		.select({ id: schema.branches.id })
		.from(schema.branches)
		.where(eq(schema.branches.id, 'main'))
		.limit(1);

	if (mainBranch) {
		const [usersOnMain, salesWeeksOnMain, unitsOnMain, rotaOnMain, signoffsOnMain, checksOnMain] =
			await Promise.all([
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.user)
					.where(eq(schema.user.branchAccess, 'main')),
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.wdbWeeks)
					.where(and(eq(schema.wdbWeeks.branchId, 'main'), eq(schema.wdbWeeks.hasSales, true))),
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.coldUnits)
					.where(eq(schema.coldUnits.branchId, 'main')),
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.rotaEntries)
					.where(eq(schema.rotaEntries.branchId, 'main')),
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.staffSignoffs)
					.where(eq(schema.staffSignoffs.branchId, 'main')),
				db
					.select({ c: sql<number>`count(*)::int` })
					.from(schema.checkCompletions)
					.where(eq(schema.checkCompletions.branchId, 'main'))
			]);

		const hasRealData =
			(usersOnMain[0]?.c ?? 0) > 0 ||
			(salesWeeksOnMain[0]?.c ?? 0) > 0 ||
			(unitsOnMain[0]?.c ?? 0) > 0 ||
			(rotaOnMain[0]?.c ?? 0) > 0 ||
			(signoffsOnMain[0]?.c ?? 0) > 0 ||
			(checksOnMain[0]?.c ?? 0) > 0;

		if (!hasRealData) {
			await db
				.delete(schema.wdbWeeks)
				.where(and(eq(schema.wdbWeeks.branchId, 'main'), eq(schema.wdbWeeks.hasSales, false)));
			await db.delete(schema.branches).where(eq(schema.branches.id, 'main'));
		}
	}

	const coldUnitValues = (['battlefield', 'shawlands'] as const).flatMap((branchId) =>
		DEFAULT_COLD_UNITS.map((u) => ({
			branchId,
			unitSlug: u.unitSlug,
			code: u.code,
			name: u.name,
			type: u.type,
			targetMin: toNumericString(u.targetMin, 1),
			targetMax: toNumericString(u.targetMax, 1),
			criticalLimit: toNumericString(u.criticalLimit, 1),
			sortOrder: u.sortOrder,
			active: true
		}))
	);
	await db
		.insert(schema.coldUnits)
		.values(coldUnitValues)
		.onConflictDoNothing({ target: [schema.coldUnits.branchId, schema.coldUnits.unitSlug] });

	// ------------------------------------------------------------------------
	// 3. Seed Users + Better Auth Credential Accounts (3 canonical roles)
	// ------------------------------------------------------------------------
	const adminEmail = (process.env.INITIAL_ADMIN_EMAIL ?? 'g.robert.blunn@gmail.com')
		.trim()
		.toLowerCase();
	const adminPassword = process.env.INITIAL_ADMIN_PASSWORD ?? 'SpillTheBeans2026!';

	const emailOverrides: Record<string, string> = {
		owner: adminEmail,
		staff_1796845834753_o29p: 'callum@spillthebeans.local',
		staff_barista_demo: 'staff@spillthebeans.local'
	};
	const passwordByLegacyId: Record<string, string> = {
		owner: adminPassword,
		staff_1796845834753_o29p: 'ManagerPass2026!',
		staff_barista_demo: 'StaffPass2026!'
	};

	const legacyProfileToUserId = new Map<string, string>();
	for (const rawProfile of profilesFile.profiles) {
		const normalized = transformLegacyProfile(rawProfile, emailOverrides);
		const email = emailOverrides[rawProfile.id] ?? normalized.email;

		const [existingUser] = await db
			.select({ id: schema.user.id })
			.from(schema.user)
			.where(
				sql`${schema.user.email} = ${email} OR ${schema.user.legacyProfileId} = ${normalized.legacyProfileId}`
			)
			.limit(1);

		let userId: string;
		if (existingUser) {
			userId = existingUser.id;
		} else {
			userId = randomUUID();
			await db
				.insert(schema.user)
				.values({
					id: userId,
					name: normalized.name,
					displayName: normalized.displayName,
					email,
					emailVerified: true,
					role: normalized.role,
					branchAccess: normalized.branchAccess,
					jobTitle: normalized.jobTitle,
					phone: normalized.phone,
					active: normalized.active,
					banned: !normalized.active,
					customPermissions: normalized.customPermissions,
					legacyProfileId: normalized.legacyProfileId,
					createdAt: rawProfile.createdAt ? new Date(rawProfile.createdAt) : new Date()
				})
				.onConflictDoNothing();
		}

		legacyProfileToUserId.set(normalized.legacyProfileId, userId);

		// Ensure credential account exists idempotently
		const plainPassword = passwordByLegacyId[rawProfile.id] ?? 'StaffPass2026!';
		const passwordHash = await hashPassword(plainPassword);
		await db
			.insert(schema.account)
			.values({
				id: randomUUID(),
				accountId: userId,
				providerId: 'credential',
				userId,
				password: passwordHash
			})
			.onConflictDoNothing({ target: [schema.account.providerId, schema.account.accountId] });
	}

	// ------------------------------------------------------------------------
	// 4. Seed Audit Logs (53)
	// ------------------------------------------------------------------------
	const auditRows = auditFile.entries.map((e) =>
		transformLegacyAuditEntry(e, legacyProfileToUserId)
	);
	if (auditRows.length > 0) {
		await db
			.insert(schema.auditLogs)
			.values(auditRows)
			.onConflictDoNothing({ target: schema.auditLogs.id });
	}

	// ------------------------------------------------------------------------
	// 5. Seed H&S Manuals (10), Chapters (43), Quiz Questions (180), Sign-Offs
	// ------------------------------------------------------------------------
	const sectionRows = hsState.manuals.map((m, idx) => ({
		id: m.id,
		code: m.code,
		title: m.title,
		subtitle: m.subtitle,
		category: m.category,
		standard: m.standard,
		version: m.version,
		effectiveDate: m.effectiveDate,
		nextReviewDate: m.nextReviewDate,
		readMinutes: m.readMinutes,
		passMark: m.passMark,
		mandatoryRoles: m.mandatoryRoles ?? [],
		sortOrder: idx + 1
	}));
	await db
		.insert(schema.manualSections)
		.values(sectionRows)
		.onConflictDoNothing({ target: schema.manualSections.id });

	const chapterRows = hsState.manuals.flatMap((m) =>
		m.chapters.map((c, idx) => ({
			id: c.id,
			sectionId: m.id,
			sortOrder: idx + 1,
			title: c.title,
			summary: c.summary,
			specs: c.specs ?? [],
			steps: c.steps ?? [],
			callout: c.callout ?? null
		}))
	);
	await db
		.insert(schema.manualChapters)
		.values(chapterRows)
		.onConflictDoNothing({ target: schema.manualChapters.id });

	const quizRows = hsState.manuals.flatMap((m) =>
		(m.quiz ?? []).map((q, idx) => ({
			sectionId: m.id,
			questionIndex: idx + 1,
			questionText: q.q,
			options: q.options,
			correctOptionIndex: q.answer,
			explanation: q.explain
		}))
	);
	for (const batch of chunkArray(quizRows, 100)) {
		await db
			.insert(schema.manualQuizQuestions)
			.values(batch)
			.onConflictDoNothing({
				target: [schema.manualQuizQuestions.sectionId, schema.manualQuizQuestions.questionIndex]
			});
	}

	if (hsState.signoffs && hsState.signoffs.length > 0) {
		await db
			.insert(schema.staffSignoffs)
			.values(
				hsState.signoffs.map((s) => ({
					branchId: mapLegacyBranchId(s.branch),
					staffName: s.staffName,
					roleLabel: s.role,
					handbookVersion: s.handbookVersion ?? 'v3.0 (2026)',
					sectionsPassed: s.sectionsPassed ?? [],
					declaredAt: new Date(s.declaredAt),
					verifiedByName: s.verifiedBy ?? null,
					verifiedAt: s.verifiedAt ? new Date(s.verifiedAt) : null
				}))
			)
			.onConflictDoNothing();
	}

	// ------------------------------------------------------------------------
	// 6. Seed Bank Statements (14), Excluded Files (5), Bank Transactions (1,612)
	// ------------------------------------------------------------------------
	const stmtValues = statementsCsv.map((r) => ({
		fileName: r.file.trim(),
		accountNumber: '19241641',
		statementDate: r.statementDate.trim(),
		periodStart: r.periodStart.trim(),
		periodEnd: r.periodEnd.trim(),
		prevBalance: toNumericString(parseNumeric(r.prevBalance)),
		paidIn: toNumericString(parseNumeric(r.paidIn)),
		withdrawn: toNumericString(parseNumeric(r.withdrawn)),
		newBalance: toNumericString(parseNumeric(r.newBalance)),
		txnCount: Math.round(parseNumeric(r.txnCount))
	}));
	await db
		.insert(schema.bankStatements)
		.values(stmtValues)
		.onConflictDoNothing({ target: schema.bankStatements.fileName });

	const allStmts = await db.select().from(schema.bankStatements);
	const stmtIdByLabel = new Map<string, string>(
		allStmts.map((s) => [`${s.periodStart} to ${s.periodEnd}`, s.id])
	);

	const excludedRows = (rawDashboard.excluded ?? []).map((e) => ({
		fileName: e.file.trim(),
		accountLabel: e.account.trim(),
		reason: e.reason.trim()
	}));
	if (excludedRows.length > 0) {
		await db
			.insert(schema.excludedFiles)
			.values(excludedRows)
			.onConflictDoNothing({ target: schema.excludedFiles.fileName });
	}

	const txnValues = txnsCsv.map((r) => {
		const stmtLabel = r.stmt.trim();
		return {
			externalTxnId: Math.round(parseNumeric(r.id)),
			statementId: stmtIdByLabel.get(stmtLabel) ?? null,
			txnDate: r.date.trim(),
			month: r.month.trim(),
			stmtLabel,
			description: r.description.trim(),
			paidIn: toNumericString(parseNumeric(r.paidIn)),
			withdrawn: toNumericString(parseNumeric(r.withdrawn)),
			balance: toNumericString(parseNumeric(r.balance)),
			flowType: r.flowType.trim(),
			category: r.category.trim(),
			subcat: r.subcat.trim(),
			supplier: r.supplier.trim(),
			costBehavior: r.costBehavior.trim()
		};
	});
	for (const batch of chunkArray(txnValues, 250)) {
		await db
			.insert(schema.bankTransactions)
			.values(batch)
			.onConflictDoNothing({ target: schema.bankTransactions.externalTxnId });
	}

	// ------------------------------------------------------------------------
	// 7. Seed Chart of Accounts (42), General Journal (1,693 JEs / 3,444 lines) & Checks (12)
	// ------------------------------------------------------------------------
	const coaValues = coaCsv.map((r) => ({
		code: r.Code.trim(),
		accountName: r.AccountName.trim(),
		type: r.Type.trim() as 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense',
		normalBalance: r.NormalBalance.trim() as 'DR' | 'CR',
		accountGroup: r.Group.trim()
	}));
	await db
		.insert(schema.chartOfAccounts)
		.values(coaValues)
		.onConflictDoNothing({ target: schema.chartOfAccounts.code });

	const transformedJes = transformGeneralJournalRows(gjCsv);
	for (const batch of chunkArray(transformedJes, 250)) {
		await db
			.insert(schema.journalEntries)
			.values(
				batch.map((je) => ({
					journalCode: je.journalCode,
					entryDate: je.entryDate,
					source: je.source,
					book: je.book,
					reference: je.reference,
					memo: je.memo,
					isManual: je.isManual
				}))
			)
			.onConflictDoNothing({ target: schema.journalEntries.journalCode });
	}

	const allJeRows = await db
		.select({ id: schema.journalEntries.id, journalCode: schema.journalEntries.journalCode })
		.from(schema.journalEntries);
	const jeIdByCode = new Map(allJeRows.map((j) => [j.journalCode, j.id]));

	const allJlValues = transformedJes.flatMap((je) => {
		const jeId = jeIdByCode.get(je.journalCode);
		if (!jeId) return [];
		return je.lines.map((l) => ({
			journalEntryId: jeId,
			lineNo: l.lineNo,
			accountCode: l.accountCode,
			description: l.description,
			debitPence: l.debitPence,
			creditPence: l.creditPence
		}));
	});
	for (const batch of chunkArray(allJlValues, 300)) {
		await db
			.insert(schema.journalLines)
			.values(batch)
			.onConflictDoNothing({
				target: [schema.journalLines.journalEntryId, schema.journalLines.lineNo]
			});
	}

	const checkValues = checksCsv.map((r) => ({
		id: r.id.trim(),
		category: r.category.trim(),
		name: r.name.trim(),
		status: r.status.trim(),
		detail: r.detail.trim(),
		expected: toNumericString(parseNumeric(r.expected)),
		actual: toNumericString(parseNumeric(r.actual)),
		variance: toNumericString(parseNumeric(r.variance))
	}));
	await db
		.insert(schema.verificationChecks)
		.values(checkValues)
		.onConflictDoNothing({ target: schema.verificationChecks.id });

	// ------------------------------------------------------------------------
	// 8. Seed WDB Weeks (61), Rota Entries (~693), Goods Received (409), Petty Cash (1,162)
	// ------------------------------------------------------------------------
	const hourLabels = rawDashboard.wdb?.hourLabels ?? [...DEFAULT_WDB_HOUR_SLOTS];
	const rawWdbByKey = new Map(
		(rawDashboard.wdb?.weeks ?? []).map((w) => [`${mapLegacyBranchId(w.store)}|${w.we}`, w])
	);

	const wdbWeekValues = wdbWeeklyCsv.map((r) => {
		const branchId = mapLegacyBranchId(r.Store);
		const weekEnding = r.WeekEnding.trim();
		const rawW = rawWdbByKey.get(`${branchId}|${weekEnding}`);

		return {
			branchId,
			weekStart: r.WeekStart.trim(),
			weekEnding,
			month: r.Month.trim(),
			source: r.Source.trim() || 'xls',
			sourceFile: r.File.trim(),
			completedBy: rawW?.by?.trim() ?? '',
			hasSales: r.HasSales.trim().toLowerCase() === 'true',
			hourlyStatus: r.HourlyStatus.trim() || 'EMPTY',
			forecastSales: toNumericString(parseNumeric(r.ForecastSales)),
			grossSales: toNumericString(parseNumeric(r.GrossSales)),
			netSales: toNumericString(parseNumeric(r.NetSales)),
			vatAmount: toNumericString(parseNumeric(r.VAT)),
			cardTakings: toNumericString(parseNumeric(r.CardTakings)),
			pettyCash: toNumericString(parseNumeric(r.PettyCash)),
			cashToBank: toNumericString(parseNumeric(r.CashToBank)),
			actualCashBanked: toNumericString(parseNumeric(r.ActualCashBanked)),
			cashVariance: toNumericString(parseNumeric(r.CashVariance)),
			foodPurchases: toNumericString(parseNumeric(r.FoodPurchases)),
			foodUsage: toNumericString(parseNumeric(r.FoodUsage)),
			nonFoodPurchases: toNumericString(parseNumeric(r.NonFoodPurchases)),
			foodGpPct: toNumericString(parseNumeric(r.FoodGP_Pct)),
			wastageSalesVal: toNumericString(parseNumeric(r.WastageSalesVal)),
			wastageOpsCost: toNumericString(parseNumeric(r.WastageOpsCost)),
			refundCount: Math.round(parseNumeric(r.RefundCount)),
			refundValue: toNumericString(parseNumeric(r.RefundValue)),
			rotaForecastHrs: toNumericString(parseNumeric(r.RotaForecastHrs)),
			rotaActualHrs: toNumericString(parseNumeric(r.RotaActualHrs)),
			rotaOperationalHrs: toNumericString(parseNumeric(r.RotaOperationalHrs)),
			dailyFigures: rawW ? transformDailyArraysToFigures(rawW) : null,
			hourlySales: rawW ? transformHourlyGridToMap(rawW.hrG, hourLabels) : null
		};
	});

	await db
		.insert(schema.wdbWeeks)
		.values(wdbWeekValues)
		.onConflictDoNothing({ target: [schema.wdbWeeks.branchId, schema.wdbWeeks.weekEnding] });

	const allWdbWeeks = await db
		.select({
			id: schema.wdbWeeks.id,
			branchId: schema.wdbWeeks.branchId,
			weekEnding: schema.wdbWeeks.weekEnding
		})
		.from(schema.wdbWeeks);
	const wdbWeekIdByKey = new Map(allWdbWeeks.map((w) => [`${w.branchId}|${w.weekEnding}`, w.id]));

	// Rota Entries from RAW_DATA.wdb.weeks[*].rStaff
	const rotaValues: Array<{
		wdbWeekId: string;
		branchId: BranchId;
		weekEnding: string;
		staffName: string;
		roleLabel: string;
		contractHrs: string;
		shifts: ReturnType<typeof transformRotaStaffRows>[number]['shifts'];
		forecastHrs: ReturnType<typeof transformRotaStaffRows>[number]['forecastHrs'];
		actualHrs: ReturnType<typeof transformRotaStaffRows>[number]['actualHrs'];
		sortOrder: number;
	}> = [];

	for (const rawW of rawDashboard.wdb?.weeks ?? []) {
		const branchId = mapLegacyBranchId(rawW.store);
		const weekId = wdbWeekIdByKey.get(`${branchId}|${rawW.we}`);
		if (!weekId) continue;
		const staffRows = transformRotaStaffRows(rawW.rStaff);
		for (const sr of staffRows) {
			rotaValues.push({
				wdbWeekId: weekId,
				branchId,
				weekEnding: rawW.we,
				staffName: sr.staffName,
				roleLabel: sr.roleLabel,
				contractHrs: '0.00',
				shifts: sr.shifts,
				forecastHrs: sr.forecastHrs,
				actualHrs: sr.actualHrs,
				sortOrder: sr.sortOrder
			});
		}
	}
	for (const batch of chunkArray(rotaValues, 250)) {
		await db
			.insert(schema.rotaEntries)
			.values(batch)
			.onConflictDoNothing({
				target: [schema.rotaEntries.wdbWeekId, schema.rotaEntries.staffName]
			});
	}

	// Goods Received (409)
	const goodsValues = wdbGoodsCsv.flatMap((r) => {
		const branchId = mapLegacyBranchId(r.Store);
		const weekEnding = r.WeekEnding.trim();
		const weekId = wdbWeekIdByKey.get(`${branchId}|${weekEnding}`);
		if (!weekId) return [];
		const amount = parseNumeric(r.Amount);
		const deliveries = emptyDayNumbers();
		deliveries.Mon = amount;
		return [
			{
				wdbWeekId: weekId,
				branchId,
				weekEnding,
				supplier: r.Supplier.trim(),
				supplierGroup: mapSupplierGroup(r.Type),
				openingStock: '0.00',
				deliveries,
				totalAmount: toNumericString(amount),
				stockTransfer: '0.00',
				closingStock: '0.00'
			}
		];
	});
	for (const batch of chunkArray(goodsValues, 200)) {
		await db
			.insert(schema.wdbGoodsReceived)
			.values(batch)
			.onConflictDoNothing({
				target: [
					schema.wdbGoodsReceived.wdbWeekId,
					schema.wdbGoodsReceived.supplier,
					schema.wdbGoodsReceived.supplierGroup
				]
			});
	}

	// Petty Cash (1,162)
	const pettyCashValues = wdbPettyCsv.flatMap((r, idx) => {
		const branchId = mapLegacyBranchId(r.store);
		const weekEnding = r.we.trim();
		const weekId = wdbWeekIdByKey.get(`${branchId}|${weekEnding}`);
		if (!weekId) return [];
		const entryDate = r.dt?.trim() || null;
		const hash = computePettyCashRowHash(
			{
				we: r.we,
				store: r.store,
				dt: r.dt ?? '',
				day: r.day ?? '',
				desc: r.desc ?? '',
				cat: r.cat ?? '',
				cost: r.cost ?? '0'
			},
			idx
		);
		return [
			{
				wdbWeekId: weekId,
				branchId,
				weekEnding,
				entryDate,
				dayKey: normalizeDayKey(r.day),
				receiptNo: '',
				description: r.desc.trim(),
				category: r.cat.trim(),
				foodStock: '',
				cost: toNumericString(parseNumeric(r.cost)),
				sourceRowHash: hash
			}
		];
	});
	for (const batch of chunkArray(pettyCashValues, 250)) {
		await db
			.insert(schema.wdbPettyCash)
			.values(batch)
			.onConflictDoNothing({ target: schema.wdbPettyCash.sourceRowHash });
	}

	// ------------------------------------------------------------------------
	// 9. Seed Payroll Runs (27), Payroll Staff Lines (283), Holiday Balances (10)
	// ------------------------------------------------------------------------
	const payrollRunValues = payrollRunsCsv.map((r) => ({
		taxYear: r.TaxYear.trim(),
		period: r.Period.trim(),
		sourceFile: r.File.trim(),
		status: r.Status.trim(),
		statusNote: (r.StatusNote ?? '').trim(),
		payDate: r.PayDate.trim(),
		rawExcelPayDate: r.RawExcelPayDate?.trim() || null,
		staffCount: Math.round(parseNumeric(r.StaffCount)),
		workedHours: toNumericString(parseNumeric(r.WorkedHours)),
		supervisorHours: toNumericString(parseNumeric(r.SupervisorHours)),
		serverHours: toNumericString(parseNumeric(r.ServerHours)),
		cleanerHours: toNumericString(parseNumeric(r.CleanerHours)),
		holidayHours: toNumericString(parseNumeric(r.HolidayHours)),
		holidayPay: toNumericString(parseNumeric(r.HolidayPay)),
		grossPay: toNumericString(parseNumeric(r.GrossPay)),
		employeeNi: toNumericString(parseNumeric(r.EmployeeNI)),
		incomeTax: toNumericString(parseNumeric(r.IncomeTax)),
		employeePension: toNumericString(parseNumeric(r.EmployeePension)),
		netPay: toNumericString(parseNumeric(r.NetPay)),
		employerNi: toNumericString(parseNumeric(r.EmployerNI)),
		employerPension: toNumericString(parseNumeric(r.EmployerPension)),
		hmrcLiability: toNumericString(parseNumeric(r.HMRCLiability)),
		totalEmployerCost: toNumericString(parseNumeric(r.TotalEmployerCost)),
		matchedBankPayDate: r.MatchedBankPayDate?.trim() || null,
		matchedBankAmount: r.MatchedBankAmount?.trim()
			? toNumericString(parseNumeric(r.MatchedBankAmount))
			: null
	}));
	await db
		.insert(schema.payrollRuns)
		.values(payrollRunValues)
		.onConflictDoNothing({
			target: [schema.payrollRuns.taxYear, schema.payrollRuns.period, schema.payrollRuns.sourceFile]
		});

	const allPayrollRuns = await db
		.select({
			id: schema.payrollRuns.id,
			taxYear: schema.payrollRuns.taxYear,
			period: schema.payrollRuns.period,
			payDate: schema.payrollRuns.payDate
		})
		.from(schema.payrollRuns);
	const payrollRunIdByKey = new Map(
		allPayrollRuns.map((r) => [`${r.taxYear}|${r.period}|${r.payDate}`, r.id])
	);

	const payrollStaffValues = payrollStaffCsv.flatMap((r) => {
		const runId = payrollRunIdByKey.get(
			`${r.TaxYear.trim()}|${r.Period.trim()}|${r.PayDate.trim()}`
		);
		if (!runId) return [];
		return [
			{
				payrollRunId: runId,
				employeeName: r.Employee.trim(),
				role: r.Role.trim(),
				workedHours: toNumericString(parseNumeric(r.WorkedHours)),
				supervisorHours: toNumericString(parseNumeric(r.SupervisorHours)),
				serverHours: toNumericString(parseNumeric(r.ServerHours)),
				cleanerHours: toNumericString(parseNumeric(r.CleanerHours)),
				holidayHours: toNumericString(parseNumeric(r.HolidayHours)),
				holidayPay: toNumericString(parseNumeric(r.HolidayPay)),
				rate: toNumericString(parseNumeric(r.Rate)),
				grossPay: toNumericString(parseNumeric(r.GrossPay)),
				employeeNi: toNumericString(parseNumeric(r.EmployeeNI)),
				incomeTax: toNumericString(parseNumeric(r.IncomeTax)),
				employeePension: toNumericString(parseNumeric(r.EmployeePension)),
				netPay: toNumericString(parseNumeric(r.NetPay)),
				employerNi: toNumericString(parseNumeric(r.EmployerNI)),
				employerPension: toNumericString(parseNumeric(r.EmployerPension)),
				totalEmployerCost: toNumericString(parseNumeric(r.TotalEmployerCost))
			}
		];
	});
	for (const batch of chunkArray(payrollStaffValues, 200)) {
		await db
			.insert(schema.payrollStaffLines)
			.values(batch)
			.onConflictDoNothing({
				target: [schema.payrollStaffLines.payrollRunId, schema.payrollStaffLines.employeeName]
			});
	}

	const holidayValues = (rawDashboard.payroll?.holidayBalances ?? []).map((h) => ({
		employeeName: h.name.trim(),
		taxYear: h.taxYear.trim(),
		carryOverHrs: toNumericString(h.carryOver),
		ytdHrs: toNumericString(h.ytdHrs),
		holAccruedHrs: toNumericString(h.holAccrued),
		holTakenHrs: toNumericString(h.holTaken),
		holBalanceHrs: toNumericString(h.holBalance),
		latestRate: toNumericString(h.latestRate),
		estLiability: toNumericString(h.estLiability)
	}));
	if (holidayValues.length > 0) {
		await db
			.insert(schema.payrollHolidayBalances)
			.values(holidayValues)
			.onConflictDoNothing({
				target: [schema.payrollHolidayBalances.employeeName, schema.payrollHolidayBalances.taxYear]
			});
	}

	// ------------------------------------------------------------------------
	// 10. Seed Menu Items (64), Company Debts (7), Forecast Months (12)
	// ------------------------------------------------------------------------
	const menuValues = menuCsv.map((r) => ({
		category: r.Category.trim(),
		item: r.Item.trim(),
		variant: (r.SizeOrVariant ?? '').trim(),
		primarySupplier: (r.PrimarySupplier ?? '').trim(),
		dietaryNotes: (r.DietaryNotes ?? '').trim(),
		priceAuditNote: (r.PriceAuditNote ?? '').trim(),
		menuPriceIncVat: toNumericString(parseNumeric(r.MenuPriceIncVat)),
		estIngredientCost: toNumericString(parseNumeric(r.EstIngredientCost)),
		active: true
	}));
	await db
		.insert(schema.menuItems)
		.values(menuValues)
		.onConflictDoNothing({
			target: [schema.menuItems.category, schema.menuItems.item, schema.menuItems.variant]
		});

	const debtValues = debtCsv.map((r) => ({
		creditor: r.Creditor.trim(),
		category: r.Category.trim(),
		priority: r.Priority.trim(),
		status: r.Status.trim(),
		notes: (r.Notes ?? '').trim(),
		balance: toNumericString(parseNumeric(r.Balance)),
		monthlyPayment: toNumericString(parseNumeric(r.MonthlyPayment)),
		apr: toNumericString(parseNumeric(r.APR)),
		includeInForecast: r.IncludeInForecast.trim().toLowerCase() !== 'no'
	}));
	await db
		.insert(schema.companyDebts)
		.values(debtValues)
		.onConflictDoNothing({ target: schema.companyDebts.creditor });

	const forecastValues = forecastCsv.map((r) => ({
		month: r.Month.trim(),
		seasonalityIdx: toNumericString(parseNumeric(r.SeasonalityIdx), 4),
		openingBalance: toNumericString(parseNumeric(r.OpeningBalance)),
		projectedRevenue: toNumericString(parseNumeric(r.ProjectedRevenue)),
		cogsAndPackaging: toNumericString(parseNumeric(r.COGS_And_Packaging)),
		payroll: toNumericString(parseNumeric(r.Payroll)),
		rent: toNumericString(parseNumeric(r.Rent)),
		utilitiesAndWaste: toNumericString(parseNumeric(r.Utilities_And_Waste)),
		hmrcAndVat: toNumericString(parseNumeric(r.HMRC_And_IncrementalVAT)),
		feesAndOpEx: toNumericString(parseNumeric(r.Fees_And_OtherOpEx)),
		totalOutflows: toNumericString(parseNumeric(r.TotalOperatingOutflows)),
		operatingCashProfit: toNumericString(parseNumeric(r.OperatingCashProfit)),
		directorTakeHome: toNumericString(parseNumeric(r.DirectorTakeHome)),
		netCashMovement: toNumericString(parseNumeric(r.NetCashMovement)),
		closingBalance: toNumericString(parseNumeric(r.ClosingBalance))
	}));
	await db
		.insert(schema.forecastMonths)
		.values(forecastValues)
		.onConflictDoNothing({ target: schema.forecastMonths.month });

	// ------------------------------------------------------------------------
	// 11. Self-Check: Dynamic Trial Balance vs Spill_The_Beans_Trial_Balance.csv
	// ------------------------------------------------------------------------
	const tbAccrual = await db
		.select({
			code: schema.journalLines.accountCode,
			dr: sql<number>`coalesce(sum(${schema.journalLines.debitPence}), 0)::int`,
			cr: sql<number>`coalesce(sum(${schema.journalLines.creditPence}), 0)::int`
		})
		.from(schema.journalLines)
		.groupBy(schema.journalLines.accountCode);

	const dbTbByCode = new Map(tbAccrual.map((r) => [r.code, r.dr - r.cr]));
	let tbMismatches = 0;
	for (const csvRow of trialBalanceCsv) {
		const expectedNet =
			toPence(parseNumeric(csvRow.AccrualCloseDr)) - toPence(parseNumeric(csvRow.AccrualCloseCr));
		const actualNet = dbTbByCode.get(csvRow.Code.trim()) ?? 0;
		if (expectedNet !== actualNet) {
			tbMismatches++;
			console.error(`[TB MISMATCH] ${csvRow.Code} expected=${expectedNet}p actual=${actualNet}p`);
		}
	}

	// ------------------------------------------------------------------------
	// 12. Live PostgreSQL Row Count Verification Table
	// ------------------------------------------------------------------------
	const counts: Array<{ table: string; source: number; dbCount: number }> = [];
	const tableChecks: Array<[string, number, () => Promise<number>]> = [
		[
			'branches',
			2,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.branches))[0].c
		],
		[
			'cold_units',
			20,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.coldUnits))[0].c
		],
		[
			'user',
			profilesFile.profiles.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.user))[0].c
		],
		[
			'account',
			profilesFile.profiles.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.account))[0].c
		],
		[
			'audit_logs',
			auditRows.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.auditLogs))[0].c
		],
		[
			'manual_sections',
			sectionRows.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.manualSections))[0].c
		],
		[
			'manual_chapters',
			chapterRows.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.manualChapters))[0].c
		],
		[
			'manual_quiz_questions',
			quizRows.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.manualQuizQuestions))[0].c
		],
		[
			'bank_statements',
			stmtValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.bankStatements))[0].c
		],
		[
			'excluded_files',
			excludedRows.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.excludedFiles))[0].c
		],
		[
			'bank_transactions',
			txnValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.bankTransactions))[0].c
		],
		[
			'chart_of_accounts',
			coaValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.chartOfAccounts))[0].c
		],
		[
			'journal_entries',
			transformedJes.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.journalEntries))[0].c
		],
		[
			'journal_lines',
			allJlValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.journalLines))[0].c
		],
		[
			'verification_checks',
			checkValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.verificationChecks))[0].c
		],
		[
			'wdb_weeks',
			wdbWeekValues.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.wdbWeeks))[0].c
		],
		[
			'rota_entries',
			rotaValues.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.rotaEntries))[0].c
		],
		[
			'wdb_goods_received',
			goodsValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.wdbGoodsReceived))[0].c
		],
		[
			'wdb_petty_cash',
			pettyCashValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.wdbPettyCash))[0].c
		],
		[
			'payroll_runs',
			payrollRunValues.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.payrollRuns))[0].c
		],
		[
			'payroll_staff_lines',
			payrollStaffValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.payrollStaffLines))[0].c
		],
		[
			'payroll_holiday_balances',
			holidayValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.payrollHolidayBalances))[0]
					.c
		],
		[
			'menu_items',
			menuValues.length,
			async () => (await db.select({ c: sql<number>`count(*)::int` }).from(schema.menuItems))[0].c
		],
		[
			'company_debts',
			debtValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.companyDebts))[0].c
		],
		[
			'forecast_months',
			forecastValues.length,
			async () =>
				(await db.select({ c: sql<number>`count(*)::int` }).from(schema.forecastMonths))[0].c
		]
	];

	for (const [table, source, queryFn] of tableChecks) {
		const dbCount = await queryFn();
		counts.push({ table, source, dbCount });
	}

	console.log('\nTable                      | Source | Live DB | Status');
	console.log('---------------------------+--------+---------+-------');
	let mismatches = 0;
	for (const row of counts) {
		const ok = row.dbCount >= row.source;
		if (!ok) mismatches++;
		console.log(
			`${row.table.padEnd(26)} | ${String(row.source).padStart(6)} | ${String(row.dbCount).padStart(7)} | ${ok ? 'OK' : 'MISSING'}`
		);
	}
	console.log('---------------------------+--------+---------+-------');
	console.log(
		`Trial Balance self-check (${trialBalanceCsv.length} accounts): ${tbMismatches === 0 ? 'EXACT PENNY MATCH (0 mismatches)' : `${tbMismatches} mismatches`}`
	);
	console.log(
		`Migration completed in ${((Date.now() - startedAt) / 1000).toFixed(2)}s (row count diffs: ${mismatches})`
	);

	if (tbMismatches > 0 || mismatches > 0) {
		process.exitCode = 1;
	}
}

main()
	.catch((err) => {
		console.error('Migration failed:', err);
		process.exitCode = 1;
	})
	.finally(async () => {
		await pgClient.end();
	});
