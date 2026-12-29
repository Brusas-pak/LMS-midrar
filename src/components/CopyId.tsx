'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** A request's number with a copy button, for a message to the office or a search. */
export function CopyId({ id, className = '' }: { id: string; className?: string }) {
  const [done, setDone] = useState<'' | 'yes' | 'no'>('');
  return (
    <button
      type="button"
      aria-label={`Copy ${id}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(id);
          setDone('yes');
        } catch {
          setDone('no'); // the number is selectable: it can still be copied by hand
        }
        setTimeout(() => setDone(''), 1600);
      }}
      className={`copy-id inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-paper px-2.5 text-xs font-semibold tabular-nums text-ink transition hover:border-brand active:scale-95 ${className}`}
    >
      <span className="select-text">{id}</span>
      {done === 'yes' ? <Check size={13} className="text-emerald-700" /> : <Copy size={13} className="text-muted" />}
      <span role="status" className={done ? 'text-muted' : 'sr-only'}>{done === 'yes' ? 'Copied' : done === 'no' ? 'Hold to copy' : ''}</span>
    </button>
  );
}
