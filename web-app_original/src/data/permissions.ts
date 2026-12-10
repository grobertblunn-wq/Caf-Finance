import type { NavSection, RoleTier, UserPermissions, UserProfile } from '../types';

export type PermissionKey = keyof UserPermissions;

/**
 * Strict 5-tier position hierarchy (highest -> lowest):
 * Owner (5) > Manager (4) > Supervisor (3) > Keyholder (2) > Server (1)
 */
export const ROLE_HIERARCHY: RoleTier[] = [
  'owner',
  'manager',
  'supervisor',
  'keyholder',
  'server',
];

export const ROLE_RANK: Record<RoleTier, number> = {
  owner: 5,
  manager: 4,
  supervisor: 3,
  keyholder: 2,
  server: 1,
};

export interface RoleMeta {
  tier: RoleTier;
  rank: number;
  label: string;
  defaultRole: string;
  shortDesc: string;
  description: string;
  badgeClass: string;
  avatarClass: string;
  darkBadgeClass: string;
}

export const ROLE_META: Record<RoleTier, RoleMeta> = {
  owner: {
    tier: 'owner',
    rank: 5,
    label: 'Owner',
    defaultRole: 'Owner / Director',
    shortDesc: 'Full unrestricted access + Audit',
    description:
      'Locked full access to every financial dashboard, WDB, H&S tool, branch, profile manager, and access audit monitor.',
    badgeClass: 'bg-[#17231E] text-[#D7EFE3]',
    avatarClass: 'bg-[#17231E] text-[#D7EFE3] ring-2 ring-[#4A9477]',
    darkBadgeClass: 'bg-[#2E6F56] text-white',
  },
  manager: {
    tier: 'manager',
    rank: 4,
    label: 'Manager',
    defaultRole: 'Café Manager',
    shortDesc: 'WDB, Verify + Assign team privileges',
    description:
      'Branch WDB trading, fridge & sign-off verification, plus ability to create profiles and assign privileges to Supervisor, Keyholder & Server.',
    badgeClass: 'bg-[#E8F2FA] text-[#225E8A]',
    avatarClass: 'bg-[#225E8A] text-white ring-2 ring-[#225E8A]/30',
    darkBadgeClass: 'bg-[#225E8A] text-white',
  },
  supervisor: {
    tier: 'supervisor',
    rank: 3,
    label: 'Supervisor',
    defaultRole: 'Shift Supervisor',
    shortDesc: 'Shift ops, WDB & H&S verify',
    description:
      'Shift supervision: CookSafe fridge logs & weekly checks, H&S manual, sign-off checks, and optional WDB entry.',
    badgeClass: 'bg-[#EAF2EE] text-[#2E6F56] border border-[#7BB59D]/60',
    avatarClass: 'bg-[#2E6F56] text-white ring-2 ring-[#2E6F56]/25',
    darkBadgeClass: 'bg-[#3E6B58] text-white',
  },
  keyholder: {
    tier: 'keyholder',
    rank: 2,
    label: 'Keyholder',
    defaultRole: 'Keyholder',
    shortDesc: 'Open/close checks & H&S',
    description:
      'Opening & closing shift responsibility: AM/PM fridge checks, H&S manual, and staff sign-off (plus any extra permissions granted by Management).',
    badgeClass: 'bg-[#FEF4E2] text-[#B86E08] border border-[#B86E08]/25',
    avatarClass: 'bg-[#3E6B58] text-[#D7EFE3] ring-2 ring-[#7BB59D]/40',
    darkBadgeClass: 'bg-[#4A9477]/35 text-[#D7EFE3] border border-[#4A9477]/60',
  },
  server: {
    tier: 'server',
    rank: 1,
    label: 'Server',
    defaultRole: 'Server / Barista',
    shortDesc: 'Fridge logs, Manual & Sign-Off',
    description:
      'Front-of-house & barista team: log AM/PM fridge temps, read H&S manual & quizzes, and complete induction sign-off.',
    badgeClass: 'bg-[#F4F8F6] text-[#4C6158] border border-[#D5E2DC]',
    avatarClass: 'bg-[#4C6158] text-white',
    darkBadgeClass: 'bg-white/10 text-[#D7EFE3] border border-white/20',
  },
};

