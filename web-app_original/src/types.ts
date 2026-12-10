export type RoleTier = 'owner' | 'manager' | 'supervisor' | 'keyholder' | 'server';
export type BranchId = 'Battlefield' | 'Shawlands';
export type BranchFilter = BranchId | 'All';
export type NavSection =
  | 'home'
  | 'finance'
  | 'wdb'
  | 'rota'
  | 'fridge'
  | 'manual'
  | 'signoff'
  | 'team';

export interface BranchInfo {
  id: BranchId;
  name: string;
  company: string;
  location: string;
}

export interface UserPermissions {
  // Operations & Health & Safety
  fridge_log: boolean;
  fridge_verify: boolean;
  hs_read: boolean;
  hs_signoff: boolean;
  hs_verify_signoff: boolean;

  // Staff Rota (standalone scheduling)
  rota_view: boolean;
  rota_manage: boolean;

  // Weekly Day Book (interactive workbook)
  wdb_workbook: boolean;

  // Business & Finance Dashboard (per-tab access)
  pnl: boolean;
  wdb: boolean;
  menu: boolean;
  forecast: boolean;
  debt: boolean;
  drivers: boolean;
  payroll: boolean;
  suppliers: boolean;
  ledger: boolean;
  bookkeeping: boolean;
  audit: boolean;

  // Owner Administration & Monitoring
  access_admin: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  role: string;
  tier: RoleTier;
  jobTitle: string;
  branch: BranchFilter;
  pin: string;
  email?: string;
  phone?: string;
  active: boolean;
  isOwner?: boolean;
  createdAt?: string;
  permissions: UserPermissions;
}

export interface AuthSession {
  profileId: string;
  branch: BranchId;
  signedInAt: string;
  remember: boolean;
}

export type AuditEventType =
  | 'login_success'
  | 'login_failed'
  | 'login_lockout'
  | 'logout'
  | 'section_view'
  | 'branch_switch'
  | 'preview_start'
  | 'preview_end'
  | 'temp_logged'
  | 'corrective_action'
  | 'weekly_verify'
  | 'signoff_submitted'
  | 'signoff_verified'
  | 'profile_created'
  | 'profile_updated'
  | 'permissions_updated'
  | 'pin_reset'
  | 'profile_status_changed'
  | 'profile_deleted';

export type AuditSeverity = 'info' | 'warning' | 'security' | 'admin';

export interface AccessAuditEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  severity: AuditSeverity;
  actorId: string;
  actorName: string;
  actorRole: string;
  actorTier: RoleTier;
  branch: BranchFilter;
  detail: string;
  targetName?: string;
}

export interface WdbWeek {
  store: string;
  weekStart: string;
  weekEnding: string;
  month: string;
  grossSales: number;
  netSales: number;
  vat: number;
  cardTakings: number;
  pettyCash: number;
  cashToBank: number;
  cashVariance: number;
  foodPurchases: number;
  foodUsage: number;
  nonFoodPurchases: number;
  foodGpPct: number;
  wastageSalesVal: number;
  refundCount: number;
  refundValue: number;
  rotaForecastHrs: number;
  rotaActualHrs: number;
}

export interface ForecastMonth {
  month: string;
  openingBalance: number;
  projectedRevenue: number;
  cogsAndPackaging: number;
  payroll: number;
  rent: number;
  utilitiesAndWaste: number;
  hmrcAndVat: number;
  feesAndOpEx: number;
  totalOutflows: number;
  operatingCashProfit: number;
  directorTakeHome: number;
  netCashMovement: number;
  closingBalance: number;
}

export interface MenuItem {
  category: string;
  item: string;
  variant: string;
  priceIncVat: number;
  netPrice: number;
  estCost: number;
  gpPct: number;
  supplier: string;
  dietary: string;
}

export interface DebtItem {
  creditor: string;
  category: string;
  balance: number;
  monthlyPayment: number;
  apr: number;
  priority: string;
  status: string;
  notes: string;
}

export interface PayrollRun {
  taxYear: string;
  period: string;
  status: string;
  payDate: string;
  staffCount: number;
  workedHours: number;
  grossPay: number;
  netPay: number;
  hmrcLiability: number;
  totalEmployerCost: number;
  matchedBankAmount: number;
}

export interface StatementAudit {
  statementDate: string;
  periodStart: string;
  periodEnd: string;
  prevBalance: number;
  paidIn: number;
  withdrawn: number;
  newBalance: number;
  txnCount: number;
}

export interface MonthlyCashflow {
  month: string;
  income: number;
  outflows: number;
  net: number;
}

export interface ManualSpec {
  label: string;
  value: string;
}

export interface ManualCallout {
  type: 'tip' | 'legal' | 'hazard' | string;
  title: string;
  text: string;
}

export interface ManualChapter {
  id: string;
  title: string;
  summary: string;
  specs: ManualSpec[];
  steps: string[];
  callout: ManualCallout | null;
}

export interface QuizQuestion {
  q: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface ManualSection {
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
  chapters: ManualChapter[];
  quiz: QuizQuestion[];
}

export interface QuickRef {
  premises: string;
  firstAider: string;
  fireAssembly: string;
  shutoffs: string;
  localEho: string;
  nearestAe: string;
  gasEmergency: string;
}

export interface WorkspaceData {
  syncedAt: string;
  branches: BranchInfo[];
  profiles: UserProfile[];
  finance: {
    wdbWeekly: WdbWeek[];
    forecast12m: ForecastMonth[];
    menuCosting: MenuItem[];
    companyDebt: DebtItem[];
    payrollRuns: PayrollRun[];
    statementsAudit: StatementAudit[];
    transactionsSummary: {
      totalTransactions: number;
      monthlyCashflow: MonthlyCashflow[];
      topExpenseCategories: { category: string; amount: number }[];
      topSuppliers: { supplier: string; amount: number }[];
    };
  };
  hs: {
    quickRefByBranch: Record<BranchId, QuickRef>;
    manuals: ManualSection[];
    signoffs: StaffSignOff[];
  };
}

// Interactive Fridge & Freezer Check Types
export type ColdUnitType = 'fridge' | 'drinks' | 'freezer';
export type ShiftSlot = 'AM' | 'PM';
export type DayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface ColdUnit {
  id: string;
  code: string;
  name: string;
  type: ColdUnitType;
  targetMin: number;
  targetMax: number;
  criticalLimit: number;
}

export interface TempReading {
  temp: number;
  time: string;
  initials: string;
  status: 'pass' | 'caution' | 'critical';
  loggedAt: string;
  correctiveActionId?: string;
}

export interface CorrectiveAction {
  id: string;
  branch: BranchId;
  weekCommencing: string;
  date: string;
  day: DayKey;
  shift: ShiftSlot;
  unitId: string;
  unitName: string;
  recordedTemp: number;
  actionTaken: string;
  recheckTemp: string;
  recheckTime: string;
  foodDiscarded: boolean;
  signedBy: string;
  createdAt: string;
}

export interface WeeklyVerification {
  branch: BranchId;
  weekCommencing: string;
  managerName: string;
  probeCalibrated: boolean;
  notes: string;
  signedAt: string;
}

export interface StaffSignOff {
  id: string;
  staffName: string;
  role: string;
  branch: BranchId;
  handbookVersion: string;
  sectionsPassed: string[];
  declaredAt: string;
  verifiedByManager?: string;
}
