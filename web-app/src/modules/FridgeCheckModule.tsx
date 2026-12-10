import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardEdit,
  Edit3,
  Printer,
  ShieldCheck,
  Snowflake,
  Thermometer,
  X,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  evaluateTempStatus,
  getMondayISO,
  getTodayDayKey,
  readingKey,
  workspaceData,
  type ReadingsMap,
} from '../data/dataLoader';
import { getEffectivePermissions } from '../data/permissions';
import type {
  BranchId,
  ColdUnit,
  CorrectiveAction,
  DayKey,
  ShiftSlot,
  TempReading,
  UserProfile,
  WeeklyVerification,
} from '../types';

interface FridgeCheckModuleProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  unitsByBranch: Record<BranchId, ColdUnit[]>;
  onUpdateUnits: (branch: BranchId, units: ColdUnit[]) => void;
  readings: ReadingsMap;
  onSaveReading: (key: string, reading: TempReading) => void;
  correctiveActions: CorrectiveAction[];
  onAddCorrectiveAction: (action: CorrectiveAction) => void;
  verifications: Record<string, WeeklyVerification>;
  onSaveVerification: (verification: WeeklyVerification) => void;
}

type ViewMode = 'quick' | 'weekly' | 'actions';

export function FridgeCheckModule({
  activeBranch,
  activeProfile,
  unitsByBranch,
  onUpdateUnits,
  readings,
  onSaveReading,
  correctiveActions,
  onAddCorrectiveAction,
  verifications,
  onSaveVerification,
}: FridgeCheckModuleProps) {
  const [weekCommencing, setWeekCommencing] = useState<string>(() => getMondayISO());
  const [selectedDay, setSelectedDay] = useState<DayKey>(() => getTodayDayKey());
  const [selectedShift, setSelectedShift] = useState<ShiftSlot>(() =>
    new Date().getHours() < 13 ? 'AM' : 'PM'
  );
  const [viewMode, setViewMode] = useState<ViewMode>('quick');
  const [editingUnitModal, setEditingUnitModal] = useState<ColdUnit | null>(null);
  const [tempInput, setTempInput] = useState('');
  const [initialsInput, setInitialsInput] = useState(() =>
    activeProfile.name
      .split(' ')
      .map((s) => s[0])
      .join('')
      .toUpperCase()
      .slice(0, 3)
  );
  const [needsAction, setNeedsAction] = useState(false);
  const [actionTaken, setActionTaken] = useState('');
  const [recheckTemp, setRecheckTemp] = useState('');
  const [recheckTime, setRecheckTime] = useState('');
  const [foodDiscarded, setFoodDiscarded] = useState(false);

  const [editingNames, setEditingNames] = useState(false);
  const [draftUnits, setDraftUnits] = useState<ColdUnit[]>([]);

  // Manager weekly verification form state
  const verKey = `${activeBranch}|${weekCommencing}`;
  const currentVerification = verifications[verKey];
  const [probeCalibrated, setProbeCalibrated] = useState(currentVerification?.probeCalibrated ?? true);
  const [verifyNotes, setVerifyNotes] = useState(currentVerification?.notes ?? '');

  const units = unitsByBranch[activeBranch] || [];
  const qr = workspaceData.hs.quickRefByBranch[activeBranch];
  const canManage = getEffectivePermissions(activeProfile).fridge_verify;

  const branchActions = useMemo(
    () =>
      correctiveActions.filter(
        (a) => a.branch === activeBranch && a.weekCommencing === weekCommencing
      ),
    [correctiveActions, activeBranch, weekCommencing]
  );

  const shiftSummary = useMemo(() => {
    let logged = 0;
    let alerts = 0;
    for (const u of units) {
      const r = readings[readingKey(activeBranch, weekCommencing, selectedDay, selectedShift, u.id)];
      if (r) {
        logged += 1;
        if (r.status !== 'pass') alerts += 1;
      }
    }
    return { logged, total: units.length, alerts };
  }, [units, readings, activeBranch, weekCommencing, selectedDay, selectedShift]);

  function openLogModal(unit: ColdUnit) {
    const existing = readings[readingKey(activeBranch, weekCommencing, selectedDay, selectedShift, unit.id)];
    setEditingUnitModal(unit);
    setTempInput(
      existing
        ? String(existing.temp)
        : unit.type === 'freezer'
          ? '-19.0'
          : unit.type === 'drinks'
            ? '5.0'
            : '3.5'
    );
    setNeedsAction(false);
    setActionTaken('');
    setRecheckTemp('');
    setRecheckTime('');
    setFoodDiscarded(false);
  }

  function nudgeTemp(delta: number) {
    const current = parseFloat(tempInput);
    const base = Number.isFinite(current) ? current : editingUnitModal?.type === 'freezer' ? -19 : 3.5;
    setTempInput((Math.round((base + delta) * 10) / 10).toFixed(1));
  }

  function handleSaveModal() {
    if (!editingUnitModal) return;
    const val = parseFloat(tempInput);
    if (!Number.isFinite(val)) return;

    const status = evaluateTempStatus(editingUnitModal, val);
    if (status !== 'pass' && !needsAction) {
      // Prompt mandatory HACCP Principle 5 corrective action before saving out-of-range temp
      setNeedsAction(true);
      return;
    }

    if (status !== 'pass' && !actionTaken.trim()) {
      return;
    }

    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const initials = (initialsInput || 'ST').trim().toUpperCase().slice(0, 4);

    let caId: string | undefined;
    if (status !== 'pass') {
      caId = `ca_${Date.now()}`;
      onAddCorrectiveAction({
        id: caId,
        branch: activeBranch,
        weekCommencing,
        date: now.toISOString().slice(0, 10),
        day: selectedDay,
        shift: selectedShift,
        unitId: editingUnitModal.id,
        unitName: `${editingUnitModal.code} (${editingUnitModal.name})`,
        recordedTemp: val,
        actionTaken: actionTaken.trim(),
        recheckTemp: recheckTemp.trim(),
        recheckTime: recheckTime.trim(),
        foodDiscarded,
        signedBy: initials,
        createdAt: now.toISOString(),
      });
    }

    const key = readingKey(activeBranch, weekCommencing, selectedDay, selectedShift, editingUnitModal.id);
    onSaveReading(key, {
      temp: val,
      time: hhmm,
      initials,
      status,
      loggedAt: now.toISOString(),
      correctiveActionId: caId,
    });
    setEditingUnitModal(null);
  }

  function startEditUnits() {
    setDraftUnits(units.map((u) => ({ ...u })));
    setEditingNames(true);
  }

  function commitEditUnits() {
    onUpdateUnits(activeBranch, draftUnits);
    setEditingNames(false);
  }

  function handleWeeklyVerify() {
    onSaveVerification({
      branch: activeBranch,
      weekCommencing,
      managerName: activeProfile.name,
      probeCalibrated,
      notes: verifyNotes.trim() || 'All daily AM/PM records audited and compliant.',
      signedAt: new Date().toISOString(),
    });
  }

  const parsedModalTemp = parseFloat(tempInput);
  const modalPreviewStatus =
    editingUnitModal && Number.isFinite(parsedModalTemp)
      ? evaluateTempStatus(editingUnitModal, parsedModalTemp)
      : 'pass';

  return (
    <div className="space-y-5">
      {/* Screen Header */}
      <div className="no-print flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#2E6F56]">
            FSS CookSafe · HACCP CCP-04 · {activeBranch}
          </div>
          <h1 className="text-2xl font-bold text-[#17221D] mt-0.5">
            Fridge &amp; Freezer Temperature Checks
          </h1>
          <p className="text-xs text-[#4C6158] mt-1">
            Food Fridges 0–5°C (8°C legal max) · Drinks 0–8°C · Freezers ≤ -18°C (action if &gt; -15°C).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-[#D5E2DC] rounded-xl px-3 py-1.5 text-xs">
            <span className="text-[#4C6158] font-medium">W/C:</span>
            <input
              type="date"
              value={weekCommencing}
              onChange={(e) => setWeekCommencing(e.target.value)}
              className="font-semibold text-[#17221D] focus:outline-none cursor-pointer"
            />
          </div>
          {canManage && (
            <button
              type="button"
              onClick={startEditUnits}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#D5E2DC] hover:border-[#2E6F56] text-xs font-semibold text-[#17221D] cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#2E6F56]" />
              Unit Names
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setViewMode('weekly');
              setTimeout(() => window.print(), 120);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Export EHO PDF
          </button>
        </div>
      </div>

      {/* View Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-[#EAF2EE] p-1 rounded-xl border border-[#D5E2DC]">
          {(
            [
              ['quick', 'Phone Check-In'],
              ['weekly', 'Weekly Sheet (EHO)'],
              ['actions', `Corrective Actions (${branchActions.length})`],
            ] as [ViewMode, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                viewMode === id
                  ? 'bg-[#17231E] text-white shadow-sm'
                  : 'text-[#4C6158] hover:text-[#17221D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="text-xs font-medium text-[#4C6158] flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-white border border-[#D5E2DC]">
            {selectedDay} {selectedShift}:{' '}
            <strong className="text-[#17221D]">
              {shiftSummary.logged}/{shiftSummary.total}
            </strong>{' '}
            logged
          </span>
          {currentVerification && (
            <span className="px-2.5 py-1 rounded-full bg-[#E6F5EE] text-[#147852] font-semibold inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> Verified by {currentVerification.managerName}
            </span>
          )}
        </div>
      </div>

      {/* PHONE / QUICK CHECK-IN MODE */}
      {viewMode === 'quick' && (
        <div className="no-print space-y-4">
          {/* Day & AM/PM selector bar */}
          <div className="card-stb p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-1 overflow-x-auto pb-0.5">
              {DAYS_OF_WEEK.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setSelectedDay(d.key)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    selectedDay === d.key
                      ? 'bg-[#2E6F56] text-white shadow-sm'
                      : 'bg-[#F4F8F6] text-[#4C6158] hover:bg-[#EAF2EE]'
                  }`}
                >
                  {d.key}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-[#EAF2EE] p-1 rounded-xl shrink-0">
              {(['AM', 'PM'] as ShiftSlot[]).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedShift(slot)}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    selectedShift === slot
                      ? 'bg-[#17231E] text-white'
                      : 'text-[#4C6158] hover:text-[#17221D]'
                  }`}
                >
                  {slot === 'AM' ? 'AM Opening' : 'PM Closing'}
                </button>
              ))}
            </div>
          </div>

          {/* Unit Cards Grid */}
          {(['fridge', 'drinks', 'freezer'] as const).map((group) => {
            const groupUnits = units.filter((u) => u.type === group);
            const heading =
              group === 'fridge'
                ? 'Food Fridges · Target 0°C – 5°C (Max 8°C)'
                : group === 'drinks'
                  ? 'Drinks Chillers · Target 0°C – 8°C'
                  : 'Freezers · Target ≤ -18°C (Action > -15°C)';

            return (
              <div key={group} className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#3E6B58] flex items-center gap-1.5">
                  {group === 'freezer' ? (
                    <Snowflake className="w-3.5 h-3.5 text-[#225E8A]" />
                  ) : (
                    <Thermometer className="w-3.5 h-3.5 text-[#2E6F56]" />
                  )}
                  {heading}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {groupUnits.map((unit) => {
                    const r =
                      readings[
                        readingKey(activeBranch, weekCommencing, selectedDay, selectedShift, unit.id)
                      ];
                    const statusBorder = !r
                      ? 'border-[#D5E2DC] hover:border-[#2E6F56]'
                      : r.status === 'pass'
                        ? 'border-[#147852]/40 bg-[#F4FBF7]'
                        : r.status === 'caution'
                          ? 'border-[#B86E08]/50 bg-[#FEF9EE]'
                          : 'border-[#C0322B]/60 bg-[#FDF3F3]';

                    return (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => openLogModal(unit)}
                        className={`rounded-2xl border p-4 text-left bg-white transition shadow-xs active:scale-[0.99] cursor-pointer ${statusBorder}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#2E6F56]">
                              {unit.code}
                            </div>
                            <div className="text-sm font-bold text-[#17221D] mt-0.5">
                              {unit.name}
                            </div>
                          </div>

                          {r ? (
                            <span
                              className={`px-2.5 py-1 rounded-xl text-sm font-extrabold ${
                                r.status === 'pass'
                                  ? 'bg-[#E6F5EE] text-[#147852]'
                                  : r.status === 'caution'
                                    ? 'bg-[#FEF4E2] text-[#B86E08]'
                                    : 'bg-[#FCEBEC] text-[#C0322B]'
                              }`}
                            >
                              {r.temp.toFixed(1)}°C
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-xl text-xs font-semibold bg-[#EAF2EE] text-[#4C6158]">
                              Tap to log
                            </span>
                          )}
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-[#EAF2EE] flex items-center justify-between text-[11px] text-[#4C6158]">
                          {r ? (
                            <>
                              <span className="inline-flex items-center gap-1 font-medium">
                                {r.status === 'pass' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#147852]" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 text-[#C0322B]" />
                                )}
                                {r.status === 'pass'
                                  ? 'Compliant'
                                  : r.status === 'caution'
                                    ? 'Caution — Logged'
                                    : 'CRITICAL — Action Logged'}
                              </span>
                              <span>
                                {r.time} · {r.initials}
                              </span>
                            </>
                          ) : (
                            <span>
                              Target:{' '}
                              {unit.type === 'freezer'
                                ? `≤ ${unit.targetMax}°C`
                                : `${unit.targetMin}–${unit.targetMax}°C`}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* WEEKLY EHO MATRIX VIEW (Also the Printable A4 Landscape Sheet!) */}
      {viewMode === 'weekly' && (
        <div className="space-y-4">
          {/* Branded EHO Sheet Header */}
          <div className="pine-gradient rounded-2xl p-4 sm:p-5 text-white border border-[#2E4A3E]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-[#B4DEC9]">
                  FSS CookSafe · {activeBranch} · HACCP Critical Control Point Log (CCP-04)
                </div>
                <h2 className="text-lg sm:text-xl font-bold mt-0.5">
                  Weekly Fridge &amp; Freezer Temperature Record
                </h2>
                <div className="text-xs text-[#C9E0D3] mt-0.5">{qr.premises}</div>
              </div>
              <div className="bg-white/10 border border-[#4A9477]/50 rounded-xl px-3.5 py-2 text-xs">
                <div className="text-[#B4DEC9] text-[10px] uppercase font-semibold">
                  Week Commencing
                </div>
                <div className="font-bold text-sm">{weekCommencing}</div>
              </div>
            </div>
          </div>

          {/* Mon-Sun Matrix Table */}
          <div className="card-stb overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-[#1C2B25] text-white">
                    <th className="px-2 py-2 text-left border-r border-white/10">Day</th>
                    <th className="px-2 py-2 text-center border-r border-white/10">Shift</th>
                    {units.map((u) => (
                      <th
                        key={u.id}
                        className="px-2 py-2 text-center border-r border-white/10 min-w-[74px]"
                      >
                        <div className="text-[9px] text-[#B4DEC9] font-bold">{u.code}</div>
                        <div className="font-medium truncate max-w-[88px] mx-auto" title={u.name}>
                          {u.name}
                        </div>
                      </th>
                    ))}
                    <th className="px-2 py-2 text-center">Init</th>
                  </tr>
                </thead>
                <tbody>
                  {DAYS_OF_WEEK.map((day, dIdx) =>
                    (['AM', 'PM'] as ShiftSlot[]).map((shift, sIdx) => {
                      const rowReadings = units.map(
                        (u) => readings[readingKey(activeBranch, weekCommencing, day.key, shift, u.id)]
                      );
                      const firstInit = rowReadings.find((r) => r?.initials)?.initials || '';
                      return (
                        <tr
                          key={`${day.key}-${shift}`}
                          className={`border-t border-[#D5E2DC] ${
                            dIdx % 2 === 1 ? 'bg-[#F4F8F6]' : 'bg-white'
                          }`}
                        >
                          {sIdx === 0 && (
                            <td
                              rowSpan={2}
                              className="px-2.5 py-2 font-bold text-[#17221D] border-r border-[#D5E2DC] align-middle bg-[#EAF2EE]/60"
                            >
                              {day.key}
                            </td>
                          )}
                          <td className="px-2 py-1.5 text-center font-bold border-r border-[#D5E2DC] text-[#4C6158]">
                            {shift}
                          </td>
                          {units.map((u, idx) => {
                            const r = rowReadings[idx];
                            const cellCls = !r
                              ? 'text-[#748A80]'
                              : r.status === 'pass'
                                ? 'text-[#147852] font-bold bg-[#E6F5EE]/50'
                                : r.status === 'caution'
                                  ? 'text-[#B86E08] font-bold bg-[#FEF4E2]'
                                  : 'text-[#C0322B] font-extrabold bg-[#FCEBEC]';
                            return (
                              <td
                                key={u.id}
                                onClick={() => {
                                  setSelectedDay(day.key);
                                  setSelectedShift(shift);
                                  openLogModal(u);
                                }}
                                className={`px-2 py-1.5 text-center border-r border-[#D5E2DC] cursor-pointer hover:bg-[#EAF2EE] ${cellCls}`}
                              >
                                {r ? `${r.temp.toFixed(1)}°C` : '—'}
                              </td>
                            );
                          })}
                          <td className="px-2 py-1.5 text-center font-semibold text-[#17221D]">
                            {firstInit || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Manager Weekly Verification Panel */}
          <div className="card-stb p-5">
            <h3 className="text-sm font-bold text-[#17221D] flex items-center gap-2 mb-3">
              <ShieldCheck className="w-4 h-4 text-[#2E6F56]" />
              Weekly Manager Verification &amp; Probe Calibration (HACCP Principle 6)
            </h3>

            {currentVerification ? (
              <div className="rounded-xl bg-[#E6F5EE] border border-[#147852]/30 p-4 text-xs text-[#17221D] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#147852]">
                    Week Verified by {currentVerification.managerName}
                  </div>
                  <div className="text-[#4C6158] mt-0.5">
                    Probe Boiling/Ice-Water Calibration:{' '}
                    <strong>{currentVerification.probeCalibrated ? 'Confirmed' : 'Pending'}</strong> ·{' '}
                    {currentVerification.notes}
                  </div>
                </div>
                <div className="text-[11px] text-[#4C6158]">
                  Signed {new Date(currentVerification.signedAt).toLocaleString('en-GB')}
                </div>
              </div>
            ) : canManage ? (
              <div className="no-print space-y-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#17221D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={probeCalibrated}
                    onChange={(e) => setProbeCalibrated(e.target.checked)}
                    className="rounded accent-[#2E6F56] w-4 h-4"
                  />
                  Digital food probe calibration checked (0°C ice water / 100°C boiling water ±1°C)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={verifyNotes}
                    onChange={(e) => setVerifyNotes(e.target.value)}
                    placeholder="Optional weekly manager audit notes..."
                    className="flex-1 rounded-xl border border-[#D5E2DC] px-3 py-2 text-xs focus:outline-none focus:border-[#2E6F56]"
                  />
                  <button
                    type="button"
                    onClick={handleWeeklyVerify}
                    className="px-4 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold cursor-pointer"
                  >
                    Sign Off Week ({activeProfile.name})
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4C6158]">
                Awaiting weekly verification sign-off from Café Manager or Director.
              </p>
            )}
          </div>
        </div>
      )}

      {/* CORRECTIVE ACTIONS LEDGER */}
      {viewMode === 'actions' && (
        <div className="card-stb overflow-hidden">
          <div className="px-5 py-3.5 bg-[#1C2B25] text-white flex items-center justify-between">
            <span className="text-sm font-semibold flex items-center gap-2">
              <ClipboardEdit className="w-4 h-4 text-[#B4DEC9]" />
              HACCP Principle 5 — Corrective Actions Log ({activeBranch}, W/C {weekCommencing})
            </span>
          </div>
          {branchActions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#4C6158]">
              <CheckCircle2 className="w-8 h-8 text-[#147852] mx-auto mb-2" />
              <div className="font-semibold text-[#17221D]">No corrective actions logged this week</div>
              <p className="mt-1">
                If any fridge exceeds 5°C or freezer rises above -15°C, the check-in screen will automatically require a corrective action entry here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EAF2EE]">
              {branchActions.map((a) => (
                <div key={a.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#17221D]">{a.unitName}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#FCEBEC] text-[#C0322B] font-bold">
                        {a.recordedTemp.toFixed(1)}°C
                      </span>
                      <span className="text-[#4C6158]">
                        {a.day} {a.shift} ({a.date})
                      </span>
                    </div>
                    <p className="text-[#17221D] mt-1">{a.actionTaken}</p>
                    <div className="text-[11px] text-[#4C6158] mt-1">
                      Recheck: {a.recheckTemp ? `${a.recheckTemp}°C` : 'Pending'}{' '}
                      {a.recheckTime && `at ${a.recheckTime}`} · Food Discarded:{' '}
                      <strong>{a.foodDiscarded ? 'YES' : 'NO'}</strong>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#EAF2EE] text-[#17221D] font-semibold shrink-0">
                    Signed: {a.signedBy}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TEMPERATURE ENTRY & CORRECTIVE ACTION MODAL */}
      {editingUnitModal && (
        <div className="no-print fixed inset-0 z-50 bg-[#17231E]/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-[#D5E2DC] shadow-xl overflow-hidden">
            <div className="pine-gradient px-5 py-4 text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#B4DEC9]">
                  {editingUnitModal.code} · {selectedDay} {selectedShift}
                </div>
                <h3 className="text-base font-bold">{editingUnitModal.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingUnitModal(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Large Phone-Friendly Numeric Input */}
              <div>
                <label className="block text-xs font-semibold text-[#4C6158] mb-2">
                  Recorded Temperature (°C)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => nudgeTemp(-0.5)}
                    className="w-12 h-12 rounded-xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-lg font-bold text-[#17221D] cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={tempInput}
                    onChange={(e) => setTempInput(e.target.value)}
                    className="flex-1 h-12 text-center text-2xl font-extrabold rounded-xl border-2 border-[#7BB59D] bg-[#EEF5FF] text-[#17221D] focus:outline-none focus:border-[#2E6F56]"
                  />
                  <button
                    type="button"
                    onClick={() => nudgeTemp(0.5)}
                    className="w-12 h-12 rounded-xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-lg font-bold text-[#17221D] cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {/* Live HACCP Status Pill */}
                <div className="mt-2.5">
                  {modalPreviewStatus === 'pass' ? (
                    <div className="rounded-xl bg-[#E6F5EE] text-[#147852] px-3 py-2 text-xs font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Within safe CookSafe target limit
                    </div>
                  ) : modalPreviewStatus === 'caution' ? (
                    <div className="rounded-xl bg-[#FEF4E2] text-[#B86E08] px-3 py-2 text-xs font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Above target — corrective action &amp; recheck required
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#FCEBEC] text-[#C0322B] px-3 py-2 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      CRITICAL LIMIT BREACH — Check food core temp, move/discard &amp; notify manager!
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                  Staff Initials
                </label>
                <input
                  type="text"
                  maxLength={4}
                  value={initialsInput}
                  onChange={(e) => setInitialsInput(e.target.value.toUpperCase())}
                  className="w-28 rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm font-bold uppercase focus:outline-none focus:border-[#2E6F56]"
                />
              </div>

              {/* Mandatory Corrective Action Section when out of range */}
              {(needsAction || modalPreviewStatus !== 'pass') && (
                <div className="rounded-xl border border-[#C0322B]/30 bg-[#FDF7F7] p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#C0322B]">
                    HACCP Principle 5 — Mandatory Corrective Action
                  </div>
                  <textarea
                    rows={2}
                    value={actionTaken}
                    onChange={(e) => setActionTaken(e.target.value)}
                    placeholder="e.g. Door left ajar during delivery — closed firmly, checked milk core temp (4.8°C), rechecking in 30 mins..."
                    className="w-full rounded-lg border border-[#D5E2DC] bg-white p-2 text-xs focus:outline-none focus:border-[#C0322B]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={recheckTemp}
                      onChange={(e) => setRecheckTemp(e.target.value)}
                      placeholder="Recheck °C (opt.)"
                      className="rounded-lg border border-[#D5E2DC] bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={recheckTime}
                      onChange={(e) => setRecheckTime(e.target.value)}
                      placeholder="Recheck time (opt.)"
                      className="rounded-lg border border-[#D5E2DC] bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-[#17221D] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={foodDiscarded}
                      onChange={(e) => setFoodDiscarded(e.target.checked)}
                      className="accent-[#C0322B] w-4 h-4"
                    />
                    High-risk food discarded due to prolonged temperature breach
                  </label>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingUnitModal(null)}
                  className="flex-1 py-2.5 rounded-xl border border-[#D5E2DC] text-xs font-semibold text-[#4C6158] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveModal}
                  disabled={modalPreviewStatus !== 'pass' && !actionTaken.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-[#2E6F56] hover:bg-[#235844] disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  Save Reading
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT UNIT NAMES MODAL (Manager/Owner) */}
      {editingNames && (
        <div className="no-print fixed inset-0 z-50 bg-[#17231E]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-[#D5E2DC] shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="pine-gradient px-5 py-4 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Customise {activeBranch} Cold Storage Unit Names
              </h3>
              <button
                type="button"
                onClick={() => setEditingNames(false)}
                className="p-1 rounded-lg bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 overflow-y-auto">
              {draftUnits.map((u, idx) => (
                <div key={u.id} className="flex items-center gap-3">
                  <span className="w-24 text-[11px] font-bold text-[#2E6F56]">{u.code}</span>
                  <input
                    type="text"
                    value={u.name}
                    onChange={(e) => {
                      const copy = [...draftUnits];
                      copy[idx] = { ...copy[idx], name: e.target.value };
                      setDraftUnits(copy);
                    }}
                    className="flex-1 rounded-lg border border-[#D5E2DC] px-3 py-1.5 text-xs focus:outline-none focus:border-[#2E6F56]"
                  />
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-[#EAF2EE] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingNames(false)}
                className="px-4 py-2 rounded-xl border border-[#D5E2DC] text-xs font-semibold text-[#4C6158] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={commitEditUnits}
                className="px-4 py-2 rounded-xl bg-[#2E6F56] text-white text-xs font-bold cursor-pointer"
              >
                Save Unit Names
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
