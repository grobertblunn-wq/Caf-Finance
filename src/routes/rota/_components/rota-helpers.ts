import {
	emptyDayNumbers,
	emptyDayStrings,
	getShiftTone,
	parseNumeric,
	round2,
	snapToSundayISO,
	sumDayNumbers,
	type ShiftTone
} from '#lib/domain/calculations';
import {
	DAY_KEYS,
	type DayKey,
	type DayNumberMap,
	type DayStringMap,
	type WdbDailyFigures
} from '#lib/domain/types';

export const ROTA_DAYS: readonly { key: DayKey; full: string }[] = [
	{ key: 'Mon', full: 'Monday' },
	{ key: 'Tue', full: 'Tuesday' },
	{ key: 'Wed', full: 'Wednesday' },
	{ key: 'Thu', full: 'Thursday' },
	{ key: 'Fri', full: 'Friday' },
	{ key: 'Sat', full: 'Saturday' },
	{ key: 'Sun', full: 'Sunday' }
];

export const ROTA_ROLE_PRESETS: readonly string[] = [
	'Manager',
	'Supervisor',
	'Keyholder',
	'Barista',
	'Server',
	'Kitchen',
	'Cleaner',
	'Trainee'
];

export interface EditableRotaRow {
	id: string;
	persisted: boolean;
	staffUserId: string | null;
	staffName: string;
	roleLabel: string;
	contractHrs: number;
	shifts: DayStringMap;
	forecastHrs: DayNumberMap;
	actualHrs: DayNumberMap;
	sortOrder: number;
}

export interface ShiftToneMeta {
	tone: ShiftTone;
	label: string;
	badgeClass: string;
}

export function classifyShiftTone(rawShift: string): ShiftToneMeta {
	const tone = getShiftTone(rawShift);
	switch (tone) {
		case 'open':
			return {
				tone,
				label: 'Open',
				badgeClass: 'border-border-strong/70 bg-status-pass-soft text-status-pass'
			};
		case 'mid':
			return {
				tone,
				label: 'Mid',
				badgeClass: 'border-status-info/30 bg-status-info-soft text-status-info'
			};
		case 'close':
			return {
				tone,
				label: 'Close',
				badgeClass: 'border-pine-light bg-pine-mid text-mint-light'
			};
		case 'holiday':
			return {
				tone,
				label: 'Hol',
				badgeClass: 'border-status-warn/35 bg-status-warn-soft text-status-warn'
			};
		case 'sick':
			return {
				tone,
				label: 'Sick',
				badgeClass: 'border-status-danger/35 bg-status-danger-soft text-status-danger'
			};
		case 'off':
			return {
				tone,
				label: 'Off',
				badgeClass: 'border-dashed border-border-sage bg-surface-subtle text-ink-light'
			};
		default:
			return {
				tone: 'empty',
				label: '—',
				badgeClass: 'border-border-sage/70 bg-white text-ink-light'
			};
	}
}

export const SHIFT_LEGEND: readonly {
	tone: ShiftTone;
	title: string;
	hint: string;
	cls: string;
}[] = [
	{
		tone: 'open',
		title: 'Open',
		hint: '< 09:00',
		cls: 'border-border-strong/70 bg-status-pass-soft text-status-pass'
	},
	{
		tone: 'mid',
		title: 'Mid',
		hint: '09:00–10:59',
		cls: 'border-status-info/30 bg-status-info-soft text-status-info'
	},
	{
		tone: 'close',
		title: 'Close',
		hint: '≥ 11:00',
		cls: 'border-pine-light bg-pine-mid text-mint-light'
	},
	{
		tone: 'holiday',
		title: 'Holiday',
		hint: 'H / HOL',
		cls: 'border-status-warn/35 bg-status-warn-soft text-status-warn'
	},
	{
		tone: 'sick',
		title: 'Sick',
		hint: 'S / SICK',
		cls: 'border-status-danger/35 bg-status-danger-soft text-status-danger'
	},
	{
		tone: 'off',
		title: 'Off',
		hint: 'X / OFF',
		cls: 'border-dashed border-border-sage bg-surface-subtle text-ink-light'
	}
];

export function normalizeDayNumberMap(input?: Partial<DayNumberMap> | null): DayNumberMap {
	const out = emptyDayNumbers();
	if (!input) return out;
	for (const d of DAY_KEYS) {
		out[d] = round2(parseNumeric(input[d]));
	}
	return out;
}

export function normalizeDayStringMap(input?: Partial<DayStringMap> | null): DayStringMap {
	const out = emptyDayStrings();
	if (!input) return out;
	for (const d of DAY_KEYS) {
		out[d] = typeof input[d] === 'string' ? input[d] : '';
	}
	return out;
}

export function computeDailyGrossSales(
	dailyFigures: WdbDailyFigures | null | undefined
): DayNumberMap {
	const out = emptyDayNumbers();
	if (!dailyFigures) return out;
	for (const d of DAY_KEYS) {
		out[d] = round2(
			parseNumeric(dailyFigures.salesVat?.[d]) +
				parseNumeric(dailyFigures.salesNonVat?.[d]) +
				parseNumeric(dailyFigures.voucherSales?.[d])
		);
	}
	return out;
}

