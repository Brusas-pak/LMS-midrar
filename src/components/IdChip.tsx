'use client';

import { useState } from 'react';

/** A small ID like "C-425" that copies itself, so the office can find the item again (Course Management > Find by ID). */
export function IdChip({ code, className = '' }: { code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={`ID ${code}: click to copy. Find it again in Course Management > Find by ID.`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.clipboard?.writeText(code).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        });
      }}
      className={`id-chip min-w-[4.25rem] shrink-0 text-center rounded-md border border-line bg-paper px-1.5 py-0.5 font-mono text-[11px] leading-none text-muted transition hover:border-brand/40 hover:text-brand-dark ${className}`}
    >
      {copied ? 'Copied' : code}
    </button>
  );
}
