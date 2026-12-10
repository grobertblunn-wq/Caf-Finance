interface BrandLogoProps {
  compact?: boolean;
  subtitle?: string;
}

export function BrandLogo({ compact = false, subtitle }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="w-10 h-10 rounded-xl bg-[#2E6F56] border border-[#4A9477]/60 flex items-center justify-center shrink-0 shadow-sm">
        <svg viewBox="0 0 64 64" className="w-6 h-6" aria-hidden="true">
          <path
            d="M12 24 H44 V38 C44 46 37 52 28 52 C19 52 12 46 12 38 Z"
            fill="#F2F6F4"
          />
          <path
            d="M44 28 H50 C54 28 57 31 57 35 C57 39 54 42 50 42 H44"
            fill="none"
            stroke="#F2F6F4"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <rect x="9" y="54" width="38" height="4" rx="2" fill="#B4DEC9" />
          <path d="M28 20 C28 11 35 6 42 6 C42 14 36 20 28 20 Z" fill="#B4DEC9" />
          <path d="M27 20 C27 13 21 9 15 9 C15 16 20 20 27 20 Z" fill="#D7EFE3" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0">
          <div className="text-[15px] font-bold tracking-tight text-white leading-tight truncate">
            Spill The Beans
          </div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#B4DEC9] truncate">
            {subtitle || 'Glasgow'}
          </div>
        </div>
      )}
    </div>
  );
}
