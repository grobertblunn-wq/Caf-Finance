import { useEffect, useState } from 'react';

interface NumCellProps {
  value: number;
  onChange: (next: number) => void;
  placeholder?: string;
  step?: string;
  integer?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Editable spreadsheet numeric cell styled with Spill The Beans soft #EEF5FF highlight.
 */
export function NumCell({
  value,
  onChange,
  placeholder = '—',
  step = '0.01',
  integer = false,
  className = '',
  ariaLabel,
}: NumCellProps) {
  const [text, setText] = useState<string>(() => (value === 0 ? '' : String(value)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(value === 0 ? '' : String(value));
    }
  }, [value, focused]);

  return (
    <input
      type="number"
      inputMode="decimal"
      step={integer ? '1' : step}
      aria-label={ariaLabel}
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const n = parseFloat(text);
        if (!Number.isFinite(n) || n === 0) {
          setText('');
          onChange(0);
        } else {
          const clean = integer ? Math.round(n) : Math.round(n * 100) / 100;
          setText(String(clean));
          onChange(clean);
        }
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const n = parseFloat(raw);
        if (raw.trim() === '') {
          onChange(0);
        } else if (Number.isFinite(n)) {
          onChange(integer ? Math.round(n) : n);
        }
      }}
      className={`w-full min-w-[68px] text-right tabular-nums px-2 py-1.5 rounded-md bg-[#EEF5FF] border border-[#C4D9CE] text-xs font-medium text-[#17221D] placeholder:text-[#748A80]/60 focus:outline-none focus:border-[#2E6F56] focus:bg-white transition ${className}`}
    />
  );
}
