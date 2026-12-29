import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowRight, Award, ChevronRight, HeartHandshake, CheckCircle2, ClipboardCheck, MessageCircle, Phone, PlayCircle, Radio } from 'lucide-react';
import { hasAnyAdmin } from '@/lib/auth';
import { query } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { formatPrice } from '@/lib/price';
import { PublicFooter, PublicHeader } from './PublicFrame';
import { HomeCourses, type PublicBatch } from './HomeCourses';
import { initialsOf } from '@/lib/initials';
import { publicInstructors } from '@/lib/instructors';
import { InstructorCard } from '@/components/InstructorCard';
import { LoopSlider } from '@/components/LoopSlider';
import { CourseSlider } from '@/components/CourseSlider';
import { WorldReach } from '@/components/WorldReach';
import { CampaignCards } from '@/components/CampaignCards';
import { openCampaigns } from '@/lib/campaigns';
import { HomeBanners } from './HomeBanners';
import { HeroPromo } from './HeroPromo';
import { Admissions, type ScheduleItem } from './HomeSections';
import { HashScroll } from '@/components/HashScroll';
import { HomePopup } from './HomePopup';
import { HomeCta, HomeExtras } from './HomeExtras';
import { VerifyNumber } from './VerifyNumber';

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
      <Suspense fallback={null}>
        <Popup />
      </Suspense>

      <PublicHeader />
      <HashScroll />

      <main>
        <Suspense fallback={<div className="aspect-[1920/796] w-full bg-night" />}>
          <Hero />
        </Suspense>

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

        {/* About, like almidrar.com */}
        <section className="relative overflow-hidden bg-night text-white">
          <div className="pointer-events-none absolute -left-20 top-10 h-72 w-72 rounded-full bg-brand/25 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[0.85fr_1.25fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">— About</p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Al-Midrar Institute</h2>
              <p className="mt-4 text-white/75">
                More than an institute: a movement of meaningful change. Authentic Islamic knowledge, rooted in the Qur&apos;an and
                Sunnah, taught for real life by qualified scholars, so today&apos;s Muslim learns with clarity, self-worth and purpose.
              </p>
              <a href={INSTITUTE.about} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 font-bold transition hover:-translate-y-0.5 hover:bg-brand-dark">
                Discover more
              </a>
            </div>
            <Suspense fallback={<div className="aspect-[125/52] w-full" />}>
              <WorldReach />
            </Suspense>
          </div>
        </section>

        {/* Campaigns: an Umrah group, an event (Website settings) */}
        <Suspense fallback={null}>
          <Offers />
        </Suspense>

        {/* Admissions open: next batch with a countdown, and the schedule */}
        <section className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand">Admissions open</p>
              <h2 className="text-3xl font-extrabold tracking-tight">Upcoming &amp; ongoing courses</h2>
            </div>
            <Link href="/#courses" className="inline-flex items-center gap-1 font-semibold text-brand-dark hover:underline">View all courses <ArrowRight size={15} /></Link>
          </div>
          <Suspense fallback={<div className="h-72 rounded-3xl bg-paper" />}>
            <Schedule />
          </Suspense>
        </section>

        {/* Courses */}
        <section id="courses" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-16 sm:px-6">
          <h2 className="text-center text-4xl font-bold tracking-tight">Our Courses</h2>
          <p className="mb-10 mt-2 text-center text-muted">Grab the best courses, taught live by qualified scholars.</p>
          <Suspense fallback={<CardsSkeleton />}>
            <Courses />
          </Suspense>
        </section>

        {/* Instructors */}
        <Suspense fallback={null}>
          <Teachers />
        </Suspense>

        {/* Welfare initiatives */}
        <Suspense fallback={null}>
          <Welfare />
        </Suspense>

        {/* One card per course with its price, always moving */}
        <div className="mt-16">
          <Suspense fallback={<div className="h-[36rem] bg-night" />}>
            <CourseSlider title="Find your next course" note="Every course with its length, teachers and fee." />
          </Suspense>
        </div>

        {/* How to join */}
        <section id="join" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight">
            <span className="text-brand">3 steps</span> to start learning
          </h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              ['Create your account', 'Press Join LMS and register with your email. It takes a minute.'],
              ['Choose a course', 'Pick a programme above and enrol with Al Midrar on WhatsApp or by phone.'],
              ['Start learning', 'Once enrolled, your classes, recordings and exams open in your account.'],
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

        {/* Videos, reviews and questions (edited in Website settings) */}
        <Suspense fallback={null}>
          <HomeExtras />
        </Suspense>

        <VerifyNumber />

        <Suspense fallback={null}>
          <HomeCta />
        </Suspense>
      </main>

      <PublicFooter />
    </div>
  );
}

