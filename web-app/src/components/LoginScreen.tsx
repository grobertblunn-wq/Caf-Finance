import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Delete,
  KeyRound,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  ThermometerSnowflake,
  Wifi,
  WifiOff,
  BarChart3,
  BookOpen,
} from 'lucide-react';
import { getInitials } from '../data/dataLoader';
import { getRoleRank, ROLE_META } from '../data/permissions';
import type { BranchFilter, BranchId, UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  profiles: UserProfile[];
  defaultBranch: BranchId;
  isOnline: boolean;
  onLoginSuccess: (profile: UserProfile, branch: BranchId, remember: boolean) => void;
  onLoginFailed?: (profile: UserProfile, branch: BranchId, attemptCount: number, lockedOut: boolean) => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15;

export function LoginScreen({
  profiles,
  defaultBranch,
  isOnline,
  onLoginSuccess,
  onLoginFailed,
}: LoginScreenProps) {
  const activeProfiles = useMemo(
    () => profiles.filter((p) => p.active !== false),
    [profiles]
  );

  const [branchFilter, setBranchFilter] = useState<BranchFilter>('All');
  const [search, setSearch] = useState('');
  const [selectedProfile, setSelectedProfile] = useState<UserProfile | null>(null);
  const [chosenBranch, setChosenBranch] = useState<BranchId>(defaultBranch);
  const [pin, setPin] = useState('');
  const [remember, setRemember] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [shaking, setShaking] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [now, setNow] = useState(() => new Date());

  // Live clock for terminal header
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Cooldown timer after repeated wrong PIN attempts
  useEffect(() => {
    if (!lockoutUntil) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const diff = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (diff <= 0) {
        setLockoutUntil(0);
        setSecondsLeft(0);
        setFailedCount(0);
        setErrorMsg('');
      } else {
        setSecondsLeft(diff);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProfiles
      .filter((p) => {
        const branchOk =
          branchFilter === 'All' || p.branch === 'All' || p.branch === branchFilter;
        if (!branchOk) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q) ||
          p.jobTitle.toLowerCase().includes(q) ||
          ROLE_META[p.tier].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const r = getRoleRank(b.tier) - getRoleRank(a.tier);
        return r !== 0 ? r : a.name.localeCompare(b.name);
      });
  }, [activeProfiles, branchFilter, search]);

  function selectUser(profile: UserProfile) {
    setSelectedProfile(profile);
    setPin('');
    setErrorMsg('');
    setFailedCount(0);
    setLockoutUntil(0);
    if (profile.branch === 'Battlefield' || profile.branch === 'Shawlands') {
      setChosenBranch(profile.branch);
    } else {
      setChosenBranch(defaultBranch);
    }
  }

  function handleBackToProfiles() {
    setSelectedProfile(null);
    setPin('');
    setErrorMsg('');
    setShaking(false);
  }

  function verifyPin(candidate: string, profile: UserProfile) {
    const expected = (profile.pin || '0000').replace(/\D/g, '').slice(0, 4).padStart(4, '0');
    if (candidate === expected) {
      setErrorMsg('');
      onLoginSuccess(profile, chosenBranch, remember);
      return;
    }

    const nextFailed = failedCount + 1;
    setFailedCount(nextFailed);
    setShaking(true);
    window.setTimeout(() => {
      setShaking(false);
      setPin('');
    }, 420);

    const lockedOut = nextFailed >= MAX_ATTEMPTS;
    onLoginFailed?.(profile, chosenBranch, nextFailed, lockedOut);

    if (lockedOut) {
      setLockoutUntil(Date.now() + LOCKOUT_SECONDS * 1000);
      setErrorMsg(`Too many incorrect PINs. Try again in ${LOCKOUT_SECONDS}s.`);
    } else {
      const remaining = MAX_ATTEMPTS - nextFailed;
      setErrorMsg(
        `Incorrect PIN. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`
      );
    }
  }

  function handleDigit(digit: string) {
    if (!selectedProfile || secondsLeft > 0 || shaking) return;
    if (pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    if (errorMsg) setErrorMsg('');
    if (next.length === 4) {
      window.setTimeout(() => verifyPin(next, selectedProfile), 90);
    }
  }

  function handleBackspace() {
    if (!selectedProfile || secondsLeft > 0 || shaking) return;
    setPin((prev) => prev.slice(0, -1));
    if (errorMsg) setErrorMsg('');
  }

  function handleClear() {
    if (!selectedProfile || secondsLeft > 0 || shaking) return;
    setPin('');
    setErrorMsg('');
  }

  // Physical keyboard support when PIN pad is open
  useEffect(() => {
    if (!selectedProfile) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleBackToProfiles();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const timeString = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateString = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  function tierAvatarBg(tier: UserProfile['tier']) {
    return ROLE_META[tier]?.avatarClass || ROLE_META.server.avatarClass;
  }

  function tierPillClass(tier: UserProfile['tier']) {
    return ROLE_META[tier]?.badgeClass || ROLE_META.server.badgeClass;
  }

  return (
    <div className="min-h-screen w-full pine-gradient flex flex-col justify-between relative overflow-hidden">
      {/* Subtle botanical ambient accents */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-[#4A9477]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-[#2E6F56]/20 blur-3xl"
      />

      {/* Top status bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-5 sm:pt-7 flex items-center justify-between gap-4">
        <BrandLogo subtitle="Business & Staff Suite" />
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#C9E0D3] bg-white/8 border border-white/12 rounded-full px-3 py-1.5">
            <Clock className="w-3.5 h-3.5 text-[#4A9477]" />
            <span className="font-semibold text-white">{timeString}</span>
            <span className="text-[#8FA89C]">·</span>
            <span>{dateString}</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D7EFE3] bg-white/8 border border-white/12 rounded-full px-3 py-1.5">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-[#4A9477]" /> Ready
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-[#F6B756]" /> Offline
              </>
            )}
          </span>
        </div>
      </header>

      {/* Main Centered Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-6 sm:py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* Left Editorial / Café Identity Column */}
          <div className="lg:col-span-5 text-white space-y-5 hidden lg:block pr-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-[#4A9477]/50 text-[11px] font-semibold uppercase tracking-wider text-[#D7EFE3]">
              <MapPin className="w-3.5 h-3.5 text-[#4A9477]" />
              Battlefield &amp; Shawlands · Glasgow
            </div>
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight">
              One workspace for the floor, kitchen, and books.
            </h1>
            <p className="text-sm text-[#C9E0D3] leading-relaxed">
              Sign in with your 4-digit staff PIN. Menus, dashboards, and controls automatically
              adapt to your role and assigned branch.
            </p>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-white/6 border border-white/10">
                <div className="w-8 h-8 rounded-lg bg-[#2E6F56] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Executive Finance &amp; WDB</div>
                  <div className="text-[11px] text-[#C9E0D3]">
                    P&amp;L, cashflow forecast, payroll, and Weekly Day Book trading
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl bg-white/6 border border-white/10">
                <div className="w-8 h-8 rounded-lg bg-[#2E6F56] flex items-center justify-center shrink-0">
                  <ThermometerSnowflake className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">CookSafe Fridge &amp; Freezer Logs</div>
                  <div className="text-[11px] text-[#C9E0D3]">
                    AM/PM temperature checks, HACCP alerts, and EHO-ready printouts
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-xl bg-white/6 border border-white/10">
                <div className="w-8 h-8 rounded-lg bg-[#2E6F56] flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Food Hygiene &amp; Staff Sign-Off</div>
                  <div className="text-[11px] text-[#C9E0D3]">
                    Allergen quick-reference, training quizzes, and digital inductions
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="lg:col-span-7 w-full max-w-lg mx-auto lg:max-w-none">
            <div className="bg-[#F2F6F4] rounded-3xl shadow-2xl border border-[#4A9477]/30 overflow-hidden">
              {!selectedProfile ? (
                /* STEP 1: PROFILE PICKER */
                <div className="p-5 sm:p-7 space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#2E6F56]">
                        <Lock className="w-3.5 h-3.5" /> Staff Sign-In
                      </div>
                      <h2 className="text-xl sm:text-2xl font-bold text-[#17221D] mt-0.5">
                        Select your profile
                      </h2>
                      <p className="text-xs text-[#4C6158] mt-0.5">
                        Tap your name and enter your 4-digit PIN to continue.
                      </p>
                    </div>
                  </div>

                  {/* Branch filter & optional search */}
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="inline-flex bg-[#EAF2EE] p-1 rounded-xl border border-[#D5E2DC]">
                      {(['All', 'Battlefield', 'Shawlands'] as BranchFilter[]).map((b) => {
                        const active = branchFilter === b;
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setBranchFilter(b)}
                            className={`flex-1 sm:flex-none px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                              active
                                ? 'bg-[#2E6F56] text-white shadow-sm'
                                : 'text-[#4C6158] hover:text-[#17221D]'
                            }`}
                          >
                            {b === 'All' ? 'All Sites' : b}
                          </button>
                        );
                      })}
                    </div>

                    {activeProfiles.length > 4 && (
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-[#748A80] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Find name or role..."
                          className="w-full rounded-xl bg-white border border-[#D5E2DC] pl-8 pr-3 py-1.5 text-xs text-[#17221D] placeholder:text-[#748A80] focus:outline-none focus:border-[#2E6F56]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Profile list */}
                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
                    {filteredProfiles.map((profile) => (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => selectUser(profile)}
                        className="w-full group bg-white hover:bg-[#EAF2EE]/70 border border-[#D5E2DC] hover:border-[#7BB59D] rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 text-left transition-all shadow-xs hover:shadow-sm active:scale-[0.99] cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div
                            className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${tierAvatarBg(
                              profile.tier
                            )}`}
                          >
                            {getInitials(profile.name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm sm:text-[15px] text-[#17221D] truncate">
                                {profile.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${tierPillClass(
                                  profile.tier
                                )}`}
                              >
                                {profile.tier}
                              </span>
                            </div>
                            <div className="text-xs text-[#4C6158] flex items-center gap-1.5 mt-0.5 truncate">
                              <span className="truncate">{profile.jobTitle || profile.role}</span>
                              <span className="text-[#BACDC4]">·</span>
                              <span className="shrink-0 text-[#3E6B58] font-medium">
                                {profile.branch === 'All' ? 'All Branches' : profile.branch}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#F4F8F6] group-hover:bg-[#2E6F56] group-hover:text-white text-[#4C6158] flex items-center justify-center shrink-0 transition-colors">
                          <ChevronRight className="w-4 h-4" />
                        </div>
                      </button>
                    ))}

                    {filteredProfiles.length === 0 && (
                      <div className="text-center py-8 px-4 bg-white rounded-2xl border border-[#D5E2DC]">
                        <p className="text-sm font-semibold text-[#17221D]">
                          No profiles match this filter
                        </p>
                        <p className="text-xs text-[#4C6158] mt-1">
                          Try selecting &ldquo;All Sites&rdquo; or ask the Owner to add your profile.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Subtle help footer */}
                  <div className="pt-2 border-t border-[#D5E2DC] flex items-center justify-between text-[11px] text-[#4C6158]">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#2E6F56]" />
                      PIN-protected role access
                    </span>
                    <span className="text-[#748A80]">
                      New staff? Ask the Owner to add your PIN.
                    </span>
                  </div>
                </div>
              ) : (
                /* STEP 2: 4-DIGIT PIN KEYPAD */
                <div className="p-5 sm:p-7 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleBackToProfiles}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E6F56] hover:text-[#17231E] px-2.5 py-1.5 -ml-2 rounded-lg hover:bg-[#EAF2EE] transition cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Switch Profile
                    </button>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${tierPillClass(
                        selectedProfile.tier
                      )}`}
                    >
                      {selectedProfile.tier} Access
                    </span>
                  </div>

                  {/* Selected Profile Header */}
                  <div className="flex flex-col items-center text-center">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-lg shadow-sm ${tierAvatarBg(
                        selectedProfile.tier
                      )}`}
                    >
                      {getInitials(selectedProfile.name)}
                    </div>
                    <h2 className="text-xl font-bold text-[#17221D] mt-3">
                      {selectedProfile.name}
                    </h2>
                    <p className="text-xs text-[#4C6158]">
                      {selectedProfile.jobTitle || selectedProfile.role}
                    </p>

                    {/* Starting Branch Selector */}
                    {selectedProfile.branch === 'All' ? (
                      <div className="mt-3 inline-flex items-center gap-1 bg-[#EAF2EE] p-1 rounded-xl border border-[#D5E2DC]">
                        {(['Battlefield', 'Shawlands'] as BranchId[]).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setChosenBranch(b)}
                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                              chosenBranch === b
                                ? 'bg-[#2E6F56] text-white shadow-xs'
                                : 'text-[#4C6158] hover:text-[#17221D]'
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E6F56] bg-[#EAF2EE] border border-[#D5E2DC] px-2.5 py-1 rounded-full">
                        <MapPin className="w-3 h-3" />
                        {selectedProfile.branch} Branch
                      </div>
                    )}
                  </div>

                  {/* PIN Dots */}
                  <div className="flex flex-col items-center">
                    <div
                      className={`flex items-center justify-center gap-4 py-2 ${
                        shaking ? 'animate-stb-shake' : ''
                      }`}
                      aria-label={`PIN entry, ${pin.length} of 4 digits entered`}
                    >
                      {[0, 1, 2, 3].map((idx) => {
                        const filled = idx < pin.length;
                        return (
                          <div
                            key={idx}
                            className={`w-4 h-4 rounded-full border-2 transition-all duration-150 ${
                              shaking
                                ? 'bg-[#C0322B] border-[#C0322B] scale-110'
                                : filled
                                  ? 'bg-[#2E6F56] border-[#2E6F56] scale-110 shadow-xs'
                                  : 'bg-white border-[#BACDC4]'
                            }`}
                          />
                        );
                      })}
                    </div>

                    <div className="min-h-[20px] mt-1 text-center">
                      {secondsLeft > 0 ? (
                        <p className="text-xs font-semibold text-[#C0322B]">
                          Locked for {secondsLeft}s after {MAX_ATTEMPTS} failed attempts.
                        </p>
                      ) : errorMsg ? (
                        <p className="text-xs font-semibold text-[#C0322B]">{errorMsg}</p>
                      ) : (
                        <p className="text-[11px] text-[#748A80] flex items-center justify-center gap-1">
                          <KeyRound className="w-3 h-3" /> Enter your 4-digit PIN (or type on keyboard)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* 3x4 Touch Keypad */}
                  <div className="grid grid-cols-3 gap-2.5 max-w-[300px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        disabled={secondsLeft > 0}
                        onClick={() => handleDigit(digit)}
                        className="h-14 rounded-2xl bg-white hover:bg-[#EAF2EE] active:bg-[#2E6F56] active:text-white border border-[#D5E2DC] text-xl font-bold text-[#17221D] shadow-xs transition-all active:scale-95 disabled:opacity-40 cursor-pointer select-none"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={secondsLeft > 0 || pin.length === 0}
                      onClick={handleClear}
                      className="h-14 rounded-2xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-xs font-bold uppercase tracking-wider text-[#4C6158] transition-all active:scale-95 disabled:opacity-40 cursor-pointer select-none"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      disabled={secondsLeft > 0}
                      onClick={() => handleDigit('0')}
                      className="h-14 rounded-2xl bg-white hover:bg-[#EAF2EE] active:bg-[#2E6F56] active:text-white border border-[#D5E2DC] text-xl font-bold text-[#17221D] shadow-xs transition-all active:scale-95 disabled:opacity-40 cursor-pointer select-none"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      disabled={secondsLeft > 0 || pin.length === 0}
                      onClick={handleBackspace}
                      aria-label="Backspace"
                      className="h-14 rounded-2xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-[#17221D] flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 cursor-pointer select-none"
                    >
                      <Delete className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Remember Me Toggle */}
                  <div className="pt-2 border-t border-[#D5E2DC] flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="w-4 h-4 rounded border-[#BACDC4] accent-[#2E6F56] cursor-pointer"
                      />
                      <span className="text-xs font-medium text-[#17221D]">
                        Keep me signed in on this device
                      </span>
                    </label>
                    <span className="text-[10px] text-[#748A80] hidden sm:inline">
                      Off for shared tablets
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="relative z-10 text-center pb-4 px-4 text-[11px] text-[#8FA89C]">
        Spill The Beans · Battlefield &amp; Shawlands, Glasgow · Offline-Ready PWA
      </footer>
    </div>
  );
}
