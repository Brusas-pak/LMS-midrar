'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** A <details> that starts closed, and is closed again when the person leaves the page and comes back to it. */
export function Fold({ className, children }: { className?: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = box.current;
    // Next keeps a page we left in memory as it was, so it is folded on the way out.
    return () => {
      if (el) el.open = false;
    };
  }, []);
  return <details ref={box} className={className}>{children}</details>;
}
