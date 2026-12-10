import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Flame,
  PhoneCall,
  ThermometerSnowflake,
  TrendingUp,
} from 'lucide-react';
import {
  CRITICAL_TEMPS,
  formatGBP,
  getMondayISO,
  getTodayDayKey,
  readingKey,
  workspaceData,
  type ReadingsMap,
} from '../data/dataLoader';
import {
  canAccessBusinessTab,
  canAccessSection,
  getEffectivePermissions,
  hasAnyBusinessTab,
} from '../data/permissions';
import type {
  BranchId,
  ColdUnit,
  CorrectiveAction,
  NavSection,
  StaffSignOff,
  UserProfile,
} from '../types';

interface OverviewHomeProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  unitsByBranch: Record<BranchId, ColdUnit[]>;
  readings: ReadingsMap;
  correctiveActions: CorrectiveAction[];
  signOffs: StaffSignOff[];
  onNavigate: (sec: NavSection) => void;
  onOpenBusinessTab: (tabId: string) => void;
}

const BUSINESS_TABS: { id: string; label: string; ownerOnly: boolean }[] = [
  { id: 'pnl', label: '1. Money In & Out (P&L)', ownerOnly: true },
  { id: 'wdb', label: '2. Daily Ops & Rota (WDB)', ownerOnly: false },
  { id: 'menu', label: '3. Menu & Margin Engine', ownerOnly: true },
  { id: 'forecast', label: '4. 12-Month Forecast', ownerOnly: true },
  { id: 'hypothetical', label: '5. Hypothetical Forecast', ownerOnly: true },
  { id: 'debt', label: '6. Debt & Liabilities', ownerOnly: true },
  { id: 'drivers', label: '7. Key Cost Drivers', ownerOnly: true },
  { id: 'payroll', label: '8. Payroll & Workforce', ownerOnly: true },
  { id: 'suppliers', label: '9. Supplier & Price Tracker', ownerOnly: true },
  { id: 'ledger', label: '10. Transaction Ledger', ownerOnly: true },
  { id: 'bookkeeping', label: '11. Double-Entry Books', ownerOnly: true },
  { id: 'audit', label: '12. Reconciliation & Import', ownerOnly: true },
];

