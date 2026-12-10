import { Fragment, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { BranchId, DayKey, UserProfile } from '../types';
import { computeWdbTotals, parseShiftHours, sumDays } from '../wdb/wdbCalc';
import { NumCell } from '../wdb/WdbInputs';
import {
  WDB_DAYS,
  createBlankWdbWorkbook,
  emptyDayNumbers,
  emptyDayStrings,
  getDayDatesForWeekEnding,
  getWeekStartingISO,
  type RotaStaffRow,
  type WdbWorkbook,
} from '../wdb/wdbTypes';

interface RotaModuleProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  canManage: boolean;
  workbooks: Record<string, WdbWorkbook>;
  weekEnding: string;
  onWeekEndingChange: (nextWeekEnding: string) => void;
  onCommitWorkbook: (nextWb: WdbWorkbook) => void;
}

type ShiftTone = 'open' | 'mid' | 'close' | 'hol' | 'sick' | 'off' | 'empty';

function shiftWeekEnding(iso: string, deltaDays: number): string {
  const parts = iso.split('-').map(Number);
  const dt = new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
  dt.setDate(dt.getDate() + deltaDays);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function classifyShift(raw: string): ShiftTone {
  const s = (raw || '').trim().toUpperCase();
  if (!s) return 'empty';
  if (s === 'X' || s === 'OFF') return 'off';
  if (s === 'H' || s === 'HOL' || s === 'HOLIDAY') return 'hol';
  if (s === 'S' || s === 'SICK') return 'sick';
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?/);
  if (m) {
    const startHr = Number(m[1]);
    if (startHr < 9) return 'open';
    if (startHr < 11) return 'mid';
    return 'close';
  }
  return 'mid';
}

function shiftBadgeClass(tone: ShiftTone): string {
  switch (tone) {
    case 'open':
      return 'bg-[#E6F5EE] text-[#147852] border-[#7BB59D]/60';
    case 'mid':
      return 'bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/30';
    case 'close':
      return 'bg-[#23372F] text-[#D7EFE3] border-[#2E4A3E]';
    case 'hol':
      return 'bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/35';
    case 'sick':
      return 'bg-[#FCEBEC] text-[#C0322B] border-[#C0322B]/35';
    case 'off':
      return 'bg-[#F4F8F6] text-[#748A80] border-[#D5E2DC] border-dashed';
    default:
      return 'bg-white text-[#748A80] border-[#D5E2DC]/70';
  }
}

