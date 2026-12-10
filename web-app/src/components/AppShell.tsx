import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  FileSpreadsheet,
  Home,
  MapPin,
  ShieldCheck,
  ThermometerSnowflake,
  UserCircle2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { BranchId, NavSection, UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (sec: NavSection) => void;
  activeBranch: BranchId;
  onBranchChange: (b: BranchId) => void;
  activeProfile: UserProfile;
  profiles: UserProfile[];
  onProfileChange: (p: UserProfile) => void;
  isOnline: boolean;
  alertCount: number;
  fullBleed?: boolean;
  children: ReactNode;
}

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: typeof Home;
  allowedTiers: ('owner' | 'manager' | 'staff')[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home, allowedTiers: ['owner', 'manager', 'staff'] },
  { id: 'finance', label: 'Business Dashboard', shortLabel: 'Business', icon: BarChart3, allowedTiers: ['owner', 'manager'] },
  { id: 'wdb', label: 'Weekly Day Book (WDB)', shortLabel: 'WDB', icon: FileSpreadsheet, allowedTiers: ['owner', 'manager'] },
  { id: 'fridge', label: 'Fridge Checks', shortLabel: 'Fridge Log', icon: ThermometerSnowflake, allowedTiers: ['owner', 'manager', 'staff'] },
  { id: 'manual', label: 'H&S Manual', shortLabel: 'Manual', icon: BookOpen, allowedTiers: ['owner', 'manager', 'staff'] },
  { id: 'signoff', label: 'Staff Sign-Off', shortLabel: 'Sign-Off', icon: ClipboardCheck, allowedTiers: ['owner', 'manager', 'staff'] },
];

export function AppShell({
  activeSection,
  onNavigate,
  activeBranch,
  onBranchChange,
  activeProfile,
  profiles,
  onProfileChange,
  isOnline,
  alertCount,
  fullBleed = false,
  children,
}: AppShellProps) {
  const visibleNav = NAV_ITEMS.filter((item) => item.allowedTiers.includes(activeProfile.tier));

  const tierBadgeStyle =
    activeProfile.tier === 'owner'
      ? 'bg-[#2E6F56] text-white'
      : activeProfile.tier === 'manager'
        ? 'bg-[#225E8A] text-white'
        : 'bg-[#4A9477]/25 text-[#D7EFE3] border border-[#4A9477]/50';

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F2F6F4] text-[#17221D]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col md:w-68 lg:w-72 shrink-0 pine-gradient text-white sticky top-0 h-screen border-r border-[#2E4A3E]">
        <div className="p-5 border-b border-white/10">
          <BrandLogo subtitle={`${activeBranch} · Glasgow`} />
        </div>

        {/* Branch Switcher */}
        <div className="px-4 pt-4 pb-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#B4DEC9] mb-2 flex items-center gap-1.5">
            <MapPin className="w-3 h-3" /> Active Branch
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-[#17231E]/70 p-1 rounded-xl border border-white/10">
            {(['Battlefield', 'Shawlands'] as BranchId[]).map((branch) => {
              const active = activeBranch === branch;
              return (
                <button
                  key={branch}
                  type="button"
                  onClick={() => onBranchChange(branch)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#2E6F56] text-white shadow-sm'
                      : 'text-[#C9E0D3] hover:text-white hover:bg-white/5'
                  }`}
                >
                  {branch}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Navigation */}
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-[#2E6F56] text-white shadow-sm'
                    : 'text-[#D7EFE3] hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'fridge' && alertCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#C0322B] text-white">
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Role Switcher & Connection Status */}
        <div className="p-4 border-t border-white/10 bg-[#17231E]/60 space-y-3">
          <div>
            <label
              htmlFor="desktop-role-select"
              className="text-[10px] font-semibold uppercase tracking-widest text-[#B4DEC9] mb-1.5 flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3 h-3" /> Active Persona (Preview)
            </label>
            <select
              id="desktop-role-select"
              value={activeProfile.id}
              onChange={(e) => {
                const found = profiles.find((p) => p.id === e.target.value);
                if (found) onProfileChange(found);
              }}
              className="w-full rounded-lg bg-[#23372F] border border-[#4A9477]/50 text-xs text-white px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#4A9477] cursor-pointer"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#17231E] text-white">
                  {p.name} ({p.role})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className={`px-2 py-0.5 rounded-full font-semibold uppercase tracking-wide text-[10px] ${tierBadgeStyle}`}>
              {activeProfile.tier}
            </span>
            <span className="flex items-center gap-1 text-[#C9E0D3]">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#4A9477]" /> Ready
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#F6B756]" /> Offline Mode
                </>
              )}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="no-print md:hidden sticky top-0 z-30 pine-gradient text-white px-4 py-3 border-b border-[#2E4A3E] shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <BrandLogo compact={false} subtitle={`${activeBranch} Branch`} />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onBranchChange(activeBranch === 'Battlefield' ? 'Shawlands' : 'Battlefield')}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-[#4A9477]/50 text-[11px] font-semibold text-[#D7EFE3] active:scale-95"
              title="Switch branch"
            >
              {activeBranch === 'Battlefield' ? 'BF' : 'SH'} ⇄
            </button>
            <div className="relative">
              <select
                aria-label="Switch persona"
                value={activeProfile.id}
                onChange={(e) => {
                  const found = profiles.find((p) => p.id === e.target.value);
                  if (found) onProfileChange(found);
                }}
                className="appearance-none rounded-lg bg-[#2E6F56] text-white text-[11px] font-semibold pl-2.5 pr-6 py-1.5 border border-[#4A9477]/60 focus:outline-none"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#17231E] text-white">
                    {p.tier.toUpperCase()}: {p.name.split(' ')[0]}
                  </option>
                ))}
              </select>
              <UserCircle2 className="w-3.5 h-3.5 text-[#D7EFE3] pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`flex-1 min-w-0 ${fullBleed ? 'pb-16 md:pb-0' : 'pb-24 md:pb-8'}`}>
        {fullBleed ? (
          children
        ) : (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-7">
            {children}
          </div>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#17231E] border-t border-[#2E4A3E] safe-pb shadow-lg">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${visibleNav.length}, minmax(0, 1fr))` }}>
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center py-2.5 px-1 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#D7EFE3]' : 'text-[#8FA89C]'
                }`}
              >
                {active && <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#4A9477]" />}
                <div className="relative">
                  <Icon className={`w-5 h-5 mb-0.5 ${active ? 'text-[#4A9477]' : ''}`} />
                  {item.id === 'fridge' && alertCount > 0 && (
                    <span className="absolute -top-1 -right-2 px-1 min-w-[16px] h-4 flex items-center justify-center text-[9px] font-bold rounded-full bg-[#C0322B] text-white">
                      {alertCount}
                    </span>
                  )}
                </div>
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
