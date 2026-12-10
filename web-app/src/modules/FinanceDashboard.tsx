import { useEffect, useRef, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import type { BranchId, UserProfile } from '../types';

interface FinanceDashboardProps {
  activeBranch: BranchId;
  activeProfile: UserProfile;
  initialTab?: string;
}

export function FinanceDashboard({
  activeBranch,
  activeProfile,
  initialTab,
}: FinanceDashboardProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loaded, setLoaded] = useState(false);

  const isOwner = activeProfile.tier === 'owner';
  const effectiveInitialTab = isOwner ? initialTab || 'pnl' : 'wdb';

  // Keep initial iframe src stable so switching tabs/personas syncs smoothly via postMessage
  const [iframeSrc] = useState(
    () =>
      `/business-dashboard.html?embed=1&tier=${encodeURIComponent(
        activeProfile.tier
      )}&profileId=${encodeURIComponent(activeProfile.id)}&tab=${encodeURIComponent(
        effectiveInitialTab
      )}`
  );

  function pushContextToFrame(tabOverride?: string) {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: 'stb-pwa-sync',
        tier: activeProfile.tier,
        profileId: activeProfile.id,
        branch: activeBranch,
        tab: tabOverride || (isOwner ? initialTab || '' : 'wdb'),
      },
      window.location.origin
    );
  }

  useEffect(() => {
    if (loaded) {
      pushContextToFrame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile.id, activeProfile.tier, activeBranch, initialTab, loaded]);

  return (
    <div className="relative flex flex-col w-full h-[calc(100dvh-118px)] md:h-screen bg-[#F2F6F4]">
      {!isOwner && (
        <div className="no-print shrink-0 bg-[#EAF2EE] border-b border-[#D5E2DC] px-4 py-1.5 text-xs text-[#2E6F56] font-medium flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            Manager Access ({activeProfile.name}) — showing permitted WDB Daily Ops &amp; Rota view
          </span>
          <span className="text-[11px] text-[#4C6158]">{activeBranch} Branch</span>
        </div>
      )}

      {!loaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#F2F6F4] text-[#4C6158] gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#2E6F56]" />
          <span className="text-xs font-semibold">Loading Business Dashboard…</span>
        </div>
      )}

      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title="Spill The Beans — Business Dashboard"
        onLoad={() => {
          setLoaded(true);
          // Push current persona/tab immediately once the embedded dashboard loads
          setTimeout(() => pushContextToFrame(effectiveInitialTab), 80);
        }}
        className="w-full flex-1 border-0 bg-[#F2F6F4]"
      />
    </div>
  );
}