function csvEscape(v: string | number): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function RotaModule({
  activeBranch,
  activeProfile,
  canManage,
  workbooks,
  weekEnding,
  onWeekEndingChange,
  onCommitWorkbook,
}: RotaModuleProps) {
  const [viewMode, setViewMode] = useState<'edit' | 'board'>(canManage ? 'edit' : 'board');
  const [notice, setNotice] = useState<string>('');

  const effectiveMode: 'edit' | 'board' = canManage ? viewMode : 'board';

  const wbKey = `${activeBranch}|${weekEnding}`;
  const currentWb: WdbWorkbook = useMemo(() => {
    return (
      workbooks[wbKey] ||
      createBlankWdbWorkbook(activeBranch, weekEnding, activeProfile.name)
    );
  }, [workbooks, wbKey, activeBranch, weekEnding, activeProfile.name]);

  const calc = useMemo(() => computeWdbTotals(currentWb), [currentWb]);
  const dayDates = useMemo(() => getDayDatesForWeekEnding(weekEnding), [weekEnding]);
  const weekStart = useMemo(() => getWeekStartingISO(weekEnding), [weekEnding]);

  const savedWeeksForBranch = useMemo(() => {
    return Object.values(workbooks)
      .filter((w) => w.branch === activeBranch)
      .map((w) => w.weekEnding)
      .sort()
      .reverse();
  }, [workbooks, activeBranch]);

  const prevWeekEnding = useMemo(() => shiftWeekEnding(weekEnding, -7), [weekEnding]);
  const prevWorkbook = workbooks[`${activeBranch}|${prevWeekEnding}`];

  const hrsVariance = calc.weeklyActualHrs - calc.weeklyForecastHrs;
  const avgDailyStaff = sumDays(calc.headcountByDay) / 7;
  const peakDailyStaff = Math.max(...WDB_DAYS.map((d) => calc.headcountByDay[d.key]));

  function flashNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3200);
  }

  function handleUpdateRota(next: RotaStaffRow[]) {
    if (!canManage) return;
    onCommitWorkbook({ ...currentWb, rota: next });
  }

  function updateStaff(idx: number, patch: Partial<RotaStaffRow>) {
    const copy = currentWb.rota.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    handleUpdateRota(copy);
  }

  function updateShift(idx: number, day: DayKey, shiftText: string) {
    const staff = currentWb.rota[idx];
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
    if (!canManage) return;
    const next: RotaStaffRow = {
      id: `staff_${Date.now()}`,
      name: 'New Staff Member',
      role: 'Server',
      contractHrs: 20,
      shifts: emptyDayStrings(),
      forecastHrs: emptyDayNumbers(),
      actualHrs: emptyDayNumbers(),
    };
    handleUpdateRota([...currentWb.rota, next]);
  }

  function removeStaffRow(idx: number) {
    if (!canManage) return;
    handleUpdateRota(currentWb.rota.filter((_, i) => i !== idx));
  }

  function handleCopyPreviousWeek() {
    if (!canManage || !prevWorkbook) return;
    if (
      !window.confirm(
        `Copy staff & scheduled shifts from W/E ${prevWeekEnding} into W/E ${weekEnding}?`
      )
    ) {
      return;
    }
    const cloned: RotaStaffRow[] = prevWorkbook.rota.map((row) => ({
      ...row,
      shifts: { ...row.shifts },
      forecastHrs: { ...row.forecastHrs },
      actualHrs: { ...row.forecastHrs },
    }));
    handleUpdateRota(cloned);
    flashNotice(`Copied rota from W/E ${prevWeekEnding}.`);
  }

  function handleResetRota() {
    if (!canManage) return;
    if (
      !window.confirm(
        `Reset only the Staff Rota for ${activeBranch} W/E ${weekEnding}? (WDB sales & stock entries will not be affected.)`
      )
    ) {
      return;
    }
    const blank = createBlankWdbWorkbook(activeBranch, weekEnding, activeProfile.name);
    handleUpdateRota(blank.rota);
    flashNotice(`Reset rota for W/E ${weekEnding}.`);
  }

  function handleExportCsv() {
    const header = [
      'Staff Member',
      'Role',
      ...WDB_DAYS.map((d) => dayDates[d.key]),
      'Forecast Hrs',
      'Actual Hrs',
      'Contract Hrs',
    ];
    const rows = currentWb.rota.map((staff) => [
      staff.name,
      staff.role,
      ...WDB_DAYS.map((d) => staff.shifts[d.key] || ''),
      sumDays(staff.forecastHrs).toFixed(2),
      sumDays(staff.actualHrs).toFixed(2),
      staff.contractHrs.toFixed(1),
    ]);
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rota_${activeBranch}_WE_${weekEnding}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const normalizedProfileName = activeProfile.name.trim().toLowerCase();

  return (
    <div className="space-y-4">
      {/* Deep Espresso-Pine Staff Rota Banner */}
      <div className="pine-gradient rounded-2xl p-4 sm:p-5 text-white border border-[#2E4A3E] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[#B4DEC9]">
              <CalendarDays className="w-3.5 h-3.5" />
              Staff Rota · {activeBranch} Branch
              {!canManage && (
                <span className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/20 text-[9px] text-[#D7EFE3]">
                  <Lock className="w-2.5 h-2.5" /> View Only
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold mt-0.5">
              Spill The Beans — Weekly Staff Rota
            </h1>
            <p className="text-xs text-[#C9E0D3] mt-0.5">
              Week {weekStart} to {weekEnding} · Standalone shift schedule automatically synced with WDB labour hours.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            {/* Week Navigation Strip */}
            <div className="inline-flex items-center bg-white/10 border border-[#4A9477]/50 rounded-xl p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onWeekEndingChange(shiftWeekEnding(weekEnding, -7))}
                title="Previous week"
                aria-label="Previous week"
                className="p-1.5 rounded-lg hover:bg-white/15 text-[#D7EFE3] hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center gap-1.5 px-2 py-1">
                <Calendar className="w-3.5 h-3.5 text-[#B4DEC9]" />
                <span className="text-[#C9E0D3]">W/E:</span>
                <input
                  type="date"
                  value={weekEnding}
                  onChange={(e) => e.target.value && onWeekEndingChange(e.target.value)}
                  className="bg-transparent text-white font-bold focus:outline-none cursor-pointer"
                />
              </div>
              <button
                type="button"
                onClick={() => onWeekEndingChange(shiftWeekEnding(weekEnding, 7))}
                title="Next week"
                aria-label="Next week"
                className="p-1.5 rounded-lg hover:bg-white/15 text-[#D7EFE3] hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {savedWeeksForBranch.length > 0 && (
              <select
                aria-label="Load saved week"
                value={savedWeeksForBranch.includes(weekEnding) ? weekEnding : ''}
                onChange={(e) => e.target.value && onWeekEndingChange(e.target.value)}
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

            {canManage && prevWorkbook && (
              <button
                type="button"
                onClick={handleCopyPreviousWeek}
                title={`Copy shifts from W/E ${prevWeekEnding}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4A9477]/50 text-xs font-semibold text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Prev Week
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4A9477]/50 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-xs font-semibold text-white shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>

            {canManage && (
              <button
                type="button"
                onClick={handleResetRota}
                title="Reset this week's rota"
                className="p-2 rounded-xl bg-white/10 hover:bg-[#C0322B] text-[#C9E0D3] hover:text-white transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Live Mini KPI Strip */}
        <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Rota&apos;d (Forecast) Hrs</div>
            <div className="text-base font-bold tabular-nums">
              {calc.weeklyForecastHrs.toFixed(1)}h
            </div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Actual Worked Hrs</div>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tabular-nums">
                {calc.weeklyActualHrs.toFixed(1)}h
              </span>
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  Math.abs(hrsVariance) < 0.01
                    ? 'text-[#B4DEC9]'
                    : hrsVariance > 0
                      ? 'text-[#F6B756]'
                      : 'text-[#B4DEC9]'
                }`}
              >
                ({hrsVariance >= 0 ? '+' : ''}
                {hrsVariance.toFixed(1)}h)
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Operational Hrs</div>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tabular-nums">
                {calc.weeklyOpsHrs.toFixed(1)}h
              </span>
              <span className="text-[10px] text-[#C9E0D3] tabular-nums">
                Clean+Train: {(calc.weeklyCleaningHrs + calc.weeklyTrainingHrs).toFixed(1)}h
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-[#17231E]/60 px-3 py-2 border border-white/10">
            <div className="text-[10px] uppercase text-[#B4DEC9]">Daily Staffing</div>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tabular-nums">
                {avgDailyStaff.toFixed(1)} avg
              </span>
              <span className="text-[10px] text-[#C9E0D3] tabular-nums">
                Peak: {peakDailyStaff} staff
              </span>
            </div>
          </div>
        </div>
      </div>

      {notice && (
        <div className="no-print rounded-xl bg-[#E6F5EE] border border-[#147852]/30 text-[#147852] px-4 py-2.5 text-xs font-semibold">
          {notice}
        </div>
      )}

      {/* Mode Switcher & Shift Key Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded-full border font-semibold bg-[#E6F5EE] text-[#147852] border-[#7BB59D]/60">
            Open (&lt;09:00)
          </span>
          <span className="px-2 py-0.5 rounded-full border font-semibold bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/30">
            Mid (09:00–10:59)
          </span>
          <span className="px-2 py-0.5 rounded-full border font-semibold bg-[#23372F] text-[#D7EFE3] border-[#2E4A3E]">
            Close (11:00+)
          </span>
          <span className="px-2 py-0.5 rounded-full border font-semibold bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/35">
            H = Holiday
          </span>
          <span className="px-2 py-0.5 rounded-full border font-semibold bg-[#FCEBEC] text-[#C0322B] border-[#C0322B]/35">
            S = Sick
          </span>
          <span className="px-2 py-0.5 rounded-full border border-dashed font-semibold bg-[#F4F8F6] text-[#748A80] border-[#D5E2DC]">
            X = Off
          </span>
        </div>

        {canManage && (
          <div className="inline-flex rounded-xl bg-white border border-[#D5E2DC] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                effectiveMode === 'edit'
                  ? 'bg-[#17231E] text-white shadow-sm'
                  : 'text-[#4C6158] hover:text-[#17221D]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" /> Edit Shifts &amp; Hours
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                effectiveMode === 'board'
                  ? 'bg-[#17231E] text-white shadow-sm'
                  : 'text-[#4C6158] hover:text-[#17221D]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Schedule Board
            </button>
          </div>
        )}
      </div>

      {/* Main Rota Table Card */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider">
              Weekly Staff Rota — {activeBranch} (W/E {weekEnding})
            </div>
            <div className="text-[11px] text-[#B4DEC9]">
              {effectiveMode === 'edit'
                ? 'Type shifts e.g. 08:00-16:00 to auto-fill hours · X = Off · H = Holiday · S = Sick'
                : 'Published weekly shift schedule · Print or export CSV for back-of-house display'}
            </div>
          </div>
          {canManage && effectiveMode === 'edit' && (
            <button
              type="button"
              onClick={addStaffRow}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2E6F56] hover:bg-[#4A9477] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Staff Row
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-2.5 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[180px]">
                  Staff Member
                </th>
                <th className="px-2 py-2 text-left min-w-[100px]">Role</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-center min-w-[94px]">
                    {dayDates[d.key]}
                  </th>
                ))}
                <th className="px-2.5 py-2 text-right min-w-[74px]">Total Hrs</th>
                <th className="px-2.5 py-2 text-right min-w-[80px]">Contract</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC]">
              {effectiveMode === 'edit'
                ? currentWb.rota.map((staff, idx) => {
                    const fTotal = sumDays(staff.forecastHrs);
                    const aTotal = sumDays(staff.actualHrs);
                    return (
                      <Fragment key={staff.id}>
                        {/* Shift Row */}
                        <tr className="bg-[#F4F8F6] border-t-2 border-[#BACDC4]">
                          <td className="px-2.5 py-1.5 sticky left-0 bg-[#F4F8F6] z-10 border-r border-[#D5E2DC]">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-[#2E6F56] w-4">
                                {idx + 1}
                              </span>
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
                                className="no-print text-[#748A80] hover:text-[#C0322B] p-0.5 cursor-pointer"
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
                  })
                : currentWb.rota.map((staff, idx) => {
                    const fTotal = sumDays(staff.forecastHrs);
                    const aTotal = sumDays(staff.actualHrs);
                    const isSelf =
                      normalizedProfileName.length > 0 &&
                      staff.name.trim().toLowerCase() === normalizedProfileName;
                    return (
                      <tr
                        key={staff.id}
                        className={isSelf ? 'bg-[#E6F5EE]/70' : idx % 2 === 0 ? 'bg-white' : 'bg-[#F4F8F6]/60'}
                      >
                        <td
                          className={`px-2.5 py-2 sticky left-0 z-10 border-r border-[#D5E2DC] ${
                            isSelf
                              ? 'bg-[#E6F5EE]'
                              : idx % 2 === 0
                                ? 'bg-white'
                                : 'bg-[#F4F8F6]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold text-[#2E6F56] w-4">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-[#17221D]">{staff.name}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[#2E6F56] text-white text-[9px] font-bold uppercase">
                                You
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-[#4C6158] font-medium">{staff.role}</td>
                        {WDB_DAYS.map((d) => {
                          const txt = (staff.shifts[d.key] || '').trim();
                          const tone = classifyShift(txt);
                          const hrs = staff.forecastHrs[d.key] || 0;
                          return (
                            <td key={d.key} className="px-1.5 py-1.5 text-center">
                              {txt ? (
                                <div
                                  className={`inline-flex flex-col items-center justify-center w-full px-1.5 py-1 rounded-lg border text-[11px] font-semibold ${shiftBadgeClass(
                                    tone
                                  )}`}
                                >
                                  <span>{txt}</span>
                                  {hrs > 0 && (
                                    <span className="text-[9px] opacity-80 font-normal">
                                      {hrs.toFixed(1)}h
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[#BACDC4]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-2.5 py-2 text-right font-bold tabular-nums text-[#2E6F56]">
                          {(aTotal > 0 ? aTotal : fTotal).toFixed(1)}h
                        </td>
                        <td className="px-2.5 py-2 text-right tabular-nums text-[#4C6158]">
                          {staff.contractHrs > 0 ? `${staff.contractHrs.toFixed(1)}h` : '—'}
                        </td>
                      </tr>
                    );
                  })}

              {/* Summary Footer Rows */}
              {[
                ['TOTAL FORECASTED HOURS', calc.forecastHrsByDay, calc.weeklyForecastHrs.toFixed(2), false],
                ['TOTAL ACTUAL HOURS', calc.actualHrsByDay, calc.weeklyActualHrs.toFixed(2), true],
                ['CLEANING HOURS (ACTUAL)', calc.cleaningHrsByDay, calc.weeklyCleaningHrs.toFixed(2), false],
                ['TRAINING HOURS (ACTUAL)', calc.trainingHrsByDay, calc.weeklyTrainingHrs.toFixed(2), false],
                ['OPERATIONAL HOURS (ACTUAL - CLEAN - TRAIN)', calc.opsHrsByDay, calc.weeklyOpsHrs.toFixed(2), true],
                [
                  'HOURS VARIANCE (ACTUAL - FORECAST)',
                  calc.hrsVarianceByDay,
                  (calc.weeklyActualHrs - calc.weeklyForecastHrs).toFixed(2),
                  false,
                ],
                [
                  'STAFF SCHEDULED (HEADCOUNT)',
                  calc.headcountByDay,
                  (sumDays(calc.headcountByDay) / 7).toFixed(1),
                  false,
                ],
              ].map(([label, map, total, hi]) => (
                <tr
                  key={String(label)}
                  className={hi ? 'bg-[#EAF2EE] font-bold' : 'bg-[#F4F8F6] font-semibold'}
                >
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
