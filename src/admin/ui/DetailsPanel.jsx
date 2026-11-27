import React, { useEffect, useRef } from 'react';

// The box that opens under a table for one row (see RowToggle). The table scrolls on its own, so
// the box may open out of sight: it brings itself into view whenever `focusKey` changes.
export default function DetailsPanel({ title, focusKey, children, className = '' }) {
  const boxRef = useRef(null);
  useEffect(() => {
    boxRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey]);
  return (
    <div ref={boxRef} className={`mt-4 rounded-[16px] border border-[#DCDCDC]/60 p-4 ${className}`} aria-live="polite">
      <p className="text-sm font-bold text-[#414141]">{title}</p>
      {children}
    </div>
  );
}
