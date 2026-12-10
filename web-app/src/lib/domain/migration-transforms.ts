import { createHash } from 'node:crypto';
import {
	DAY_KEYS,
	type AppRole,
	type AuditSeverity,
	type BranchId,
	type BranchScope,
	type DayKey,
	type DayNumberMap,
	type DayStringMap,
	type SupplierGroup,
	type WdbDailyFigures,
	type WdbHourlySales
} from './types';
import {
	emptyDayNumbers,
	emptyDayStrings,
	emptyWdbDailyFigures,
	parseNumeric,
	parseShiftHours,
	round2,
	toPence,
	validateBalancedJournalLines
} from './calculations';

// ============================================================================
// Raw HTML Extraction (`business-dashboard.html` -> `RAW_DATA`)
// ============================================================================

export interface RawExcludedFile {
	file: string;
	account: string;
	reason: string;
}

export interface RawHolidayBalance {
	name: string;
	taxYear: string;
	carryOver: number;
	ytdHrs: number;
	holAccrued: number;
	holTaken: number;
	holBalance: number;
	latestRate: number;
	estLiability: number;
}

export interface RawWdbRotaStaff {
	n: string;
	sh: string[];
	fc: number;
	ac: number;
}

export interface RawWdbWeek {
	id: string;
	store: string;
	src: string;
	by?: string;
	we: string;
	ws: string;
	m: string;
	file: string;
	hs: boolean;
	dFc?: number[];
	dS?: number[];
	dC?: number[];
	dE?: number[];
	dK?: number[];
	hrSt?: string;
	hrG?: number[][];
	rStaff?: RawWdbRotaStaff[];
}

export interface RawDashboardData {
	excluded?: RawExcludedFile[];
	payroll?: {
		holidayBalances?: RawHolidayBalance[];
	};
	wdb?: {
		hourLabels?: string[];
		weeks?: RawWdbWeek[];
	};
}

export function extractRawDataFromDashboardHtml(html: string): RawDashboardData {
	const marker = 'const RAW_DATA = ';
	const idx = html.indexOf(marker);
	if (idx === -1) {
		throw new Error('Could not locate `const RAW_DATA = ` in business-dashboard.html');
	}
	const start = idx + marker.length;
	let depth = 0;
	let inStr = false;
	let esc = false;
	let end = start;

	for (let i = start; i < html.length; i++) {
		const c = html[i];
		if (inStr) {
			if (esc) {
				esc = false;
			} else if (c === '\\') {
				esc = true;
			} else if (c === '"') {
				inStr = false;
			}
		} else {
			if (c === '"') {
				inStr = true;
			} else if (c === '{') {
				depth++;
			} else if (c === '}') {
				depth--;
				if (depth === 0) {
					end = i + 1;
					break;
				}
			}
		}
	}

	if (end <= start) {
		throw new Error('Unterminated RAW_DATA JSON object in business-dashboard.html');
	}
	return JSON.parse(html.slice(start, end)) as RawDashboardData;
}

// ============================================================================
// Legacy Access Profile & Audit Log Transforms
// ============================================================================

export interface LegacyProfileInput {
	id: string;
	name: string;
	role?: string;
	tier?: string;
	jobTitle?: string;
	email?: string;
	phone?: string;
	isOwner?: boolean;
	active?: boolean;
	branch?: string;
	perms?: Record<string, boolean>;
	createdAt?: string;
}

export interface NormalizedSeedUser {
	legacyProfileId: string;
	name: string;
	displayName: string;
	email: string;
	role: AppRole;
	branchAccess: BranchScope;
	jobTitle: string;
	phone: string;
	active: boolean;
	customPermissions: Record<string, boolean>;
}

export function mapLegacyTierToRole(tier?: string, isOwner?: boolean): AppRole {
	if (isOwner || tier === 'owner' || tier === 'admin') return 'admin';
	if (tier === 'manager') return 'manager';
	return 'staff';
}

export function mapLegacyBranchScope(branch?: string): BranchScope {
	const clean = (branch ?? '').trim().toLowerCase();
	if (clean === 'all') return 'all';
	if (clean === 'shawlands') return 'shawlands';
	return 'battlefield';
}

export function mapLegacyBranchId(branch?: string): BranchId {
	return (branch ?? '').trim().toLowerCase() === 'shawlands' ? 'shawlands' : 'battlefield';
}