export function normalizeTier(raw: unknown, roleHint?: string, isOwner?: boolean): RoleTier {
  if (isOwner) return 'owner';
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'owner' || s === 'director') return 'owner';
  if (s === 'manager' || s.includes('manager')) return 'manager';
  if (s === 'supervisor' || s.includes('supervisor')) return 'supervisor';
  if (s === 'keyholder' || s.includes('keyholder') || s.includes('key holder')) return 'keyholder';
  if (s === 'server' || s === 'staff' || s.includes('barista') || s.includes('server')) return 'server';

  const r = String(roleHint || '').trim().toLowerCase();
  if (r.includes('owner') || r.includes('director')) return 'owner';
  if (r.includes('manager')) return 'manager';
  if (r.includes('supervisor')) return 'supervisor';
  if (r.includes('keyholder') || r.includes('key holder')) return 'keyholder';
  return 'server';
}

export function getRoleRank(tier: RoleTier): number {
  return ROLE_RANK[tier] ?? 1;
}

export type PermissionGroupId = 'ops' | 'rota' | 'wdb' | 'finance' | 'admin';

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  shortLabel: string;
  description: string;
  group: PermissionGroupId;
  businessTabId?: string;
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  // Operations & Health & Safety
  {
    key: 'fridge_log',
    label: 'Log Fridge & Freezer Temps',
    shortLabel: 'Fridge Log',
    description: 'Record AM/PM cold storage temperatures and HACCP corrective actions',
    group: 'ops',
  },
  {
    key: 'fridge_verify',
    label: 'Verify Fridge Sheet & Edit Units',
    shortLabel: 'Verify Temps',
    description: 'Sign off weekly temperature verifications and rename fridge/freezer units',
    group: 'ops',
  },
  {
    key: 'hs_read',
    label: 'H&S Manual & Training Quizzes',
    shortLabel: 'H&S Manual',
    description: 'Read CookSafe food hygiene handbook sections, allergens, and take quizzes',
    group: 'ops',
  },
  {
    key: 'hs_signoff',
    label: 'Submit Staff Sign-Off',
    shortLabel: 'Sign-Off',
    description: 'Submit personal food hygiene & safety induction declaration',
    group: 'ops',
  },
  {
    key: 'hs_verify_signoff',
    label: 'Verify Staff Sign-Offs',
    shortLabel: 'Verify Sign-Offs',
    description: 'Review and counter-sign employee handbook induction declarations',
    group: 'ops',
  },

  // Staff Rota
  {
    key: 'rota_view',
    label: 'View Weekly Staff Rota',
    shortLabel: 'View Rota',
    description: 'View published branch shift schedules, weekly hours, and shift assignments',
    group: 'rota',
  },
  {
    key: 'rota_manage',
    label: 'Edit & Manage Staff Rota',
    shortLabel: 'Manage Rota',
    description: 'Create and edit weekly shifts, forecast/actual hours, contract hours, and staff rows',
    group: 'rota',
  },

  // Weekly Day Book
  {
    key: 'wdb_workbook',
    label: 'Interactive Weekly Day Book (WDB)',
    shortLabel: 'WDB Entry',
    description: 'Open and enter daily sales, Z-reads, petty cash, wastage, refunds & goods received',
    group: 'wdb',
  },

  // Business & Finance Dashboard (per-tab)
  {
    key: 'pnl',
    label: '1. Money In & Out (P&L)',
    shortLabel: 'P&L',
    description: 'Bank income, outflows, profit & loss summary',
    group: 'finance',
    businessTabId: 'pnl',
  },
  {
    key: 'wdb',
    label: '2. Daily Ops & Rota (WDB Dashboard)',
    shortLabel: 'WDB Charts',
    description: 'Historical WDB sales, food GP%, and rota dashboard tab',
    group: 'finance',
    businessTabId: 'wdb',
  },
  {
    key: 'menu',
    label: '3. Menu & Margin Engine',
    shortLabel: 'Menu GP',
    description: 'Menu pricing, ingredient costings, and item margin breakdown',
    group: 'finance',
    businessTabId: 'menu',
  },
  {
    key: 'forecast',
    label: '4 & 5. 12-Month & Hypothetical Forecast',
    shortLabel: 'Forecast',
    description: 'Cashflow projections and scenario modelling',
    group: 'finance',
    businessTabId: 'forecast',
  },
  {
    key: 'debt',
    label: '6. Debt & Liabilities',
    shortLabel: 'Debt',
    description: 'Creditor balances, APRs, and repayment schedule',
    group: 'finance',
    businessTabId: 'debt',
  },
  {
    key: 'drivers',
    label: '7. Key Cost Drivers',
    shortLabel: 'Cost Drivers',
    description: 'Fixed vs variable operating cost ratios',
    group: 'finance',
    businessTabId: 'drivers',
  },
  {
    key: 'payroll',
    label: '8. Payroll & Workforce',
    shortLabel: 'Payroll',
    description: 'Monthly payroll runs, HMRC liabilities, and total staff costs',
    group: 'finance',
    businessTabId: 'payroll',
  },
  {
    key: 'suppliers',
    label: '9. Supplier & Price Tracker',
    shortLabel: 'Suppliers',
    description: 'Supplier spend totals and unit price movement tracking',
    group: 'finance',
    businessTabId: 'suppliers',
  },
  {
    key: 'ledger',
    label: '10. Transaction Ledger',
    shortLabel: 'Ledger',
    description: 'Full reconciled bank transaction register',
    group: 'finance',
    businessTabId: 'ledger',
  },
  {
    key: 'bookkeeping',
    label: '11. Double-Entry Books & Verification',
    shortLabel: 'Double-Entry',
    description: 'General Journal, Trial Balance, Balance Sheet, 12-Point Audit & adjusting entries',
    group: 'finance',
    businessTabId: 'bookkeeping',
  },
  {
    key: 'audit',
    label: '12. Reconciliation & Import',
    shortLabel: 'Bank Audit',
    description: 'RBS bank statement audit and Google WDB sync tools',
    group: 'finance',
    businessTabId: 'audit',
  },

  // Team & Access Delegation
  {
    key: 'access_admin',
    label: 'Manage Subordinate Profiles & Privileges',
    shortLabel: 'Team Admin',
    description:
      'Create profiles and assign privileges to positions strictly below your rank (Owner also gets full Access Audit Monitor)',
    group: 'admin',
  },
];

