import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

const RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#78003F]/40';

// The first cell of a table row that opens its details under the table (Feedback sessions,
// simulator history). `open` marks the row whose details are showing.
export default function RowToggle({ open, onToggle, children }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`inline-flex items-start gap-1 text-left font-semibold text-[#78003F] hover:text-[#E64164] rounded-[4px] ${RING}`}
    >
      {open ? (
        <ChevronDown className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronRight className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      )}
      <span className="min-w-[120px]">{children}</span>
    </button>
  );
}