export function OverviewHome({
  activeBranch,
  activeProfile,
  unitsByBranch,
  readings,
  correctiveActions,
  signOffs,
  onNavigate,
  onOpenBusinessTab,
}: OverviewHomeProps) {
  const week = getMondayISO();
  const today = getTodayDayKey();
  const branchUnits = unitsByBranch[activeBranch] || [];

  const amLogged = branchUnits.filter((u) => readings[readingKey(activeBranch, week, today, 'AM', u.id)]).length;
  const pmLogged = branchUnits.filter((u) => readings[readingKey(activeBranch, week, today, 'PM', u.id)]).length;

  const activeAlerts = branchUnits.reduce((acc, u) => {
    const am = readings[readingKey(activeBranch, week, today, 'AM', u.id)];
    const pm = readings[readingKey(activeBranch, week, today, 'PM', u.id)];
    if (am && am.status !== 'pass') acc += 1;
    if (pm && pm.status !== 'pass') acc += 1;
    return acc;
  }, 0);

  const wdb = workspaceData.finance.wdbWeekly;
  const latestWdb = wdb[wdb.length - 1];
  const statements = workspaceData.finance.statementsAudit;
  const latestStmt = statements[statements.length - 1];
  const branchSignOffs = signOffs.filter((s) => s.branch === activeBranch);
  const qr = workspaceData.hs.quickRefByBranch[activeBranch];

  const greetingName = activeProfile.name.split(' ')[0];
  const perms = getEffectivePermissions(activeProfile);
  const allowedBusinessTabs = BUSINESS_TABS.filter((t) => canAccessBusinessTab(activeProfile, t.id));
  const showBusinessCard = hasAnyBusinessTab(activeProfile);
  const showWdbCard = canAccessSection(activeProfile, 'wdb');
  const showRotaCard = canAccessSection(activeProfile, 'rota');
  const showFridgeCard = canAccessSection(activeProfile, 'fridge');
  const showManualCard = canAccessSection(activeProfile, 'manual');
  const showSignOffCard = canAccessSection(activeProfile, 'signoff');

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="pine-gradient rounded-2xl p-5 sm:p-7 text-white shadow-sm border border-[#2E4A3E]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-[#4A9477]/50 text-[11px] font-semibold uppercase tracking-wider text-[#D7EFE3] mb-2.5">
              <span>{activeBranch} Branch</span>
              <span>·</span>
              <span>{activeProfile.role}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome back, {greetingName}
            </h1>
            <p className="text-sm text-[#C9E0D3] mt-1 max-w-2xl">
              {activeProfile.tier === 'owner'
                ? 'Full executive access across Finance, WDB, Payroll, CookSafe Fridge Checks, Staff Food Hygiene, and the Access Monitor.'
                : activeProfile.tier === 'manager'
                  ? `Branch operations hub for ${activeBranch}: monitor WDB trading, verify AM/PM fridge checks, and manage privileges for Supervisors, Keyholders & Servers.`
                  : activeProfile.tier === 'supervisor'
                    ? `Shift supervision hub for ${activeBranch}: verify fridge checks, oversee H&S compliance, and complete shift logs.`
                    : activeProfile.tier === 'keyholder'
                      ? `Opening & closing hub for ${activeBranch}: complete AM/PM fridge logs, check allergens & safety procedures, and keep shift records up to date.`
                      : `Quick shift hub for ${activeBranch}: log fridge & freezer temperatures, check allergens & procedures, and complete your induction sign-off.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {showFridgeCard && (
              <button
                type="button"
                onClick={() => onNavigate('fridge')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-sm font-semibold shadow-sm transition cursor-pointer"
              >
                <ThermometerSnowflake className="w-4 h-4" />
                Log Temps ({today})
              </button>
            )}
            {showRotaCard && (
              <button
                type="button"
                onClick={() => onNavigate('rota')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4A9477]/50 text-[#D7EFE3] text-sm font-semibold transition cursor-pointer"
              >
                <CalendarDays className="w-4 h-4" />
                Staff Rota
              </button>
            )}
            {showManualCard && (
              <button
                type="button"
                onClick={() => onNavigate('manual')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4A9477]/50 text-[#D7EFE3] text-sm font-semibold transition cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                H&amp;S Manual
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Top KPI Row (Adapts to Role) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Today's Fridge Check Progress */}
        <div className="card-stb p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
              Today&apos;s Fridge Checks ({today})
            </span>
            <ThermometerSnowflake className="w-4 h-4 text-[#2E6F56]" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <div>
              <span className="text-2xl font-bold text-[#17221D]">
                {amLogged}/{branchUnits.length}
              </span>
              <span className="ml-1 text-xs font-medium text-[#4C6158]">AM</span>
            </div>
            <span className="text-[#BACDC4]">|</span>
            <div>
              <span className="text-2xl font-bold text-[#17221D]">
                {pmLogged}/{branchUnits.length}
              </span>
              <span className="ml-1 text-xs font-medium text-[#4C6158]">PM</span>
            </div>
          </div>
          <div className="mt-2.5 text-xs flex items-center gap-1.5">
            {activeAlerts > 0 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-[#C0322B]">
                <AlertTriangle className="w-3.5 h-3.5" /> {activeAlerts} reading(s) need attention
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-medium text-[#147852]">
                <CheckCircle2 className="w-3.5 h-3.5" /> All logged units in range
              </span>
            )}
          </div>
        </div>

        {/* WDB Sales KPI (only if permitted WDB) */}
        {perms.wdb || perms.wdb_workbook ? (
          <div className="card-stb p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
                Latest WDB Week
              </span>
              <TrendingUp className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-[#17221D]">
                {latestWdb ? formatGBP(latestWdb.grossSales) : '—'}
              </div>
              <div className="text-xs text-[#4C6158] mt-1">
                WE {latestWdb?.weekEnding || '—'} · Food GP{' '}
                <span className="font-semibold text-[#147852]">{latestWdb?.foodGpPct ?? 0}%</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="card-stb p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
                Training Handbook
              </span>
              <BookOpen className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-[#17221D]">
                {workspaceData.hs.manuals.length} Sections
              </div>
              <div className="text-xs text-[#4C6158] mt-1">
                Level 2 Food Hygiene, Barista, COSHH &amp; Fire
              </div>
            </div>
          </div>
        )}

        {/* Closing Bank Balance KPI (only if permitted P&L or Bank Audit) */}
        {perms.pnl || perms.audit ? (
          <div className="card-stb p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
                Closing Bank Balance
              </span>
              <BarChart3 className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-[#17221D]">
                {latestStmt ? formatGBP(latestStmt.newBalance, 2) : '—'}
              </div>
              <div className="text-xs text-[#4C6158] mt-1">
                RBS 19241641 · Stmt {latestStmt?.statementDate || '—'}
              </div>
            </div>
          </div>
        ) : (
          <div className="card-stb p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
                Corrective Actions
              </span>
              <AlertTriangle className="w-4 h-4 text-[#B86E08]" />
            </div>
            <div className="mt-3">
              <div className="text-2xl font-bold text-[#17221D]">
                {correctiveActions.filter((a) => a.branch === activeBranch).length}
              </div>
              <div className="text-xs text-[#4C6158] mt-1">
                HACCP Principle 5 logged incidents ({activeBranch})
              </div>
            </div>
          </div>
        )}

        {/* Staff Induction Sign-Offs */}
        <div className="card-stb p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#4C6158]">
              Staff Sign-Offs ({activeBranch})
            </span>
            <ClipboardCheck className="w-4 h-4 text-[#2E6F56]" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold text-[#17221D]">{branchSignOffs.length}</div>
            <div className="text-xs text-[#4C6158] mt-1">
              Recorded handbook &amp; safety declarations
            </div>
          </div>
        </div>
      </section>

      {/* Main Module Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {showBusinessCard && (
          <div className="card-stb p-5 flex flex-col justify-between">
            <div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="w-full text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-[#EAF2EE] text-[#2E6F56] flex items-center justify-center mb-3.5">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
                  Business Dashboard
                  <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
                </h2>
                <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
                  {activeProfile.tier === 'owner'
                    ? 'Your full 11-tab Business Management Suite preserved exactly as categorised.'
                    : `Permitted Business Dashboard views (${allowedBusinessTabs.length} ${allowedBusinessTabs.length === 1 ? 'tab' : 'tabs'} enabled).`}
                </p>
              </button>
            </div>
            <div className="mt-3 pt-3 border-t border-[#EAF2EE] flex flex-wrap gap-1.5">
              {allowedBusinessTabs.slice(0, 4).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenBusinessTab(t.id)}
                  className="px-2 py-1 rounded-lg bg-[#F4F8F6] hover:bg-[#2E6F56] hover:text-white border border-[#D5E2DC] text-[10px] font-semibold text-[#17221D] transition cursor-pointer"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {showWdbCard && (
          <button
            type="button"
            onClick={() => onNavigate('wdb')}
            className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#EAF2EE] text-[#2E6F56] flex items-center justify-center mb-3.5">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
                Weekly Day Book (WDB)
                <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
              </h2>
              <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
                Complete 7-tab WDB workbook ({activeBranch}): Daily Sales &amp; Cash, Hourly Z-reads, Petty Cash, Wastage, Refunds &amp; Goods Received GP%.
              </p>
            </div>
          </button>
        )}

        {showRotaCard && (
          <button
            type="button"
            onClick={() => onNavigate('rota')}
            className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer flex flex-col justify-between"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#EAF2EE] text-[#2E6F56] flex items-center justify-center mb-3.5">
                <CalendarDays className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
                Staff Rota
                <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
              </h2>
              <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
                {perms.rota_manage
                  ? `Weekly shift schedule for ${activeBranch}: plan shifts, forecast vs actual hours, copy weeks, and auto-sync labour hours to WDB.`
                  : `View the published weekly shift schedule and your upcoming shifts for ${activeBranch}.`}
              </p>
            </div>
          </button>
        )}

        {showFridgeCard && (
          <button
            type="button"
            onClick={() => onNavigate('fridge')}
            className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#E8F2FA] text-[#225E8A] flex items-center justify-center mb-3.5">
              <ThermometerSnowflake className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
              Fridge &amp; Freezer Checks
              <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
            </h2>
            <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
              AM &amp; PM cold storage checks for 5 food fridges, 2 drinks chillers, and 3 freezers with instant HACCP alerts and A4 EHO PDF export.
            </p>
          </button>
        )}

        {showManualCard && (
          <button
            type="button"
            onClick={() => onNavigate('manual')}
            className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EAF2EE] text-[#2E6F56] flex items-center justify-center mb-3.5">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
              H&amp;S Manual &amp; Quizzes
              <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
            </h2>
            <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
              Searchable 10-section FSS CookSafe &amp; Café Safety handbook with 180-question knowledge checks and mobile allergen/temp cards.
            </p>
          </button>
        )}

        {showSignOffCard && !showBusinessCard && (
          <button
            type="button"
            onClick={() => onNavigate('signoff')}
            className="card-stb p-5 text-left hover:border-[#2E6F56] transition group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[#E6F5EE] text-[#147852] flex items-center justify-center mb-3.5">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#17221D] group-hover:text-[#2E6F56] flex items-center justify-between">
              Staff Induction Sign-Off
              <ArrowRight className="w-4 h-4 text-[#748A80] group-hover:translate-x-0.5 transition" />
            </h2>
            <p className="text-xs text-[#4C6158] mt-1.5 leading-relaxed">
              Submit your digital Level 2 Food Hygiene &amp; Safety handbook declaration for {activeBranch}.
            </p>
          </button>
        )}
      </section>

      {/* Quick Reference Strip (Critical Temps + Branch Contacts) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card-stb p-5">
          <h3 className="text-sm font-bold text-[#17221D] flex items-center gap-2 mb-3">
            <Flame className="w-4 h-4 text-[#2E6F56]" />
            Scotland CookSafe Critical Temperatures
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CRITICAL_TEMPS.map((item) => {
              const badgeCls =
                item.tone === 'danger'
                  ? 'bg-[#FCEBEC] text-[#C0322B] border-[#C0322B]/20'
                  : item.tone === 'warn'
                    ? 'bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/20'
                    : item.tone === 'pass'
                      ? 'bg-[#E6F5EE] text-[#147852] border-[#147852]/20'
                      : 'bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/20';
              return (
                <div key={item.label} className={`rounded-xl border p-2.5 ${badgeCls}`}>
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
                    {item.label}
                  </div>
                  <div className="text-base font-bold mt-0.5">{item.value}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card-stb p-5">
          <h3 className="text-sm font-bold text-[#17221D] flex items-center gap-2 mb-3">
            <PhoneCall className="w-4 h-4 text-[#2E6F56]" />
            {activeBranch} Site Quick Reference
          </h3>
          <dl className="space-y-2 text-xs">
            <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 border-b border-[#EAF2EE] pb-1.5">
              <dt className="font-semibold text-[#4C6158]">Premises</dt>
              <dd className="text-[#17221D] sm:text-right">{qr.premises}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 border-b border-[#EAF2EE] pb-1.5">
              <dt className="font-semibold text-[#4C6158]">First Aider</dt>
              <dd className="text-[#17221D] sm:text-right">{qr.firstAider}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 border-b border-[#EAF2EE] pb-1.5">
              <dt className="font-semibold text-[#4C6158]">Fire Assembly</dt>
              <dd className="text-[#17221D] sm:text-right">{qr.fireAssembly}</dd>
            </div>
            <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
              <dt className="font-semibold text-[#4C6158]">Local EHO</dt>
              <dd className="text-[#17221D] sm:text-right">{qr.localEho}</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
