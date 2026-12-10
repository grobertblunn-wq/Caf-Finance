import { useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/AppShell';
import {
  getMondayISO,
  getTodayDayKey,
  loadCorrectiveActions,
  loadQuizScores,
  loadStaffSignOffs,
  loadTempReadings,
  loadUnitsByBranch,
  loadWeeklyVerifications,
  readingKey,
  saveCorrectiveActions,
  saveQuizScores,
  saveStaffSignOffs,
  saveTempReadings,
  saveUnitsByBranch,
  saveWeeklyVerifications,
  workspaceData,
  type QuizScoreRecord,
  type ReadingsMap,
} from './data/dataLoader';
import { FinanceDashboard } from './modules/FinanceDashboard';
import { FridgeCheckModule } from './modules/FridgeCheckModule';
import { OverviewHome } from './modules/OverviewHome';
import { SafetyManualModule } from './modules/SafetyManualModule';
import { StaffSignOffModule } from './modules/StaffSignOffModule';
import { WdbModule } from './wdb/WdbModule';
import type {
  BranchId,
  ColdUnit,
  CorrectiveAction,
  NavSection,
  StaffSignOff,
  TempReading,
  UserProfile,
  WeeklyVerification,
} from './types';

export default function App() {
  const profiles = workspaceData.profiles;
  const [activeProfile, setActiveProfile] = useState<UserProfile>(() => profiles[0]);
  const [activeBranch, setActiveBranch] = useState<BranchId>('Battlefield');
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

  // Ensure staff profile cannot remain on finance or wdb tab after switching personas
  function handleProfileChange(next: UserProfile) {
    setActiveProfile(next);
    if (next.tier === 'staff' && (activeSection === 'finance' || activeSection === 'wdb')) {
      setActiveSection('home');
    }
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
  }

  function handleAddCorrectiveAction(action: CorrectiveAction) {
    setCorrectiveActions((prev) => {
      const updated = [action, ...prev];
      saveCorrectiveActions(updated);
      return updated;
    });
  }

  function handleSaveVerification(ver: WeeklyVerification) {
    setVerifications((prev) => {
      const key = `${ver.branch}|${ver.weekCommencing}`;
      const updated = { ...prev, [key]: ver };
      saveWeeklyVerifications(updated);
      return updated;
    });
  }

  function handleAddSignOff(entry: StaffSignOff) {
    setSignOffs((prev) => {
      const updated = [entry, ...prev];
      saveStaffSignOffs(updated);
      return updated;
    });
  }

  function handleVerifySignOff(id: string, managerName: string) {
    setSignOffs((prev) => {
      const updated = prev.map((s) =>
        s.id === id ? { ...s, verifiedByManager: managerName } : s
      );
      saveStaffSignOffs(updated);
      return updated;
    });
  }

  function handleRecordQuizScore(rec: QuizScoreRecord) {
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

  return (
    <AppShell
      activeSection={activeSection}
      onNavigate={setActiveSection}
      activeBranch={activeBranch}
      onBranchChange={setActiveBranch}
      activeProfile={activeProfile}
      profiles={profiles}
      onProfileChange={handleProfileChange}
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
          onNavigate={setActiveSection}
          onOpenBusinessTab={(tabId) => {
            setBusinessTab(tabId);
            setActiveSection('finance');
          }}
        />
      )}

      {activeSection === 'finance' && activeProfile.tier !== 'staff' && (
        <FinanceDashboard
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          initialTab={businessTab}
        />
      )}

      {activeSection === 'wdb' && activeProfile.tier !== 'staff' && (
        <WdbModule activeBranch={activeBranch} activeProfile={activeProfile} />
      )}

      {activeSection === 'fridge' && (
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

      {activeSection === 'manual' && (
        <SafetyManualModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          quizScores={quizScoresByProfile[activeProfile.id] || {}}
          onRecordQuizScore={handleRecordQuizScore}
        />
      )}

      {activeSection === 'signoff' && (
        <StaffSignOffModule
          activeBranch={activeBranch}
          activeProfile={activeProfile}
          signOffs={signOffs}
          quizScores={quizScoresByProfile[activeProfile.id] || {}}
          onAddSignOff={handleAddSignOff}
          onVerifySignOff={handleVerifySignOff}
        />
      )}
    </AppShell>
  );
}
