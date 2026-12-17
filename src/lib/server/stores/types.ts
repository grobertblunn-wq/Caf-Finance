import type { StaffContractProfile } from '#lib/domain/rota-ai';
import type {
	AppRole,
	AuditSeverity,
	BranchId,
	BranchScope,
	DayKey,
	DayNumberMap,
	DayStringMap,
	ForecastScenarioConfig,
	ShiftSlot,
	SupplierGroup,
	TempStatus,
	WdbCategorySales,
	WdbDailyFigures,
	WdbHourlySales
} from '#lib/domain/types';
import type { StoreActor } from '#lib/server/auth/guards';

export type { StoreActor };

export interface AuditLogInput {
	eventType: string;
	severity?: AuditSeverity;
	actor: StoreActor;
	branch?: BranchScope;
	targetName?: string | null;
	detail: string;
	metadata?: Record<string, unknown> | null;
}

export interface CreateTeamUserInput {
	name: string;
	displayName?: string;
	email: string;
	password: string;
	role: AppRole;
	branchAccess: BranchScope;
	jobTitle?: string;
	phone?: string;
	customPermissions?: Record<string, boolean>;
	schedulingProfile?: StaffContractProfile;
}

export interface UpdateTeamUserInput {
	name?: string;
	displayName?: string;
	email?: string;
	role?: AppRole;
	branchAccess?: BranchScope;
	jobTitle?: string;
	phone?: string;
	customPermissions?: Record<string, boolean>;
	schedulingProfile?: StaffContractProfile;
}

export interface LogTempReadingInput {
	branchId: BranchId;
	unitId: string;
	weekCommencing: string;
	dayKey: DayKey;
	shift: ShiftSlot;
	tempC: number;
	recordedTime: string;
	initials: string;
	actionTaken?: string;
	recheckTempC?: string;
	recheckTime?: string;
	foodDiscarded?: boolean;
}

export interface UpdateColdUnitInput {
	id: string;
	name: string;
	code?: string;
	active?: boolean;
}

export interface VerifyFridgeWeekInput {
	branchId: BranchId;
	weekCommencing: string;
	probeCalibrated: boolean;
	notes: string;
}

export interface QuizSubmissionAnswer {
	questionId: string;
	selectedIndex: number;
}

export interface SubmitSignoffInput {
	branchId: BranchId;
	staffName: string;
	roleLabel: string;
	handbookVersion?: string;
}

export interface WdbPettyCashCreateInput {
	branchId: BranchId;
	weekEnding: string;
	entryDate?: string | null;
	dayKey: DayKey;
	receiptNo?: string;
	description: string;
	category?: string;
	foodStock?: 'Yes' | 'No' | '';
	cost: number;
}

export interface WdbWastageCreateInput {
	branchId: BranchId;
	weekEnding: string;
	dayKey: DayKey;
	product: string;
	category: string;
	reason: string;
	qty: number;
	salesValue: number;
	opsCost: number;
}

export interface WdbRefundCreateInput {
	branchId: BranchId;
	weekEnding: string;
	dayKey: DayKey;
	receiptRef: string;
	product: string;
	reason: string;
	authorisedBy: string;
	value: number;
}

export interface WdbGoodsRowInput {
	supplier: string;
	supplierGroup: SupplierGroup;
	openingStock: number;
	deliveries: DayNumberMap;
	stockTransfer: number;
	closingStock: number;
}

export interface RotaEntrySaveInput {
	id?: string;
	staffUserId?: string | null;
	staffName: string;
	roleLabel: string;
	contractHrs: number;
	shifts: DayStringMap;
	forecastHrs: DayNumberMap;
	actualHrs: DayNumberMap;
	sortOrder?: number;
}

export interface MenuItemUpsertInput {
	id?: string;
	category: string;
	item: string;
	variant?: string;
	primarySupplier?: string;
	dietaryNotes?: string;
	priceAuditNote?: string;
	menuPriceIncVat: number;
	estIngredientCost: number;
	active?: boolean;
}

export interface CompanyDebtUpsertInput {
	id?: string;
	creditor: string;
	category: string;
	priority: string;
	status: string;
	notes?: string;
	balance: number;
	monthlyPayment: number;
	apr: number;
	includeInForecast: boolean;
}

export interface ForecastScenarioSaveInput {
	name: string;
	modelType: 'forecast' | 'hypothetical';
	configJson: ForecastScenarioConfig;
	overridesJson: Record<string, number>;
}

export interface ManualJournalLineInput {
	accountCode: string;
	description: string;
	debitPence: number;
	creditPence: number;
}

export interface PostManualJournalInput {
	entryDate: string;
	book: 'cash' | 'accrual' | 'both';
	reference: string;
	memo: string;
	lines: ManualJournalLineInput[];
}

export type LedgerSortField = 'date' | 'paidIn' | 'withdrawn' | 'supplier' | 'category';
export type SortDirection = 'asc' | 'desc';

export interface LedgerQueryFilters {
	search?: string;
	month?: string;
	monthFrom?: string;
	monthTo?: string;
	category?: string;
	subcat?: string;
	flowType?: string;
	supplier?: string;
	sortBy?: LedgerSortField;
	sortDir?: SortDirection;
	page?: number;
	pageSize?: number;
}

export interface TempReadingResult {
	id: string;
	status: TempStatus;
	correctiveActionId: string | null;
}

export type { WdbCategorySales, WdbDailyFigures, WdbHourlySales };
