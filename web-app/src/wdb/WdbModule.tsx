import { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
} from 'lucide-react';
import type { BranchId, DayKey, UserProfile } from '../types';
import { WdbHourlyTab, WdbRotaTab } from './WdbHourlyAndRotaTabs';
import {
  WdbExpensesTab,
  WdbGoodsTab,
  WdbRefundsTab,
  WdbWastageTab,
} from './WdbLogsAndGoodsTabs';
import { WdbMainSheetTab, WdbSummaryTab } from './WdbSummaryAndMainTabs';
import { computeWdbTotals, formatMoney, formatPct } from './wdbCalc';
import {
  createBlankWdbWorkbook,
  getUpcomingSundayISO,
  loadAllWdbWorkbooks,
  saveAllWdbWorkbooks,
  type ExpenseEntry,
  type GoodsSupplierRow,
  type RefundEntry,
  type RotaStaffRow,
  type WastageEntry,
  type WdbSheetTab,
  type WdbWorkbook,
} from './wdbTypes';

interface WdbModuleProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
}

const SHEET_TABS: { id: WdbSheetTab; label: string }[] = [
  { id: 'summary', label: 'Weekly Summary' },
  { id: 'wbd', label: 'WBD' },
  { id: 'hourly', label: 'Hourly Figures' },
  { id: 'rota', label: 'Rota' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'wastage', label: 'Wastage' },
  { id: 'refunds', label: 'Refund Breakdown' },
  { id: 'goods', label: 'Goods Received' },
];