export interface RotaComputedSummary {
	forecastByDay: DayNumberMap;
	actualByDay: DayNumberMap;
	cleaningByDay: DayNumberMap;
	trainingByDay: DayNumberMap;
	operationalByDay: DayNumberMap;
	salesByDay: DayNumberMap;
	salesPerManHrByDay: DayNumberMap;
	headcountByDay: DayNumberMap;
	totalForecastHrs: number;
	totalActualHrs: number;
	totalCleaningHrs: number;
	totalTrainingHrs: number;
	totalOperationalHrs: number;
	totalGrossSales: number;
	weeklySalesPerManHr: number;
}

export function computeRotaSummary(
	rows: readonly EditableRotaRow[],
	dailySales: DayNumberMap,
	fallbackWeeklyGrossSales: number
): RotaComputedSummary {
	const forecastByDay = emptyDayNumbers();
	const actualByDay = emptyDayNumbers();
	const cleaningByDay = emptyDayNumbers();
	const trainingByDay = emptyDayNumbers();
	const operationalByDay = emptyDayNumbers();
	const salesPerManHrByDay = emptyDayNumbers();
	const headcountByDay = emptyDayNumbers();

	for (const row of rows) {
		const roleLower = row.roleLabel.toLowerCase();
		const isClean = roleLower.includes('clean');
		const isTrain = roleLower.includes('train');

		for (const d of DAY_KEYS) {
			const fc = parseNumeric(row.forecastHrs[d]);
			const ac = parseNumeric(row.actualHrs[d]);
			forecastByDay[d] = round2(forecastByDay[d] + fc);
			actualByDay[d] = round2(actualByDay[d] + ac);
			if (isClean) cleaningByDay[d] = round2(cleaningByDay[d] + ac);
			if (isTrain) trainingByDay[d] = round2(trainingByDay[d] + ac);

			const tone = getShiftTone(row.shifts[d] ?? '');
			const isScheduledWork =
				tone === 'open' || tone === 'mid' || tone === 'close' || fc > 0 || ac > 0;
			if (isScheduledWork) {
				headcountByDay[d] += 1;
			}
		}
	}

	const dailySalesTotal = sumDayNumbers(dailySales);
	const totalGrossSales = dailySalesTotal > 0 ? dailySalesTotal : round2(fallbackWeeklyGrossSales);

	for (const d of DAY_KEYS) {
		operationalByDay[d] = round2(Math.max(0, actualByDay[d] - cleaningByDay[d] - trainingByDay[d]));
		salesPerManHrByDay[d] =
			operationalByDay[d] > 0 ? round2(dailySales[d] / operationalByDay[d]) : 0;
	}

	const totalForecastHrs = sumDayNumbers(forecastByDay);
	const totalActualHrs = sumDayNumbers(actualByDay);
	const totalCleaningHrs = sumDayNumbers(cleaningByDay);
	const totalTrainingHrs = sumDayNumbers(trainingByDay);
	const totalOperationalHrs = round2(
		Math.max(0, totalActualHrs - totalCleaningHrs - totalTrainingHrs)
	);
	const weeklySalesPerManHr =
		totalOperationalHrs > 0 ? round2(totalGrossSales / totalOperationalHrs) : 0;

	return {
		forecastByDay,
		actualByDay,
		cleaningByDay,
		trainingByDay,
		operationalByDay,
		salesByDay: dailySales,
		salesPerManHrByDay,
		headcountByDay,
		totalForecastHrs,
		totalActualHrs,
		totalCleaningHrs,
		totalTrainingHrs,
		totalOperationalHrs,
		totalGrossSales,
		weeklySalesPerManHr
	};
}

export function isCurrentUserRow(
	row: Pick<EditableRotaRow, 'staffUserId' | 'staffName'>,
	currentUser: { id: string; name: string; displayName?: string } | null | undefined
): boolean {
	if (!currentUser) return false;
	if (row.staffUserId && row.staffUserId === currentUser.id) return true;
	const rowNorm = row.staffName.trim().toLowerCase();
	if (!rowNorm) return false;
	const nameNorm = currentUser.name.trim().toLowerCase();
	const displayNorm = (currentUser.displayName ?? '').trim().toLowerCase();
	return rowNorm === nameNorm || (displayNorm.length > 0 && rowNorm === displayNorm);
}

export function shiftSundayISO(weekEndingIso: string, deltaWeeks: number): string {
	const snapped = snapToSundayISO(weekEndingIso);
	const [y, m, d] = snapped.split('-').map(Number);
	const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	dt.setUTCDate(dt.getUTCDate() + deltaWeeks * 7);
	const yyyy = dt.getUTCFullYear();
	const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
	const dd = String(dt.getUTCDate()).padStart(2, '0');
	return `${yyyy}-${mm}-${dd}`;
}

export function getDayDatesForWeekEnding(weekEndingIso: string): Record<DayKey, string> {
	const snapped = snapToSundayISO(weekEndingIso);
	const [y, m, d] = snapped.split('-').map(Number);
	const sun = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
	const out = {} as Record<DayKey, string>;
	DAY_KEYS.forEach((day, idx) => {
		const dt = new Date(sun.getTime());
		dt.setUTCDate(sun.getUTCDate() - (6 - idx));
		const dd = String(dt.getUTCDate()).padStart(2, '0');
		const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
		out[day] = `${dd}/${mm}`;
	});
	return out;
}
