import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, ShieldCheck, UserCheck } from 'lucide-react';
import { workspaceData, type QuizScoreRecord } from '../data/dataLoader';
import { getEffectivePermissions } from '../data/permissions';
import type { BranchId, StaffSignOff, UserProfile } from '../types';

interface StaffSignOffModuleProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  signOffs: StaffSignOff[];
  quizScores: Record<string, QuizScoreRecord>;
  onAddSignOff: (entry: StaffSignOff) => void;
  onVerifySignOff: (id: string, managerName: string) => void;
}

export function StaffSignOffModule({
  activeBranch,
  activeProfile,
  signOffs,
  quizScores,
  onAddSignOff,
  onVerifySignOff,
}: StaffSignOffModuleProps) {
  const [staffName, setStaffName] = useState(activeProfile.name);
  const [role, setRole] = useState(activeProfile.jobTitle || activeProfile.role);
  const [agreed, setAgreed] = useState(false);
  const [submittedBanner, setSubmittedBanner] = useState(false);

  useEffect(() => {
    setStaffName(activeProfile.name);
    setRole(activeProfile.jobTitle || activeProfile.role);
  }, [activeProfile.id, activeProfile.name, activeProfile.jobTitle, activeProfile.role]);

  const canManage = getEffectivePermissions(activeProfile).hs_verify_signoff;
  const passedSections = Object.values(quizScores)
    .filter((q) => q.passed)
    .map((q) => q.sectionId);

  const branchSignOffs = signOffs.filter((s) => s.branch === activeBranch);
  const qr = workspaceData.hs.quickRefByBranch[activeBranch];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!staffName.trim() || !agreed) return;
    onAddSignOff({
      id: `so_${Date.now()}`,
      staffName: staffName.trim(),
      role: role.trim() || 'Team Member',
      branch: activeBranch,
      handbookVersion: 'v3.0 (2026)',
      sectionsPassed: passedSections,
      declaredAt: new Date().toISOString(),
    });
    setAgreed(false);
    setSubmittedBanner(true);
    setTimeout(() => setSubmittedBanner(false), 4000);
  }

  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-[#2E6F56]">
          Due Diligence &amp; Induction Compliance · {activeBranch}
        </div>
        <h1 className="text-2xl font-bold text-[#17221D] mt-0.5">
          Staff Handbook &amp; Safety Sign-Off
        </h1>
        <p className="text-xs text-[#4C6158] mt-1">
          Digital induction declaration for {qr.premises}. Replaces loose paper forms while staying EHO-auditable.
        </p>
      </div>

      {/* Staff Declaration Form */}
      <form onSubmit={handleSubmit} className="card-stb p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-[#17221D]">
          <ClipboardCheck className="w-4 h-4 text-[#2E6F56]" />
          Employee Food Hygiene &amp; Safety Declaration
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#4C6158] mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              className="w-full rounded-xl border border-[#D5E2DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#2E6F56]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#4C6158] mb-1">
              Job Role
            </label>
            <input
              type="text"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g. Barista / Kitchen Staff / Supervisor"
              className="w-full rounded-xl border border-[#D5E2DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#2E6F56]"
            />
          </div>
        </div>

        <div className="rounded-xl bg-[#F4F8F6] border border-[#D5E2DC] p-4 text-xs text-[#17221D] space-y-2 leading-relaxed">
          <p className="font-semibold">By submitting this declaration, I confirm that:</p>
          <ul className="list-disc pl-4 space-y-1 text-[#4C6158]">
            <li>
              I have received, read, and understood the <strong>Spill The Beans Food Hygiene &amp; Safety Staff Handbook (v3.0)</strong> for {activeBranch}.
            </li>
            <li>
              I know my duties under FSS CookSafe HACCP procedures, including honest AM/PM temperature logging, cross-contamination controls, and checking the Allergen Folder before serving allergy orders.
            </li>
            <li>
              I will report any vomiting, diarrhoea (48-hour symptom-free rule), skin infections, pest signs, or broken equipment to the Café Manager immediately.
            </li>
          </ul>
        </div>

        <label className="flex items-start gap-2.5 text-xs font-medium text-[#17221D] cursor-pointer">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 accent-[#2E6F56] w-4 h-4 shrink-0"
          />
          <span>
            I confirm this digital declaration is true and accurate ({passedSections.length}/
            {workspaceData.hs.manuals.length} section quizzes passed so far).
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!agreed || !staffName.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2E6F56] hover:bg-[#235844] disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            Record Digital Sign-Off
          </button>
          {submittedBanner && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#147852]">
              <CheckCircle2 className="w-4 h-4" /> Sign-off recorded for {activeBranch}!
            </span>
          )}
        </div>
      </form>

      {/* Compliance Register */}
      <div className="card-stb overflow-hidden">
        <div className="px-5 py-3.5 bg-[#1C2B25] text-white flex items-center justify-between">
          <span className="text-sm font-semibold">
            {activeBranch} Staff Sign-Off Register
          </span>
          <span className="text-xs text-[#B4DEC9]">{branchSignOffs.length} record(s)</span>
        </div>

        {branchSignOffs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4C6158]">
            No digital staff sign-offs recorded for {activeBranch} yet. Submit the form above to add the first entry.
          </div>
        ) : (
          <div className="divide-y divide-[#EAF2EE]">
            {branchSignOffs.map((entry) => (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold text-sm text-[#17221D]">{entry.staffName}</div>
                  <div className="text-[#4C6158] mt-0.5">
                    {entry.role} · Handbook {entry.handbookVersion} · Quizzes passed:{' '}
                    <strong>{entry.sectionsPassed.length}</strong> · Signed{' '}
                    {new Date(entry.declaredAt).toLocaleString('en-GB')}
                  </div>
                </div>
                {entry.verifiedByManager ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F5EE] text-[#147852] font-semibold self-start sm:self-center">
                    <ShieldCheck className="w-3.5 h-3.5" /> Verified by {entry.verifiedByManager}
                  </span>
                ) : canManage ? (
                  <button
                    type="button"
                    onClick={() => onVerifySignOff(entry.id, activeProfile.name)}
                    className="px-3 py-1.5 rounded-xl bg-[#EAF2EE] hover:bg-[#2E6F56] hover:text-white text-[#2E6F56] font-semibold transition cursor-pointer self-start sm:self-center"
                  >
                    Manager Verify
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-[#FEF4E2] text-[#B86E08] font-medium self-start sm:self-center">
                    Pending Manager Check
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
