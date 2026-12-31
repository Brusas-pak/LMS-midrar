import { Suspense } from 'react';
import { CalendarCheck, ChevronDown, Clock, Lock, MessageCircle, Users, Video } from 'lucide-react';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { COUNSELING_FAQS, COUNSELING_TYPES } from '@/lib/counseling';
import { publicInstructors } from '@/lib/instructors';
import { InstructorCard } from '@/components/InstructorCard';
import { PublicFooter, PublicHeader } from '../PublicFrame';
import { CounselingForm } from './CounselingForm';
import { TypeCards } from './TypeCards';

export const metadata = { title: 'Islamic counseling', description: 'Private Islamic counseling with qualified counsellors, online or in person.' };

const PROMISES = [
  [Lock, '100% confidential'],
  [Users, 'Qualified counsellors'],
  [Video, 'In person & online'],
  [Clock, 'Flexible timings'],
] as const;

const STEPS = [
  ['Book a session', 'Fill the short form and choose your counsellor and time.'],
  ['Receive confirmation', 'We reply on WhatsApp and confirm your appointment.'],
  ['Join your session', 'Online or in person, whichever feels right for you.'],
  ['Get guidance', 'Caring, practical guidance for exactly what you are facing.'],
];

async function Counsellors() {
  const all = await publicInstructors();
  const rows = await query<{ id: string }>('SELECT id FROM instructors WHERE counsellor AND visible AND NOT archived');
  const ids = new Set(rows.map((r) => Number(r.id)));
  return all.filter((t) => ids.has(t.id));
}

/** The counsellors' faces beside the first words. */
async function Faces() {
  const list = (await Counsellors()).filter((t) => t.hasPhoto).slice(0, 4);
  if (!list.length) return null;
  return (
    <ul className="grid grid-cols-4 gap-2 sm:gap-3 lg:grid-cols-2">
      {list.map((t) => (
        <li key={t.id} className="relative overflow-hidden rounded-2xl bg-white/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/instructor/${t.id}`} alt={t.name} className="aspect-square w-full object-cover object-top" />
          <span className="absolute inset-x-0 bottom-0 hidden bg-[linear-gradient(to_top,rgba(20,14,10,0.9),transparent)] px-3 pb-2.5 pt-8 text-sm font-bold lg:block">{t.name}</span>
        </li>
      ))}
    </ul>
  );
}

async function BookingForm() {
  const counsellors = await Counsellors();
  return <CounselingForm counsellors={counsellors.map((c) => ({ id: c.id, name: c.name }))} />;
}

async function OurCounsellors() {
  const counsellors = await Counsellors();
  if (!counsellors.length) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
      <h2 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Our counsellors</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {counsellors.map((t) => (
          <li key={t.id}>
            <InstructorCard t={t} showCourses={false} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CounselingPage() {
  const whatsapp = `https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent('Assalam u alaikum, I would like to book a counseling session.')}`;
  return (
    <div className="min-h-svh overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div>
              <p className="text-sm font-bold text-brand">Islamic counseling</p>
              <h1 className="mt-2 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">We are here, whenever you are ready.</h1>
              <p className="mt-4 max-w-2xl text-white/75">
                Honest conversation, grounded in the Quran and Sunnah, with counsellors who have walked alongside hundreds through marriage,
                family, grief, mental health and faith.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a href="#book" className="btn-primary min-h-12 px-6 text-base font-bold"><CalendarCheck size={18} /> Book a session</a>
                <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="tap inline-flex min-h-12 items-center gap-2 rounded-full border border-white/25 px-5 font-semibold hover:border-brand hover:text-brand">
                  <MessageCircle size={18} /> Ask on WhatsApp
                </a>
              </div>
            </div>
            <Suspense fallback={<div className="aspect-[4/1] rounded-2xl bg-white/5 lg:aspect-square" />}>
              <Faces />
            </Suspense>
          </div>
          <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-x-4 gap-y-3 px-4 pb-10 text-sm font-semibold sm:grid-cols-4 sm:px-6">
            {PROMISES.map(([Icon, label]) => (
              <li key={label} className="flex min-w-0 items-center gap-2">
                <Icon size={17} className="shrink-0 text-brand" /> <span className="min-w-0">{label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">What we help with</h2>
          <p className="mb-6 mt-1 text-muted">Choose one of the {COUNSELING_TYPES.length} to start your request.</p>
          <TypeCards />
        </section>

        <div id="book" className="mx-auto grid max-w-6xl scroll-mt-24 gap-10 px-4 pb-14 sm:px-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="card p-5 sm:p-6">
            <h2 className="text-2xl font-bold tracking-tight">Request your appointment</h2>
            <p className="mb-5 mt-1 text-sm text-muted">It takes under a minute. We will confirm your time on WhatsApp.</p>
            <Suspense fallback={<div className="grid h-[34rem] place-items-center"><CalendarCheck className="text-brand" /></div>}>
              <BookingForm />
            </Suspense>
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
            <ol className="mt-5 space-y-5">
              {STEPS.map(([h, p], i) => (
                <li key={h} className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-[#1d1b19]">{i + 1}</span>
                  <div>
                    <p className="font-semibold">{h}</p>
                    <p className="text-sm text-muted">{p}</p>
                  </div>
                </li>
              ))}
            </ol>
            <figure className="mt-10 rounded-2xl bg-brand-soft p-5 sm:p-6">
              <p lang="ar" dir="rtl" className="text-2xl leading-loose [font-family:var(--font-urdu)]">ضَاقَتْ عَلَيْهِمُ الْأَرْضُ بِمَا رَحُبَتْ</p>
              <blockquote className="mt-2 font-semibold">“The earth, despite its vastness, closed in on them.”</blockquote>
              <figcaption className="text-sm text-muted">Surah At-Tawbah 9:118</figcaption>
              <p className="mt-3 text-sm">Companions of the Prophet ﷺ felt this weight too. Your grief is real, and you do not have to carry it alone.</p>
            </figure>
          </div>
        </div>

        <Suspense fallback={null}>
          <OurCounsellors />
        </Suspense>

        <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
          <h2 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">Questions before you book</h2>
          <div className="space-y-3">
            {COUNSELING_FAQS.map(([q, a]) => (
              <details key={q} className="card group p-0 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 font-semibold">
                  {q}
                  <ChevronDown size={18} className="shrink-0 text-brand transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted">
            Something else? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-dark hover:underline">Ask us on WhatsApp</a>
          </p>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