/** Banners the office uploaded; without any, a written hero about the portal. */
async function Hero() {
  const banners = await query<{ id: string; title: string; link: string }>(
    'SELECT id, title, link FROM home_banners WHERE visible AND NOT archived ORDER BY sort, id'
  );
  if (banners.length) return <HomeBanners banners={banners.map((b) => ({ id: Number(b.id), title: b.title, link: b.link }))} />;
  // No pictures uploaded: a course banner made from the batches (coming soon first).
  const promo = await query<{
    id: string; title: string; course: string; programme: string; short_desc: string; start_date: string | Date | null; status: string;
    cover_key: string | null; duration: string; sessions: number | null; delivery: string;
  }>(
    `SELECT b.id, b.title, c.title AS course, q.title AS programme, b.short_desc, b.start_date, b.status, b.cover_key,
            b.duration, b.sessions, b.delivery
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY (b.status = 'coming_soon') DESC, b.in_popup DESC, b.start_date DESC NULLS LAST, b.id DESC LIMIT 5`
  );
  if (promo.length)
    return (
      <HeroPromo
        slides={promo.map((r) => ({
          id: Number(r.id), course: r.course, title: r.title, programme: r.programme, desc: r.short_desc, start: day(r.start_date),
          comingSoon: r.status === 'coming_soon', hasCover: !!r.cover_key, duration: r.duration,
          sessions: r.sessions === null ? null : Number(r.sessions), live: r.delivery !== 'recorded',
        }))}
      />
    );
  return (
        <section className="dark bg-paper text-ink"><div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-20">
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
        </div></section>
  );
}

/** Coming-soon batches the office ticked for the popup. */
async function Popup() {
  const rows = await query<{
    id: string; title: string; course: string; short_desc: string; start_date: string | Date | null; cover_key: string | null;
    duration: string; sessions: number | null; delivery: string;
  }>(
    `SELECT b.id, b.title, c.title AS course, b.short_desc, b.start_date, b.cover_key, b.duration, b.sessions, b.delivery
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE b.in_popup AND b.status = 'coming_soon' AND NOT b.archived AND NOT c.archived AND NOT q.archived
      ORDER BY b.start_date NULLS LAST, b.id LIMIT 6`
  );
  if (!rows.length) return null;
  return (
    <HomePopup
      slides={rows.map((r) => ({
        id: Number(r.id), course: r.course, title: r.title, desc: r.short_desc, start: day(r.start_date), startIso: r.start_date ? new Date(r.start_date).toISOString().slice(0, 10) : null, hasCover: !!r.cover_key,
        duration: r.duration, sessions: r.sessions === null ? null : Number(r.sessions), live: r.delivery !== 'recorded',
      }))}
    />
  );
}

/** First visit on a fresh install: no admin yet, so go to setup. */
async function SetupCheck() {
  if (!(await hasAnyAdmin())) redirect('/setup');
  return null;
}

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';

async function Courses() {
  const rows = await query<{
    id: string; title: string; status: 'published' | 'coming_soon'; start_date: string | Date | null; short_desc: string;
    cover_key: string | null; course: string; qual_id: string; qualification: string; trainers: string[] | null;
    price: string; duration: string; sessions: number | null; delivery: 'live' | 'recorded';
  }>(
    `SELECT b.id, b.title, b.status, b.start_date, b.short_desc, b.cover_key, c.title AS course,
            b.price, b.duration, b.sessions, b.delivery,
            q.id AS qual_id, q.title AS qualification,
            (SELECT array_agg(u.name ORDER BY u.name) FROM batch_trainers t JOIN users u ON u.id = t.user_id
              WHERE t.batch_id = b.id AND t.active AND u.active) AS trainers
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY q.sort, q.id, c.sort, c.id, b.sort, b.id`
  );
  const batches: PublicBatch[] = rows.map((r) => ({
    id: Number(r.id), title: r.title, course: r.course, qualId: Number(r.qual_id), qualification: r.qualification,
    status: r.status, start: day(r.start_date), desc: r.short_desc, trainers: r.trainers ?? [], hasCover: !!r.cover_key,
    price: r.price, duration: r.duration, sessions: r.sessions === null ? null : Number(r.sessions), delivery: r.delivery,
  }));
  return <HomeCourses batches={batches} />;
}

