import { Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Award, CheckCircle2, ClipboardCheck, Mail, MapPin, MessageCircle, Phone, PlayCircle, Radio } from 'lucide-react';
import { getCurrentUser, hasAnyAdmin, homeFor } from '@/lib/auth';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { ThemeToggle } from '@/components/ThemeToggle';
import { HomeCourses, type PublicBatch } from './HomeCourses';

export const metadata = {
  title: { absolute: 'Al Midrar LMS · Online Islamic studies' },
  description: 'Live classes, recordings, exams and certificates from Al Midrar Institute.',
};

/* Home page before sign-in. The frame is static (fast); courses and teachers stream in from the database. */
export default function Home() {
  return (
    <div className="min-h-screen overflow-x-clip">
      <Suspense fallback={null}>
        <SetupCheck />
      </Suspense>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Image className="logo-img" src="/logo.png" alt="" width={44} height={31} priority style={{ height: 'auto' }} />
            <span className="hidden leading-tight sm:block">
              <span className="block text-sm font-bold tracking-tight">Al Midrar</span>
              <span className="block text-[11px] text-muted">Learning portal</span>
            </span>
          </Link>
          <nav className="ml-6 hidden gap-6 text-sm text-muted md:flex">
            <a href="#courses" className="hover:text-ink">Courses</a>
            <a href="#teachers" className="hover:text-ink">Teachers</a>
            <a href="#join" className="hover:text-ink">How to join</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Suspense fallback={<SignInButton />}>
              <AccountButton />
            </Suspense>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
          <div className="rise">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-dark">{INSTITUTE.tagline}</p>
            <h1 className="mt-4 text-3xl font-bold sm:text-4xl md:text-5xl lg:text-[3.25rem] [overflow-wrap:anywhere] leading-[1.1] tracking-tight ">
              Study the deen with real teachers, <span className="text-brand">from wherever you are.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base text-muted sm:text-lg">
              Join live classes, catch up on every recording, sit your exams online and receive your certificate.
              All your Al Midrar courses in one place.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#courses" className="btn-primary px-5 py-2.5">
                Browse courses <ArrowRight size={16} />
              </a>
              <Link href="/login" className="btn-ghost px-5 py-2.5">
                Student sign in
              </Link>
            </div>
          </div>

          {/* A small picture of what a student gets */}
          <div className="rise relative mx-auto w-full max-w-md" aria-hidden="true">
            <div className="absolute -inset-3 -z-10 sm:-inset-6 rounded-[2.5rem] bg-brand-soft" />
            <div className="card p-4 shadow-xl shadow-black/5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-red-50 text-red-600">
                  <Radio size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Usool-e-Fiqh · Live class</p>
                  <p className="text-xs text-muted">Today, 8:00 PM Pakistan time</p>
                </div>
                <span className="flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">
                  <span className="live-dot" /> Live
                </span>
              </div>
            </div>
            <div className="card mt-3 ml-4 p-4 sm:ml-8 shadow-xl shadow-black/5">
              <p className="mb-2 text-xs font-semibold text-muted">Class recordings</p>
              {['Session #01 · The scope of Usool', 'Session #02 · Why do we need a law maker?', 'Session #03 · Who is Hakim?'].map((t, i) => (
                <div key={t} className="flex items-center gap-2.5 border-t border-line py-2 first:border-0">
                  <PlayCircle size={17} className="shrink-0 text-brand" />
                  <span className="min-w-0 flex-1 truncate text-sm">{t}</span>
                  {i < 2 && <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />}
                </div>
              ))}
            </div>
            <div className="card mt-3 mr-4 flex sm:mr-8 items-center gap-3 p-4 shadow-xl shadow-black/5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand-dark">
                <Award size={19} />
              </span>
              <div>
                <p className="text-sm font-semibold">Certificate issued</p>
                <p className="text-xs text-muted">Diploma Islamic Studies · Semester I</p>
              </div>
            </div>
          </div>
        </section>

        {/* What the portal gives */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {[
              [Radio, 'Live classes', 'Join on time with one tap, inside the portal.'],
              [PlayCircle, 'Every recording', 'Missed a class? Watch it whenever you like.'],
              [ClipboardCheck, 'Online exams', 'Timed papers, results and rank per subject.'],
              [Award, 'Certificates', 'Download yours, or ask for a printed copy.'],
            ].map(([Icon, title, text]) => {
              const I = Icon as typeof Radio;
              return (
                <div key={title as string} className="flex gap-3">
                  <I size={22} className="mt-0.5 shrink-0 text-brand" />
                  <div>
                    <p className="font-semibold tracking-tight">{title as string}</p>
                    <p className="text-sm text-muted">{text as string}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Courses */}
        <section id="courses" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight">Online courses</h2>
          <p className="mb-6 mt-1 text-muted">Programmes running now and starting soon.</p>
          <Suspense fallback={<CardsSkeleton />}>
            <Courses />
          </Suspense>
        </section>

        {/* Teachers */}
        <Suspense fallback={null}>
          <Teachers />
        </Suspense>

        {/* How to join */}
        <section id="join" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight">
            <span className="text-brand">3 steps</span> to start learning
          </h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              ['Choose a course', 'Pick a programme above that fits you.'],
              ['Enrol with Al Midrar', 'Message us on WhatsApp or call; we add you to the batch.'],
              ['Sign in and learn', 'Use the email and password we send you. Classes, recordings and exams are waiting.'],
            ].map(([t, d], i) => (
              <li key={t} className="card relative p-6 pt-8">
                <span className="absolute -top-4 left-6 grid h-9 w-9 place-items-center rounded-full bg-brand text-sm font-bold text-white ring-4 ring-paper">
                  {i + 1}
                </span>
                <p className="font-semibold tracking-tight">{t}</p>
                <p className="mt-1 text-sm text-muted">{d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href={`https://wa.me/${INSTITUTE.whatsapp}`} target="_blank" rel="noopener noreferrer" className="btn-primary px-5 py-2.5">
              <MessageCircle size={16} /> WhatsApp us
            </a>
            <a href={`tel:${INSTITUTE.phones[0].replace(/-/g, '')}`} className="btn-ghost px-5 py-2.5">
              <Phone size={16} /> {INSTITUTE.phones[0]}
            </a>
          </div>
        </section>
      </main>

      <footer className="bg-night text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-white">
                <Image src="/logo.png" alt="" width={34} height={24} style={{ height: 'auto' }} />
              </span>
              <span className="font-bold tracking-tight">{INSTITUTE.name}</span>
            </div>
            <p className="mt-4 flex gap-2 text-sm text-white/60">
              <MapPin size={16} className="mt-0.5 shrink-0" /> {INSTITUTE.address}
            </p>
          </div>
          <div className="space-y-2 text-sm text-white/70">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Contact</p>
            {INSTITUTE.phones.map((p) => (
              <a key={p} href={`tel:${p.replace(/-/g, '')}`} className="flex items-center gap-2 hover:text-white">
                <Phone size={15} /> {p}
              </a>
            ))}
            <a href={`mailto:${INSTITUTE.email}`} className="flex items-center gap-2 hover:text-white">
              <Mail size={15} /> {INSTITUTE.email}
            </a>
          </div>
          <div className="space-y-2 text-sm text-white/70">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-white/40">Links</p>
            <a href={INSTITUTE.site} target="_blank" rel="noopener noreferrer" className="block hover:text-white">almidrar.com</a>
            <Link href="/login" className="block hover:text-white">Sign in</Link>
            <Link href="/verify" className="block hover:text-white">Check a certificate</Link>
          </div>
        </div>
        <p className="border-t border-white/10 py-4 text-center text-xs text-white/40">
          © {INSTITUTE.name}
        </p>
      </footer>
    </div>
  );
}

/** First visit on a fresh install: no admin yet, so go to setup. */
async function SetupCheck() {
  if (!(await hasAnyAdmin())) redirect('/setup');
  return null;
}

function SignInButton() {
  return (
    <Link href="/login" className="btn-primary">
      Sign in
    </Link>
  );
}

async function AccountButton() {
  const user = await getCurrentUser();
  if (!user) return <SignInButton />;
  return (
    <Link href={homeFor(user.role)} className="btn-primary">
      {user.role === 'student' ? 'My courses' : 'Admin panel'} <ArrowRight size={15} />
    </Link>
  );
}

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';

async function Courses() {
  const rows = await query<{
    id: string; title: string; status: 'published' | 'coming_soon'; start_date: string | Date | null; short_desc: string;
    cover_key: string | null; course: string; qual_id: string; qualification: string; trainers: string | null;
  }>(
    `SELECT b.id, b.title, b.status, b.start_date, b.short_desc, b.cover_key, c.title AS course,
            q.id AS qual_id, q.title AS qualification,
            (SELECT string_agg(u.name, ', ' ORDER BY u.name) FROM batch_trainers t JOIN users u ON u.id = t.user_id
              WHERE t.batch_id = b.id AND u.active) AS trainers
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY q.sort, q.id, c.sort, c.id, b.sort, b.id`
  );
  const batches: PublicBatch[] = rows.map((r) => ({
    id: Number(r.id), title: r.title, course: r.course, qualId: Number(r.qual_id), qualification: r.qualification,
    status: r.status, start: day(r.start_date), desc: r.short_desc, trainers: r.trainers ?? '', hasCover: !!r.cover_key,
  }));
  return <HomeCourses batches={batches} />;
}

async function Teachers() {
  const rows = await query<{ id: string; name: string; batches: string }>(
    `SELECT u.id, u.name, count(DISTINCT b.id) AS batches
       FROM users u JOIN batch_trainers t ON t.user_id = u.id JOIN batches b ON b.id = t.batch_id
      WHERE u.role = 'trainer' AND u.active AND NOT b.archived AND b.status IN ('published', 'coming_soon')
      GROUP BY u.id, u.name ORDER BY count(DISTINCT b.id) DESC, u.name LIMIT 12`
  );
  if (!rows.length) return null;
  return (
    <section id="teachers" className="scroll-mt-20 bg-brand">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight text-white">Our teachers</h2>
        <p className="mb-8 mt-1 text-white/80">Qualified scholars who teach every class themselves.</p>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((t) => {
            const initials = t.name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(-2).map((w) => w[0]!.toUpperCase()).join('');
            const n = Number(t.batches);
            return (
              <li key={t.id} className="card flex items-center gap-3 p-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand-dark">{initials}</span>
                <div className="min-w-0">
                  <p className="truncate font-semibold tracking-tight">{t.name}</p>
                  <p className="text-xs text-muted">{n} {n === 1 ? 'batch' : 'batches'}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function CardsSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card h-72 animate-pulse bg-paper" />
      ))}
    </div>
  );
}
