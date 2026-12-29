'use client';

import { useEffect, useRef, useState } from 'react';
import { onAsk, type Ask } from '@/lib/removeRow';

/** "Delete this?" for the whole staff panel. The bin opens its lid while it asks. */
export function RemoveAsk() {
  const [a, setA] = useState<(Ask & { answer: (yes: boolean) => void }) | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => onAsk((x) => setA(x)), []);
  useEffect(() => {
    const d = box.current;
    if (a && d && !d.open) d.showModal();
  }, [a]);
  if (!a) return null;
  return (
    <dialog
      ref={box}
      className="class-dialog"
      data-size="s"
      role="alertdialog"
      aria-labelledby="rm-h"
      aria-describedby="rm-t"
      onCancel={(e) => {
        e.preventDefault();
        a.answer(false);
      }}
      onClick={(e) => e.target === e.currentTarget && a.answer(false)}
    >
      <div className="flex w-full flex-col items-center p-7 text-center">
        <span className="grid h-18 w-18 place-items-center rounded-full bg-red-50 text-red-600">
          <svg viewBox="0 0 32 32" width="36" height="36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <g className="bin-lid"><path d="M6 9h20M13 9V6.5A1.5 1.5 0 0 1 14.5 5h3A1.5 1.5 0 0 1 19 6.5V9" /></g>
            <path d="M8.5 9l1.2 16a2 2 0 0 0 2 1.9h8.600a2 2 0 0 0 2-1.900L23.500 9M13.500 14l.4 8M18.500 14l-.4 8" />
          </svg>
        </span>
        <h2 id="rm-h" dir="auto" className="mt-4 max-w-full break-words text-xl font-bold tracking-tight">{a.title}</h2>
        <p id="rm-t" className="mt-2 text-[15px] leading-relaxed text-muted">{a.text}</p>
        <div className="mt-6 flex w-full gap-3">
          <button type="button" autoFocus className="btn-ghost min-h-12 flex-1 justify-center" onClick={() => a.answer(false)}>Keep it</button>
          <button type="button" className="min-h-12 flex-1 rounded-xl bg-[#d9363e] px-5 font-semibold text-white transition hover:bg-[#c22c34] active:scale-[0.98]" onClick={() => a.answer(true)}>{a.word ?? 'Delete'}</button>
        </div>
      </div>
    </dialog>
  );
}