async function Teachers() {
  // Profiles from Website settings come first; without any, fall back to the trainers of public batches.
  const profiles = await publicInstructors();
  if (profiles.length)
    return (
      <section id="teachers" className="scroll-mt-20 bg-[linear-gradient(135deg,#f7a866_0%,#f08b3a_55%,#dc7426_100%)]">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-white">Our instructors</h2>
          <p className="mb-8 mt-1 text-white/80">Qualified scholars who teach every class themselves.</p>
          <LoopSlider
            label="Our instructors"
            itemClassName="w-[82%] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)]"
            items={profiles.map((t) => <InstructorCard key={t.id} t={t} />)}
            copies={profiles.map((t) => <InstructorCard key={t.id} t={t} />)}
          />
        </div>
      </section>
    );
  const rows = await query<{ id: string; name: string; batches: string }>(
    `SELECT u.id, u.name, count(DISTINCT b.id) AS batches
       FROM users u JOIN batch_trainers t ON t.user_id = u.id JOIN batches b ON b.id = t.batch_id
      WHERE u.role = 'trainer' AND u.active AND t.active AND NOT b.archived AND b.status IN ('published', 'coming_soon')
      GROUP BY u.id, u.name ORDER BY count(DISTINCT b.id) DESC, u.name LIMIT 12`
  );
  if (!rows.length) return null;
  return (
    <section id="teachers" className="scroll-mt-20 bg-[linear-gradient(135deg,#f7a866_0%,#f08b3a_55%,#dc7426_100%)]">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-3xl font-bold tracking-tight text-white">Our instructors</h2>
        <p className="mb-8 mt-1 text-white/80">Qualified scholars who teach every class themselves.</p>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((t) => {
            const initials = initialsOf(t.name);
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

async function Offers() {
  const list = await openCampaigns();
  if (!list.length) return null;
  return (
    <section id="offers" aria-label="Offers" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6">
      <CampaignCards list={list} />
    </section>
  );
}

/** Welfare initiatives switched on in Website settings. Public: title, summary and picture only. */
async function Welfare() {
  const rows = await query<{ id: string; title: string; summary: string; image_key: string | null }>(
    'SELECT id, title, summary, image_key FROM initiatives WHERE visible AND NOT archived ORDER BY sort, id LIMIT 12'
  );
  if (!rows.length) return null;
  return (
    <section id="welfare" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-16 sm:px-6">
      <h2 className="text-3xl font-bold tracking-tight">Our welfare initiatives</h2>
      <p className="mb-8 mt-1 text-muted">Touching lives through meaningful projects.</p>
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((w) => (
          <li key={w.id}>
            <Link href={`/welfare/${w.id}`} className="card group block h-full overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="relative h-44 overflow-hidden bg-paper">
                {w.image_key ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/welfare/${w.id}`} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                ) : (
                  <div className="grid h-full place-items-center text-brand">
                    <HeartHandshake size={36} />
                  </div>
                )}
              </div>
              <div className="p-4">
                <p className="font-bold tracking-tight">{w.title}</p>
                {w.summary && <p className="mt-1 line-clamp-2 text-sm text-muted">{w.summary}</p>}
                <p className="mt-3 flex items-center gap-0.5 text-xs font-semibold text-brand-dark transition-all group-hover:gap-1.5">
                  View details <ChevronRight size={14} />
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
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

/** Every published and coming-soon batch, straight from Course Management: soonest start first, then the newest running ones. */
async function Schedule() {
  const rows = await query<{ id: string; course: string; title: string; status: string; start_date: string | Date | null; price: string; duration: string; sessions: number | null; delivery: string; has_cover: boolean }>(
    `SELECT b.id, c.title AS course, b.title, b.status, b.start_date, b.price, b.duration, b.sessions, b.delivery, (b.cover_key IS NOT NULL) AS has_cover
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')
      ORDER BY (b.status = 'coming_soon') DESC, CASE WHEN b.status = 'coming_soon' THEN b.start_date END ASC NULLS LAST,
               b.start_date DESC NULLS LAST, b.id DESC`
  );
  const items: ScheduleItem[] = rows.map((r) => {
    const iso = r.start_date ? new Date(r.start_date).toISOString().slice(0, 10) : null;
    return {
      id: Number(r.id), course: r.course, batch: r.title, upcoming: r.status === 'coming_soon',
      start: iso ? `${iso}T00:00:00+05:00` : null, startLabel: day(r.start_date), price: formatPrice(r.price), hasCover: r.has_cover,
      facts: [r.delivery === 'recorded' ? 'Recorded' : 'Live online', r.duration, r.sessions ? `${r.sessions} sessions` : ''].filter(Boolean).join(' · '),
    };
  });
  return <Admissions items={items} />;
}
