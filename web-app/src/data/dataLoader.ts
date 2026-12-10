import rawData from './workspaceData.json';
import type {
  BranchId,
  ColdUnit,
  CorrectiveAction,
  DayKey,
  ShiftSlot,
  StaffSignOff,
  TempReading,
  WeeklyVerification,
  WorkspaceData,
} from '../types';

export const workspaceData = rawData as unknown as WorkspaceData;

export const DAYS_OF_WEEK: { key: DayKey; label: string }[] = [
  { key: 'Mon', label: 'Monday' },
  { key: 'Tue', label: 'Tuesday' },
  { key: 'Wed', label: 'Wednesday' },
  { key: 'Thu', label: 'Thursday' },
  { key: 'Fri', label: 'Friday' },
  { key: 'Sat', label: 'Saturday' },
  { key: 'Sun', label: 'Sunday' },
];

export const FOURTEEN_ALLERGENS = [
  'Celery',
  'Cereals containing Gluten',
  'Crustaceans',
  'Eggs',
  'Fish',
  'Lupin',
  'Milk',
  'Molluscs',
  'Mustard',
  'Tree Nuts',
  'Peanuts',
  'Sesame Seeds',
  'Soya',
  'Sulphur Dioxide (>10mg/kg)',
];

export const CRITICAL_TEMPS = [
  { label: 'Food Fridges (Target)', value: '0°C – 5°C', detail: '8°C Scotland legal max — take action above 5°C', tone: 'info' as const },
  { label: 'Drinks Fridges', value: '0°C – 8°C', detail: 'Sealed beverages only (milk follows ≤5°C food rule)', tone: 'info' as const },
  { label: 'Freezers', value: '≤ -18°C', detail: 'Investigate & log action if warmer than -15°C', tone: 'info' as const },
  { label: 'Cooking (Scotland)', value: '≥ 75°C', detail: 'Hold core temp ≥75°C for 30s (or 82°C reheating)', tone: 'pass' as const },
  { label: 'Hot Holding', value: '≥ 63°C', detail: 'Never hold hot food below 63°C (danger zone 8–63°C)', tone: 'warn' as const },
  { label: 'Danger Zone', value: '8°C – 63°C', detail: 'Bacteria multiply rapidly — minimise time in this band', tone: 'danger' as const },
];

export function defaultColdUnits(): ColdUnit[] {
  return [
    { id: 'fridge-1', code: 'FRIDGE 1', name: 'Main Kitchen Prep', type: 'fridge', targetMin: 0, targetMax: 5, criticalLimit: 8 },
    { id: 'fridge-2', code: 'FRIDGE 2', name: 'Milk & Barista Under-Counter', type: 'fridge', targetMin: 0, targetMax: 5, criticalLimit: 8 },
    { id: 'fridge-3', code: 'FRIDGE 3', name: 'Front Cake & Deli Display', type: 'fridge', targetMin: 0, targetMax: 5, criticalLimit: 8 },
    { id: 'fridge-4', code: 'FRIDGE 4', name: 'Back Store Upright', type: 'fridge', targetMin: 0, targetMax: 5, criticalLimit: 8 },
    { id: 'fridge-5', code: 'FRIDGE 5', name: 'Salad / Sandwich Prep', type: 'fridge', targetMin: 0, targetMax: 5, criticalLimit: 8 },
    { id: 'drinks-1', code: 'DRINKS 1', name: 'Front Cold Drinks Cabinet', type: 'drinks', targetMin: 0, targetMax: 8, criticalLimit: 10 },
    { id: 'drinks-2', code: 'DRINKS 2', name: 'Back Soft Drinks Chiller', type: 'drinks', targetMin: 0, targetMax: 8, criticalLimit: 10 },
    { id: 'freezer-1', code: 'FREEZER 1', name: 'Main Upright Freezer', type: 'freezer', targetMin: -25, targetMax: -18, criticalLimit: -15 },
    { id: 'freezer-2', code: 'FREEZER 2', name: 'Bakery & Pastry Freezer', type: 'freezer', targetMin: -25, targetMax: -18, criticalLimit: -15 },
    { id: 'freezer-3', code: 'FREEZER 3', name: 'Ice Cream / Under-Counter', type: 'freezer', targetMin: -25, targetMax: -18, criticalLimit: -15 },
  ];
}

export function evaluateTempStatus(unit: ColdUnit, temp: number): 'pass' | 'caution' | 'critical' {
  if (unit.type === 'freezer') {
    if (temp <= unit.targetMax) return 'pass';
    if (temp <= unit.criticalLimit) return 'caution';
    return 'critical';
  }
  // Fridge / Drinks
  if (temp < -2) return 'caution';
  if (temp <= unit.targetMax) return 'pass';
  if (temp <= unit.criticalLimit) return 'caution';
  return 'critical';
}

