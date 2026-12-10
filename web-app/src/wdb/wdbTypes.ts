import type { BranchId, DayKey } from '../types';

export type WdbSheetTab =
  | 'summary'
  | 'wbd'
  | 'hourly'
  | 'rota'
  | 'expenses'
  | 'wastage'
  | 'refunds'
  | 'goods';

export const WDB_DAYS: { key: DayKey; full: string }[] = [
  { key: 'Mon', full: 'Monday' },
  { key: 'Tue', full: 'Tuesday' },
  { key: 'Wed', full: 'Wednesday' },
  { key: 'Thu', full: 'Thursday' },
  { key: 'Fri', full: 'Friday' },
  { key: 'Sat', full: 'Saturday' },
  { key: 'Sun', full: 'Sunday' },
];

export type DayNumberMap = Record<DayKey, number>;
export type DayStringMap = Record<DayKey, string>;

export interface WdbCategoryDef {
  id: string;
  label: string;
  group: 'Drink' | 'Food' | 'Other';
}

export const WDB_CATEGORIES: WdbCategoryDef[] = [
  { id: 'hot_drinks', label: 'Hot Drinks', group: 'Drink' },
  { id: 'soft_drinks', label: 'Soft / Cold Drinks', group: 'Drink' },
  { id: 'blended_drinks', label: 'Blended / Iced Drinks', group: 'Drink' },
  { id: 'kids_drinks', label: 'Kids Drinks', group: 'Drink' },
  { id: 'open_drink_vat', label: 'Open Drink (VAT)', group: 'Drink' },
  { id: 'open_drink_nonvat', label: 'Open Drink (Non-VAT)', group: 'Drink' },
  { id: 'breakfast', label: 'Breakfast', group: 'Food' },
  { id: 'hot_food', label: 'Hot Food', group: 'Food' },
  { id: 'sandwiches_sitin', label: 'Sandwiches & Toasties (Sit-In)', group: 'Food' },
  { id: 'sandwiches_takeaway', label: 'Sandwiches & Toasties (Takeaway)', group: 'Food' },
  { id: 'cakes_sitin', label: 'Cakes & Pastries (Sit-In)', group: 'Food' },
  { id: 'cakes_takeaway', label: 'Cakes & Pastries (Takeaway)', group: 'Food' },
  { id: 'desserts', label: 'Desserts', group: 'Food' },
  { id: 'confectionery', label: 'Confectionery & Snacks', group: 'Food' },
  { id: 'kids_food', label: 'Kids Food', group: 'Food' },
  { id: 'fruit', label: 'Fruit', group: 'Food' },
  { id: 'deals', label: 'Deals / Meal Bundles', group: 'Food' },
  { id: 'open_food_vat', label: 'Open Food (VAT)', group: 'Food' },
  { id: 'open_food_nonvat', label: 'Open Food (Non-VAT)', group: 'Food' },
  { id: 'vouchers_sold', label: 'Vouchers Sold', group: 'Other' },
  { id: 'retail_other', label: 'Retail / Newspapers / Other', group: 'Other' },
];

export const HOURLY_SLOTS: string[] = [
  'Before 08:00',
  '08:00 - 09:00',
  '09:00 - 10:00',
  '10:00 - 11:00',
  '11:00 - 12:00',
  '12:00 - 13:00',
  '13:00 - 14:00',
  '14:00 - 15:00',
  '15:00 - 16:00',
  '16:00 - 17:00',
  '17:00 - 18:00',
  '18:00 - 19:00',
  '19:00 - 20:00',
  '20:00 - 21:00',
  '21:00 - 22:00',
  '22:00 - 23:00',
  'After 23:00',
];

export interface RotaStaffRow {
  id: string;
  name: string;
  role: string;
  contractHrs: number;
  shifts: DayStringMap;
  forecastHrs: DayNumberMap;
  actualHrs: DayNumberMap;
}