export const PERMISSION_GROUPS: {
  id: PermissionGroupId;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'ops',
    title: 'Daily Operations & CookSafe H&S',
    subtitle: 'Fridge logs, food hygiene handbook, and staff sign-offs',
  },
  {
    id: 'rota',
    title: 'Staff Rota & Scheduling',
    subtitle: 'Standalone weekly shift schedule, forecast hours, and actual hours worked',
  },
  {
    id: 'wdb',
    title: 'Weekly Day Book (WDB)',
    subtitle: 'Branch trading workbook for daily takings, cash reconciliation, and stock',
  },
  {
    id: 'finance',
    title: 'Business & Finance Dashboard Tabs',
    subtitle: 'Choose exact financial tabs this person is allowed to view',
  },
  {
    id: 'admin',
    title: 'Team Management & Privilege Delegation',
    subtitle: 'Allow assigning privileges to positions strictly below this role in the hierarchy',
  },
];

export const ALL_PERMISSIONS_TRUE: UserPermissions = {
  fridge_log: true,
  fridge_verify: true,
  hs_read: true,
  hs_signoff: true,
  hs_verify_signoff: true,
  rota_view: true,
  rota_manage: true,
  wdb_workbook: true,
  pnl: true,
  wdb: true,
  menu: true,
  forecast: true,
  debt: true,
  drivers: true,
  payroll: true,
  suppliers: true,
  ledger: true,
  bookkeeping: true,
  audit: true,
  access_admin: true,
};

