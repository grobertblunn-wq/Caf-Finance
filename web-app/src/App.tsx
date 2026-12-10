import { useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/AppShell';
import { LoginScreen } from './components/LoginScreen';
import {
  clearAuthSession,
  createAuditEntry,
  getMondayISO,
  getTodayDayKey,
  loadAccessAuditLog,
  loadAuthSession,
  loadCorrectiveActions,
  loadProfiles,
  loadQuizScores,
  loadStaffSignOffs,
  loadTempReadings,
  loadUnitsByBranch,
  loadWeeklyVerifications,
  readingKey,
  saveAccessAuditLog,
  saveAuthSession,
  saveCorrectiveActions,
  saveProfiles,
  saveQuizScores,
  saveStaffSignOffs,
  saveTempReadings,
  saveUnitsByBranch,
  saveWeeklyVerifications,
  type QuizScoreRecord,
  type ReadingsMap,
} from './data/dataLoader';
import {
  canAccessSection,
  canManageTargetProfile,
  getEffectivePermissions,
  getFirstAllowedBusinessTab,
  ROLE_META,
} from './data/permissions';
import { FinanceDashboard } from './modules/FinanceDashboard';
import { FridgeCheckModule } from './modules/FridgeCheckModule';
import { OverviewHome } from './modules/OverviewHome';
import { RotaModule } from './modules/RotaModule';
import { SafetyManualModule } from './modules/SafetyManualModule';
import { StaffSignOffModule } from './modules/StaffSignOffModule';
import { TeamAccessModule } from './modules/TeamAccessModule';
import { WdbModule } from './wdb/WdbModule';
import {
  getUpcomingSundayISO,
  loadAllWdbWorkbooks,
  saveAllWdbWorkbooks,
  type WdbWorkbook,
} from './wdb/wdbTypes';
import type {
  AccessAuditEntry,
  AuditEventType,
  AuditSeverity,
  AuthSession,
  BranchFilter,
  BranchId,
  ColdUnit,
  CorrectiveAction,
  NavSection,
  StaffSignOff,
  TempReading,
  UserProfile,
  WeeklyVerification,
} from './types';

const SECTION_LABELS: Record<NavSection, string> = {
  home: 'Home Overview',
  finance: 'Business Dashboard',
  wdb: 'Weekly Day Book (WDB)',
  rota: 'Staff Rota',
  fridge: 'Fridge & Freezer Checks',
  manual: 'H&S Manual & Quizzes',
  signoff: 'Staff Sign-Off',
  team: 'Team, Permissions & Access Monitor',
};

export default function App() {
  const [profiles, setProfiles] = useState<UserProfile[]>(() => loadProfiles());
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadAuthSession());
  const [auditLog, setAuditLog] = useState<AccessAuditEntry[]>(() => loadAccessAuditLog());
  const [previewProfileId, setPreviewProfileId] = useState<string | null>(null);
  const [branchBeforePreview, setBranchBeforePreview] = useState<BranchId | null>(null);

  const signedInProfile = useMemo<UserProfile | null>(() => {
    if (!authSession) return null;
    const found = profiles.find((p) => p.id === authSession.profileId && p.active !== false);
    return found || null;
  }, [authSession, profiles]);

  const previewingProfile = useMemo<UserProfile | null>(() => {
    if (!signedInProfile || !previewProfileId) return null;
    const target = profiles.find((p) => p.id === previewProfileId && p.id !== signedInProfile.id);
    if (!target) return null;
    if (!canManageTargetProfile(signedInProfile, target)) return null;
    return target;
  }, [signedInProfile, previewProfileId, profiles]);

  const activeProfile = previewingProfile || signedInProfile;

  const [activeBranch, setActiveBranch] = useState<BranchId>(() => {
    const sess = loadAuthSession();
    return sess?.branch === 'Shawlands' ? 'Shawlands' : 'Battlefield';
  });
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [businessTab, setBusinessTab] = useState<string>('pnl');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [unitsByBranch, setUnitsByBranch] = useState<Record<BranchId, ColdUnit[]>>(() =>
    loadUnitsByBranch()
  );
  const [readings, setReadings] = useState<ReadingsMap>(() => loadTempReadings());
  const [correctiveActions, setCorrectiveActions] = useState<CorrectiveAction[]>(() =>
    loadCorrectiveActions()
  );
  const [verifications, setVerifications] = useState<Record<string, WeeklyVerification>>(() =>
    loadWeeklyVerifications()
  );
  const [signOffs, setSignOffs] = useState<StaffSignOff[]>(() => loadStaffSignOffs());
  const [quizScoresByProfile, setQuizScoresByProfile] = useState<
    Record<string, Record<string, QuizScoreRecord>>
  >(() => loadQuizScores());
  const [wdbWorkbooks, setWdbWorkbooks] = useState<Record<string, WdbWorkbook>>(() =>
    loadAllWdbWorkbooks()
  );
  const [wdbWeekEnding, setWdbWeekEnding] = useState<string>(() => getUpcomingSundayISO());

  function handleCommitWorkbook(nextWb: WdbWorkbook) {
    const stamped: WdbWorkbook = {
      ...nextWb,
      id: `${nextWb.branch}|${nextWb.weekEnding}`,
      updatedAt: new Date().toISOString(),
    };
    setWdbWorkbooks((prev) => {
      const updated = { ...prev, [stamped.id]: stamped };
      saveAllWdbWorkbooks(updated);
      return updated;
    });
  }

  function recordAudit(input: {
    eventType: AuditEventType;
    severity: AuditSeverity;
    actor: UserProfile;
    branch: BranchFilter;
    detail: string;
    targetName?: string;
  }) {
    const entry = createAuditEntry({
      eventType: input.eventType,
      severity: input.severity,
      actorId: input.actor.id,
      actorName: input.actor.name,
      actorRole: input.actor.jobTitle || input.actor.role,
      actorTier: input.actor.tier,
      branch: input.branch,
      detail: input.detail,
      targetName: input.targetName,
    });
    setAuditLog((prev) => {
      const updated = [entry, ...prev].slice(0, 1000);
      saveAccessAuditLog(updated);
      return updated;
    });
  }

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  // Clear stale session if profile was removed or deactivated
  useEffect(() => {
    if (authSession && !signedInProfile) {
      clearAuthSession();
      setAuthSession(null);
      setPreviewProfileId(null);
    }
  }, [authSession, signedInProfile]);

  // If permissions changed while viewing a section that is no longer permitted, return to Home
  useEffect(() => {
    if (activeProfile && !canAccessSection(activeProfile, activeSection)) {
      setActiveSection('home');
    }
  }, [activeProfile, activeSection]);

  function handleLoginSuccess(profile: UserProfile, branch: BranchId, remember: boolean) {
    const session: AuthSession = {
      profileId: profile.id,
      branch,
      signedInAt: new Date().toISOString(),
      remember,
    };
    saveAuthSession(session);
    setAuthSession(session);
    setPreviewProfileId(null);
    setActiveBranch(branch);
    setActiveSection('home');
    setBusinessTab(getFirstAllowedBusinessTab(profile));

    recordAudit({
      eventType: 'login_success',
      severity: 'info',
      actor: profile,
      branch,
      detail: `Signed in via PIN (${branch} Branch${remember ? ', Remember Device ON' : ''})`,
    });
  }

  function handleLoginFailed(
    profile: UserProfile,
    branch: BranchId,
    attemptCount: number,
    lockedOut: boolean
  ) {
    recordAudit({
      eventType: lockedOut ? 'login_lockout' : 'login_failed',
      severity: 'security',
      actor: profile,
      branch,
      detail: lockedOut
        ? `PIN keypad temporarily locked after ${attemptCount} consecutive failed attempts`
        : `Incorrect 4-digit PIN entered (attempt ${attemptCount}/5)`,
    });
  }

  function handleSignOut() {
    if (signedInProfile) {
      recordAudit({
        eventType: 'logout',
        severity: 'info',
        actor: signedInProfile,
        branch: activeBranch,
        detail: `Signed out / locked terminal`,
      });
    }
    clearAuthSession();
    setAuthSession(null);
    setPreviewProfileId(null);
    setBranchBeforePreview(null);
    setActiveSection('home');
  }

  function handleNavigate(sec: NavSection) {
    if (!activeProfile) return;
    if (!canAccessSection(activeProfile, sec)) return;
    setActiveSection(sec);
    if (sec !== 'home' && !previewingProfile && signedInProfile) {
      recordAudit({
        eventType: 'section_view',
        severity: 'info',
        actor: signedInProfile,
        branch: activeBranch,
        detail: `Opened ${SECTION_LABELS[sec]}`,
      });
    }
  }

  function handleBranchChange(branch: BranchId) {
    setActiveBranch(branch);
    if (!previewingProfile && signedInProfile) {
      if (authSession) {
        const updated: AuthSession = { ...authSession, branch };
        saveAuthSession(updated);
        setAuthSession(updated);
      }
      recordAudit({
        eventType: 'branch_switch',
        severity: 'info',
        actor: signedInProfile,
        branch,
        detail: `Switched active workspace branch to ${branch}`,
      });
    }
  }

  function handleStartPreview(target: UserProfile) {
    if (!signedInProfile || !canManageTargetProfile(signedInProfile, target)) return;
    setBranchBeforePreview(activeBranch);
    setPreviewProfileId(target.id);
    if (target.branch === 'Battlefield' || target.branch === 'Shawlands') {
      setActiveBranch(target.branch);
    }
    setActiveSection('home');
    setBusinessTab(getFirstAllowedBusinessTab(target));
    recordAudit({
      eventType: 'preview_start',
      severity: 'admin',
      actor: signedInProfile,
      branch: target.branch,
      targetName: target.name,
      detail: `Started Access Review Mode to inspect ${target.name}'s (${ROLE_META[target.tier].label}) privileges`,
    });
  }

  function handleExitPreview() {
    if (signedInProfile && previewingProfile) {
      recordAudit({
        eventType: 'preview_end',
        severity: 'admin',
        actor: signedInProfile,
        branch: branchBeforePreview || activeBranch,
        targetName: previewingProfile.name,
        detail: `Exited Access Review Mode for ${previewingProfile.name}`,
      });
    }
    setPreviewProfileId(null);
    if (branchBeforePreview) {
      setActiveBranch(branchBeforePreview);
      setBranchBeforePreview(null);
    }
    setActiveSection('team');
  }

  function handleUpdateProfiles(next: UserProfile[]) {
    setProfiles(next);
    saveProfiles(next);
  }

  function handleLogAdminEvent(input: {
    eventType: AuditEventType;
    severity: AuditSeverity;
    detail: string;
    targetName?: string;
  }) {
    if (!signedInProfile) return;
    recordAudit({
      ...input,
      actor: signedInProfile,
      branch: activeBranch,
    });
  }

  function handleUpdateUnits(branch: BranchId, nextUnits: ColdUnit[]) {
    setUnitsByBranch((prev) => {
      const updated = { ...prev, [branch]: nextUnits };
      saveUnitsByBranch(updated);
      return updated;
    });
  }

  function handleSaveReading(key: string, reading: TempReading) {
    setReadings((prev) => {
      const updated = { ...prev, [key]: reading };
      saveTempReadings(updated);
      return updated;
    });
    if (signedInProfile && !previewingProfile) {
      const parts = key.split('|');
      const shift = parts[3] || '';
      const unitId = parts[4] || '';
      const unitName =
        (unitsByBranch[activeBranch] || []).find((u) => u.id === unitId)?.name || unitId;
      recordAudit({
        eventType: 'temp_logged',
        severity: reading.status === 'critical' ? 'warning' : 'info',
        actor: signedInProfile,
        branch: activeBranch,
        detail: `Logged ${shift} temp ${reading.temp}°C for ${unitName} (${reading.status.toUpperCase()})`,
      });
    }
  }

  function handleAddCorrectiveAction(action: CorrectiveAction) {
    setCorrectiveActions((prev) => {
      const updated = [action, ...prev];
      saveCorrectiveActions(updated);
      return updated;
    });
    if (signedInProfile && !previewingProfile) {
      recordAudit({
        eventType: 'corrective_action',
        severity: 'warning',
        actor: signedInProfile,
        branch: action.branch,
        detail: `Logged HACCP Corrective Action for ${action.unitName} (${action.recordedTemp}°C): ${action.actionTaken}`,
      });
    }
  }

  function handleSaveVerification(ver: WeeklyVerification) {
    setVerifications((prev) => {
      const key = `${ver.branch}|${ver.weekCommencing}`;
      const updated = { ...prev, [key]: ver };
      saveWeeklyVerifications(updated);
      return updated;
    });
    if (signedInProfile && !previewingProfile) {
      recordAudit({
        eventType: 'weekly_verify',
        severity: 'info',
        actor: signedInProfile,
        branch: ver.branch,
        detail: `Signed weekly CookSafe fridge verification for W/C ${ver.weekCommencing}`,
      });
    }
  }

  function handleAddSignOff(entry: StaffSignOff) {
    setSignOffs((prev) => {
      const updated = [entry, ...prev];
      saveStaffSignOffs(updated);
      return updated;
    });
    if (signedInProfile && !previewingProfile) {
      recordAudit({
        eventType: 'signoff_submitted',
        severity: 'info',
        actor: signedInProfile,
        branch: entry.branch,
        targetName: entry.staffName,
        detail: `Submitted H&S handbook sign-off for ${entry.staffName} (${entry.role})`,
      });
    }
  }

  function handleVerifySignOff(id: string, managerName: string) {
    const target = signOffs.find((s) => s.id === id);
    setSignOffs((prev) => {
      const updated = prev.map((s) =>
        s.id === id ? { ...s, verifiedByManager: managerName } : s
      );
      saveStaffSignOffs(updated);
      return updated;
    });
    if (signedInProfile && !previewingProfile) {
      recordAudit({
        eventType: 'signoff_verified',
        severity: 'info',
        actor: signedInProfile,
        branch: activeBranch,
        targetName: target?.staffName,
        detail: `Verified handbook sign-off for ${target?.staffName || 'staff member'}`,
      });
    }
  }

  function handleRecordQuizScore(rec: QuizScoreRecord) {
    if (!activeProfile || previewingProfile) return;
    setQuizScoresByProfile((prev) => {
      const existing = prev[activeProfile.id] || {};
      const updated = {
        ...prev,
        [activeProfile.id]: { ...existing, [rec.sectionId]: rec },
      };
      saveQuizScores(updated);
      return updated;
    });
  }

  const todayAlertCount = useMemo(() => {
    const week = getMondayISO();
    const today = getTodayDayKey();
    const units = unitsByBranch[activeBranch] || [];
    let count = 0;
    for (const u of units) {
      const am = readings[readingKey(activeBranch, week, today, 'AM', u.id)];
      const pm = readings[readingKey(activeBranch, week, today, 'PM', u.id)];
      if (am && am.status !== 'pass') count += 1;
      if (pm && pm.status !== 'pass') count += 1;
    }
    return count;
  }, [unitsByBranch, activeBranch, readings]);

  if (!activeProfile) {
    return (
      <LoginScreen
        profiles={profiles}
        defaultBranch={activeBranch}
        isOnline={isOnline}
        onLoginSuccess={handleLoginSuccess}
        onLoginFailed={handleLoginFailed}
      />
    );
  }

  return (
    <AppShell
      activeSection={activeSection}
      onNavigate={handleNavigate}
      activeBranch={activeBranch}
      onBranchChange={handleBranchChange}
      activeProfile={activeProfile}
      previewingProfile={previewingProfile}
      onExitPreview={handleExitPreview}
      onSignOut={handleSignOut}
      isOnline={isOnline}
      alertCount={todayAlertCount}
      fullBleed={activeSection === 'finance'}
    >
      {activeSection === 'home' && (
        <OverviewHome
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          unitsByBranch={unitsByBranch}
          readings={readings}
          correctiveActions={correctiveActions}
          signOffs={signOffs}
          onNavigate={handleNavigate}
          onOpenBusinessTab={(tabId) => {
            setBusinessTab(tabId);
            handleNavigate('finance');
          }}
        />
      )}

      {activeSection === 'finance' && canAccessSection(activeProfile, 'finance') && (
        <FinanceDashboard
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          initialTab={businessTab}
        />
      )}

      {activeSection === 'wdb' && canAccessSection(activeProfile, 'wdb') && (
        <WdbModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          workbooks={wdbWorkbooks}
          weekEnding={wdbWeekEnding}
          onWeekEndingChange={setWdbWeekEnding}
          onCommitWorkbook={handleCommitWorkbook}
          onOpenRota={
            canAccessSection(activeProfile, 'rota') ? () => handleNavigate('rota') : undefined
          }
        />
      )}

      {activeSection === 'rota' && canAccessSection(activeProfile, 'rota') && (
        <RotaModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          canManage={getEffectivePermissions(activeProfile).rota_manage}
          workbooks={wdbWorkbooks}
          weekEnding={wdbWeekEnding}
          onWeekEndingChange={setWdbWeekEnding}
          onCommitWorkbook={handleCommitWorkbook}
        />
      )}

      {activeSection === 'fridge' && canAccessSection(activeProfile, 'fridge') && (
        <FridgeCheckModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          unitsByBranch={unitsByBranch}
          onUpdateUnits={handleUpdateUnits}
          readings={readings}
          onSaveReading={handleSaveReading}
          correctiveActions={correctiveActions}
          onAddCorrectiveAction={handleAddCorrectiveAction}
          verifications={verifications}
          onSaveVerification={handleSaveVerification}
        />
      )}

      {activeSection === 'manual' && canAccessSection(activeProfile, 'manual') && (
        <SafetyManualModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          quizScores={quizScoresByProfile[activeProfile.id] || {}}
          onRecordQuizScore={handleRecordQuizScore}
        />
      )}

      {activeSection === 'signoff' && canAccessSection(activeProfile, 'signoff') && (
        <StaffSignOffModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          signOffs={signOffs}
          quizScores={quizScoresByProfile[activeProfile.id] || {}}
          onAddSignOff={handleAddSignOff}
          onVerifySignOff={handleVerifySignOff}
        />
      )}

      {activeSection === 'team' && canAccessSection(activeProfile, 'team') && (
        <TeamAccessModule
          profiles={profiles}
          activeProfile={activeProfile}
          auditLog={auditLog}
          onUpdateProfiles={handleUpdateProfiles}
          onLogAdminEvent={handleLogAdminEvent}
          onStartPreview={handleStartPreview}
        />
      )}
    </AppShell>
  );
}
