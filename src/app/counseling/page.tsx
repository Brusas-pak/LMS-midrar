import { Suspense } from 'react';
import { CalendarCheck, Clock, Lock, MessageCircle, Users, Video } from 'lucide-react';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { COUNSELING_TYPES } from '@/lib/counseling';
import { publicInstructors } from '@/lib/instructors';
import { InstructorCard } from '@/components/InstructorCard';
import { PublicFooter, PublicHeader } from '../PublicFrame';
import { CounselingForm } from './CounselingForm';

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

async function Booking() {
  const counsellors = await Counsellors();
  return (
    <>
      <div className="card p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wider text-brand-dark">Booking</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight">Request your appointment</h2>
        <p className="mb-5 mt-1 text-sm text-muted">It takes under a minute. We will confirm your time on WhatsApp.</p>
        <CounselingForm counsellors={counsellors.map((c) => ({ id: c.id, name: c.name }))} />
      </div>
      {counsellors.length > 0 && (
        <section className="lg:col-span-2">
          <h2 className="mb-4 mt-6 text-2xl font-bold tracking-tight">Our counsellors</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {counsellors.map((t) => (
              <li key={t.id}>
                <InstructorCard t={t} showCourses={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function CounselingPage() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <main>
        <section className="bg-night text-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <p className="text-xs font-bold uppercase tracking-wider text-brand">Islamic counseling</p>
            <h1 className="mt-2 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">We are here, whenever you are ready.</h1>
            <p className="mt-4 max-w-2xl text-white/75">
              Honest conversation, grounded in the Quran and Sunnah, with counsellors who have walked alongside hundreds through marriage,
              family, grief, mental health and faith.
            </p>
            <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {PROMISES.map(([Icon, label]) => (
                <li key={label} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2.5 text-sm font-semibold">
                  <Icon size={17} className="shrink-0 text-brand" /> {label}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">What we help with</h2>
            <ul className="mt-4 grid grid-cols-2 gap-2">
              {COUNSELING_TYPES.map((t) => (
                <li key={t} className="card px-3 py-2.5 text-sm font-medium">{t.replace(' Counseling', '')}</li>
              ))}
            </ul>
            <h2 className="mt-10 text-2xl font-bold tracking-tight">How it works</h2>
            <ol className="mt-4 space-y-3">
              {STEPS.map(([h, p], i) => (
                <li key={h} className="flex gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-white">{i + 1}</span>
                  <div>
                    <p className="font-semibold">{h}</p>
                    <p className="text-sm text-muted">{p}</p>
                  </div>
                </li>
              ))}
            </ol>
            <a
              href={`https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent('Assalam u alaikum, I would like to book a counseling session.')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost mt-8"
            >
              <MessageCircle size={16} /> Or message us on WhatsApp
            </a>
          </div>
          <Suspense
            fallback={
              <div className="card grid h-96 place-items-center text-sm text-muted">
                <CalendarCheck className="text-brand" />
              </div>
            }
          >
            <Booking />
          </Suspense>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
