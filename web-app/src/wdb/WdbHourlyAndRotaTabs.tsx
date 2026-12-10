import { Fragment } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { DayKey } from '../types';
import { formatMoney, parseShiftHours, sumDays, type WdbComputed } from './wdbCalc';
import { NumCell } from './WdbInputs';
import {
  HOURLY_SLOTS,
  WDB_DAYS,
  emptyDayNumbers,
  emptyDayStrings,
  getDayDatesForWeekEnding,
  type RotaStaffRow,
  type WdbWorkbook,
} from './wdbTypes';

interface HourlyTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateHourly: (slot: string, day: DayKey, val: number) => void;
  onUpdateForecast: (day: DayKey, val: number) => void;
}

export function WdbHourlyTab({
  wb,
  calc,
  onUpdateHourly,
  onUpdateForecast,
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
        <div className="px-4 py-2.5 bg-[#23372F] text-white text-xs font-bold uppercase tracking-wider">
          Labour Hours &amp; Productivity (Auto-Linked from Rota)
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

interface RotaTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateRota: (next: RotaStaffRow[]) => void;
}

export function WdbRotaTab({ wb, calc, onUpdateRota }: RotaTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);

  function updateStaff(idx: number, patch: Partial<RotaStaffRow>) {
    const copy = wb.rota.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onUpdateRota(copy);
  }

  function updateShift(idx: number, day: DayKey, shiftText: string) {
    const staff = wb.rota[idx];
    const parsedHrs = parseShiftHours(shiftText);
    const nextShifts = { ...staff.shifts, [day]: shiftText };
    const nextForecast = { ...staff.forecastHrs };
    const nextActual = { ...staff.actualHrs };

    if (parsedHrs !== null) {
      nextForecast[day] = parsedHrs;
      if (nextActual[day] === 0) nextActual[day] = parsedHrs;
    } else if (['X', 'H', 'S', 'OFF', ''].includes(shiftText.trim().toUpperCase())) {
      nextForecast[day] = 0;
      nextActual[day] = 0;
    }

    updateStaff(idx, { shifts: nextShifts, forecastHrs: nextForecast, actualHrs: nextActual });
  }

  function addStaffRow() {
    const next: RotaStaffRow = {
      id: `staff_${Date.now()}`,
      name: 'New Staff Member',
      role: 'Server',
      contractHrs: 20,
      shifts: emptyDayStrings(),
      forecastHrs: emptyDayNumbers(),
      actualHrs: emptyDayNumbers(),
    };
    onUpdateRota([...wb.rota, next]);
  }

  function removeStaffRow(idx: number) {
    onUpdateRota(wb.rota.filter((_, i) => i !== idx));
  }

  return (
    <div className="space-y-4">
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider">
              Weekly Staff Rota ({wb.branch})
            </div>
            <div className="text-[11px] text-[#B4DEC9]">
              Tip: Type e.g. 08:00-16:00 to auto-fill hours · X = Off · H = Holiday · S = Sick
            </div>
          </div>
          <button
            type="button"
            onClick={addStaffRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2E6F56] hover:bg-[#4A9477] text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Staff Row
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-2.5 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[180px]">
                  Staff Member / Row
                </th>
                <th className="px-2 py-2 text-left min-w-[100px]">Role</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-center min-w-[92px]">
                    {dayDates[d.key]}
                  </th>
                ))}
                <th className="px-2.5 py-2 text-right min-w-[72px]">Total Hrs</th>
                <th className="px-2.5 py-2 text-right min-w-[78px]">Contract</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC]">
              {wb.rota.map((staff, idx) => {
                const fTotal = sumDays(staff.forecastHrs);
                const aTotal = sumDays(staff.actualHrs);
                return (
                  <Fragment key={staff.id}>
                    {/* Shift Row */}
                    <tr className="bg-[#F4F8F6] border-t-2 border-[#BACDC4]">
                      <td className="px-2.5 py-1.5 sticky left-0 bg-[#F4F8F6] z-10 border-r border-[#D5E2DC]">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-bold text-[#2E6F56] w-4">{idx + 1}</span>
                          <input
                            type="text"
                            value={staff.name}
                            onChange={(e) => updateStaff(idx, { name: e.target.value })}
                            className="flex-1 bg-transparent font-bold text-[#17221D] text-xs focus:outline-none focus:bg-white rounded px-1"
                          />
                          <button
                            type="button"
                            onClick={() => removeStaffRow(idx)}
                            title="Remove staff row"
                            className="text-[#748A80] hover:text-[#C0322B] p-0.5 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={staff.role}
                          onChange={(e) => updateStaff(idx, { role: e.target.value })}
                          className="w-full bg-transparent text-xs text-[#4C6158] font-medium focus:outline-none focus:bg-white rounded px-1"
                        />
                      </td>
                      {WDB_DAYS.map((d) => (
                        <td key={d.key} className="px-1 py-1">
                          <input
                            type="text"
                            value={staff.shifts[d.key]}
                            placeholder="08:00-16:00"
                            onChange={(e) => updateShift(idx, d.key, e.target.value)}
                            className="w-full text-center px-1.5 py-1 rounded bg-[#EEF5FF] border border-[#C4D9CE] text-[11px] font-semibold text-[#17221D] placeholder:text-[#748A80]/50 focus:outline-none focus:border-[#2E6F56] focus:bg-white"
                          />
                        </td>
                      ))}
                      <td className="px-2.5 py-1.5 text-right text-[10px] font-semibold text-[#4C6158]">
                        Shift
                      </td>
                      <td className="px-1.5 py-1">
                        <NumCell
                          value={staff.contractHrs}
                          step="0.5"
                          ariaLabel={`${staff.name} contract hours`}
                          onChange={(v) => updateStaff(idx, { contractHrs: v })}
                        />
                      </td>
                    </tr>

                    {/* Forecast Hrs Row */}
                    <tr className="bg-white">
                      <td className="px-2.5 py-1 pl-8 text-[11px] text-[#4C6158] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                        Forecast Hrs
                      </td>
                      <td className="px-2 py-1 text-[10px] text-[#748A80]">Scheduled</td>
                      {WDB_DAYS.map((d) => (
                        <td key={d.key} className="px-1 py-1">
                          <NumCell
                            value={staff.forecastHrs[d.key]}
                            step="0.25"
                            placeholder="0"
                            onChange={(v) =>
                              updateStaff(idx, {
                                forecastHrs: { ...staff.forecastHrs, [d.key]: v },
                              })
                            }
                          />
                        </td>
                      ))}
                      <td className="px-2.5 py-1 text-right font-semibold tabular-nums bg-[#F4F8F6]">
                        {fTotal.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1 text-right text-[10px] text-[#748A80]">—</td>
                    </tr>

                    {/* Actual Hrs Row */}
                    <tr className="bg-white">
                      <td className="px-2.5 py-1 pl-8 text-[11px] font-semibold text-[#2E6F56] sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                        Actual Hrs
                      </td>
                      <td className="px-2 py-1 text-[10px] text-[#748A80]">Worked</td>
                      {WDB_DAYS.map((d) => (
                        <td key={d.key} className="px-1 py-1">
                          <NumCell
                            value={staff.actualHrs[d.key]}
                            step="0.25"
                            placeholder="0"
                            onChange={(v) =>
                              updateStaff(idx, {
                                actualHrs: { ...staff.actualHrs, [d.key]: v },
                              })
                            }
                          />
                        </td>
                      ))}
                      <td className="px-2.5 py-1 text-right font-bold tabular-nums text-[#2E6F56] bg-[#EAF2EE]/70">
                        {aTotal.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1 text-right text-[10px] tabular-nums text-[#4C6158]">
                        {staff.contractHrs > 0
                          ? `${aTotal - staff.contractHrs >= 0 ? '+' : ''}${(aTotal - staff.contractHrs).toFixed(1)}h`
                          : '—'}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}

              {/* Summary Footer Rows */}
              {[
                ['TOTAL FORECASTED HOURS', calc.forecastHrsByDay, calc.weeklyForecastHrs.toFixed(2), false],
                ['TOTAL ACTUAL HOURS', calc.actualHrsByDay, calc.weeklyActualHrs.toFixed(2), true],
                ['CLEANING HOURS (ACTUAL)', calc.cleaningHrsByDay, calc.weeklyCleaningHrs.toFixed(2), false],
                ['TRAINING HOURS (ACTUAL)', calc.trainingHrsByDay, calc.weeklyTrainingHrs.toFixed(2), false],
                ['OPERATIONAL HOURS (ACTUAL - CLEAN - TRAIN)', calc.opsHrsByDay, calc.weeklyOpsHrs.toFixed(2), true],
                ['HOURS VARIANCE (ACTUAL - FORECAST)', calc.hrsVarianceByDay, (calc.weeklyActualHrs - calc.weeklyForecastHrs).toFixed(2), false],
                ['STAFF SCHEDULED (HEADCOUNT)', calc.headcountByDay, (sumDays(calc.headcountByDay) / 7).toFixed(1), false],
              ].map(([label, map, total, hi]) => (
                <tr key={String(label)} className={hi ? 'bg-[#EAF2EE] font-bold' : 'bg-[#F4F8F6] font-semibold'}>
                  <td
                    colSpan={2}
                    className={`px-3 py-2 sticky left-0 z-10 border-r border-[#D5E2DC] ${
                      hi ? 'bg-[#EAF2EE]' : 'bg-[#F4F8F6]'
                    }`}
                  >
                    {String(label)}
                  </td>
                  {WDB_DAYS.map((d) => {
                    const v = (map as Record<DayKey, number>)[d.key];
                    return (
                      <td key={d.key} className="px-2 py-2 text-right tabular-nums">
                        {String(label).includes('HEADCOUNT') ? v : v.toFixed(2)}
                      </td>
                    );
                  })}
                  <td className="px-2.5 py-2 text-right tabular-nums font-bold">{String(total)}</td>
                  <td className="px-2.5 py-2 text-right text-[#748A80]">—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
