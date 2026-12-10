import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  Home,
  Lock,
  LogOut,
  MapPin,
  ThermometerSnowflake,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getInitials } from '../data/dataLoader';
import { canAccessSection, ROLE_META } from '../data/permissions';
import type { BranchId, NavSection, UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (sec: NavSection) => void;
  activeBranch: BranchId;
  onBranchChange: (b: BranchId) => void;
  activeProfile: UserProfile;
  previewingProfile?: UserProfile | null;
  onExitPreview?: () => void;
  onSignOut: () => void;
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
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'finance', label: 'Business Dashboard', shortLabel: 'Business', icon: BarChart3 },
  { id: 'wdb', label: 'Weekly Day Book (WDB)', shortLabel: 'WDB', icon: FileSpreadsheet },
  { id: 'rota', label: 'Staff Rota', shortLabel: 'Rota', icon: CalendarDays },
  { id: 'fridge', label: 'Fridge Checks', shortLabel: 'Fridge', icon: ThermometerSnowflake },
  { id: 'manual', label: 'H&S Manual', shortLabel: 'Manual', icon: BookOpen },
  { id: 'signoff', label: 'Staff Sign-Off', shortLabel: 'Sign-Off', icon: ClipboardCheck },
  { id: 'team', label: 'Team & Access', shortLabel: 'Team', icon: Users },
];

export function AppShell({
  activeSection,
  onNavigate,
  activeBranch,
  onBranchChange,
  activeProfile,
  previewingProfile,
  onExitPreview,
  onSignOut,
  isOnline,
  alertCount,
  fullBleed = false,
  children,
}: AppShellProps) {
  const visibleNav = NAV_ITEMS.filter((item) => canAccessSection(activeProfile, item.id));
  const canSwitchBranch = activeProfile.branch === 'All' || activeProfile.tier === 'owner';

  const roleMeta = ROLE_META[activeProfile.tier] || ROLE_META.server;
  const tierBadgeStyle = roleMeta.darkBadgeClass;
  const avatarBgStyle = roleMeta.avatarClass;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F2F6F4] text-[#17221D]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:flex-col md:w-68 lg:w-72 shrink-0 pine-gradient text-white sticky top-0 h-screen border-r border-[#2E4A3E]">
        <div className="p-5 border-b border-white/10">
          <BrandLogo subtitle={`${activeBranch} · Glasgow`} />
        </div>

        {/* Branch Switcher (or locked branch indicator) */}
        <div className="px-4 pt-4 pb-2">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-[#B4DEC9] mb-2 flex items-center gap-1.5">
            <MapPin className="w-3 h-3" /> {canSwitchBranch ? 'Active Branch' : 'Assigned Branch'}
          </div>
          {canSwitchBranch ? (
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
          ) : (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#17231E]/70 border border-white/10 text-xs font-semibold text-[#D7EFE3]">
              <span>{activeBranch} Branch</span>
              <Lock className="w-3 h-3 text-[#4A9477]" />
            </div>
          )}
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

        {/* Signed-In User & Lock / Sign-Out */}
        <div className="p-4 border-t border-white/10 bg-[#17231E]/65 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${avatarBgStyle}`}
            >
              {getInitials(activeProfile.name)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white truncate">{activeProfile.name}</div>
              <div className="text-[11px] text-[#C9E0D3] truncate">
                {activeProfile.jobTitle || activeProfile.role}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className={`px-2 py-0.5 rounded-full font-semibold uppercase tracking-wide text-[10px] ${tierBadgeStyle}`}>
              {roleMeta.label}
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

          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-[#D7EFE3] hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock / Switch User
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="no-print md:hidden sticky top-0 z-30 pine-gradient text-white px-4 py-3 border-b border-[#2E4A3E] shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <BrandLogo compact={false} subtitle={`${activeBranch} Branch`} />
          <div className="flex items-center gap-1.5">
            {canSwitchBranch ? (
              <button
                type="button"
                onClick={() => onBranchChange(activeBranch === 'Battlefield' ? 'Shawlands' : 'Battlefield')}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-[#4A9477]/50 text-[11px] font-semibold text-[#D7EFE3] active:scale-95"
                title="Switch branch"
              >
                {activeBranch === 'Battlefield' ? 'BF' : 'SH'} ⇄
              </button>
            ) : (
              <span className="px-2 py-1.5 rounded-lg bg-white/10 border border-white/15 text-[11px] font-semibold text-[#D7EFE3]">
                {activeBranch === 'Battlefield' ? 'BF' : 'SH'}
              </span>
            )}
            <div className="flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg bg-[#23372F] border border-[#4A9477]/50">
              <span className="text-[11px] font-semibold text-white max-w-[74px] truncate">
                {activeProfile.name.split(' ')[0]}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                title="Lock / Switch User"
                aria-label="Lock or Switch User"
                className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-[#D7EFE3] active:scale-95"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className={`flex-1 min-w-0 flex flex-col ${fullBleed ? 'pb-16 md:pb-0' : 'pb-24 md:pb-8'}`}>
        {previewingProfile && onExitPreview && (
          <div className="no-print sticky top-0 md:top-0 z-40 bg-[#17231E] text-white border-b border-[#4A9477]/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#4A9477]/25 border border-[#4A9477] text-[#D7EFE3] font-bold uppercase tracking-wider text-[10px]">
                <Eye className="w-3 h-3" /> Access Review Mode
              </span>
              <span className="text-[#D7EFE3]">
                Previewing exact access for <strong className="text-white">{previewingProfile.name}</strong> ({ROLE_META[previewingProfile.tier]?.label || previewingProfile.role} · {activeBranch})
              </span>
            </div>
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Exit Preview
            </button>
          </div>
        )}

        {fullBleed ? (
          children
        ) : (
          <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-7">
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
                className={`relative flex flex-col items-center justify-center py-2.5 px-0.5 ${
                  visibleNav.length >= 8
                    ? 'text-[9px]'
                    : visibleNav.length >= 7
                      ? 'text-[10px]'
                      : 'text-[11px]'
                } font-medium transition-colors ${
                  active ? 'text-[#D7EFE3]' : 'text-[#8FA89C]'
                }`}
              >
                {active && <span className="absolute top-0 inset-x-2 h-0.5 rounded-full bg-[#4A9477]" />}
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
