'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock, PlayCircle, Radio } from 'lucide-react';
import { CoverImage } from './HomeCourses';

export type PromoSlide = {
  id: number; course: string; title: string; programme: string; desc: string; start: string; comingSoon: boolean;
  hasCover: boolean; duration: string; sessions: number | null; live: boolean;
};

// Deep backgrounds in the spirit of almidrar.com's course banners; picked from the batch id so each keeps its colour.
const THEMES = [
  'from-[#0b6b5d] to-[#06433a]', // teal
  'from-[#7a1f1f] to-[#3d0d0d]', // maroon
  'from-[#1e3a8a] to-[#0f1d4a]', // indigo
  'from-[#9a4a12] to-[#4a2208]', // burnt orange
  'from-[#1d1b19] to-[#3a2c1e]', // ink
];

/** Course promotion banner at the top of the home page, built from published and coming-soon batches. */
export function HeroPromo({ slides }: { slides: PromoSlide[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = slides.length;
  useEffect(() => {
    if (n < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 7000);
    return () => clearInterval(t);
  }, [n, paused]);
  const s = slides[i];

  return (
    <section
      className={`relative overflow-hidden bg-gradient-to-br ${THEMES[s.id % THEMES.length]} text-white transition-colors duration-700`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
    >
      {/* soft geometric pattern and light */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]" aria-hidden="true">
        <defs>
          <pattern id="hero-star" width="56" height="56" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#fff" strokeWidth="1.2">
              <rect x="14" y="14" width="28" height="28" />
              <rect x="14" y="14" width="28" height="28" transform="rotate(45 28 28)" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hero-star)" />
      </svg>
      <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-white/10 blur-3xl" />

      <div key={s.id} className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:py-20">
        <div className="rise">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider">
            <span className={`h-1.5 w-1.5 rounded-full ${s.comingSoon ? 'bg-amber-300' : 'bg-emerald-300'}`} />
            {s.comingSoon ? 'Admissions open · Coming soon' : s.programme}
          </p>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">{s.course}</h1>
          <p className="mt-2 text-xl font-semibold text-amber-300 sm:text-2xl">{s.title}</p>
          {s.desc && <p className="mt-4 max-w-xl text-base text-white/80 sm:text-lg">{s.desc}</p>}
          <div className="mt-6 flex flex-wrap gap-2">
            <Pill icon={<Radio size={14} />}>{s.live ? 'Live online' : 'Recorded'}</Pill>
            {s.start && <Pill icon={<CalendarDays size={14} />}>Starts {s.start}</Pill>}
            {s.sessions && <Pill icon={<PlayCircle size={14} />}>{s.sessions} sessions</Pill>}
            {s.duration && <Pill icon={<Clock size={14} />}>{s.duration}</Pill>}
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={`/courses/${s.id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-6 py-3 font-bold text-night shadow-[0_5px_0_#b45309] transition hover:-translate-y-0.5 hover:bg-amber-200 active:translate-y-0.5 active:shadow-[0_2px_0_#b45309]"
            >
              Enroll now <ArrowRight size={17} />
            </Link>
            <Link href="/#courses" className="inline-flex items-center rounded-xl border border-white/40 px-6 py-3 font-semibold transition hover:bg-white/10">
              All courses
            </Link>
          </div>
        </div>

        <div className="rise relative mx-auto w-full max-w-md lg:max-w-none">
          <div className="absolute -inset-3 rotate-3 rounded-[1.75rem] bg-white/10" />
          <div className="relative -rotate-2 overflow-hidden rounded-2xl border-4 border-white/90 shadow-2xl transition duration-500 hover:rotate-0">
            <CoverImage b={{ id: s.id, course: s.course, hasCover: s.hasCover }} className="aspect-[16/10] w-full" />
          </div>
        </div>
      </div>

      {n > 1 && (
        <>
          <button type="button" aria-label="Previous" onClick={() => setI((x) => (x - 1 + n) % n)} className="absolute left-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/15 transition hover:bg-white/30 md:grid">
            <ChevronLeft size={20} />
          </button>
          <button type="button" aria-label="Next" onClick={() => setI((x) => (x + 1) % n)} className="absolute right-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/15 transition hover:bg-white/30 md:grid">
            <ChevronRight size={20} />
          </button>
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-1.5">
            {slides.map((x, k) => (
              <button key={x.id} type="button" aria-label={`Show ${x.course}`} onClick={() => setI(k)} className={`h-2 rounded-full transition-all ${k === i ? 'w-7 bg-amber-300' : 'w-2 bg-white/50'}`} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Pill({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/35 bg-white/5 px-3.5 py-1.5 text-sm font-semibold">
      {icon} {children}
    </span>
  );
}