export interface ExpenseEntry {
  id: string;
  day: DayKey;
  receiptNo: string;
  description: string;
  foodStock: '' | 'Yes' | 'No';
  cost: number;
}

export interface WastageEntry {
  id: string;
  day: DayKey;
  product: string;
  category: string;
  reason: string;
  qty: number;
  salesValue: number;
  opsCost: number;
}

export interface RefundEntry {
  id: string;
  day: DayKey;
  receiptRef: string;
  product: string;
  reason: string;
  authorisedBy: string;
  value: number;
}

export interface GoodsSupplierRow {
  id: string;
  supplier: string;
  group: 'food' | 'nonfood';
  openingStock: number;
  deliveries: DayNumberMap;
  stockTransfer: number;
  closingStock: number;
}

export interface WdbWorkbook {
  id: string; // `${branch}|${weekEnding}`
  branch: BranchId;
  weekEnding: string; // Sunday YYYY-MM-DD
  completedBy: string;
  updatedAt: string;

  // WBD Main Sheet
  salesVat: DayNumberMap;
  salesNonVat: DayNumberMap;
  voucherSales: DayNumberMap;
  categorySales: Record<string, DayNumberMap>;
  cardTakings: DayNumberMap;
  discountsTill: DayNumberMap;
  vouchersRedeemed: DayNumberMap;
  actualCashBanked: DayNumberMap;

  // Other Till Info
  complimentaryDrinks: DayNumberMap;
  noSalesCount: DayNumberMap;
  disc10Count: DayNumberMap;
  disc10Value: DayNumberMap;
  disc20Count: DayNumberMap;
  disc20Value: DayNumberMap;
  disc25Count: DayNumberMap;
  disc25Value: DayNumberMap;
  staffDrinksCount: DayNumberMap;

  // Hourly Figures
  hourlySales: Record<string, DayNumberMap>; // slot -> DayNumberMap
  forecastSales: DayNumberMap;

  // Rota
  rota: RotaStaffRow[];

  // Logs
  expenses: ExpenseEntry[];
  wastage: WastageEntry[];
  refunds: RefundEntry[];

  // Goods Received
  goods: GoodsSupplierRow[];
}

