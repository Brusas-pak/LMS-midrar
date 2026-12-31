'use client';

import { useEffect, useRef } from 'react';
import { NotebookPen, X } from 'lucide-react';
import { NotePad } from './NotePad';

/**
 * Notes of the class that is on: a round button while the class is small, and the card it opens. The page and the class
 * behind stay usable (it is not a modal window). The phone's Back button closes the card first (AppBack).
 */
export function NotesBubble({ me, id, title, place, bubble = true, open, onOpen }: {
  me: number; id: number; title: string;
  /** strip = above the "You are in the class" strip, page = that page itself, dock = the free corner, beside = next to the small class window */
  place: 'strip' | 'page' | 'dock' | 'beside';
  bubble?: boolean; open: boolean; onOpen: (open: boolean) => void;
}) {
  const card = useRef<HTMLElement>(null);

  // A phone's keyboard covers the page: the card uses the part that is still seen.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const fit = () => {
      const el = card.current;
      if (!el) return;
      const keys = vv.scale < 1.05 && Math.max(window.innerHeight, document.documentElement.clientHeight) - vv.height > 120;
      el.style.setProperty('--vh', `${vv.height}px`);
      el.style.setProperty('--vt', `${vv.offsetTop}px`);
      if (keys) el.dataset.keys = '1';
      else delete el.dataset.keys;
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [open]);

  if (!open)
    return bubble ? (
      <button type="button" className="note-bubble" data-place={place} aria-label="Write class notes" title="Write class notes" onClick={() => onOpen(true)}>
        <NotebookPen size={24} />
        <span>Notes</span>
      </button>
    ) : null;
  return (
    <section
      ref={card}
      className="note-card"
      data-place={place}
      role="dialog"
      aria-label="Class notes"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onOpen(false);
      }}
    >
      <header>
        <span className="note-ic"><NotebookPen size={19} /></span>
        <div className="min-w-0 flex-1">
          <h2>My class notes</h2>
          <p dir="auto">{title}</p>
        </div>
        <button type="button" data-note-close aria-label="Close notes" onClick={() => onOpen(false)}><X size={19} /></button>
      </header>
      <NotePad me={me} id={id} focus />
    </section>
  );
}