export function WdbModule({ activeBranch, activeProfile }: WdbModuleProps) {
  const [workbooks, setWorkbooks] = useState<Record<string, WdbWorkbook>>(() =>
    loadAllWdbWorkbooks()
  );
  const [weekEnding, setWeekEnding] = useState<string>(() => getUpcomingSundayISO());
  const [activeTab, setActiveTab] = useState<WdbSheetTab>('summary');

  const wbKey = `${activeBranch}|${weekEnding}`;
  const currentWb: WdbWorkbook = useMemo(() => {
    return (
      workbooks[wbKey] ||
      createBlankWdbWorkbook(activeBranch, weekEnding, activeProfile.name)
    );
  }, [workbooks, wbKey, activeBranch, weekEnding, activeProfile.name]);

  const calc = useMemo(() => computeWdbTotals(currentWb), [currentWb]);

  const savedWeeksForBranch = useMemo(() => {
    return Object.values(workbooks)
      .filter((w) => w.branch === activeBranch)
      .map((w) => w.weekEnding)
      .sort()
      .reverse();
  }, [workbooks, activeBranch]);

  function commitWorkbook(nextWb: WdbWorkbook) {
    const stamped: WdbWorkbook = {
      ...nextWb,
      id: `${nextWb.branch}|${nextWb.weekEnding}`,
      updatedAt: new Date().toISOString(),
    };
    setWorkbooks((prev) => {
      const updated = { ...prev, [stamped.id]: stamped };
      saveAllWdbWorkbooks(updated);
      return updated;
    });
  }

  function handleUpdateMeta(patch: Partial<Pick<WdbWorkbook, 'completedBy' | 'weekEnding'>>) {
    if (patch.weekEnding && patch.weekEnding !== weekEnding) {
      setWeekEnding(patch.weekEnding);
      return;
    }
    commitWorkbook({ ...currentWb, ...patch });
  }

  function handleUpdateDayField(field: keyof WdbWorkbook, day: DayKey, val: number) {
    const prevMap = currentWb[field] as Record<DayKey, number>;
    commitWorkbook({
      ...currentWb,
      [field]: { ...prevMap, [day]: val },
    });
  }

  function handleUpdateCategorySale(catId: string, day: DayKey, val: number) {
    const prevCat = currentWb.categorySales[catId];
    commitWorkbook({
      ...currentWb,
      categorySales: {
        ...currentWb.categorySales,
        [catId]: { ...prevCat, [day]: val },
      },
    });
  }

  function handleUpdateHourly(slot: string, day: DayKey, val: number) {
    const prevSlot = currentWb.hourlySales[slot];
    commitWorkbook({
      ...currentWb,
      hourlySales: {
        ...currentWb.hourlySales,
        [slot]: { ...prevSlot, [day]: val },
      },
    });
  }

  function handleUpdateForecast(day: DayKey, val: number) {
    commitWorkbook({
      ...currentWb,
      forecastSales: { ...currentWb.forecastSales, [day]: val },
    });
  }

  function handleUpdateRota(next: RotaStaffRow[]) {
    commitWorkbook({ ...currentWb, rota: next });
  }

  function handleUpdateExpenses(next: ExpenseEntry[]) {
    commitWorkbook({ ...currentWb, expenses: next });
  }

  function handleUpdateWastage(next: WastageEntry[]) {
    commitWorkbook({ ...currentWb, wastage: next });
  }

  function handleUpdateRefunds(next: RefundEntry[]) {
    commitWorkbook({ ...currentWb, refunds: next });
  }

  function handleUpdateGoods(next: GoodsSupplierRow[]) {
    commitWorkbook({ ...currentWb, goods: next });
  }

  function handleExportJson() {
    const blob = new Blob(
      [JSON.stringify({ workbook: currentWb, summary: calc }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `WDB_${activeBranch}_WE_${weekEnding}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleResetWeek() {
    if (!window.confirm(`Reset all entries for ${activeBranch} W/E ${weekEnding}?`)) return;
    commitWorkbook(createBlankWdbWorkbook(activeBranch, weekEnding, activeProfile.name));
  }

  const cashBalanced = Math.abs(calc.weeklyCashVariance) < 0.01;

  return (
    <div className="space-y-4">
      {/* Deep Espresso-Pine WDB Banner */}
      <div className="pine-gradient rounded-2xl p-4 sm:p-5 text-white border border-[#2E4A3E] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#B4DEC9]">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Weekly Day Book (WDB) · {activeBranch} Branch
            </div>
            <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
              Spill The Beans — Weekly Day Book
            </h1>
            <p className="text-xs text-[#C9E0D3] mt-0.5">
              8-tab live workbook mirroring your Google Sheets WDB template · Blue cells = editable inputs.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-white/10 border border-[#4A9477]/50 rounded-xl px-3 py-1.5 text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#B4DEC9]" />
              <span className="text-[#C9E0D3]">W/E:</span>
              <input
                type="date"
                value={weekEnding}
                onChange={(e) => setWeekEnding(e.target.value)}
                className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
              />
            </div>

            {savedWeeksForBranch.length > 0 && (
              <select
                aria-label="Load saved week"
                value={savedWeeksForBranch.includes(weekEnding) ? weekEnding : ''}
                onChange={(e) => e.target.value && setWeekEnding(e.target.value)}
                className="rounded-xl bg-[#23372F] border border-[#4A9477]/50 px-2.5 py-2 text-xs text-[#D7EFE3] font-semibold cursor-pointer"
              >
                <option value="">Saved Weeks ({savedWeeksForBranch.length})</option>
                {savedWeeksForBranch.map((we) => (
                  <option key={we} value={we} className="bg-[#17231E]">
                    W/E {we}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4A9477]/50 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-xs font-semibold text-white shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={handleResetWeek}
              title="Clear this week's entries"
              className="p-2 rounded-xl bg-white/10 hover:bg-[#C0322B] text-[#C9E0D3] hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Mini KPI Strip */}
        <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Gross Sales</div>
            <div className="text-base font-bold tabular-nums">{formatMoney(calc.weeklyGrossSales)}</div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Cash Variance</div>
            <div
              className={`text-base font-bold tabular-nums ${
                cashBalanced ? 'text-[#B4DEC9]' : 'text-[#FCA5A5]'
              }`}
            >
              {formatMoney(calc.weeklyCashVariance)}
            </div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">True Food GP%</div>
            <div className="text-base font-bold tabular-nums">{formatPct(calc.trueFoodGpPct)}</div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Actual / Ops Hrs</div>
            <div className="text-base font-bold tabular-nums">
              {calc.weeklyActualHrs.toFixed(1)}h / {calc.weeklyOpsHrs.toFixed(1)}h
            </div>
          </div>
        </div>
      </div>

      {/* 8-Tab Google Sheet Navigation Bar */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1">
        {SHEET_TABS.map((t) => {
          const active = activeTab === t.id;
          let badge: string | null = null;
          if (t.id === 'expenses' && currentWb.expenses.length > 0)
            badge = String(currentWb.expenses.length);
          if (t.id === 'wastage' && currentWb.wastage.length > 0)
            badge = String(currentWb.wastage.length);
          if (t.id === 'refunds' && currentWb.refunds.length > 0)
            badge = String(currentWb.refunds.length);
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-[#17231E] text-white shadow-sm'
                  : 'bg-white border border-[#D5E2DC] text-[#4C6158] hover:border-[#2E6F56] hover:text-[#17221D]'
              }`}
            >
              <span>{t.label}</span>
              {badge && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? 'bg-[#2E6F56] text-white' : 'bg-[#EAF2EE] text-[#2E6F56]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Sheet View */}
      {activeTab === 'summary' && (
        <WdbSummaryTab
          wb={currentWb}
          calc={calc}
          onUpdateMeta={handleUpdateMeta}
          onJumpTab={setActiveTab}
        />
      )}

      {activeTab === 'wbd' && (
        <WdbMainSheetTab
          wb={currentWb}
          calc={calc}
          onUpdateDayField={handleUpdateDayField}
          onUpdateCategorySale={handleUpdateCategorySale}
        />
      )}

      {activeTab === 'hourly' && (
        <WdbHourlyTab
          wb={currentWb}
          calc={calc}
          onUpdateHourly={handleUpdateHourly}
          onUpdateForecast={handleUpdateForecast}
        />
      )}

      {activeTab === 'rota' && (
        <WdbRotaTab wb={currentWb} calc={calc} onUpdateRota={handleUpdateRota} />
      )}

      {activeTab === 'expenses' && (
        <WdbExpensesTab wb={currentWb} calc={calc} onUpdateExpenses={handleUpdateExpenses} />
      )}

      {activeTab === 'wastage' && (
        <WdbWastageTab wb={currentWb} calc={calc} onUpdateWastage={handleUpdateWastage} />
      )}

      {activeTab === 'refunds' && (
        <WdbRefundsTab
          wb={currentWb}
          calc={calc}
          defaultAuthoriser={activeProfile.name}
          onUpdateRefunds={handleUpdateRefunds}
        />
      )}

      {activeTab === 'goods' && (
        <WdbGoodsTab wb={currentWb} calc={calc} onUpdateGoods={handleUpdateGoods} />
      )}
    </div>
  );
}