export function defaultPermissionsForTier(tier: RoleTier): UserPermissions {
  if (tier === 'owner') {
    return { ...ALL_PERMISSIONS_TRUE };
  }
  if (tier === 'manager') {
    return {
      fridge_log: true,
      fridge_verify: true,
      hs_read: true,
      hs_signoff: true,
      hs_verify_signoff: true,
      rota_view: true,
      rota_manage: true,
      wdb_workbook: true,
      pnl: false,
      wdb: true,
      menu: false,
      forecast: false,
      debt: false,
      drivers: false,
      payroll: false,
      suppliers: false,
      ledger: false,
      bookkeeping: false,
      audit: false,
      access_admin: true, // Managers can assign privileges to Supervisor > Keyholder > Server
    };
  }
  if (tier === 'supervisor') {
    return {
      fridge_log: true,
      fridge_verify: true,
      hs_read: true,
      hs_signoff: true,
      hs_verify_signoff: true,
      rota_view: true,
      rota_manage: true,
      wdb_workbook: true,
      pnl: false,
      wdb: false,
      menu: false,
      forecast: false,
      debt: false,
      drivers: false,
      payroll: false,
      suppliers: false,
      ledger: false,
      bookkeeping: false,
      audit: false,
      access_admin: false,
    };
  }
  if (tier === 'keyholder') {
    return {
      fridge_log: true,
      fridge_verify: false,
      hs_read: true,
      hs_signoff: true,
      hs_verify_signoff: false,
      rota_view: true,
      rota_manage: false,
      wdb_workbook: false,
      pnl: false,
      wdb: false,
      menu: false,
      forecast: false,
      debt: false,
      drivers: false,
      payroll: false,
      suppliers: false,
      ledger: false,
      bookkeeping: false,
      audit: false,
      access_admin: false,
    };
  }
  // server
  return {
    fridge_log: true,
    fridge_verify: false,
    hs_read: true,
    hs_signoff: true,
    hs_verify_signoff: false,
    rota_view: true,
    rota_manage: false,
    wdb_workbook: false,
    pnl: false,
    wdb: false,
    menu: false,
    forecast: false,
    debt: false,
    drivers: false,
    payroll: false,
    suppliers: false,
    ledger: false,
    bookkeeping: false,
    audit: false,
    access_admin: false,
  };
}

export function normalizePermissions(
  raw: Partial<UserPermissions> | Record<string, unknown> | undefined,
  tier: RoleTier
): UserPermissions {
  if (tier === 'owner') {
    return { ...ALL_PERMISSIONS_TRUE };
  }
  const base = defaultPermissionsForTier(tier);
  if (!raw || typeof raw !== 'object') return base;

  const r = raw as Record<string, unknown>;
  const pick = (key: PermissionKey, fallback: boolean): boolean =>
    typeof r[key] === 'boolean' ? (r[key] as boolean) : fallback;

  return {
    fridge_log: pick('fridge_log', base.fridge_log),
    fridge_verify: pick(
      'fridge_verify',
      typeof r.hs_manage === 'boolean' ? (r.hs_manage as boolean) : base.fridge_verify
    ),
    hs_read: pick('hs_read', base.hs_read),
    hs_signoff: pick('hs_signoff', base.hs_signoff),
    hs_verify_signoff: pick(
      'hs_verify_signoff',
      typeof r.hs_manage === 'boolean' ? (r.hs_manage as boolean) : base.hs_verify_signoff
    ),
    rota_view: pick('rota_view', base.rota_view),
    rota_manage: pick('rota_manage', base.rota_manage),
    wdb_workbook: pick(
      'wdb_workbook',
      typeof r.wdb === 'boolean' ? (r.wdb as boolean) : base.wdb_workbook
    ),
    pnl: pick('pnl', base.pnl),
    wdb: pick('wdb', base.wdb),
    menu: pick('menu', base.menu),
    forecast: pick('forecast', base.forecast),
    debt: pick('debt', base.debt),
    drivers: pick('drivers', base.drivers),
    payroll: pick('payroll', base.payroll),
    suppliers: pick('suppliers', base.suppliers),
    ledger: pick('ledger', base.ledger),
    bookkeeping: pick('bookkeeping', base.bookkeeping),
    audit: pick('audit', base.audit),
    access_admin: pick('access_admin', base.access_admin),
  };
}

export function getEffectivePermissions(profile: UserProfile): UserPermissions {
  if (profile.tier === 'owner' || profile.isOwner) {
    return { ...ALL_PERMISSIONS_TRUE };
  }
  return normalizePermissions(profile.permissions, profile.tier);
}

/**
 * Hierarchy & Delegation Safeguards
 * - Owner (rank 5) can manage everyone and assign any tier / permission.
 * - Non-owner with `access_admin` (e.g. Manager, rank 4) can ONLY manage positions
 *   strictly below their rank (Supervisor 3, Keyholder 2, Server 1), within their branch scope.
 * - Non-owner can ONLY toggle permissions that they themselves hold (no privilege escalation),
 *   and only Owner can grant `access_admin`.
 */
