export type BranchId = 'battlefield' | 'shawlands';
export type BranchScope = 'all' | BranchId;
export type AppRole = 'admin' | 'manager' | 'staff';
export type ColdUnitType = 'fridge' | 'drinks' | 'freezer';
export type ShiftSlot = 'AM' | 'PM';
export type TempStatus = 'pass' | 'caution' | 'critical';
export type DayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
export type AuditSeverity = 'info' | 'warning' | 'security' | 'admin';
export type SupplierGroup = 'food' | 'nonfood';
export type AccountType = 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
export type NormalBalance = 'DR' | 'CR';

export const DAY_KEYS: readonly DayKey[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const BRANCH_IDS: readonly BranchId[] = ['battlefield', 'shawlands'];

export type DayNumberMap = Record<DayKey, number>;
export type DayStringMap = Record<DayKey, string>;

export interface ManualSpec {
	label: string;
	value: string;
}

export interface ManualCallout {
	type: string;
	title: string;
	text: string;
}

export interface WdbDailyFigures {
	salesVat: DayNumberMap;
	salesNonVat: DayNumberMap;
	voucherSales: DayNumberMap;
	cardTakings: DayNumberMap;
	discountsTill: DayNumberMap;
	vouchersRedeemed: DayNumberMap;
	actualCashBanked: DayNumberMap;
	forecastSales: DayNumberMap;
	complimentaryDrinks: DayNumberMap;
	noSalesCount: DayNumberMap;
	disc10Count: DayNumberMap;
	disc10Value: DayNumberMap;
	disc20Count: DayNumberMap;
	disc20Value: DayNumberMap;
	disc25Count: DayNumberMap;
	disc25Value: DayNumberMap;
	staffDrinksCount: DayNumberMap;
}

export type WdbCategorySales = Record<string, DayNumberMap>;
export type WdbHourlySales = Record<string, DayNumberMap>;

export interface QuizAnswerRecord {
	questionId: string;
	selectedIndex: number;
	correctIndex: number;
	isCorrect: boolean;
}

export interface ForecastScenarioConfig {
	[key: string]: number | string | boolean;
}