export function emptyDayNumbers(): DayNumberMap {
  return { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
}

export function emptyDayStrings(): DayStringMap {
  return { Mon: '', Tue: '', Wed: '', Thu: '', Fri: '', Sat: '', Sun: '' };
}

export function getUpcomingSundayISO(date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun, 1=Mon...
  const diff = day === 0 ? 0 : 7 - day;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getDayDatesForWeekEnding(weekEndingIso: string): Record<DayKey, string> {
  const parts = weekEndingIso.split('-').map(Number);
  const sun = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  const out = {} as Record<DayKey, string>;
  // Mon = -6 ... Sun = 0
  WDB_DAYS.forEach((d, idx) => {
    const dt = new Date(sun);
    dt.setDate(sun.getDate() - (6 - idx));
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    out[d.key] = `${d.key} ${dd}/${mm}`;
  });
  return out;
}

export function getWeekStartingISO(weekEndingIso: string): string {
  const parts = weekEndingIso.split('-').map(Number);
  const sun = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  const mon = new Date(sun);
  mon.setDate(sun.getDate() - 6);
  return `${mon.getFullYear()}-${String(mon.getMonth() + 1).padStart(2, '0')}-${String(mon.getDate()).padStart(2, '0')}`;
}

const DEFAULT_ROTA_STAFF: [string, string, number][] = [
  ['Callum Mackey', 'Manager', 40],
  ['Alfie MacKenzie', 'Keyholder', 32],
  ['Leah Cuellar-Jackson', 'Keyholder', 32],
  ['Kieran Holt', 'Supervisor', 32],
  ['Jonathon Hunter', 'Server', 24],
  ['Belle Rana', 'Server', 24],
  ['Loris Roberts', 'Server', 20],
  ['Liudmyla Kolesnyk', 'Keyholder', 28],
  ['Hazel Smith', 'Server', 20],
  ['Emily (Cleaning)', 'Cleaner', 12],
  ['Training / Induction', 'Trainee', 0],
];

const DEFAULT_FOOD_SUPPLIERS = [
  'JB Foods',
  'Grahams',
  'Crolla',
  'Italian Aroma',
  'Adamsons',
  'Lomond Foods',
  'Fife Creamery',
  'Next Day',
  'Other Food Supplier 1',
  'Other Food Supplier 2',
  'Other Food Supplier 3',
];

const DEFAULT_NONFOOD_SUPPLIERS = [
  'Marshall Wilson',
  'Packaging & Cups',
  'Cleaning Supplies',
  'Other Non-Food Supplier',
];

export function createBlankWdbWorkbook(
  branch: BranchId,
  weekEnding: string,
  completedBy = ''
): WdbWorkbook {
  const categorySales: Record<string, DayNumberMap> = {};
  WDB_CATEGORIES.forEach((c) => {
    categorySales[c.id] = emptyDayNumbers();
  });

  const hourlySales: Record<string, DayNumberMap> = {};
  HOURLY_SLOTS.forEach((slot) => {
    hourlySales[slot] = emptyDayNumbers();
  });

  const rota: RotaStaffRow[] = DEFAULT_ROTA_STAFF.map(([name, role, contractHrs], idx) => ({
    id: `staff_${idx + 1}`,
    name,
    role,
    contractHrs,
    shifts: emptyDayStrings(),
    forecastHrs: emptyDayNumbers(),
    actualHrs: emptyDayNumbers(),
  }));

  const goods: GoodsSupplierRow[] = [
    ...DEFAULT_FOOD_SUPPLIERS.map((supplier, idx) => ({
      id: `food_${idx + 1}`,
      supplier,
      group: 'food' as const,
      openingStock: 0,
      deliveries: emptyDayNumbers(),
      stockTransfer: 0,
      closingStock: 0,
    })),
    ...DEFAULT_NONFOOD_SUPPLIERS.map((supplier, idx) => ({
      id: `nonfood_${idx + 1}`,
      supplier,
      group: 'nonfood' as const,
      openingStock: 0,
      deliveries: emptyDayNumbers(),
      stockTransfer: 0,
      closingStock: 0,
    })),
  ];

  return {
    id: `${branch}|${weekEnding}`,
    branch,
    weekEnding,
    completedBy,
    updatedAt: new Date().toISOString(),
    salesVat: emptyDayNumbers(),
    salesNonVat: emptyDayNumbers(),
    voucherSales: emptyDayNumbers(),
    categorySales,
    cardTakings: emptyDayNumbers(),
    discountsTill: emptyDayNumbers(),
    vouchersRedeemed: emptyDayNumbers(),
    actualCashBanked: emptyDayNumbers(),
    complimentaryDrinks: emptyDayNumbers(),
    noSalesCount: emptyDayNumbers(),
    disc10Count: emptyDayNumbers(),
    disc10Value: emptyDayNumbers(),
    disc20Count: emptyDayNumbers(),
    disc20Value: emptyDayNumbers(),
    disc25Count: emptyDayNumbers(),
    disc25Value: emptyDayNumbers(),
    staffDrinksCount: emptyDayNumbers(),
    hourlySales,
    forecastSales: emptyDayNumbers(),
    rota,
    expenses: [],
    wastage: [],
    refunds: [],
    goods,
  };
}

const WDB_STORAGE_KEY = 'stb_wdb_workbooks_v1';

export function loadAllWdbWorkbooks(): Record<string, WdbWorkbook> {
  try {
    const raw = localStorage.getItem(WDB_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, WdbWorkbook>;
  } catch {
    return {};
  }
}

export function saveAllWdbWorkbooks(map: Record<string, WdbWorkbook>): void {
  try {
    localStorage.setItem(WDB_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}
