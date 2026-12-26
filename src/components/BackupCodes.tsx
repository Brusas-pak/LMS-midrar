'use client';

import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

/** The one-time codes, shown once: copy or save as a text file. */
export function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `Al Midrar LMS backup codes\nEach code works once, when you do not have your phone.\n\n${codes.join('\n')}\n`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {}
  };
  const save = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'almidrar-lms-backup-codes.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-line bg-paper p-4 text-center font-mono text-[15px] font-semibold tracking-wide">
        {codes.map((c) => <li key={c}>{c}</li>)}
      </ul>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={copy} className="btn-ghost min-h-11 flex-1 justify-center border border-line" aria-live="polite">{copied ? <><Check size={17} /> Copied</> : <><Copy size={17} /> Copy</>}</button>
        <button type="button" onClick={save} className="btn-ghost site-only min-h-11 flex-1 justify-center border border-line"><Download size={17} /> Save</button>
      </div>
    </div>
  );
}