export function transformLegacyProfile(
	profile: LegacyProfileInput,
	fallbackEmailMap?: Record<string, string>
): NormalizedSeedUser {
	const role = mapLegacyTierToRole(profile.tier, profile.isOwner);
	const branchAccess = role === 'admin' ? 'all' : mapLegacyBranchScope(profile.branch);
	const rawEmail = (profile.email ?? '').trim().toLowerCase();
	const fallbackEmail =
		fallbackEmailMap?.[profile.id] ??
		(role === 'manager'
			? 'callum@spillthebeans.local'
			: role === 'staff'
				? 'staff@spillthebeans.local'
				: 'owner@spillthebeans.local');

	const email = rawEmail || fallbackEmail;
	const customPermissions: Record<string, boolean> = {};
	if (role === 'manager' && profile.perms) {
		const financeKeys = [
			'pnl',
			'wdb',
			'menu',
			'forecast',
			'debt',
			'drivers',
			'payroll',
			'suppliers',
			'ledger',
			'audit'
		];
		for (const key of financeKeys) {
			if (profile.perms[key] === true) {
				customPermissions[key === 'wdb' ? 'wdbAnalytics' : key] = true;
			}
		}
	}

	return {
		legacyProfileId: profile.id,
		name: profile.name.trim(),
		displayName: profile.name.trim().split(' ')[0] || profile.name.trim(),
		email,
		role,
		branchAccess,
		jobTitle: (profile.jobTitle || profile.role || 'Server / Barista').trim(),
		phone: (profile.phone ?? '').trim(),
		active: profile.active !== false,
		customPermissions
	};
}

export interface LegacyAuditEntryInput {
	id: string;
	timestamp: string;
	eventType: string;
	severity?: string;
	actorId?: string;
	actorName: string;
	actorRole?: string;
	actorTier?: string;
	branch?: string;
	targetName?: string;
	detail: string;
}

export function normalizeAuditSeverity(severity?: string): AuditSeverity {
	if (severity === 'warning' || severity === 'security' || severity === 'admin') {
		return severity;
	}
	return 'info';
}

export function transformLegacyAuditEntry(
	entry: LegacyAuditEntryInput,
	legacyProfileToUserId: ReadonlyMap<string, string>
) {
	return {
		id: entry.id,
		occurredAt: new Date(entry.timestamp),
		eventType: entry.eventType,
		severity: normalizeAuditSeverity(entry.severity),
		actorUserId: entry.actorId ? (legacyProfileToUserId.get(entry.actorId) ?? null) : null,
		actorName: entry.actorName,
		actorRole: entry.actorRole || entry.actorTier || 'staff',
		branch: mapLegacyBranchScope(entry.branch),
		targetName: entry.targetName ?? null,
		detail: entry.detail,
		metadata: entry.actorTier ? { legacyActorTier: entry.actorTier } : null
	};
}

// ============================================================================
// General Journal CSV -> Grouped & Integer-Pence-Verified JEs
// ============================================================================

export interface RawGeneralJournalCsvRow {
	JournalID: string;
	Date: string;
	Source: string;
	Reference: string;
	AccountCode: string;
	AccountName?: string;
	AccountType?: string;
	Description: string;
	Debit: string;
	Credit: string;
	Balanced?: string;
}

export interface TransformedJournalLine {
	lineNo: number;
	accountCode: string;
	description: string;
	debitPence: number;
	creditPence: number;
}

export interface TransformedJournalEntry {
	journalCode: string;
	entryDate: string;
	source: string;
	book: 'both' | 'accrual';
	reference: string;
	memo: string;
	isManual: boolean;
	lines: TransformedJournalLine[];
}

export function transformGeneralJournalRows(
	rows: readonly RawGeneralJournalCsvRow[]
): TransformedJournalEntry[] {
	const grouped = new Map<string, TransformedJournalEntry>();

	for (const row of rows) {
		const code = row.JournalID.trim();
		const source = row.Source.trim().toUpperCase();
		let entry = grouped.get(code);
		if (!entry) {
			entry = {
				journalCode: code,
				entryDate: row.Date.trim(),
				source,
				// BANK entries belong to both Cash-Basis and Accrual books; PAYROLL/WDB/PROVISION are Accrual-only
				book: source === 'BANK' ? 'both' : 'accrual',
				reference: row.Reference.trim(),
				memo: '',
				isManual: source === 'MANUAL',
				lines: []
			};
			grouped.set(code, entry);
		}
		entry.lines.push({
			lineNo: entry.lines.length + 1,
			accountCode: row.AccountCode.trim(),
			description: row.Description.trim(),
			debitPence: toPence(parseNumeric(row.Debit)),
			creditPence: toPence(parseNumeric(row.Credit))
		});
	}

	const entries = [...grouped.values()];
	for (const entry of entries) {
		const check = validateBalancedJournalLines(entry.lines);
		if (!check.valid) {
			throw new Error(`Invalid General Journal entry ${entry.journalCode}: ${check.error}`);
		}
	}
	return entries;
}

// ============================================================================
// WDB Petty Cash, Goods Received, Daily/Hourly Hydration & Rota Transforms
// ============================================================================

export function computePettyCashRowHash(
	row: {
		we: string;
		store: string;
		dt: string;
		day: string;
		desc: string;
		cat: string;
		cost: string;
	},
	rowIndex: number
): string {
	const payload = [
		row.we.trim(),
		row.store.trim().toLowerCase(),
		row.dt.trim(),
		row.day.trim(),
		row.desc.trim(),
		row.cat.trim(),
		parseNumeric(row.cost).toFixed(2),
		String(rowIndex)
	].join('|');
	return createHash('sha256').update(payload).digest('hex');
}

