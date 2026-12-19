'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, Clock, PlayCircle, Radio, X } from 'lucide-react';
import { CoverImage } from './HomeCourses';

export type PopupSlide = {
  id: number; course: string; title: string; desc: string; start: string; startIso: string | null; hasCover: boolean;
  duration: string; sessions: number | null; live: boolean;
};

/**
 * Announces coming-soon batches. It waits a moment, shows on every visit to the home page and again 10 minutes after it was closed, closes with
 * Esc, a click outside or "No thanks", and slides between batches slowly (not at all for reduced motion).
 */
export function HomePopup({ slides }: { slides: PopupSlide[] }) {
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  const [round, setRound] = useState(0); // each opening, so the timer below restarts after a close

  // Opens a moment after the page is shown: on every visit to the home page (also when coming back from
  // another page), and again 10 minutes after the visitor closed it while staying on the page.
  // Next keeps the page alive (with its state) when the visitor goes to another page and comes back.
  // Effects with no inputs run again each time the page is shown, so this marks a fresh visit.
  const freshVisit = useRef(true);
  useEffect(() => {
    freshVisit.current = true;
  }, []);

  useEffect(() => {
    if (open) return;
    const soon = round === 0 || freshVisit.current;
    freshVisit.current = false;
    const t = setTimeout(
      () => {
        setOpenedAt(Date.now());
        setI(0);
        setOpen(true);
      },
      soon ? 1500 : 10 * 60_000
    );
    return () => clearTimeout(t);
  }, [open, round]);

  const close = () => {
    setOpen(false);
    setRound((r) => r + 1);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!open || n < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 7000);
    return () => clearInterval(t);
  }, [open, n, paused]);

  if (!open) return null;
  const s = slides[i];
  return (
    <div className="rise fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={close} role="dialog" aria-modal="true" aria-label="Coming soon">
      <div className="relative w-full max-w-3xl" onClick={(e) => e.stopPropagation()} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <button type="button" onClick={close} aria-label="Close" className="absolute -top-10 right-0 grid h-9 w-9 place-items-center rounded-full text-brand hover:text-white">
          <X size={24} />
        </button>
        <div key={s.id} className="rise grid overflow-hidden rounded-2xl bg-surface shadow-2xl md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {s.hasCover ? (
            // The whole picture, never cropped: a blurred copy fills the space around it.
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-night md:aspect-auto md:min-h-72">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/cover/${s.id}`} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-xl" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/cover/${s.id}`} alt={s.course} className="absolute inset-0 h-full w-full object-contain" />
            </div>
          ) : (
            <CoverImage b={{ id: s.id, course: s.course, hasCover: s.hasCover }} className="aspect-[16/10] w-full md:aspect-auto md:h-full" />
          )}
          <div className="flex flex-col justify-center p-6 sm:p-8">
            <span className="mb-3 self-start rounded-full bg-brand-soft px-3 py-0.5 text-xs font-semibold text-brand-dark">Coming soon</span>
            <h2 className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{s.course}</h2>
            <p className="text-muted">{s.title}</p>
            {s.desc && <p className="mt-3 text-sm text-muted">{s.desc}</p>}
            <ul className="mt-4 space-y-1.5 text-sm">
              <li className="flex items-center gap-2">
                <CalendarDays size={15} className="text-brand" />
                {s.start && s.startIso && Date.parse(`${s.startIso}T23:59:59+05:00`) > openedAt ? `Starts ${s.start}` : 'Admissions open · starting soon'}
              </li>
              {s.duration && <li className="flex items-center gap-2"><Clock size={15} className="text-brand" /> {s.duration}</li>}
              {s.sessions && <li className="flex items-center gap-2"><PlayCircle size={15} className="text-brand" /> {s.sessions} sessions</li>}
              <li className="flex items-center gap-2"><Radio size={15} className="text-brand" /> {s.live ? 'Live online classes' : 'Recorded classes'}</li>
            </ul>
            <Link href={`/courses/${s.id}`} onClick={close} className="btn-primary mt-6 self-start rounded-full px-6 py-2.5">
              Enroll now
            </Link>
            {n > 1 && (
              <div className="mt-6 flex gap-1.5">
                {slides.map((x, k) => (
                  <button
                    key={x.id}
                    type="button"
                    aria-label={`Show ${x.course}`}
                    onClick={() => setI(k)}
                    className={`h-2 rounded-full transition-all ${k === i ? 'w-6 bg-brand' : 'w-2 bg-line'}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        <button type="button" onClick={close} className="mx-auto mt-4 block text-sm text-white/80 hover:text-white">
          No thanks, I&apos;m not interested
        </button>
      </div>
    </div>
  );
}
