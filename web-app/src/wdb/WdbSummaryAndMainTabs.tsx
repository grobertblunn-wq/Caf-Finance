import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Info,
} from 'lucide-react';
import type { DayKey } from '../types';
import { formatMoney, formatPct, sumDays, type WdbComputed } from './wdbCalc';
import { NumCell } from './WdbInputs';
import {
  WDB_CATEGORIES,
  WDB_DAYS,
  getDayDatesForWeekEnding,
  getWeekStartingISO,
  type DayNumberMap,
  type WdbSheetTab,
  type WdbWorkbook,
} from './wdbTypes';

interface SummaryTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateMeta: (patch: Partial<Pick<WdbWorkbook, 'completedBy' | 'weekEnding'>>) => void;
  onJumpTab: (tab: WdbSheetTab) => void;
  onOpenRota?: () => void;
}

export function WdbSummaryTab({
  wb,
  calc,
  onUpdateMeta,
  onJumpTab,
  onOpenRota,
}: SummaryTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const weekStart = getWeekStartingISO(wb.weekEnding);
  const cashBalanced = Math.abs(calc.weeklyCashVariance) < 0.01;
  const hourlyBalanced = WDB_DAYS.every((d) => Math.abs(calc.hourlyCheckByDay[d.key]) < 0.01);
  const hasHourlyEntries = WDB_DAYS.some((d) => calc.hourlyTotalsByDay[d.key] > 0);
  const pctOfGross = (v: number) =>
    calc.weeklyGrossSales > 0 ? formatPct((v / calc.weeklyGrossSales) * 100) : '0.0%';

  return (
    <div className="space-y-5">
      {/* Master Setup Strip */}
      <div className="card-stb p-4 sm:p-5">
        <div className="text-[10px] font-bold uppercase tracking-widest text-[#2E6F56] mb-3">
          Weekly Setup (Auto-Syncs Across All 7 WDB Tabs &amp; Staff Rota)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase text-[#4C6158]">Store / Branch</div>
            <div className="text-sm font-bold text-[#17221D] mt-0.5">{wb.branch}</div>
          </div>
          <div className="rounded-xl bg-[#EEF5FF] border border-[#7BB59D] px-3.5 py-2">
            <label className="block text-[10px] font-semibold uppercase text-[#225E8A]">
              Week Ending (Sunday)
            </label>
            <input
              type="date"
              value={wb.weekEnding}
              onChange={(e) => onUpdateMeta({ weekEnding: e.target.value })}
              className="w-full bg-transparent text-sm font-bold text-[#17221D] focus:outline-none mt-0.5 cursor-pointer"
            />
          </div>
          <div className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] px-3.5 py-2.5">
            <div className="text-[10px] font-semibold uppercase text-[#4C6158]">
              Week Starting (Monday)
            </div>
            <div className="text-sm font-bold text-[#17221D] mt-0.5">{weekStart}</div>
          </div>
          <div className="rounded-xl bg-[#EEF5FF] border border-[#7BB59D] px-3.5 py-2">
            <label className="block text-[10px] font-semibold uppercase text-[#225E8A]">
              Completed By
            </label>
            <input
              type="text"
              value={wb.completedBy}
              onChange={(e) => onUpdateMeta({ completedBy: e.target.value })}
              placeholder="Manager / Staff Name"
              className="w-full bg-transparent text-sm font-bold text-[#17221D] focus:outline-none mt-0.5"
            />
          </div>
        </div>
      </div>

      {/* End-of-Week Health Checks */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onJumpTab('wbd')}
          className={`rounded-xl border p-3.5 text-left flex items-center gap-3 transition cursor-pointer ${
            cashBalanced
              ? 'bg-[#E6F5EE] border-[#147852]/30 text-[#147852]'
              : 'bg-[#FCEBEC] border-[#C0322B]/40 text-[#C0322B]'
          }`}
        >
          {cashBalanced ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <div className="text-xs">
            <div className="font-bold">
              Cash Reconciliation: {cashBalanced ? 'BALANCED (£0.00)' : formatMoney(calc.weeklyCashVariance)}
            </div>
            <div className="opacity-85">Click to review WBD Till &amp; Banking</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJumpTab('expenses')}
          className={`rounded-xl border p-3.5 text-left flex items-center gap-3 transition cursor-pointer ${
            calc.expensesMissingClassification === 0
              ? 'bg-[#E6F5EE] border-[#147852]/30 text-[#147852]'
              : 'bg-[#FEF4E2] border-[#B86E08]/40 text-[#B86E08]'
          }`}
        >
          {calc.expensesMissingClassification === 0 ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <div className="text-xs">
            <div className="font-bold">
              Petty Cash Food Stock Check:{' '}
              {calc.expensesMissingClassification === 0
                ? 'All Classified'
                : `${calc.expensesMissingClassification} Missing Yes/No`}
            </div>
            <div className="opacity-85">Auto-splits into Goods Received GP%</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onJumpTab('hourly')}
          className={`rounded-xl border p-3.5 text-left flex items-center gap-3 transition cursor-pointer ${
            !hasHourlyEntries || hourlyBalanced
              ? 'bg-[#EAF2EE] border-[#2E6F56]/30 text-[#2E6F56]'
              : 'bg-[#FEF4E2] border-[#B86E08]/40 text-[#B86E08]'
          }`}
        >
          <Info className="w-5 h-5 shrink-0" />
          <div className="text-xs">
            <div className="font-bold">
              Hourly vs WBD Check:{' '}
              {!hasHourlyEntries
                ? 'No hourly Z-reads entered yet'
                : hourlyBalanced
                  ? 'Matches WBD Gross'
                  : 'Variance detected'}
            </div>
            <div className="opacity-85">Click to open Hourly Figures</div>
          </div>
        </button>
      </div>

      {/* 3-Column Key Weekly Performance Summary (Matches Google Sheet Rows 8-16) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Column 1: Sales & Cash Reconciliation */}
        <div className="card-stb overflow-hidden">
          <div className="px-4 py-2.5 bg-[#1C2B25] text-white text-xs font-bold uppercase tracking-wider">
            Sales &amp; Cash Reconciliation
          </div>
          <div className="divide-y divide-[#EAF2EE] text-xs">
            {[
              ['Total Gross Sales', formatMoney(calc.weeklyGrossSales), '100.0%', true],
              ['Net Sales (ex VAT)', formatMoney(calc.weeklyNetSales), pctOfGross(calc.weeklyNetSales), false],
              ['VAT (20% Standard)', formatMoney(calc.weeklyVat), pctOfGross(calc.weeklyVat), false],
              ['Card / Electronic Takings', formatMoney(calc.weeklyCard), pctOfGross(calc.weeklyCard), false],
              ['Petty Cash Expenses', formatMoney(calc.pettyCashTotal), pctOfGross(calc.pettyCashTotal), false],
              ['Cash to Bank (Expected)', formatMoney(calc.weeklyCashToBank), pctOfGross(calc.weeklyCashToBank), true],
              ['Actual Cash Banked', formatMoney(calc.weeklyActualCashBanked), pctOfGross(calc.weeklyActualCashBanked), false],
            ].map(([label, val, pct, bold]) => (
              <div
                key={String(label)}
                className={`px-4 py-2 flex items-center justify-between ${bold ? 'bg-[#F4F8F6] font-bold' : ''}`}
              >
                <span className="text-[#17221D]">{label}</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="text-[#17221D] font-semibold">{val}</span>
                  <span className="w-12 text-right text-[#4C6158]">{pct}</span>
                </span>
              </div>
            ))}
            <div
              className={`px-4 py-2.5 flex items-center justify-between font-bold ${
                cashBalanced ? 'bg-[#E6F5EE] text-[#147852]' : 'bg-[#FCEBEC] text-[#C0322B]'
              }`}
            >
              <span>Cash Variance (Over / Short)</span>
              <span className="tabular-nums">
                {formatMoney(calc.weeklyCashVariance)} ·{' '}
                {cashBalanced ? 'BALANCED' : calc.weeklyCashVariance > 0 ? 'OVER' : 'SHORT'}
              </span>
            </div>
          </div>
        </div>

        {/* Column 2: Forecast & Labour Hours */}
        <div className="card-stb overflow-hidden">
          <div className="px-4 py-2.5 bg-[#23372F] text-white flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider">
              Forecast &amp; Labour Hours
            </span>
            {onOpenRota && (
              <button
                type="button"
                onClick={onOpenRota}
                className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-[#2E6F56] text-[10px] font-semibold text-[#D7EFE3] hover:text-white transition cursor-pointer"
              >
                Staff Rota <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="divide-y divide-[#EAF2EE] text-xs">
            {[
              ['Forecast Gross Sales (£)', formatMoney(calc.weeklyForecastSales), 'Target'],
              [
                'Sales vs Forecast (+/-)',
                formatMoney(calc.weeklyForecastVariance),
                calc.weeklyForecastSales > 0
                  ? formatPct((calc.weeklyForecastVariance / calc.weeklyForecastSales) * 100)
                  : '0.0%',
              ],
              ["Rota'd Hours (Forecast)", calc.weeklyForecastHrs.toFixed(2), 'Scheduled hrs'],
              ['Actual Hours Worked', calc.weeklyActualHrs.toFixed(2), 'Logged hrs'],
              [
                'Hours Variance (+/-)',
                (calc.weeklyActualHrs - calc.weeklyForecastHrs).toFixed(2),
                'Actual - Rota',
              ],
              [
                'Cleaning & Training Hours',
                (calc.weeklyCleaningHrs + calc.weeklyTrainingHrs).toFixed(2),
                'Non-ops hrs',
              ],
              ['Operational Hours', calc.weeklyOpsHrs.toFixed(2), 'Frontline hrs'],
              ['Sales per Man Hour (£)', formatMoney(calc.weeklySalesPerManHr), 'Gross / Ops Hr'],
            ].map(([label, val, detail], idx) => (
              <div
                key={label}
                className={`px-4 py-2 flex items-center justify-between ${
                  idx === 7 ? 'bg-[#F4F8F6] font-bold' : ''
                }`}
              >
                <span className="text-[#17221D]">{label}</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold text-[#17221D]">{val}</span>
                  <span className="w-20 text-right text-[#4C6158]">{detail}</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Stock GP & Controls */}
        <div className="card-stb overflow-hidden">
          <div className="px-4 py-2.5 bg-[#2E6F56] text-white text-xs font-bold uppercase tracking-wider">
            Stock GP &amp; Controls
          </div>
          <div className="divide-y divide-[#EAF2EE] text-xs">
            {[
              ['Food & Drink Purchases (£)', formatMoney(calc.foodPurchasesTotal), 'Incl. Food PC'],
              ['Food & Drink Usage (£)', formatMoney(calc.foodUsageTotal), 'Op + Pur - Cl'],
              ['Food & Drink GP (£)', formatMoney(calc.foodGpAmount), 'Net - Usage'],
              [
                'True Food GP (%)',
                formatPct(calc.trueFoodGpPct),
                calc.trueFoodGpPct >= 70 ? '✓ Target 70%+' : 'Target: 70%+',
              ],
              ['Non-Food Purchases (£)', formatMoney(calc.nonFoodPurchasesTotal), formatPct(calc.nonFoodUsagePct)],
              ['Wastage (Sales Value)', formatMoney(calc.wastageSalesTotal), `${calc.wastageQtyTotal} items`],
              ['Wastage (Ops Cost)', formatMoney(calc.wastageOpsCostTotal), 'Cost impact'],
              ['Refunds Total (£ / Count)', formatMoney(calc.refundValueTotal), `${calc.refundCountTotal} refunds`],
            ].map(([label, val, detail], idx) => (
              <div
                key={label}
                className={`px-4 py-2 flex items-center justify-between ${
                  idx === 3
                    ? calc.trueFoodGpPct >= 70
                      ? 'bg-[#E6F5EE] text-[#147852] font-bold'
                      : 'bg-[#F4F8F6] font-bold'
                    : ''
                }`}
              >
                <span>{label}</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold">{val}</span>
                  <span className="w-20 text-right opacity-80">{detail}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Daily Trading Snapshot (Monday - Sunday) */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white text-xs font-bold uppercase tracking-wider">
          Daily Trading Snapshot (Monday – Sunday)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead className="bg-[#EAF2EE] text-[#17221D] text-[10px] uppercase tracking-wider">
              <tr>
                <th className="px-3 py-2 text-left">Day</th>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2">Forecast</th>
                <th className="px-3 py-2">Gross Sales</th>
                <th className="px-3 py-2">Variance</th>
                <th className="px-3 py-2">Net Sales</th>
                <th className="px-3 py-2">Card</th>
                <th className="px-3 py-2">Petty Cash</th>
                <th className="px-3 py-2">Cash to Bank</th>
                <th className="px-3 py-2">Actual Hrs</th>
                <th className="px-3 py-2">Sales / Man Hr</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF2EE] tabular-nums">
              {WDB_DAYS.map((d) => (
                <tr key={d.key} className="hover:bg-[#F4F8F6]">
                  <td className="px-3 py-2 text-left font-semibold text-[#17221D]">{d.full}</td>
                  <td className="px-3 py-2 text-left text-[#4C6158]">{dayDates[d.key]}</td>
                  <td className="px-3 py-2 text-[#4C6158]">{formatMoney(wb.forecastSales[d.key])}</td>
                  <td className="px-3 py-2 font-bold text-[#17221D]">{formatMoney(calc.grossSales[d.key])}</td>
                  <td
                    className={`px-3 py-2 font-semibold ${
                      calc.forecastVarianceByDay[d.key] >= 0 ? 'text-[#147852]' : 'text-[#C0322B]'
                    }`}
                  >
                    {formatMoney(calc.forecastVarianceByDay[d.key])}
                  </td>
                  <td className="px-3 py-2">{formatMoney(calc.netSales[d.key])}</td>
                  <td className="px-3 py-2">{formatMoney(wb.cardTakings[d.key])}</td>
                  <td className="px-3 py-2">{formatMoney(calc.pettyCashByDay[d.key])}</td>
                  <td className="px-3 py-2 font-semibold">{formatMoney(calc.cashToBank[d.key])}</td>
                  <td className="px-3 py-2">{calc.actualHrsByDay[d.key].toFixed(2)}</td>
                  <td className="px-3 py-2 font-semibold text-[#2E6F56]">
                    {formatMoney(calc.salesPerManHrByDay[d.key])}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#EAF2EE] font-bold text-[#17221D] border-t-2 border-[#7BB59D]">
                <td className="px-3 py-2.5 text-left" colSpan={2}>
                  WEEKLY TOTAL / AVG
                </td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyForecastSales)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyGrossSales)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyForecastVariance)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyNetSales)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyCard)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.pettyCashTotal)}</td>
                <td className="px-3 py-2.5">{formatMoney(calc.weeklyCashToBank)}</td>
                <td className="px-3 py-2.5">{calc.weeklyActualHrs.toFixed(2)}</td>
                <td className="px-3 py-2.5 text-[#2E6F56]">{formatMoney(calc.weeklySalesPerManHr)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

interface MainSheetTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateDayField: (field: keyof WdbWorkbook, day: DayKey, val: number) => void;
  onUpdateCategorySale: (catId: string, day: DayKey, val: number) => void;
}

export function WdbMainSheetTab({
  wb,
  calc,
  onUpdateDayField,
  onUpdateCategorySale,
}: MainSheetTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const [showCategories, setShowCategories] = useState(false);
  const [showOtherTill, setShowOtherTill] = useState(false);

  const renderEditableRow = (
    label: string,
    note: string,
    field: keyof WdbWorkbook,
    integer = false
  ) => {
    const map = wb[field] as DayNumberMap;
    const total = sumDays(map);
    return (
      <tr className="hover:bg-[#F4F8F6]/70">
        <td className="px-3 py-1.5 font-medium text-[#17221D] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
          {label}
        </td>
        <td className="px-2.5 py-1.5 text-[11px] text-[#4C6158] whitespace-nowrap">{note}</td>
        {WDB_DAYS.map((d) => (
          <td key={d.key} className="px-1.5 py-1">
            <NumCell
              value={map[d.key]}
              integer={integer}
              ariaLabel={`${label} ${d.key}`}
              onChange={(v) => onUpdateDayField(field, d.key, v)}
            />
          </td>
        ))}
        <td className="px-3 py-1.5 text-right font-bold tabular-nums bg-[#F4F8F6] border-l border-[#D5E2DC]">
          {integer ? total : formatMoney(total)}
        </td>
      </tr>
    );
  };

  const renderAutoRow = (
    label: string,
    note: string,
    map: DayNumberMap,
    opts?: { highlight?: boolean; integer?: boolean; variance?: boolean }
  ) => {
    const total = sumDays(map);
    return (
      <tr className={opts?.highlight ? 'bg-[#EAF2EE] font-bold' : 'bg-[#F4F8F6]/70'}>
        <td
          className={`px-3 py-2 sticky left-0 z-10 border-r border-[#D5E2DC] ${
            opts?.highlight ? 'bg-[#EAF2EE] font-bold text-[#17221D]' : 'bg-[#F4F8F6] font-semibold text-[#17221D]'
          }`}
        >
          {label}
        </td>
        <td className="px-2.5 py-2 text-[11px] text-[#4C6158] whitespace-nowrap">{note}</td>
        {WDB_DAYS.map((d) => {
          const val = map[d.key];
          const colorCls = opts?.variance
            ? Math.abs(val) < 0.01
              ? 'text-[#147852]'
              : val > 0
                ? 'text-[#B86E08]'
                : 'text-[#C0322B]'
            : 'text-[#17221D]';
          return (
            <td key={d.key} className={`px-2.5 py-2 text-right tabular-nums ${colorCls}`}>
              {opts?.integer ? val : formatMoney(val)}
            </td>
          );
        })}
        <td
          className={`px-3 py-2 text-right tabular-nums font-bold border-l border-[#D5E2DC] ${
            opts?.variance
              ? Math.abs(total) < 0.01
                ? 'bg-[#E6F5EE] text-[#147852]'
                : 'bg-[#FCEBEC] text-[#C0322B]'
              : ''
          }`}
        >
          {opts?.integer ? total : formatMoney(total)}
        </td>
      </tr>
    );
  };

  const totalFood = sumDays(calc.foodSalesByDay);
  const totalDrink = sumDays(calc.drinkSalesByDay);
  const totalFB = totalFood + totalDrink;

  return (
    <div className="space-y-5">
      {/* 1. DAILY SALES & VAT */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider">
            Daily Sales Summary (Blue Cells = Till Z-Read Inputs)
          </span>
          <span className="text-[11px] text-[#B4DEC9]">UK 20% VAT = Gross ÷ 6</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[230px]">
                  Description
                </th>
                <th className="px-2.5 py-2 text-left">Notes</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-right min-w-[84px]">
                    {dayDates[d.key]}
                  </th>
                ))}
                <th className="px-3 py-2 text-right min-w-[96px]">Weekly Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC]">
              {renderEditableRow('TOTAL SALES (VAT 20%)', 'Till Z-read', 'salesVat')}
              {renderEditableRow('TOTAL SALES (NON-VAT / ZERO-RATED)', 'Zero-rated', 'salesNonVat')}
              {renderEditableRow('VOUCHER SALES', 'Gift vouchers', 'voucherSales')}
              {renderAutoRow('TOTAL GROSS SALES', 'Auto', calc.grossSales, { highlight: true })}
              {renderAutoRow('TOTAL SALES (LESS DISCOUNTS)', 'Auto', calc.salesLessDiscounts)}
              {renderAutoRow('TOTAL NET SALES (EXC. VOUCHERS)', 'Auto (ex 20% VAT)', calc.netSales, { highlight: true })}
              {renderAutoRow('VAT (20% STANDARD)', 'Auto (Gross ÷ 6)', calc.vatAmount)}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. TILL & CASH RECONCILIATION */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider">
            Till &amp; Cash Reconciliation
          </span>
          <span className="text-[11px] text-[#B4DEC9]">
            Petty Cash auto-linked from Expenses tab
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[230px]">
                  Payment / Deduction
                </th>
                <th className="px-2.5 py-2 text-left">Entry Guide</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-right min-w-[84px]">
                    {d.key}
                  </th>
                ))}
                <th className="px-3 py-2 text-right min-w-[96px]">Weekly Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC]">
              {renderEditableRow('Credit / Debit Cards', 'Positive £', 'cardTakings')}
              {renderEditableRow('Discounts (Till Info)', 'Positive £', 'discountsTill')}
              {renderAutoRow('Petty Cash Expenses (Auto from Expenses)', 'Auto-linked', calc.pettyCashByDay)}
              {renderEditableRow('Vouchers Redeemed', 'Positive £', 'vouchersRedeemed')}
              {renderAutoRow('CASH TO BANK (EXPECTED)', 'Gross - Card - Exp - Vch', calc.cashToBank, { highlight: true })}
              {renderEditableRow('ACTUAL CASH BANKED', 'Counted cash (+ve)', 'actualCashBanked')}
              {renderAutoRow('CASH VARIANCE (OVER + / SHORT -)', 'Actual - Expected', calc.cashVariance, {
                highlight: true,
                variance: true,
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. CATEGORY SALES BREAKDOWN (COLLAPSIBLE — 21 EXACT CATEGORIES) */}
      <div className="card-stb overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCategories((v) => !v)}
          className="w-full px-4 py-3 bg-[#EAF2EE] hover:bg-[#DDECE4] text-[#17221D] flex items-center justify-between text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          <span className="flex items-center gap-2">
            {showCategories ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Category Sales Breakdown &amp; Food/Drink Split (21 Till Z-Read Categories)
          </span>
          <span className="text-[11px] font-semibold text-[#2E6F56] normal-case">
            Food {totalFB > 0 ? formatPct((totalFood / totalFB) * 100) : '0.0%'} · Drink{' '}
            {totalFB > 0 ? formatPct((totalDrink / totalFB) * 100) : '0.0%'}
          </span>
        </button>

        {showCategories && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                  <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[230px]">
                    Category
                  </th>
                  <th className="px-2.5 py-2 text-left">Group</th>
                  {WDB_DAYS.map((d) => (
                    <th key={d.key} className="px-2 py-2 text-right min-w-[84px]">
                      {d.key}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right min-w-[96px]">Weekly Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2DC]">
                {WDB_CATEGORIES.map((cat) => {
                  const rowMap = wb.categorySales[cat.id];
                  const rowTotal = sumDays(rowMap);
                  return (
                    <tr key={cat.id} className="hover:bg-[#F4F8F6]/70">
                      <td className="px-3 py-1.5 font-medium text-[#17221D] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                        {cat.label}
                      </td>
                      <td className="px-2.5 py-1.5 text-[11px] text-[#4C6158]">{cat.group}</td>
                      {WDB_DAYS.map((d) => (
                        <td key={d.key} className="px-1.5 py-1">
                          <NumCell
                            value={rowMap[d.key]}
                            ariaLabel={`${cat.label} ${d.key}`}
                            onChange={(v) => onUpdateCategorySale(cat.id, d.key, v)}
                          />
                        </td>
                      ))}
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums bg-[#F4F8F6] border-l border-[#D5E2DC]">
                        {formatMoney(rowTotal)}
                      </td>
                    </tr>
                  );
                })}
                {renderAutoRow('FOOD SALES', 'Auto', calc.foodSalesByDay)}
                {renderAutoRow('DRINK SALES', 'Auto', calc.drinkSalesByDay)}
                {renderAutoRow('TOTAL CATEGORY SALES', 'Auto', calc.totalCategorySalesByDay, { highlight: true })}
                {renderAutoRow('Category Check vs Gross Sales', 'Should be £0.00', calc.categoryCheckByDay, {
                  variance: true,
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. OTHER TILL INFORMATION (COLLAPSIBLE) */}
      <div className="card-stb overflow-hidden">
        <button
          type="button"
          onClick={() => setShowOtherTill((v) => !v)}
          className="w-full px-4 py-3 bg-[#EAF2EE] hover:bg-[#DDECE4] text-[#17221D] flex items-center justify-between text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          <span className="flex items-center gap-2">
            {showOtherTill ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Other Till Information (Discounts, Refunds, No-Sales &amp; Staff Drinks)
          </span>
          <span className="text-[11px] font-semibold text-[#4C6158] normal-case">
            Refunds: {calc.refundCountTotal} ({formatMoney(calc.refundValueTotal)})
          </span>
        </button>

        {showOtherTill && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                  <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[230px]">
                    Till Metric
                  </th>
                  <th className="px-2.5 py-2 text-left">Type</th>
                  {WDB_DAYS.map((d) => (
                    <th key={d.key} className="px-2 py-2 text-right min-w-[84px]">
                      {d.key}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right min-w-[96px]">Weekly Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2DC]">
                {renderEditableRow('No. Complimentary Drinks', 'Count', 'complimentaryDrinks', true)}
                {renderEditableRow('No. "No Sales" (Till Opens)', 'Count', 'noSalesCount', true)}
                {renderAutoRow('No. Refunds (Auto from Refund Breakdown)', 'Auto-linked', calc.refundCountByDay, { integer: true })}
                {renderAutoRow('Value of Refunds (£) (Auto from Refund Breakdown)', 'Auto-linked', calc.refundValueByDay)}
                {renderEditableRow('No. 10% Discounts', 'Count', 'disc10Count', true)}
                {renderEditableRow('Value of 10% Discounts (£)', '£ value', 'disc10Value')}
                {renderEditableRow('No. 20% Discounts', 'Count', 'disc20Count', true)}
                {renderEditableRow('Value of 20% Discounts (£)', '£ value', 'disc20Value')}
                {renderEditableRow('No. 25% Discounts', 'Count', 'disc25Count', true)}
                {renderEditableRow('Value of 25% Discounts (£)', '£ value', 'disc25Value')}
                {renderEditableRow('Staff Drinks (Count)', 'Count', 'staffDrinksCount', true)}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
