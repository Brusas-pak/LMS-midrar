'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Radio } from 'lucide-react';
import { CoverImage } from './HomeCourses';

/** Shows the real number; if it starts out of view, it counts up from 0 when scrolled to. */
export function CountUp({ to, suffix = '' }: { to: number; suffix?: string }) {
  const [n, setN] = useState(to);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let hidden = false;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) {
        if (!hidden) setN(0);
        hidden = true;
        return;
      }
      io.disconnect();
      if (!hidden) return; // already on screen: keep the number as it is
      const start = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - start) / 1400);
        setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    io.observe(node);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to]);
  return <span ref={el}>{n.toLocaleString('en-US')}{suffix}</span>;
}

export type ScheduleItem = { id: number; course: string; batch: string; start: string | null; startLabel: string; upcoming: boolean; facts: string; price: string; hasCover: boolean };

/**
 * "Admissions open": a big card with the chosen batch (picture, details, countdown) beside the schedule.
 * Like almidrar.com, the card moves to the next batch every 5 seconds; picking a row shows that batch,
 * and hovering or focusing the section holds it still.
 */
export function Admissions({ items }: { items: ScheduleItem[] }) {
  const [tab, setTab] = useState<'all' | 'upcoming' | 'ongoing'>('all');
  // Worked out after load so it is right for the visitor's clock (the page itself may be cached).
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  }, []);
  const future = (i: ScheduleItem) => !!i.start && now !== null && Date.parse(i.start) > now;
  const shown = items.filter((i) => tab === 'all' || (tab === 'upcoming') === i.upcoming);
  const [picked, setPicked] = useState<number | null>(null);
  const [hold, setHold] = useState(false);
  const skip = useRef(0); // ticks to wait after a visitor picks a row or scrolls the list
  const list = useRef<HTMLUListElement>(null);
  const cur = shown.find((i) => i.id === picked) ?? shown.find((i) => i.upcoming && future(i)) ?? shown[0];

  useEffect(() => {
    if (hold || shown.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      if (skip.current > 0) {
        skip.current -= 1;
        return;
      }
      const at = Math.max(0, shown.findIndex((i) => i.id === cur?.id));
      const next = (at + 1) % shown.length;
      setPicked(shown[next].id);
      // Keep the chosen row in view inside the list; the page itself does not move.
      const ul = list.current;
      const li = ul?.children[next] as HTMLElement | undefined;
      if (ul && li) ul.scrollTo({ top: li.offsetTop - ul.offsetTop - ul.clientHeight / 3, behavior: 'smooth' });
    }, 5000);
    return () => clearInterval(t);
  }, [hold, shown, cur?.id]);

  const pick = (id: number) => {
    setPicked(id);
    skip.current = 2; // a visitor's choice stays about 15 seconds before it moves on
  };
  const countdown = cur ? cur.upcoming && future(cur) : false;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      {cur ? (
        <div key={cur.id} className="rise relative flex flex-col overflow-hidden rounded-3xl bg-night text-white">
          <div className="relative aspect-[16/8] w-full overflow-hidden bg-black/40">
            {cur.hasCover && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/cover/${cur.id}`} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl" />
            )}
            <CoverImage b={cur} className="absolute inset-0 h-full w-full !object-contain" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-night to-transparent" />
            <p className="absolute left-4 top-4 flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider">
              {cur.upcoming ? (
                <span className="rounded-full bg-amber-300 px-3 py-1 text-night">★ New course</span>
              ) : (
                <span className="rounded-full bg-emerald-400 px-3 py-1 text-night">● Classes running</span>
              )}
              <span className="rounded-full bg-black/50 px-3 py-1 backdrop-blur">{countdown ? `Starts ${cur.startLabel}` : cur.upcoming ? 'Admissions open' : 'Join the batch'}</span>
            </p>
          </div>
          <div className="relative flex flex-1 flex-col p-7 pt-2">
            <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
            <h3 className="relative text-3xl font-extrabold tracking-tight">{cur.course}</h3>
            <p className="relative text-white/70">{cur.batch}</p>
            {cur.facts && <p className="relative mt-2 text-sm text-white/85">{cur.facts}</p>}
            {countdown ? (
              <>
                <p className="relative mt-5 text-xs font-bold uppercase tracking-[0.2em] text-white/60">Classes start in</p>
                <Countdown to={cur.start!} />
              </>
            ) : (
              <p className="relative mt-5 rounded-xl bg-white/10 px-4 py-3 text-sm text-white/85">
                {cur.upcoming
                  ? 'New batch starting soon. Enroll now to reserve your seat; we will share the start date with you.'
                  : 'Classes are running now. Enroll and the office will add you to this batch.'}
              </p>
            )}
            <div className="relative mt-auto flex flex-wrap items-center gap-4 pt-6">
              {cur.price && <span className="text-3xl font-extrabold">{cur.price}</span>}
              <Link href={`/courses/${cur.id}`} className="inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold transition hover:-translate-y-0.5 hover:bg-brand-dark">
                Enroll now <ArrowRight size={16} />
              </Link>
            </div>
            {shown.length > 12 && (
              <p className="relative mt-5 text-xs font-semibold tabular-nums text-white/60" aria-hidden>
                {shown.findIndex((i) => i.id === cur.id) + 1} of {shown.length}
              </p>
            )}
            {shown.length > 1 && shown.length <= 12 && (
              <div className="relative mt-5 flex gap-1.5" aria-hidden>
                {shown.map((i) => (
                  <span key={i.id} className={`h-1.5 rounded-full transition-all ${i.id === cur.id ? 'w-6 bg-brand' : 'w-1.5 bg-white/30'}`} />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid place-items-center rounded-3xl border border-dashed border-line p-10 text-center text-muted">New batches will be announced here.</div>
      )}

      <div className="card rise p-5" style={{ animationDelay: '80ms' }}>
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold tracking-tight">Course schedule</p>
          <div className="flex rounded-full bg-paper p-1 text-xs font-bold uppercase">
            {(['all', 'upcoming', 'ongoing'] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 transition ${tab === t ? 'bg-surface text-brand-dark shadow' : 'text-muted'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        {/* About six rows show; the rest scroll inside, so the course card beside it never looks empty. */}
        <ul ref={list} onWheel={() => (skip.current = 2)} onTouchMove={() => (skip.current = 2)} className="mt-4 max-h-[26rem] divide-y divide-line overflow-y-auto overscroll-contain pr-1 lg:max-h-[31rem]">
          {shown.map((i) => {
            const d = i.start ? i.start.slice(0, 10).split('-').map(Number) : null; // [y, m, d] as the office set it
            const soon = i.upcoming && !future(i);
            return (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => pick(i.id)}
                  aria-pressed={cur?.id === i.id}
                  className={`group relative flex w-full items-center gap-4 rounded-xl px-2 py-3 text-left transition ${cur?.id === i.id ? 'bg-brand-soft/50' : 'hover:bg-paper'}`}
                >
                  {cur?.id === i.id && <span className="absolute inset-y-3 left-0 w-1 rounded-full bg-brand" />}
                  <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl text-center leading-none ${i.upcoming ? 'bg-brand-soft text-brand-dark' : 'bg-emerald-50 text-emerald-700'}`}>
                    {i.upcoming && d ? (
                      <span><span className="block text-xl font-extrabold">{d[2]}</span><span className="text-[10px] font-bold uppercase">{MONTHS[d[1] - 1]}</span></span>
                    ) : (
                      <span className="text-[10px] font-extrabold uppercase"><Radio size={16} className="mx-auto mb-0.5" />Live</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${cur?.id === i.id ? 'text-brand-dark' : 'group-hover:text-brand-dark'}`}>{i.course}</span>
                    <span className="block truncate text-xs text-muted">{[i.batch, i.facts].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    {i.price && <span className="block font-bold">{i.price}</span>}
                    <span className={`text-[11px] font-semibold ${i.upcoming ? 'text-brand-dark' : 'text-emerald-700'}`}>{!i.upcoming ? 'In progress' : soon ? 'Admissions open' : <DaysLeft to={i.start} />}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="py-6 text-center text-sm text-muted"><CalendarDays className="mx-auto mb-1" size={18} />Nothing here right now.</li>}
        </ul>
      </div>
    </div>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "37 days left" until a batch starts; worked out in the browser so it is right for the visitor's day. */
function DaysLeft({ to }: { to: string | null }) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => to && setDays(Math.ceil((new Date(to).getTime() - Date.now()) / 86400000));
    tick();
    const t = setInterval(tick, 3600000);
    return () => clearInterval(t);
  }, [to]);
  if (days === null) return <>Starting soon</>;
  if (days < 0) return <>Started</>;
  if (days === 0) return <>Starts today</>;
  return <>{days === 1 ? '1 day left' : `${days} days left`}</>;
}

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? 0 : Math.max(0, new Date(to).getTime() - now);
  const parts = [
    ['Days', Math.floor(left / 86400000)],
    ['Hours', Math.floor(left / 3600000) % 24],
    ['Mins', Math.floor(left / 60000) % 60],
    ['Secs', Math.floor(left / 1000) % 60],
  ] as const;
  return (
    <div className="relative mt-2 grid grid-cols-4 gap-2" aria-label="Time until classes start">
      {parts.map(([k, v]) => (
        <span key={k} className="rounded-xl bg-white/10 py-2 text-center">
          <span className="block text-2xl font-extrabold tabular-nums">{now === null ? '--' : String(v).padStart(2, '0')}</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">{k}</span>
        </span>
      ))}
    </div>
  );
}

/** A YouTube thumbnail that turns into the player when pressed (nothing loads from YouTube until then, except the picture). */
export function VideoCard({ id, title }: { id: string; title: string }) {
  const [play, setPlay] = useState(false);
  return (
    <figure className="group overflow-hidden rounded-2xl bg-night shadow-sm ring-1 ring-line">
      <div className="relative aspect-video">
        {play ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <button type="button" onClick={() => setPlay(true)} className="absolute inset-0" aria-label={`Play: ${title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
            <span className="absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-brand text-white shadow-lg shadow-black/30 transition group-hover:scale-110">
              <svg viewBox="0 0 24 24" className="ml-1 h-6 w-6 fill-current" aria-hidden><path d="M8 5v14l11-7z" /></svg>
            </span>
          </button>
        )}
      </div>
      <figcaption className="line-clamp-2 px-4 py-3 text-sm font-semibold text-white">{title}</figcaption>
    </figure>
  );
}

/** A learner's review, cut to a few lines with "Read more". */
export function ReviewText({ text, dark = false }: { text: string; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 260;
  return (
    <>
      <p className={`whitespace-pre-line text-sm leading-relaxed ${dark ? 'text-white/85' : 'text-muted'} ${open || !long ? '' : 'line-clamp-6'}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen(!open)} className={`mt-2 text-sm font-semibold hover:underline ${dark ? 'text-brand' : 'text-brand-dark'}`}>
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </>
  );
}

/**
 * A learner's video review: plays by itself without sound while on screen (stops when scrolled away, to save
 * data); a tap turns the sound on and shows the controls. Only then does the slider stop for it.
 */
export function ReviewVideo({ id, name }: { id: number; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [sound, setSound] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.5 }
    );
    io.observe(v);
    return () => io.disconnect();
  }, []);
  return (
    <div className="relative -mx-6 -mt-6 mb-4 aspect-video overflow-hidden rounded-t-2xl bg-night">
      <video
        ref={ref}
        src={`/api/review-video/${id}`}
        muted={!sound}
        loop={!sound}
        playsInline
        preload="metadata"
        controls={sound}
        data-playing={sound ? '' : undefined}
        aria-label={`${name}'s video review`}
        className="absolute inset-0 h-full w-full object-contain"
      />
      {!sound && (
        <button
          type="button"
          onClick={() => {
            setSound(true);
            const v = ref.current;
            if (v) {
              v.muted = false;
              v.currentTime = 0;
              v.play().catch(() => {});
            }
          }}
          className="group absolute inset-0"
          aria-label={`Play ${name}'s video review with sound`}
        >
          <span className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-xs font-semibold text-white transition group-hover:bg-brand">
            <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 8v8a4.5 4.5 0 002.5-4zM14 3.2v2.1a7 7 0 010 13.4v2.1a9 9 0 000-17.6z" /></svg>
            Tap for sound
          </span>
        </button>
      )}
    </div>
  );
}

/** Testimonials that slide by themselves (like almidrar.com), can be swiped, and stop while a visitor is reading or watching. */
export function TestimonialSlider({ children, every = 5000 }: { children: React.ReactNode[]; every?: number }) {
  const track = useRef<HTMLUListElement>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [hold, setHold] = useState(false);
  const holdUntil = useRef(0); // after a swipe, wait a little before sliding again
  const measure = () => {
    const el = track.current;
    if (!el) return;
    const n = Math.max(1, Math.round(el.scrollWidth / el.clientWidth));
    setPages(n);
    setPage(Math.min(n - 1, Math.round(el.scrollLeft / el.clientWidth)));
  };
  const go = (i: number) => {
    const el = track.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [children.length]);

  useEffect(() => {
    if (hold || pages < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      const el = track.current;
      if (!el || Date.now() < holdUntil.current || el.querySelector('video[data-playing]')) return; // swiping, or watching a video review
      const at = Math.round(el.scrollLeft / el.clientWidth);
      go(at + 1 >= pages ? 0 : at + 1);
    }, every);
    return () => clearInterval(t);
  }, [hold, pages, every]);

  return (
    <div
      data-paused={hold || undefined}
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onTouchStart={() => (holdUntil.current = Date.now() + 10000)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
    >
      <ul ref={track} onScroll={measure} className="flex snap-x snap-mandatory items-stretch gap-5 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {children}
      </ul>
      {pages > 10 && <p className="mt-5 text-center text-sm font-bold text-white">{page + 1} / {pages}</p>}
      {pages > 1 && pages <= 10 && (
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {Array.from({ length: pages }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Show testimonials ${i + 1}`}
              aria-current={i === page}
              onClick={() => go(i)}
              className={`h-3 rounded-full border-2 border-white transition-all ${i === page ? 'w-7 bg-white' : 'w-3 bg-transparent'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** A student's short upright video. Nothing is downloaded but its picture until it is tapped. */
export function VoiceVideo({ id, course, poster }: { id: number; course: string; poster: boolean }) {
  const [on, setOn] = useState(false);
  const label = course ? `Student of ${course}` : 'Student';
  return (
    <figure className="w-[min(13rem,60vw)] shrink-0 snap-start">
      <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-night shadow-xl shadow-black/15">
        {on ? (
          <video src={`/api/voice/${id}`} poster={poster ? `/api/voice/${id}?poster=1` : undefined} controls autoPlay playsInline aria-label={`${label}: video feedback`} className="absolute inset-0 h-full w-full object-contain" />
        ) : (
          <button type="button" onClick={() => setOn(true)} aria-label={`Play video feedback. ${label}`} className="group absolute inset-0">
            {poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/voice/${id}?poster=1`} alt="" loading="lazy" className="h-full w-full object-cover" />
            )}
            <span className="absolute inset-0 grid place-items-center bg-black/20">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-white text-night shadow-lg transition group-hover:bg-brand">
                <svg viewBox="0 0 24 24" className="ml-1 h-6 w-6 fill-current" aria-hidden><path d="M7 4v16l13-8z" /></svg>
              </span>
            </span>
          </button>
        )}
      </div>
      {course && <figcaption className="mt-2 truncate text-sm font-semibold">{course}</figcaption>}
    </figure>
  );
}