export function getMondayISO(date = new Date()): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getTodayDayKey(date = new Date()): DayKey {
  const map: DayKey[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[date.getDay()];
}

export function formatGBP(value: number, decimals = 0): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}£${abs.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

// LocalStorage Keys (ready to swap to Supabase when cloud auth is connected)
const STORAGE_KEYS = {
  units: 'stb_cold_units_v1',
  readings: 'stb_temp_readings_v1',
  actions: 'stb_corrective_actions_v1',
  verifications: 'stb_weekly_verifications_v1',
  signoffs: 'stb_staff_signoffs_v1',
  quizScores: 'stb_quiz_scores_v1',
};

export type ReadingsMap = Record<string, TempReading>; // key: `${branch}|${week}|${day}|${shift}|${unitId}`

export function readingKey(
  branch: BranchId,
  weekCommencing: string,
  day: DayKey,
  shift: ShiftSlot,
  unitId: string
): string {
  return `${branch}|${weekCommencing}|${day}|${shift}|${unitId}`;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function loadUnitsByBranch(): Record<BranchId, ColdUnit[]> {
  return safeRead<Record<BranchId, ColdUnit[]>>(STORAGE_KEYS.units, {
    Battlefield: defaultColdUnits(),
    Shawlands: defaultColdUnits(),
  });
}

export function saveUnitsByBranch(units: Record<BranchId, ColdUnit[]>): void {
  safeWrite(STORAGE_KEYS.units, units);
}

export function loadTempReadings(): ReadingsMap {
  const existing = safeRead<ReadingsMap | null>(STORAGE_KEYS.readings, null);
  if (existing) return existing;

  // Seed a realistic initial AM check for the current week so the dashboard looks immediately useful
  const week = getMondayISO();
  const today = getTodayDayKey();
  const nowIso = new Date().toISOString();
  const seeded: ReadingsMap = {};
  const sampleTemps: Record<string, number> = {
    'fridge-1': 3.2,
    'fridge-2': 2.8,
    'fridge-3': 4.1,
    'fridge-4': 3.5,
    'fridge-5': 3.9,
    'drinks-1': 5.4,
    'drinks-2': 6.0,
    'freezer-1': -19.5,
    'freezer-2': -20.2,
    'freezer-3': -18.8,
  };
  const units = defaultColdUnits();
  for (const unit of units) {
    const t = sampleTemps[unit.id];
    seeded[readingKey('Battlefield', week, today, 'AM', unit.id)] = {
      temp: t,
      time: '07:45',
      initials: 'CM',
      status: evaluateTempStatus(unit, t),
      loggedAt: nowIso,
    };
  }
  safeWrite(STORAGE_KEYS.readings, seeded);
  return seeded;
}

export function saveTempReadings(readings: ReadingsMap): void {
  safeWrite(STORAGE_KEYS.readings, readings);
}

export function loadCorrectiveActions(): CorrectiveAction[] {
  return safeRead<CorrectiveAction[]>(STORAGE_KEYS.actions, []);
}

export function saveCorrectiveActions(actions: CorrectiveAction[]): void {
  safeWrite(STORAGE_KEYS.actions, actions);
}

export function loadWeeklyVerifications(): Record<string, WeeklyVerification> {
  return safeRead<Record<string, WeeklyVerification>>(STORAGE_KEYS.verifications, {});
}

export function saveWeeklyVerifications(v: Record<string, WeeklyVerification>): void {
  safeWrite(STORAGE_KEYS.verifications, v);
}

export function loadStaffSignOffs(): StaffSignOff[] {
  const saved = safeRead<StaffSignOff[] | null>(STORAGE_KEYS.signoffs, null);
  if (saved) return saved;
  return workspaceData.hs.signoffs || [];
}

export function saveStaffSignOffs(list: StaffSignOff[]): void {
  safeWrite(STORAGE_KEYS.signoffs, list);
}

export interface QuizScoreRecord {
  sectionId: string;
  score: number;
  total: number;
  pct: number;
  passed: boolean;
  completedAt: string;
}

export function loadQuizScores(): Record<string, Record<string, QuizScoreRecord>> {
  return safeRead<Record<string, Record<string, QuizScoreRecord>>>(STORAGE_KEYS.quizScores, {});
}

export function saveQuizScores(scores: Record<string, Record<string, QuizScoreRecord>>): void {
  safeWrite(STORAGE_KEYS.quizScores, scores);
}
