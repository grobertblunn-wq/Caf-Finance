import { Fragment, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { getInitials } from '../data/dataLoader';
import {
  ALL_PERMISSIONS_TRUE,
  canActorTogglePermission,
  canManageTargetProfile,
  countEnabledPermissions,
  defaultPermissionsForTier,
  describePermissionChanges,
  getAssignableTiersForActor,
  getEffectivePermissions,
  getRoleRank,
  PERMISSION_DEFINITIONS,
  PERMISSION_GROUPS,
  ROLE_HIERARCHY,
  ROLE_META,
  type PermissionGroupId,
  type PermissionKey,
} from '../data/permissions';
import type {
  AccessAuditEntry,
  AuditEventType,
  AuditSeverity,
  BranchFilter,
  RoleTier,
  UserPermissions,
  UserProfile,
} from '../types';

interface TeamAccessModuleProps {
  profiles: UserProfile[];
  activeProfile: UserProfile;
  auditLog: AccessAuditEntry[];
  onUpdateProfiles: (next: UserProfile[]) => void;
  onLogAdminEvent: (input: {
    eventType: AuditEventType;
    severity: AuditSeverity;
    detail: string;
    targetName?: string;
  }) => void;
  onStartPreview: (profile: UserProfile) => void;
}

type AdminTab = 'profiles' | 'monitor' | 'matrix';
type AuditCategoryFilter = 'all' | 'auth' | 'security' | 'views' | 'compliance' | 'admin';

interface ProfileDraft {
  id?: string;
  name: string;
  jobTitle: string;
  tier: RoleTier;
  branch: BranchFilter;
  pin: string;
  email: string;
  phone: string;
  active: boolean;
  permissions: UserPermissions;
}

function generateRandomPin(): string {
  const banned = new Set(['0000', '1111', '1234', '2222', '9999']);
  for (let i = 0; i < 20; i += 1) {
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    if (!banned.has(pin)) return pin;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function formatAuditTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function formatShortTime(iso?: string): string {
  if (!iso) return 'Never';
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return `Today, ${time}`;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + `, ${time}`;
  } catch {
    return iso;
  }
}

function auditCategoryOf(ev: AuditEventType): Exclude<AuditCategoryFilter, 'all'> {
  if (ev === 'login_failed' || ev === 'login_lockout') return 'security';
  if (ev === 'login_success' || ev === 'logout') return 'auth';
  if (ev === 'section_view' || ev === 'branch_switch' || ev === 'preview_start' || ev === 'preview_end') {
    return 'views';
  }
  if (
    ev === 'temp_logged' ||
    ev === 'corrective_action' ||
    ev === 'weekly_verify' ||
    ev === 'signoff_submitted' ||
    ev === 'signoff_verified'
  ) {
    return 'compliance';
  }
  return 'admin';
}

function clampPermissionsToActor(actor: UserProfile, candidate: UserPermissions): UserPermissions {
  if (actor.tier === 'owner') return { ...candidate };
  const clamped = { ...candidate };
  for (const def of PERMISSION_DEFINITIONS) {
    if (!canActorTogglePermission(actor, def.key)) {
      clamped[def.key] = false;
    }
  }
  return clamped;
}

export function TeamAccessModule({
  profiles,
  activeProfile,
  auditLog,
  onUpdateProfiles,
  onLogAdminEvent,
  onStartPreview,
}: TeamAccessModuleProps) {
  const isOwner = activeProfile.tier === 'owner';
  const assignableTiers = useMemo(() => getAssignableTiersForActor(activeProfile), [activeProfile]);

  const [activeTab, setActiveTab] = useState<AdminTab>('profiles');
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});
  const [filterTier, setFilterTier] = useState<'all' | RoleTier>('all');
  const [showInactive, setShowInactive] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [showDraftPin, setShowDraftPin] = useState(true);
  const [formError, setFormError] = useState('');

  // Quick PIN reset modal state
  const [pinResetTarget, setPinResetTarget] = useState<UserProfile | null>(null);
  const [newPinValue, setNewPinValue] = useState('');
  const [pinResetError, setPinResetError] = useState('');

  // Delete confirmation & toast
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  // Audit monitor filters (Owner only)
  const [auditActorFilter, setAuditActorFilter] = useState<string>('all');
  const [auditCatFilter, setAuditCatFilter] = useState<AuditCategoryFilter>('all');
  const [auditBranchFilter, setAuditBranchFilter] = useState<BranchFilter>('All');
  const [auditSearch, setAuditSearch] = useState('');

  function flashToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3500);
  }

  const activeOwnerCount = useMemo(
    () => profiles.filter((p) => p.tier === 'owner' && p.active !== false).length,
    [profiles]
  );

  // Profiles sorted highest rank -> lowest rank, then alphabetically
  const sortedProfiles = useMemo(() => {
    return [...profiles].sort((a, b) => {
      const rankDiff = getRoleRank(b.tier) - getRoleRank(a.tier);
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    });
  }, [profiles]);

  const manageableProfiles = useMemo(
    () => sortedProfiles.filter((p) => canManageTargetProfile(activeProfile, p)),
    [sortedProfiles, activeProfile]
  );

  // Per-profile login & security telemetry computed from audit log
  const profileActivityMap = useMemo(() => {
    const map: Record<
      string,
      { lastLogin?: string; loginCount: number; failedPins: number; lastSeen?: string }
    > = {};
    for (const entry of auditLog) {
      const id = entry.actorId;
      if (!map[id]) {
        map[id] = { loginCount: 0, failedPins: 0 };
      }
      if (!map[id].lastSeen) {
        map[id].lastSeen = entry.timestamp;
      }
      if (entry.eventType === 'login_success') {
        map[id].loginCount += 1;
        if (!map[id].lastLogin) map[id].lastLogin = entry.timestamp;
      }
      if (entry.eventType === 'login_failed' || entry.eventType === 'login_lockout') {
        map[id].failedPins += 1;
      }
    }
    return map;
  }, [auditLog]);

  const stats = useMemo(() => {
    const active = profiles.filter((p) => p.active !== false);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let logins7d = 0;
    let securityAlerts7d = 0;
    for (const entry of auditLog) {
      const ts = Date.parse(entry.timestamp);
      if (!Number.isNaN(ts) && ts >= sevenDaysAgo) {
        if (entry.eventType === 'login_success') logins7d += 1;
        if (entry.eventType === 'login_failed' || entry.eventType === 'login_lockout') {
          securityAlerts7d += 1;
        }
      }
    }
    return {
      totalActive: active.length,
      manageableActive: manageableProfiles.filter((p) => p.active !== false).length,
      owners: active.filter((p) => p.tier === 'owner').length,
      logins7d,
      securityAlerts7d,
    };
  }, [profiles, manageableProfiles, auditLog]);

  const visibleProfiles = useMemo(() => {
    return sortedProfiles.filter((p) => {
      if (!showInactive && p.active === false) return false;
      if (filterTier !== 'all' && p.tier !== filterTier) return false;
      return true;
    });
  }, [sortedProfiles, filterTier, showInactive]);

  const filteredAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLog.filter((entry) => {
      if (auditActorFilter !== 'all' && entry.actorId !== auditActorFilter) return false;
      if (auditCatFilter !== 'all' && auditCategoryOf(entry.eventType) !== auditCatFilter) {
        return false;
      }
      if (auditBranchFilter !== 'All' && entry.branch !== auditBranchFilter) return false;
      if (!q) return true;
      return (
        entry.actorName.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q) ||
        (entry.targetName || '').toLowerCase().includes(q)
      );
    });
  }, [auditLog, auditActorFilter, auditCatFilter, auditBranchFilter, auditSearch]);

  function openAddModal() {
    if (assignableTiers.length === 0) return;
    setFormError('');
    setShowDraftPin(true);
    const defaultTier: RoleTier = assignableTiers.includes('server')
      ? 'server'
      : assignableTiers[assignableTiers.length - 1];
    const defaultBranch: BranchFilter =
      activeProfile.branch === 'All' ? 'Battlefield' : activeProfile.branch;
    setDraft({
      name: '',
      jobTitle: ROLE_META[defaultTier].defaultRole,
      tier: defaultTier,
      branch: defaultBranch,
      pin: generateRandomPin(),
      email: '',
      phone: '',
      active: true,
      permissions: clampPermissionsToActor(activeProfile, defaultPermissionsForTier(defaultTier)),
    });
    setModalOpen(true);
  }

  function openEditModal(profile: UserProfile) {
    if (!canManageTargetProfile(activeProfile, profile)) return;
    setFormError('');
    setShowDraftPin(false);
    setDraft({
      id: profile.id,
      name: profile.name,
      jobTitle: profile.jobTitle || profile.role,
      tier: profile.tier,
      branch: profile.branch,
      pin: profile.pin || '0000',
      email: profile.email || '',
      phone: profile.phone || '',
      active: profile.active !== false,
      permissions: getEffectivePermissions(profile),
    });
    setModalOpen(true);
  }

  function applyTierPresetToDraft(nextTier: RoleTier) {
    if (!draft) return;
    if (!assignableTiers.includes(nextTier)) return;
    const preset = clampPermissionsToActor(activeProfile, defaultPermissionsForTier(nextTier));
    setDraft({
      ...draft,
      tier: nextTier,
      jobTitle:
        !draft.id || draft.jobTitle === ROLE_META[draft.tier].defaultRole
          ? ROLE_META[nextTier].defaultRole
          : draft.jobTitle,
      branch: nextTier === 'owner' ? 'All' : draft.branch,
      permissions: preset,
    });
  }

  function toggleDraftPermission(key: PermissionKey) {
    if (!draft || draft.tier === 'owner') return;
    if (!canActorTogglePermission(activeProfile, key)) return;
    setDraft({
      ...draft,
      permissions: {
        ...draft.permissions,
        [key]: !draft.permissions[key],
      },
    });
  }

  function setGroupPermissionsInDraft(group: PermissionGroupId, value: boolean) {
    if (!draft || draft.tier === 'owner') return;
    const nextPerms = { ...draft.permissions };
    for (const def of PERMISSION_DEFINITIONS) {
      if (def.group === group && canActorTogglePermission(activeProfile, def.key)) {
        nextPerms[def.key] = value;
      }
    }
    setDraft({ ...draft, permissions: nextPerms });
  }

  function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;

    const cleanName = draft.name.trim();
    const cleanPin = draft.pin.replace(/\D/g, '');

    if (!cleanName) {
      setFormError('Please enter the team member’s full name.');
      return;
    }
    if (cleanPin.length !== 4) {
      setFormError('PIN must be exactly 4 digits (0–9).');
      return;
    }
    if (!assignableTiers.includes(draft.tier) && !(draft.id && draft.id === activeProfile.id)) {
      setFormError(
        `Your role (${ROLE_META[activeProfile.tier].label}) cannot assign the ${ROLE_META[draft.tier].label} position.`
      );
      return;
    }

    const enforcedBranch: BranchFilter =
      activeProfile.branch !== 'All' && !isOwner ? activeProfile.branch : draft.branch;

    const finalPerms: UserPermissions =
      draft.tier === 'owner'
        ? { ...ALL_PERMISSIONS_TRUE }
        : clampPermissionsToActor(activeProfile, draft.permissions);

    const roleLabel = draft.jobTitle.trim() || ROLE_META[draft.tier].defaultRole;

    if (draft.id) {
      const existing = profiles.find((p) => p.id === draft.id);
      if (!existing || !canManageTargetProfile(activeProfile, existing)) {
        setFormError('You do not have permission to edit this profile.');
        return;
      }
      if (
        existing.tier === 'owner' &&
        existing.active !== false &&
        activeOwnerCount <= 1 &&
        (draft.tier !== 'owner' || !draft.active)
      ) {
        setFormError('At least one active Owner account must remain enabled.');
        return;
      }

      const permDiffs = describePermissionChanges(getEffectivePermissions(existing), finalPerms);
      const tierChanged = existing.tier !== draft.tier;

      const updated = profiles.map((p) =>
        p.id === draft.id
          ? {
              ...p,
              name: cleanName,
              jobTitle: roleLabel,
              role: draft.tier === 'owner' ? 'Owner' : roleLabel,
              tier: draft.tier,
              branch: enforcedBranch,
              pin: cleanPin,
              email: draft.email.trim(),
              phone: draft.phone.trim(),
              active: draft.active,
              isOwner: draft.tier === 'owner',
              permissions: finalPerms,
            }
          : p
      );
      onUpdateProfiles(updated);

      if (permDiffs.length > 0 || tierChanged) {
        const parts: string[] = [];
        if (tierChanged) {
          parts.push(`position ${ROLE_META[existing.tier].label} → ${ROLE_META[draft.tier].label}`);
        }
        if (permDiffs.length > 0) {
          parts.push(permDiffs.join(', '));
        }
        onLogAdminEvent({
          eventType: 'permissions_updated',
          severity: 'admin',
          targetName: cleanName,
          detail: `Updated privileges for ${cleanName}: ${parts.join(' · ')}`,
        });
      } else {
        onLogAdminEvent({
          eventType: 'profile_updated',
          severity: 'admin',
          targetName: cleanName,
          detail: `Updated profile details for ${cleanName} (${ROLE_META[draft.tier].label}, ${enforcedBranch})`,
        });
      }
      flashToast(`Saved ${cleanName}'s profile & privileges.`);
    } else {
      const newProfile: UserProfile = {
        id: `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        role: draft.tier === 'owner' ? 'Owner' : roleLabel,
        tier: draft.tier,
        jobTitle: roleLabel,
        branch: enforcedBranch,
        pin: cleanPin,
        email: draft.email.trim(),
        phone: draft.phone.trim(),
        active: draft.active,
        isOwner: draft.tier === 'owner',
        createdAt: new Date().toISOString(),
        permissions: finalPerms,
      };
      onUpdateProfiles([...profiles, newProfile]);
      const counts = countEnabledPermissions(newProfile);
      onLogAdminEvent({
        eventType: 'profile_created',
        severity: 'admin',
        targetName: cleanName,
        detail: `Created ${ROLE_META[draft.tier].label} profile for ${cleanName} (${enforcedBranch}, ${counts.enabled}/${counts.total} permissions)`,
      });
      flashToast(`Created ${cleanName} (${ROLE_META[draft.tier].label}, PIN ${cleanPin}).`);
    }

    setModalOpen(false);
    setDraft(null);
  }

  function handleMatrixToggle(profile: UserProfile, key: PermissionKey) {
    if (profile.tier === 'owner') return;
    if (!canManageTargetProfile(activeProfile, profile)) return;
    if (!canActorTogglePermission(activeProfile, key)) return;

    const current = getEffectivePermissions(profile);
    const nextVal = !current[key];
    const nextPerms: UserPermissions = { ...current, [key]: nextVal };
    const updated = profiles.map((p) =>
      p.id === profile.id ? { ...p, permissions: nextPerms } : p
    );
    onUpdateProfiles(updated);

    const def = PERMISSION_DEFINITIONS.find((d) => d.key === key);
    onLogAdminEvent({
      eventType: 'permissions_updated',
      severity: 'admin',
      targetName: profile.name,
      detail: `${nextVal ? 'Granted' : 'Revoked'} "${def?.label || key}" for ${profile.name} (${ROLE_META[profile.tier].label})`,
    });
    flashToast(
      `${nextVal ? 'Enabled' : 'Disabled'} ${def?.shortLabel || key} for ${profile.name}.`
    );
  }

  function handleToggleActive(profile: UserProfile) {
    if (!canManageTargetProfile(activeProfile, profile)) return;
    const isSelf = profile.id === activeProfile.id;
    const isLastOwner =
      profile.tier === 'owner' && profile.active !== false && activeOwnerCount <= 1;
    if (isSelf || isLastOwner) return;

    const nextActive = profile.active === false;
    const updated = profiles.map((p) =>
      p.id === profile.id ? { ...p, active: nextActive } : p
    );
    onUpdateProfiles(updated);
    onLogAdminEvent({
      eventType: 'profile_status_changed',
      severity: 'admin',
      targetName: profile.name,
      detail: `${nextActive ? 'Reactivated' : 'Deactivated'} ${ROLE_META[profile.tier].label} account for ${profile.name}`,
    });
    flashToast(
      nextActive ? `Reactivated ${profile.name}.` : `Deactivated ${profile.name}.`
    );
  }

  function handleDeleteProfile(profile: UserProfile) {
    if (!canManageTargetProfile(activeProfile, profile)) return;
    const isSelf = profile.id === activeProfile.id;
    const isLastOwner =
      profile.tier === 'owner' && profile.active !== false && activeOwnerCount <= 1;
    if (isSelf || isLastOwner) return;

    onUpdateProfiles(profiles.filter((p) => p.id !== profile.id));
    setConfirmDeleteId(null);
    onLogAdminEvent({
      eventType: 'profile_deleted',
      severity: 'warning',
      targetName: profile.name,
      detail: `Removed ${ROLE_META[profile.tier].label} profile "${profile.name}"`,
    });
    flashToast(`Removed ${profile.name}.`);
  }

  function openPinReset(profile: UserProfile) {
    if (!canManageTargetProfile(activeProfile, profile)) return;
    setPinResetTarget(profile);
    setNewPinValue('');
    setPinResetError('');
  }

  function handleConfirmPinReset(e: React.FormEvent) {
    e.preventDefault();
    if (!pinResetTarget || !canManageTargetProfile(activeProfile, pinResetTarget)) return;
    const digits = newPinValue.replace(/\D/g, '');
    if (digits.length !== 4) {
      setPinResetError('Enter a 4-digit numeric PIN.');
      return;
    }
    const updated = profiles.map((p) =>
      p.id === pinResetTarget.id ? { ...p, pin: digits } : p
    );
    onUpdateProfiles(updated);
    onLogAdminEvent({
      eventType: 'pin_reset',
      severity: 'admin',
      targetName: pinResetTarget.name,
      detail: `Reset 4-digit PIN for ${pinResetTarget.name} (${ROLE_META[pinResetTarget.tier].label})`,
    });
    flashToast(`PIN updated for ${pinResetTarget.name}.`);
    setPinResetTarget(null);
    setNewPinValue('');
  }

  function handleExportProfilesJson() {
    const blob = new Blob([JSON.stringify({ profiles }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spill-the-beans-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportAuditCsv() {
    const headers = ['Timestamp', 'Severity', 'Event', 'User', 'Position', 'Role', 'Branch', 'Target', 'Detail'];
    const escape = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...filteredAudit.map((e) =>
        [
          e.timestamp,
          e.severity,
          e.eventType,
          e.actorName,
          ROLE_META[e.actorTier]?.label || e.actorTier,
          e.actorRole,
          e.branch,
          e.targetName || '',
          e.detail,
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spill-the-beans-access-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function auditBadgeStyle(entry: AccessAuditEntry) {
    if (entry.severity === 'security') {
      return {
        bg: 'bg-[#FCEBEC] text-[#C0322B] border-[#C0322B]/25',
        icon: ShieldAlert,
        label: 'Security',
      };
    }
    if (entry.severity === 'warning') {
      return {
        bg: 'bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/25',
        icon: AlertTriangle,
        label: 'Warning',
      };
    }
    if (entry.severity === 'admin') {
      return {
        bg: 'bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/25',
        icon: ShieldCheck,
        label: 'Admin',
      };
    }
    if (entry.eventType === 'login_success') {
      return {
        bg: 'bg-[#E6F5EE] text-[#147852] border-[#147852]/25',
        icon: LogIn,
        label: 'Sign In',
      };
    }
    if (entry.eventType === 'logout') {
      return {
        bg: 'bg-[#F4F8F6] text-[#4C6158] border-[#D5E2DC]',
        icon: LogOut,
        label: 'Sign Out',
      };
    }
    return {
      bg: 'bg-[#EAF2EE] text-[#2E6F56] border-[#D5E2DC]',
      icon: Activity,
      label: 'Activity',
    };
  }

  const tabs: { id: AdminTab; label: string; icon: typeof Users; badge?: number }[] = [
    { id: 'profiles', label: 'Profiles & Privileges', icon: Users, badge: profiles.length },
    ...(isOwner
      ? [{ id: 'monitor' as AdminTab, label: 'Access & Activity Monitor', icon: Activity, badge: auditLog.length }]
      : []),
    { id: 'matrix', label: 'Live Permissions Matrix', icon: Sliders },
  ];

  // Matrix columns: Owner sees everyone; Managers see their manageable subordinates + themselves
  const matrixProfiles = useMemo(() => {
    if (isOwner) return sortedProfiles;
    return sortedProfiles.filter(
      (p) => p.id === activeProfile.id || canManageTargetProfile(activeProfile, p)
    );
  }, [isOwner, sortedProfiles, activeProfile]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#2E6F56] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {isOwner ? 'Owner Control & Access Monitoring' : `${ROLE_META[activeProfile.tier].label} Team Delegation`}
          </div>
          <h1 className="text-2xl font-bold text-[#17221D] mt-0.5">
            {isOwner ? 'Team, Hierarchy & Access Monitor' : 'Team Profiles & Privilege Assignment'}
          </h1>
          <p className="text-xs text-[#4C6158] mt-1">
            {isOwner
              ? 'Full director authority across the entire hierarchy (Owner > Manager > Supervisor > Keyholder > Server) plus complete audit visibility.'
              : `As ${ROLE_META[activeProfile.tier].label}, you can create profiles and assign your permitted privileges to roles below you (${assignableTiers
                  .map((t) => ROLE_META[t].label)
                  .join(' > ')}). All changes are logged for Owner review.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <button
              type="button"
              onClick={handleExportProfilesJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#EAF2EE] border border-[#D5E2DC] text-xs font-semibold text-[#17221D] transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#2E6F56]" />
              Backup Profiles
            </button>
          )}
          {assignableTiers.length > 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Create Profile
            </button>
          )}
        </div>
      </div>

      {/* Position Hierarchy Visual Bar */}
      <div className="card-stb p-3.5 sm:p-4 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#2E6F56]">
            Position Hierarchy
          </span>
          <span className="text-[11px] text-[#4C6158]">
            {isOwner
              ? 'Owner can manage all 5 levels & review every change'
              : `You can manage: ${assignableTiers.map((t) => ROLE_META[t].label).join(', ')} (${
                  activeProfile.branch === 'All' ? 'All Branches' : `${activeProfile.branch} Branch`
                })`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ROLE_HIERARCHY.map((tier, idx) => {
            const meta = ROLE_META[tier];
            const isCurrentUserTier = tier === activeProfile.tier;
            const canAssign = assignableTiers.includes(tier);
            const count = profiles.filter((p) => p.tier === tier && p.active !== false).length;
            return (
              <Fragment key={tier}>
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    isCurrentUserTier
                      ? 'bg-[#17231E] text-white border-[#17231E] shadow-xs'
                      : canAssign
                        ? 'bg-[#EAF2EE] text-[#17221D] border-[#7BB59D]/70'
                        : 'bg-[#F4F8F6] text-[#748A80] border-[#D5E2DC]'
                  }`}
                >
                  <span>{meta.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      isCurrentUserTier
                        ? 'bg-[#2E6F56] text-white'
                        : canAssign
                          ? 'bg-white text-[#2E6F56]'
                          : 'bg-white/80 text-[#748A80]'
                    }`}
                  >
                    {count}
                  </span>
                  {isCurrentUserTier && (
                    <span className="text-[9px] uppercase tracking-wider text-[#B4DEC9] font-bold">
                      You
                    </span>
                  )}
                  {!isCurrentUserTier && !canAssign && <Lock className="w-3 h-3 opacity-60" />}
                </div>
                {idx < ROLE_HIERARCHY.length - 1 && (
                  <ChevronRight className="w-3.5 h-3.5 text-[#BACDC4] shrink-0" />
                )}
              </Fragment>
            );
          })}
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="rounded-xl bg-[#E6F5EE] border border-[#7BB59D] px-4 py-2.5 text-xs font-semibold text-[#147852] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      {isOwner ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="card-stb p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Active Profiles <Users className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="text-2xl font-bold text-[#17221D] mt-2">{stats.totalActive}</div>
            <div className="text-[11px] text-[#748A80] mt-0.5">
              {profiles.length - stats.totalActive} inactive
            </div>
          </div>

          <div className="card-stb p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Full-Access Owners <Shield className="w-4 h-4 text-[#17231E]" />
            </div>
            <div className="text-2xl font-bold text-[#17221D] mt-2">{stats.owners}</div>
            <div className="text-[11px] text-[#147852] mt-0.5 font-medium">
              Unrestricted director access
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('monitor')}
            className="card-stb p-4 text-left hover:border-[#2E6F56] transition cursor-pointer"
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Sign-Ins (7 Days) <Activity className="w-4 h-4 text-[#225E8A]" />
            </div>
            <div className="text-2xl font-bold text-[#17221D] mt-2">{stats.logins7d}</div>
            <div className="text-[11px] text-[#225E8A] mt-0.5 font-medium">
              {auditLog.length} total audit events →
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuditCatFilter('security');
              setActiveTab('monitor');
            }}
            className={`card-stb p-4 text-left transition cursor-pointer ${
              stats.securityAlerts7d > 0
                ? 'border-[#C0322B]/50 bg-[#FCEBEC]/40 hover:border-[#C0322B]'
                : 'hover:border-[#2E6F56]'
            }`}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Failed PIN Alerts
              <ShieldAlert
                className={`w-4 h-4 ${
                  stats.securityAlerts7d > 0 ? 'text-[#C0322B]' : 'text-[#147852]'
                }`}
              />
            </div>
            <div
              className={`text-2xl font-bold mt-2 ${
                stats.securityAlerts7d > 0 ? 'text-[#C0322B]' : 'text-[#17221D]'
              }`}
            >
              {stats.securityAlerts7d}
            </div>
            <div className="text-[11px] text-[#4C6158] mt-0.5">
              {stats.securityAlerts7d > 0 ? 'Click to review security log' : 'All clear last 7 days'}
            </div>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="card-stb p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Team You Manage <Users className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="text-2xl font-bold text-[#17221D] mt-2">{stats.manageableActive}</div>
            <div className="text-[11px] text-[#748A80] mt-0.5">
              Active {assignableTiers.map((t) => ROLE_META[t].label).join(' / ')} profiles
            </div>
          </div>
          <div className="card-stb p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Delegatable Privileges <Sliders className="w-4 h-4 text-[#225E8A]" />
            </div>
            <div className="text-2xl font-bold text-[#17221D] mt-2">
              {PERMISSION_DEFINITIONS.filter((d) => canActorTogglePermission(activeProfile, d.key)).length}
            </div>
            <div className="text-[11px] text-[#748A80] mt-0.5">
              Within your Owner-approved scope
            </div>
          </div>
          <div className="card-stb p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4C6158] flex items-center justify-between">
              Branch Scope <MapPin className="w-4 h-4 text-[#2E6F56]" />
            </div>
            <div className="text-xl font-bold text-[#17221D] mt-2">
              {activeProfile.branch === 'All' ? 'All Branches' : activeProfile.branch}
            </div>
            <div className="text-[11px] text-[#748A80] mt-0.5">
              Changes audited by Owner
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#D5E2DC] pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-[#17231E] text-white shadow-sm'
                  : 'bg-white border border-[#D5E2DC] text-[#4C6158] hover:text-[#17221D] hover:bg-[#EAF2EE]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#4A9477]' : 'text-[#2E6F56]'}`} />
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? 'bg-[#2E6F56] text-white' : 'bg-[#EAF2EE] text-[#2E6F56]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================================================== */}
      {/* TAB 1: PROFILES & PRIVILEGES                          */}
      {/* ===================================================== */}
      {activeTab === 'profiles' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap bg-[#EAF2EE] p-1 rounded-xl border border-[#D5E2DC] gap-0.5">
              {(['all', ...ROLE_HIERARCHY] as const).map((tier) => {
                const active = filterTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setFilterTier(tier)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      active
                        ? 'bg-[#2E6F56] text-white shadow-xs'
                        : 'text-[#4C6158] hover:text-[#17221D]'
                    }`}
                  >
                    {tier === 'all' ? 'All Positions' : ROLE_META[tier].label}
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#4C6158] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="w-4 h-4 accent-[#2E6F56] rounded"
              />
              Show deactivated profiles
            </label>
          </div>

          {/* Profile Cards */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {visibleProfiles.map((profile) => {
              const isSelf = profile.id === activeProfile.id;
              const canManageThis = canManageTargetProfile(activeProfile, profile);
              const isLastOwner =
                profile.tier === 'owner' && profile.active !== false && activeOwnerCount <= 1;
              const isProtectedFromDisable = isSelf || isLastOwner || !canManageThis;
              const canSeePin = isOwner || isSelf || canManageThis;
              const pinVisible = !!revealedPinIds[profile.id];
              const inactive = profile.active === false;
              const effPerms = getEffectivePermissions(profile);
              const permCounts = countEnabledPermissions(profile);
              const enabledDefs = PERMISSION_DEFINITIONS.filter((d) => effPerms[d.key]);
              const activity = profileActivityMap[profile.id];
              const meta = ROLE_META[profile.tier];

              return (
                <div
                  key={profile.id}
                  className={`card-stb p-4 sm:p-5 flex flex-col justify-between gap-4 transition ${
                    inactive ? 'opacity-65 bg-[#F4F8F6]' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${meta.avatarClass}`}
                        >
                          {getInitials(profile.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-sm sm:text-base text-[#17221D] truncate">
                              {profile.name}
                            </h3>
                            {isSelf && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6F5EE] text-[#147852] border border-[#7BB59D]/50">
                                You
                              </span>
                            )}
                            {inactive && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FCEBEC] text-[#C0322B]">
                                Inactive
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#4C6158] mt-0.5">
                            {profile.jobTitle || profile.role}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F4F8F6] text-[#4C6158] border border-[#D5E2DC]">
                              <MapPin className="w-2.5 h-2.5 text-[#2E6F56]" />
                              {profile.branch === 'All' ? 'All Branches' : profile.branch}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EAF2EE] text-[#2E6F56]">
                              {profile.tier === 'owner' ? (
                                <>
                                  <Lock className="w-2.5 h-2.5" /> Full Access (All {permCounts.total})
                                </>
                              ) : (
                                `${permCounts.enabled}/${permCounts.total} privileges`
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* PIN Badge (hidden if higher/peer rank) */}
                      {canSeePin ? (
                        <div className="flex items-center gap-1.5 bg-[#F4F8F6] border border-[#D5E2DC] rounded-xl px-2.5 py-1.5 shrink-0">
                          <KeyRound className="w-3.5 h-3.5 text-[#2E6F56]" />
                          <span className="font-mono text-xs font-bold tracking-widest text-[#17221D]">
                            {pinVisible ? profile.pin : '••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedPinIds((prev) => ({
                                ...prev,
                                [profile.id]: !prev[profile.id],
                              }))
                            }
                            title={pinVisible ? 'Hide PIN' : 'Show PIN'}
                            className="p-0.5 text-[#4C6158] hover:text-[#17221D] cursor-pointer"
                          >
                            {pinVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 bg-[#F4F8F6] border border-[#D5E2DC] rounded-xl px-2.5 py-1.5 text-[10px] font-semibold text-[#748A80] shrink-0">
                          <Lock className="w-3 h-3" /> Protected
                        </div>
                      )}
                    </div>

                    {/* Enabled Permissions Preview Chips */}
                    <div className="bg-[#F4F8F6] rounded-xl p-2.5 border border-[#D5E2DC]/70">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#4C6158] mb-1.5">
                        Assigned Privileges
                      </div>
                      {profile.tier === 'owner' ? (
                        <div className="text-xs font-semibold text-[#147852] flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Unrestricted Director access across all 11 Finance tabs, WDB, Staff Rota, H&amp;S, Branches &amp; Audit Monitor
                        </div>
                      ) : enabledDefs.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {enabledDefs.map((d) => (
                            <span
                              key={d.key}
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                d.group === 'finance'
                                  ? 'bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/20'
                                  : d.group === 'rota'
                                    ? 'bg-[#EAF2EE] text-[#2E6F56] border-[#2E6F56]/25'
                                    : d.group === 'admin'
                                      ? 'bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/25'
                                      : 'bg-white text-[#17221D] border-[#D5E2DC]'
                              }`}
                            >
                              {d.shortLabel}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-[#C0322B] font-medium">
                          No modules enabled — Home screen only
                        </span>
                      )}
                    </div>

                    {/* Owner-only Activity Telemetry Line */}
                    {isOwner && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4C6158]">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#748A80]" />
                          Last sign-in:{' '}
                          <strong className="text-[#17221D]">
                            {formatShortTime(activity?.lastLogin)}
                          </strong>
                          {activity?.loginCount ? (
                            <span className="text-[#748A80]">({activity.loginCount} total)</span>
                          ) : null}
                        </span>

                        <div className="flex items-center gap-2">
                          {activity && activity.failedPins > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#FCEBEC] text-[#C0322B] font-semibold text-[10px]">
                              {activity.failedPins} failed PIN{activity.failedPins === 1 ? '' : 's'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAuditActorFilter(profile.id);
                              setAuditCatFilter('all');
                              setActiveTab('monitor');
                            }}
                            className="text-[11px] font-semibold text-[#2E6F56] hover:underline cursor-pointer"
                          >
                            View log →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="pt-3 border-t border-[#D5E2DC] flex flex-wrap items-center justify-between gap-2">
                    {canManageThis ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(profile)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#EAF2EE] hover:bg-[#D5E2DC] text-xs font-semibold text-[#17221D] transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#2E6F56]" />
                          Edit &amp; Privileges
                        </button>

                        {!isSelf && !inactive && (
                          <button
                            type="button"
                            onClick={() => onStartPreview(profile)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E8F2FA] hover:bg-[#d6e8f6] text-xs font-semibold text-[#225E8A] transition cursor-pointer"
                            title="Inspect the app exactly as this person sees it"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview View
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openPinReset(profile)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F8F6] hover:bg-[#EAF2EE] border border-[#D5E2DC] text-xs font-semibold text-[#17221D] transition cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#2E6F56]" />
                          Reset PIN
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-[#748A80]">
                        <Lock className="w-3.5 h-3.5" />
                        {isSelf
                          ? 'Your account (managed by Owner)'
                          : getRoleRank(profile.tier) >= getRoleRank(activeProfile.tier)
                            ? `Higher or peer position (${meta.label}) — read only`
                            : `${profile.branch} branch — outside your site scope`}
                      </span>
                    )}

                    {!isProtectedFromDisable ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(profile)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                            inactive
                              ? 'bg-[#E6F5EE] text-[#147852] hover:bg-[#d2ecdf]'
                              : 'bg-[#FEF4E2] text-[#B86E08] hover:bg-[#fae7c3]'
                          }`}
                        >
                          {inactive ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" /> Reactivate
                            </>
                          ) : (
                            <>
                              <UserX className="w-3.5 h-3.5" /> Deactivate
                            </>
                          )}
                        </button>

                        {confirmDeleteId === profile.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteProfile(profile)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#C0322B] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1.5 rounded-lg bg-[#F4F8F6] text-[#4C6158] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(profile.id)}
                            title="Delete profile"
                            className="p-1.5 rounded-lg text-[#748A80] hover:text-[#C0322B] hover:bg-[#FCEBEC] transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ) : canManageThis ? (
                      <span className="text-[11px] text-[#748A80]">
                        {isSelf ? 'Current session' : 'Primary owner'}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================== */}
      {/* TAB 2: ACCESS & ACTIVITY MONITOR (OWNER ONLY)         */}
      {/* ===================================================== */}
      {activeTab === 'monitor' && isOwner && (
        <div className="space-y-4">
          <div className="card-stb p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#17221D] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#2E6F56]" />
                Access &amp; Activity Audit Trail ({filteredAudit.length} events)
              </div>
              <button
                type="button"
                onClick={handleExportAuditCsv}
                disabled={filteredAudit.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAF2EE] hover:bg-[#D5E2DC] text-xs font-semibold text-[#17221D] disabled:opacity-40 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#2E6F56]" />
                Export Audit CSV
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#748A80] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search events, users, details..."
                  className="w-full rounded-xl border border-[#D5E2DC] pl-8 pr-3 py-2 text-xs focus:outline-none focus:border-[#2E6F56]"
                />
              </div>

              <select
                value={auditActorFilter}
                onChange={(e) => setAuditActorFilter(e.target.value)}
                className="rounded-xl border border-[#D5E2DC] px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#2E6F56]"
              >
                <option value="all">All Staff &amp; Management</option>
                {sortedProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({ROLE_META[p.tier].label})
                  </option>
                ))}
              </select>

              <select
                value={auditCatFilter}
                onChange={(e) => setAuditCatFilter(e.target.value as AuditCategoryFilter)}
                className="rounded-xl border border-[#D5E2DC] px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#2E6F56]"
              >
                <option value="all">All Event Categories</option>
                <option value="auth">Sign-Ins &amp; Sign-Outs</option>
                <option value="security">Security / Failed PINs</option>
                <option value="views">Module &amp; Branch Access</option>
                <option value="compliance">Fridge &amp; Sign-Off Actions</option>
                <option value="admin">Admin &amp; Privilege Changes</option>
              </select>

              <select
                value={auditBranchFilter}
                onChange={(e) => setAuditBranchFilter(e.target.value as BranchFilter)}
                className="rounded-xl border border-[#D5E2DC] px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#2E6F56]"
              >
                <option value="All">All Branches</option>
                <option value="Battlefield">Battlefield</option>
                <option value="Shawlands">Shawlands</option>
              </select>
            </div>
          </div>

          <div className="card-stb overflow-hidden">
            {filteredAudit.length === 0 ? (
              <div className="p-10 text-center">
                <Activity className="w-8 h-8 text-[#BACDC4] mx-auto mb-2" />
                <div className="text-sm font-bold text-[#17221D]">No audit events match this filter</div>
                <p className="text-xs text-[#4C6158] mt-1">
                  Sign-ins, failed PIN attempts, module visits, fridge logs, and every privilege change by Owner or Managers are recorded here automatically.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#D5E2DC] max-h-[560px] overflow-y-auto">
                {filteredAudit.map((entry) => {
                  const style = auditBadgeStyle(entry);
                  const Icon = style.icon;
                  const meta = ROLE_META[entry.actorTier] || ROLE_META.server;
                  return (
                    <div
                      key={entry.id}
                      className="px-4 py-3 hover:bg-[#F4F8F6]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${style.bg}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-[#17221D]">
                              {entry.actorName}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${style.bg}`}
                            >
                              {style.label}
                            </span>
                            <span className="text-[10px] text-[#748A80] font-medium">
                              {entry.branch === 'All' ? 'All Branches' : `${entry.branch} Branch`}
                            </span>
                          </div>
                          <p className="text-xs text-[#4C6158] mt-0.5 break-words">{entry.detail}</p>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono text-[#748A80] shrink-0 sm:text-right pl-11 sm:pl-0">
                        {formatAuditTime(entry.timestamp)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================== */}
      {/* TAB 3: LIVE PERMISSIONS MATRIX (HIERARCHY-SCOPED)     */}
      {/* ===================================================== */}
      {activeTab === 'matrix' && (
        <section className="card-stb overflow-hidden">
          <div className="px-5 py-3.5 bg-[#17231E] text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sliders className="w-4 h-4 text-[#4A9477]" />
              Live Team Privileges Matrix
            </div>
            <span className="text-[11px] text-[#C9E0D3]">
              {isOwner
                ? 'Click any non-Owner cell to toggle immediately · Owner access is locked full'
                : 'Click any cell for positions below you (limited to privileges you hold)'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#F4F8F6] border-b border-[#D5E2DC] text-[#4C6158]">
                  <th className="py-3 px-4 font-bold sticky left-0 bg-[#F4F8F6] z-10 min-w-[210px] border-r border-[#D5E2DC]">
                    Privilege / Module
                  </th>
                  {matrixProfiles.map((p) => (
                    <th key={p.id} className="py-3 px-3 text-center min-w-[118px]">
                      <div className="font-bold text-[#17221D] truncate max-w-[115px] mx-auto">
                        {p.name.split(' ')[0]}
                      </div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#4C6158]">
                        {ROLE_META[p.tier].label}
                        {p.active === false ? ' · Off' : ''}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D5E2DC]">
                {PERMISSION_GROUPS.map((group) => {
                  const groupDefs = PERMISSION_DEFINITIONS.filter((d) => d.group === group.id);
                  return (
                    <Fragment key={group.id}>
                      <tr className="bg-[#EAF2EE]/80">
                        <td
                          colSpan={matrixProfiles.length + 1}
                          className="py-2 px-4 text-[11px] font-bold uppercase tracking-wider text-[#2E6F56]"
                        >
                          {group.title}
                        </td>
                      </tr>
                      {groupDefs.map((def) => {
                        const actorCanToggleKey = canActorTogglePermission(activeProfile, def.key);
                        return (
                          <tr key={def.key} className="hover:bg-[#F4F8F6]/70">
                            <td className="py-2.5 px-4 sticky left-0 bg-white z-10 border-r border-[#D5E2DC]">
                              <div className="font-semibold text-[#17221D]">{def.label}</div>
                              <div className="text-[10px] text-[#748A80]">{def.description}</div>
                            </td>
                            {matrixProfiles.map((p) => {
                              const eff = getEffectivePermissions(p);
                              const allowed = eff[def.key];
                              const targetIsOwner = p.tier === 'owner';
                              const editable =
                                !targetIsOwner &&
                                canManageTargetProfile(activeProfile, p) &&
                                actorCanToggleKey;

                              return (
                                <td key={`${def.key}_${p.id}`} className="py-2 px-3 text-center">
                                  {targetIsOwner ? (
                                    <span
                                      title="Owner has permanent full access"
                                      className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#17231E] text-[#4A9477]"
                                    >
                                      <Lock className="w-3.5 h-3.5" />
                                    </span>
                                  ) : editable ? (
                                    <button
                                      type="button"
                                      onClick={() => handleMatrixToggle(p, def.key)}
                                      title={`${allowed ? 'Revoke' : 'Grant'} ${def.label} for ${p.name}`}
                                      className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border transition cursor-pointer ${
                                        allowed
                                          ? 'bg-[#E6F5EE] border-[#7BB59D] text-[#147852] hover:bg-[#d2ecdf]'
                                          : 'bg-white border-[#D5E2DC] text-[#BACDC4] hover:border-[#2E6F56] hover:text-[#2E6F56]'
                                      }`}
                                    >
                                      {allowed ? <Check className="w-4 h-4" /> : <X className="w-3.5 h-3.5" />}
                                    </button>
                                  ) : (
                                    <span
                                      title={
                                        p.id === activeProfile.id
                                          ? 'Your own access (controlled by Owner)'
                                          : 'Requires Owner permission to delegate'
                                      }
                                      className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border opacity-55 ${
                                        allowed
                                          ? 'bg-[#EAF2EE] border-[#BACDC4] text-[#2E6F56]'
                                          : 'bg-[#F4F8F6] border-[#D5E2DC] text-[#BACDC4]'
                                      }`}
                                    >
                                      {allowed ? <Check className="w-3.5 h-3.5" /> : <Lock className="w-3 h-3" />}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ===================================================== */}
      {/* ADD / EDIT PROFILE + GRANULAR PRIVILEGES MODAL        */}
      {/* ===================================================== */}
      {modalOpen && draft && (
        <div className="fixed inset-0 z-50 bg-[#17231E]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5E2DC] w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 pine-gradient text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-base">
                {draft.id ? (
                  <Edit3 className="w-4 h-4 text-[#4A9477]" />
                ) : (
                  <Plus className="w-4 h-4 text-[#4A9477]" />
                )}
                {draft.id ? `Edit Profile & Privileges — ${draft.name}` : 'Create Profile & Assign Privileges'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setDraft(null);
                }}
                className="p-1 rounded-lg hover:bg-white/10 text-[#C9E0D3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveDraft} className="overflow-y-auto flex-1 p-5 space-y-5">
              {formError && (
                <div className="rounded-xl bg-[#FCEBEC] border border-[#C0322B]/30 px-3.5 py-2.5 text-xs font-semibold text-[#C0322B]">
                  {formError}
                </div>
              )}

              {/* Identity Section */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="e.g. Sarah Mitchell"
                    className="w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm focus:outline-none focus:border-[#2E6F56]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    Job Title
                  </label>
                  <input
                    type="text"
                    value={draft.jobTitle}
                    onChange={(e) => setDraft({ ...draft, jobTitle: e.target.value })}
                    placeholder="e.g. Shift Supervisor, Keyholder, Server"
                    className="w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm focus:outline-none focus:border-[#2E6F56]"
                  />
                </div>
              </div>

              {/* Branch & PIN */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    Assigned Branch
                  </label>
                  {activeProfile.branch !== 'All' && !isOwner ? (
                    <div className="w-full rounded-xl border border-[#D5E2DC] bg-[#F4F8F6] px-3 py-2 text-sm text-[#4C6158] flex items-center justify-between">
                      <span>{activeProfile.branch} Branch</span>
                      <Lock className="w-3.5 h-3.5 text-[#748A80]" />
                    </div>
                  ) : (
                    <select
                      value={draft.branch}
                      onChange={(e) =>
                        setDraft({ ...draft, branch: e.target.value as BranchFilter })
                      }
                      className="w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#2E6F56]"
                    >
                      <option value="Battlefield">Battlefield Only</option>
                      <option value="Shawlands">Shawlands Only</option>
                      <option value="All">All Branches (Battlefield &amp; Shawlands)</option>
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    4-Digit Login PIN *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type={showDraftPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={draft.pin}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            pin: e.target.value.replace(/\D/g, '').slice(0, 4),
                          })
                        }
                        placeholder="0000"
                        className="w-full rounded-xl border border-[#D5E2DC] pl-3 pr-9 py-2 text-sm font-mono tracking-widest focus:outline-none focus:border-[#2E6F56]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDraftPin((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#4C6158] hover:text-[#17221D] cursor-pointer"
                      >
                        {showDraftPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, pin: generateRandomPin() })}
                      title="Generate random 4-digit PIN"
                      className="p-2 rounded-xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-[#2E6F56] transition cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm focus:outline-none focus:border-[#2E6F56]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                    Phone (optional)
                  </label>
                  <input
                    type="tel"
                    value={draft.phone}
                    onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                    placeholder="07..."
                    className="w-full rounded-xl border border-[#D5E2DC] px-3 py-2 text-sm focus:outline-none focus:border-[#2E6F56]"
                  />
                </div>
              </div>

              {/* Hierarchy Position Preset Selector */}
              <div className="pt-2 border-t border-[#D5E2DC]">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-[#2E6F56]">
                    Position in Hierarchy (sets starting privileges)
                  </label>
                  {!isOwner && (
                    <span className="text-[10px] text-[#4C6158]">
                      Positions below {ROLE_META[activeProfile.tier].label}
                    </span>
                  )}
                </div>
                <div
                  className={`grid gap-2 ${
                    assignableTiers.length >= 5
                      ? 'grid-cols-2 sm:grid-cols-5'
                      : 'grid-cols-1 sm:grid-cols-3'
                  }`}
                >
                  {assignableTiers.map((tier) => {
                    const selected = draft.tier === tier;
                    const meta = ROLE_META[tier];
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => applyTierPresetToDraft(tier)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          selected
                            ? 'bg-[#EAF2EE] border-[#2E6F56] ring-1 ring-[#2E6F56]'
                            : 'bg-white border-[#D5E2DC] hover:bg-[#F4F8F6]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[#17221D]">{meta.label}</div>
                        <div className="text-[10px] text-[#4C6158] mt-0.5 leading-snug">
                          {meta.shortDesc}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#4C6158] mt-2 bg-[#F4F8F6] rounded-lg px-3 py-2 border border-[#D5E2DC]/70">
                  {ROLE_META[draft.tier].description}
                </p>
              </div>

              {/* Granular Permissions Editor */}
              {draft.tier === 'owner' ? (
                <div className="rounded-xl bg-[#17231E] text-white p-4 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#2E6F56] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <div className="text-sm font-bold">Full Unrestricted Director Access</div>
                    <p className="text-xs text-[#C9E0D3] mt-0.5">
                      Owner profiles automatically receive full access to every financial dashboard, WDB, CookSafe H&amp;S tool, both Glasgow branches, user preview mode, and the complete access audit monitor.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#2E6F56]">
                      Granular Module &amp; Tab Privileges
                    </span>
                    <span className="text-[11px] text-[#4C6158]">
                      {PERMISSION_DEFINITIONS.filter((d) => draft.permissions[d.key]).length} of{' '}
                      {PERMISSION_DEFINITIONS.length} enabled
                    </span>
                  </div>

                  {!isOwner && (
                    <div className="rounded-xl bg-[#EAF2EE] border border-[#7BB59D]/60 px-3 py-2 text-[11px] text-[#17221D]">
                      You can grant or revoke any privilege that you hold yourself. Locked items require Owner approval.
                    </div>
                  )}

                  {PERMISSION_GROUPS.map((group) => {
                    const groupDefs = PERMISSION_DEFINITIONS.filter((d) => d.group === group.id);
                    const toggleableInGroup = groupDefs.filter((d) =>
                      canActorTogglePermission(activeProfile, d.key)
                    );
                    if (!isOwner && toggleableInGroup.length === 0) {
                      return null;
                    }
                    const allOn =
                      toggleableInGroup.length > 0 &&
                      toggleableInGroup.every((d) => draft.permissions[d.key]);

                    return (
                      <div
                        key={group.id}
                        className="rounded-xl border border-[#D5E2DC] overflow-hidden"
                      >
                        <div className="px-3.5 py-2.5 bg-[#F4F8F6] border-b border-[#D5E2DC] flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-[#17221D]">{group.title}</div>
                            <div className="text-[10px] text-[#4C6158]">{group.subtitle}</div>
                          </div>
                          {toggleableInGroup.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setGroupPermissionsInDraft(group.id, !allOn)}
                              className="text-[11px] font-semibold text-[#2E6F56] hover:underline shrink-0 cursor-pointer"
                            >
                              {allOn ? 'Clear all' : 'Allow all'}
                            </button>
                          )}
                        </div>

                        <div className="divide-y divide-[#EAF2EE] bg-white">
                          {groupDefs.map((def) => {
                            const canToggle = canActorTogglePermission(activeProfile, def.key);
                            if (!isOwner && !canToggle) return null;
                            const checked = Boolean(draft.permissions[def.key]);
                            return (
                              <label
                                key={def.key}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[#F4F8F6]/60 cursor-pointer select-none"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#17221D]">
                                    {def.label}
                                  </div>
                                  <div className="text-[10px] text-[#748A80]">{def.description}</div>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDraftPermission(def.key)}
                                  className="w-4 h-4 accent-[#2E6F56] rounded shrink-0 cursor-pointer"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 border-t border-[#D5E2DC] flex items-center justify-end gap-2 sticky bottom-0 bg-white pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setDraft(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#F4F8F6] hover:bg-[#EAF2EE] text-xs font-semibold text-[#4C6158] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  {draft.id ? 'Save Profile & Privileges' : 'Create Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick PIN Reset Modal */}
      {pinResetTarget && (
        <div className="fixed inset-0 z-50 bg-[#17231E]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-[#D5E2DC] w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 pine-gradient text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-sm">
                <KeyRound className="w-4 h-4 text-[#4A9477]" />
                Reset PIN — {pinResetTarget.name}
              </div>
              <button
                type="button"
                onClick={() => setPinResetTarget(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#C9E0D3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPinReset} className="p-5 space-y-4">
              {pinResetError && (
                <div className="rounded-lg bg-[#FCEBEC] px-3 py-2 text-xs font-semibold text-[#C0322B]">
                  {pinResetError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#4C6158] mb-1">
                  New 4-Digit PIN
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    autoFocus
                    value={newPinValue}
                    onChange={(e) => {
                      setNewPinValue(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setPinResetError('');
                    }}
                    placeholder="e.g. 4829"
                    className="flex-1 rounded-xl border border-[#D5E2DC] px-3.5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] focus:outline-none focus:border-[#2E6F56]"
                  />
                  <button
                    type="button"
                    onClick={() => setNewPinValue(generateRandomPin())}
                    title="Generate random PIN"
                    className="p-2.5 rounded-xl bg-[#EAF2EE] hover:bg-[#D5E2DC] text-[#2E6F56] cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#D5E2DC]">
                <button
                  type="button"
                  onClick={() => setPinResetTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-[#F4F8F6] text-xs font-semibold text-[#4C6158] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2E6F56] hover:bg-[#235844] text-white text-xs font-semibold cursor-pointer"
                >
                  Update PIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
