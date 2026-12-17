import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen, CalendarDays, ChevronLeft, Clock, MessageCircle, PlayCircle, Radio } from 'lucide-react';
import { query, queryOne } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { CoverImage } from '../../HomeCourses';
import { initialsOf } from '@/lib/initials';
import { PublicFooter, PublicHeader } from '../../PublicFrame';

export const metadata = { title: 'Course' };

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';

/** Public page of one published or coming-soon batch: what it is, who teaches it, and how to enrol. */
async function Content({ params }: PageProps<'/courses/[id]'>) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const b = await queryOne<{
    id: string; title: string; status: string; start_date: string | Date | null; end_date: string | Date | null; short_desc: string;
    cover_key: string | null; course: string; qualification: string; price: string; duration: string; sessions: number | null; delivery: string;
  }>(
    `SELECT b.id, b.title, b.status, b.start_date, b.end_date, b.short_desc, b.cover_key, b.price, b.duration, b.sessions, b.delivery,
            c.title AS course, q.title AS qualification
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE b.id = $1 AND NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')`,
    [id]
  );
  if (!b) notFound();
  const subjects = await query<{ title: string }>('SELECT title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id', [id]);
  const teachers = await query<{ name: string }>(
    `SELECT u.name FROM batch_trainers t JOIN users u ON u.id = t.user_id WHERE t.batch_id = $1 AND t.active AND u.active ORDER BY u.name`,
    [id]
  );
  const enrolText = `Assalam u alaikum, I want to enrol in ${b.course} (${b.title}).`;
  const facts = [
    b.duration && [Clock, 'Duration', b.duration],
    b.sessions && [PlayCircle, 'Sessions', String(b.sessions)],
    [Radio, 'Classes', b.delivery === 'recorded' ? 'Recorded' : 'Live online'],
    b.start_date && [CalendarDays, 'Starts', day(b.start_date)],
    subjects.length > 0 && [BookOpen, 'Subjects', String(subjects.length)],
  ].filter(Boolean) as [typeof Clock, string, string][];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/#courses" className="mb-5 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> All courses
      </Link>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <div className="overflow-hidden rounded-2xl">
            <CoverImage b={{ id: Number(b.id), course: b.course, hasCover: !!b.cover_key }} className="aspect-[16/8] w-full" />
          </div>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-brand-dark">{b.qualification}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{b.course}</h1>
          <p className="mt-1 text-lg text-muted">{b.title}</p>
          {b.short_desc && <p className="mt-4 max-w-2xl">{b.short_desc}</p>}

          {subjects.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">What you will study</h2>
              <ol className="grid gap-2 sm:grid-cols-2">
                {subjects.map((s, i) => (
                  <li key={i} className="card flex items-center gap-3 p-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-bold text-brand-dark">{i + 1}</span>
                    <span className="font-medium">{s.title}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {teachers.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">Teachers</h2>
              <ul className="flex flex-wrap gap-3">
                {teachers.map((t) => (
                  <li key={t.name} className="card flex items-center gap-3 py-2 pl-2 pr-4">
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-dark">{initialsOf(t.name)}</span>
                    <span className="font-semibold">{t.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="card h-fit p-5 lg:sticky lg:top-24">
          {b.status === 'coming_soon' && <p className="mb-3 inline-block rounded-full bg-brand-soft px-3 py-0.5 text-xs font-semibold text-brand-dark">Coming soon</p>}
          {b.price && <p className="text-3xl font-bold tracking-tight">{b.price}</p>}
          <dl className="mt-4 space-y-3 text-sm">
            {facts.map(([Icon, k, v]) => (
              <div key={k} className="flex items-center gap-3">
                <Icon size={17} className="shrink-0 text-brand" />
                <dt className="text-muted">{k}</dt>
                <dd className="ml-auto font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <a
            href={`https://wa.me/${INSTITUTE.whatsapp}?text=${encodeURIComponent(enrolText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary mt-6 w-full rounded-full py-3"
          >
            <MessageCircle size={17} /> Enroll now on WhatsApp
          </a>
          <p className="mt-3 text-center text-xs text-muted">
            Or call {INSTITUTE.phones[0]}. Enrolled already?{' '}
            <Link href="/login" className="font-semibold text-brand-dark hover:underline">Sign in</Link>
          </p>
        </aside>
      </div>
    </main>
  );
}

export default function CoursePage(props: PageProps<'/courses/[id]'>) {
  return (
    <div className="min-h-screen overflow-x-clip">
      <PublicHeader />
      <Suspense fallback={<div className="mx-auto h-[60vh] max-w-6xl animate-pulse px-4 py-10" />}>
        <Content {...props} />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