export function normalizeDayKey(raw: string): DayKey {
	const clean = raw.trim().slice(0, 3).toLowerCase();
	const found = DAY_KEYS.find((d) => d.toLowerCase() === clean);
	return found ?? 'Mon';
}

export function mapSupplierGroup(rawType: string): SupplierGroup {
	return rawType.trim().toLowerCase().includes('food & drink') ? 'food' : 'nonfood';
}

export function transformDailyArraysToFigures(week: RawWdbWeek): WdbDailyFigures | null {
	if (!week.dS && !week.dC && !week.dK && !week.dFc) return null;
	const df = emptyWdbDailyFigures();
	for (let i = 0; i < DAY_KEYS.length; i++) {
		const d = DAY_KEYS[i];
		const gross = parseNumeric(week.dS?.[i]);
		df.salesVat[d] = round2(gross);
		df.cardTakings[d] = round2(parseNumeric(week.dC?.[i]));
		df.actualCashBanked[d] = round2(parseNumeric(week.dK?.[i]));
		df.forecastSales[d] = round2(parseNumeric(week.dFc?.[i]));
	}
	return df;
}

export function transformHourlyGridToMap(
	hrG: number[][] | undefined,
	hourLabels: readonly string[]
): WdbHourlySales | null {
	if (!hrG || hrG.length === 0) return null;
	const out: WdbHourlySales = {};
	for (let h = 0; h < hrG.length; h++) {
		const label = hourLabels[h] ?? `Slot ${h + 1}`;
		const dayMap = emptyDayNumbers();
		const row = hrG[h] ?? [];
		for (let i = 0; i < DAY_KEYS.length; i++) {
			dayMap[DAY_KEYS[i]] = round2(parseNumeric(row[i]));
		}
		out[label] = dayMap;
	}
	return out;
}

export interface TransformedRotaRow {
	staffName: string;
	roleLabel: string;
	shifts: DayStringMap;
	forecastHrs: DayNumberMap;
	actualHrs: DayNumberMap;
	sortOrder: number;
}

export function transformRotaStaffRows(
	rStaff: readonly RawWdbRotaStaff[] | undefined
): TransformedRotaRow[] {
	if (!rStaff || rStaff.length === 0) return [];
	const seenCounts = new Map<string, number>();
	const result: TransformedRotaRow[] = [];

	for (let idx = 0; idx < rStaff.length; idx++) {
		const item = rStaff[idx];
		const baseName = (item.n || 'Unassigned').trim() || 'Unassigned';
		const prevCount = seenCounts.get(baseName) ?? 0;
		seenCounts.set(baseName, prevCount + 1);
		const staffName = prevCount === 0 ? baseName : `${baseName} #${prevCount + 1}`;

		const shifts = emptyDayStrings();
		const forecastHrs = emptyDayNumbers();
		const actualHrs = emptyDayNumbers();

		const parsedDays: Array<{ day: DayKey; hrs: number }> = [];
		for (let i = 0; i < DAY_KEYS.length; i++) {
			const day = DAY_KEYS[i];
			const sh = (item.sh?.[i] ?? '').trim();
			shifts[day] = sh;
			const parsed = parseShiftHours(sh);
			if (parsed !== null && parsed > 0) {
				parsedDays.push({ day, hrs: parsed });
				forecastHrs[day] = parsed;
				actualHrs[day] = parsed;
			}
		}

		// If total forecast/actual from source differs from parsed shifts (e.g. shorthand/custom shifts),
		// preserve exact historical weekly totals cleanly
		const parsedTotal = round2(parsedDays.reduce((s, x) => s + x.hrs, 0));
		const srcFc = round2(parseNumeric(item.fc));
		const srcAc = round2(parseNumeric(item.ac));

		if (Math.abs(parsedTotal - srcFc) > 0.05) {
			if (parsedDays.length > 0 && parsedTotal > 0) {
				const scale = srcFc / parsedTotal;
				let acc = 0;
				for (let i = 0; i < parsedDays.length; i++) {
					const val =
						i === parsedDays.length - 1 ? round2(srcFc - acc) : round2(parsedDays[i].hrs * scale);
					forecastHrs[parsedDays[i].day] = val;
					acc = round2(acc + val);
				}
			} else if (srcFc > 0) {
				forecastHrs.Mon = srcFc;
			}
		}

		if (Math.abs(parsedTotal - srcAc) > 0.05) {
			if (parsedDays.length > 0 && parsedTotal > 0) {
				const scale = srcAc / parsedTotal;
				let acc = 0;
				for (let i = 0; i < parsedDays.length; i++) {
					const val =
						i === parsedDays.length - 1 ? round2(srcAc - acc) : round2(parsedDays[i].hrs * scale);
					actualHrs[parsedDays[i].day] = val;
					acc = round2(acc + val);
				}
			} else if (srcAc > 0) {
				actualHrs.Mon = srcAc;
			}
		}

		result.push({
			staffName,
			roleLabel: 'Server',
			shifts,
			forecastHrs,
			actualHrs,
			sortOrder: idx + 1
		});
	}

	return result;
}