export function canAccessTeamAdmin(profile: UserProfile): boolean {
  if (profile.tier === 'owner') return true;
  const perms = getEffectivePermissions(profile);
  return Boolean(perms.access_admin) && getRoleRank(profile.tier) > ROLE_RANK.server;
}

export function getAssignableTiersForActor(actor: UserProfile): RoleTier[] {
  if (actor.tier === 'owner') return [...ROLE_HIERARCHY];
  const actorRank = getRoleRank(actor.tier);
  return ROLE_HIERARCHY.filter((tier) => getRoleRank(tier) < actorRank);
}

export function canManageTargetProfile(actor: UserProfile, target: UserProfile): boolean {
  if (actor.tier === 'owner') return true;
  if (!canAccessTeamAdmin(actor)) return false;
  if (actor.id === target.id) return false;
  if (getRoleRank(target.tier) >= getRoleRank(actor.tier)) return false;
  // Branch scope: single-branch manager only manages profiles in their branch
  if (actor.branch !== 'All' && target.branch !== actor.branch) return false;
  return true;
}

export function canActorTogglePermission(actor: UserProfile, key: PermissionKey): boolean {
  if (actor.tier === 'owner') return true;
  if (!canAccessTeamAdmin(actor)) return false;
  // Only Owner can grant team administration authority to prevent chain escalation
  if (key === 'access_admin') return false;
  const actorPerms = getEffectivePermissions(actor);
  return Boolean(actorPerms[key]);
}

export const BUSINESS_TAB_PERMISSION_MAP: Record<string, PermissionKey> = {
  pnl: 'pnl',
  wdb: 'wdb',
  menu: 'menu',
  forecast: 'forecast',
  hypothetical: 'forecast',
  debt: 'debt',
  drivers: 'drivers',
  payroll: 'payroll',
  suppliers: 'suppliers',
  ledger: 'ledger',
  bookkeeping: 'bookkeeping',
  audit: 'audit',
};

export function hasAnyBusinessTab(profile: UserProfile): boolean {
  const p = getEffectivePermissions(profile);
  return (
    p.pnl ||
    p.wdb ||
    p.menu ||
    p.forecast ||
    p.debt ||
    p.drivers ||
    p.payroll ||
    p.suppliers ||
    p.ledger ||
    p.bookkeeping ||
    p.audit
  );
}

export function canAccessBusinessTab(profile: UserProfile, tabId: string): boolean {
  const p = getEffectivePermissions(profile);
  const key = BUSINESS_TAB_PERMISSION_MAP[tabId];
  if (!key) return false;
  return Boolean(p[key]);
}

export function getFirstAllowedBusinessTab(profile: UserProfile): string {
  const order = [
    'pnl',
    'wdb',
    'menu',
    'forecast',
    'hypothetical',
    'debt',
    'drivers',
    'payroll',
    'suppliers',
    'ledger',
    'bookkeeping',
    'audit',
  ];
  for (const tab of order) {
    if (canAccessBusinessTab(profile, tab)) return tab;
  }
  return 'wdb';
}

export function canAccessSection(profile: UserProfile, section: NavSection): boolean {
  const p = getEffectivePermissions(profile);
  switch (section) {
    case 'home':
      return true;
    case 'finance':
      return hasAnyBusinessTab(profile);
    case 'wdb':
      return p.wdb_workbook;
    case 'rota':
      return p.rota_view || p.rota_manage;
    case 'fridge':
      return p.fridge_log || p.fridge_verify;
    case 'manual':
      return p.hs_read;
    case 'signoff':
      return p.hs_signoff || p.hs_verify_signoff;
    case 'team':
      return canAccessTeamAdmin(profile);
    default:
      return false;
  }
}

export function countEnabledPermissions(profile: UserProfile): { enabled: number; total: number } {
  const p = getEffectivePermissions(profile);
  const keys = PERMISSION_DEFINITIONS.map((d) => d.key);
  const enabled = keys.filter((k) => p[k]).length;
  return { enabled, total: keys.length };
}

export function describePermissionChanges(
  before: UserPermissions,
  after: UserPermissions
): string[] {
  const changes: string[] = [];
  for (const def of PERMISSION_DEFINITIONS) {
    const prev = Boolean(before[def.key]);
    const next = Boolean(after[def.key]);
    if (prev !== next) {
      changes.push(`${next ? '+' : '−'} ${def.shortLabel}`);
    }
  }
  return changes;
}
