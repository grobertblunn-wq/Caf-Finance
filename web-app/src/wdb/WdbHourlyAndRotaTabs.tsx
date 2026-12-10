import { ArrowRight } from 'lucide-react';
import type { DayKey } from '../types';
import { formatMoney, sumDays, type WdbComputed } from './wdbCalc';
import { NumCell } from './WdbInputs';
import {
  HOURLY_SLOTS,
  WDB_DAYS,
  emptyDayNumbers,
  getDayDatesForWeekEnding,
  type WdbWorkbook,
} from './wdbTypes';

interface HourlyTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateHourly: (slot: string, day: DayKey, val: number) => void;
  onUpdateForecast: (day: DayKey, val: number) => void;
  onOpenRota?: () => void;
}

export function WdbHourlyTab({
  wb,
  calc,
  onUpdateHourly,
  onUpdateForecast,
  onOpenRota,
}: HourlyTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const weeklyHourlySum = sumDays(calc.hourlyTotalsByDay);

  return (
    <div className="space-y-5">
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider">
            Hourly Sales Z-Read &amp; Daily Targets
          </span>
          <span className="text-[11px] text-[#B4DEC9]">
            Auto-checked against WBD Gross Sales
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[160px]">
                  Time Band
                </th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-right min-w-[82px]">
                    {dayDates[d.key]}
                  </th>
                ))}
                <th className="px-3 py-2 text-right min-w-[92px]">Weekly Total</th>
                <th className="px-3 py-2 text-right min-w-[84px]">Daily Avg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC] tabular-nums">
              {HOURLY_SLOTS.map((slot) => {
                const rowMap = wb.hourlySales[slot] || emptyDayNumbers();
                const rowTotal = sumDays(rowMap);
                return (
                  <tr key={slot} className="hover:bg-[#F4F8F6]/70">
                    <td className="px-3 py-1.5 font-medium text-[#17221D] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                      {slot}
                    </td>
                    {WDB_DAYS.map((d) => (
                      <td key={d.key} className="px-1.5 py-1">
                        <NumCell
                          value={rowMap[d.key]}
                          ariaLabel={`${slot} ${d.key}`}
                          onChange={(v) => onUpdateHourly(slot, d.key, v)}
                        />
                      </td>
                    ))}
                    <td className="px-3 py-1.5 text-right font-semibold bg-[#F4F8F6] border-l border-[#D5E2DC]">
                      {formatMoney(rowTotal)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-[#4C6158] bg-[#F4F8F6]">
                      {formatMoney(rowTotal / 7)}
                    </td>
                  </tr>
                );
              })}

              {/* Totals & Check vs WBD */}
              <tr className="bg-[#EAF2EE] font-bold">
                <td className="px-3 py-2 sticky left-0 bg-[#EAF2EE] z-10 border-r border-[#D5E2DC]">
                  TOTAL HOURLY SALES
                </td>
                {WDB_DAYS.map((d) => (
                  <td key={d.key} className="px-2.5 py-2 text-right">
                    {formatMoney(calc.hourlyTotalsByDay[d.key])}
                  </td>
                ))}
                <td className="px-3 py-2 text-right border-l border-[#D5E2DC]">
                  {formatMoney(weeklyHourlySum)}
                </td>
                <td className="px-3 py-2 text-right">{formatMoney(weeklyHourlySum / 7)}</td>
              </tr>

              <tr className="bg-[#F4F8F6] font-semibold">
                <td className="px-3 py-2 sticky left-0 bg-[#F4F8F6] z-10 border-r border-[#D5E2DC]">
                  Check vs WBD Gross Sales
                </td>
                {WDB_DAYS.map((d) => {
                  const diff = calc.hourlyCheckByDay[d.key];
                  const ok = Math.abs(diff) < 0.01;
                  return (
                    <td
                      key={d.key}
                      className={`px-2.5 py-2 text-right ${ok ? 'text-[#147852]' : 'text-[#C0322B]'}`}
                    >
                      {formatMoney(diff)}
                    </td>
                  );
                })}
                <td
                  className={`px-3 py-2 text-right border-l border-[#D5E2DC] ${
                    Math.abs(weeklyHourlySum - calc.weeklyGrossSales) < 0.01
                      ? 'text-[#147852]'
                      : 'text-[#C0322B]'
                  }`}
                >
                  {formatMoney(weeklyHourlySum - calc.weeklyGrossSales)}
                </td>
                <td className="px-3 py-2 text-right text-[#4C6158]">—</td>
              </tr>

              {/* Forecast Sales Target */}
              <tr>
                <td className="px-3 py-1.5 font-bold text-[#17221D] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                  FORECAST SALES (TARGET £)
                </td>
                {WDB_DAYS.map((d) => (
                  <td key={d.key} className="px-1.5 py-1">
                    <NumCell
                      value={wb.forecastSales[d.key]}
                      ariaLabel={`Forecast Sales ${d.key}`}
                      onChange={(v) => onUpdateForecast(d.key, v)}
                    />
                  </td>
                ))}
                <td className="px-3 py-1.5 text-right font-bold bg-[#F4F8F6] border-l border-[#D5E2DC]">
                  {formatMoney(calc.weeklyForecastSales)}
                </td>
                <td className="px-3 py-1.5 text-right text-[#4C6158] bg-[#F4F8F6]">
                  {formatMoney(calc.weeklyForecastSales / 7)}
                </td>
              </tr>

              <tr className="bg-[#F4F8F6] font-bold">
                <td className="px-3 py-2 sticky left-0 bg-[#F4F8F6] z-10 border-r border-[#D5E2DC]">
                  SALES VARIANCE vs FORECAST (+/-)
                </td>
                {WDB_DAYS.map((d) => {
                  const v = calc.forecastVarianceByDay[d.key];
                  return (
                    <td
                      key={d.key}
                      className={`px-2.5 py-2 text-right ${v >= 0 ? 'text-[#147852]' : 'text-[#C0322B]'}`}
                    >
                      {formatMoney(v)}
                    </td>
                  );
                })}
                <td
                  className={`px-3 py-2 text-right border-l border-[#D5E2DC] ${
                    calc.weeklyForecastVariance >= 0 ? 'text-[#147852]' : 'text-[#C0322B]'
                  }`}
                >
                  {formatMoney(calc.weeklyForecastVariance)}
                </td>
                <td className="px-3 py-2 text-right text-[#4C6158]">
                  {formatMoney(calc.weeklyForecastVariance / 7)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Auto-linked Labour Productivity Panel */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-2.5 bg-[#23372F] text-white flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider">
            Labour Hours &amp; Productivity (Auto-Linked from Staff Rota)
          </span>
          {onOpenRota && (
            <button
              type="button"
              onClick={onOpenRota}
              className="no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2E6F56] hover:bg-[#4A9477] text-[11px] font-semibold text-white transition cursor-pointer"
            >
              Open Staff Rota <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="bg-[#EAF2EE] text-[#17221D] text-[10px] uppercase">
              <tr>
                <th className="px-3 py-2 text-left min-w-[200px]">Metric</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2.5 py-2 text-right">
                    {d.key}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Weekly Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF2EE]">
              {[
                ["ROTA'D HOURS (FORECAST)", calc.forecastHrsByDay, calc.weeklyForecastHrs.toFixed(2), false],
                ['ACTUAL HOURS WORKED', calc.actualHrsByDay, calc.weeklyActualHrs.toFixed(2), false],
                ['HOURS VARIANCE (+/-)', calc.hrsVarianceByDay, (calc.weeklyActualHrs - calc.weeklyForecastHrs).toFixed(2), false],
                ['CLEANING HOURS', calc.cleaningHrsByDay, calc.weeklyCleaningHrs.toFixed(2), false],
                ['TRAINING HOURS', calc.trainingHrsByDay, calc.weeklyTrainingHrs.toFixed(2), false],
                ['OPERATIONAL HOURS', calc.opsHrsByDay, calc.weeklyOpsHrs.toFixed(2), false],
                ['SALES PER MAN HOUR (£)', calc.salesPerManHrByDay, formatMoney(calc.weeklySalesPerManHr), true],
              ].map(([label, map, total, isMoney]) => (
                <tr key={String(label)} className={isMoney ? 'bg-[#EAF2EE] font-bold text-[#2E6F56]' : ''}>
                  <td className="px-3 py-2 font-semibold text-[#17221D]">{String(label)}</td>
                  {WDB_DAYS.map((d) => {
                    const v = (map as Record<DayKey, number>)[d.key];
                    return (
                      <td key={d.key} className="px-2.5 py-2 text-right">
                        {isMoney ? formatMoney(v) : v.toFixed(2)}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2 text-right font-bold">{String(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
