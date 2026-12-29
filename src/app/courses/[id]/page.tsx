import type { Metadata } from 'next';
import { Suspense } from 'react';
import { formatPrice } from '@/lib/price';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen, CalendarDays, Check, ChevronDown, ChevronLeft, Clock, Languages, PlayCircle, Radio, Signal } from 'lucide-react';
import { DemoLessons } from './DemoLessons';
import { DemoVideo } from './DemoVideo';
import { EnrolPanel } from './EnrolPanel';
import { publicDemos } from '@/lib/demo';
import { query, queryOne } from '@/lib/db';
import { INSTITUTE } from '@/lib/institute';
import { CoverImage } from '../../HomeCourses';
import { initialsOf } from '@/lib/initials';
import { semesterIn } from '@/lib/scheduleParse';
import { publicInstructors } from '@/lib/instructors';
import { InstructorCard } from '@/components/InstructorCard';
import { CourseSlider } from '@/components/CourseSlider';
import { PublicFooter, PublicHeader } from '../../PublicFrame';

/** The course's own name, line and picture, also for the preview a link shows in WhatsApp. Public courses only. */
export async function generateMetadata({ params }: PageProps<'/courses/[id]'>): Promise<Metadata> {
  const id = Number((await params).id);
  const b = Number.isSafeInteger(id) && id > 0
    ? await queryOne<{ course: string; batch: string; short_desc: string; cover: boolean }>(
        `SELECT c.title AS course, b.title AS batch, b.short_desc, b.cover_key IS NOT NULL AS cover
           FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
          WHERE b.id = $1 AND NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')`,
        [id]
      )
    : null;
  if (!b) return { title: 'Course' };
  const description = b.short_desc || `${b.batch} at Al Midrar Institute`;
  return { title: b.course, description, ...(b.cover ? { openGraph: { siteName: 'Al Midrar LMS', type: 'website', images: [{ url: `/api/cover/${id}`, alt: b.course }] } } : {}) };
}

/** Course overview copied from the institute's own almidrar.com course page (courses.overview). */
type Overview = {
  tagline?: string; short?: string; about?: string[]; learn?: string[]; audience?: string[]; materials?: string[];
  features?: string[]; requirements?: string[]; curriculum?: (string | { title?: string; summary?: string; units?: string[] })[]; quote?: string;
  facts?: { duration?: string; structure?: string; format?: string; language?: string; level?: string };
};
const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

function Ticks({ title, items, cols = true }: { title: string; items: string[]; cols?: boolean }) {
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-bold tracking-tight">{title}</h2>
      <ul className={`grid gap-x-6 gap-y-2.5 ${cols ? 'sm:grid-cols-2' : ''}`}>
        {items.map((t, i) => (
          <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
            <Check size={16} className="mt-0.5 shrink-0 text-brand" /> <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Plain lines, "• " bullets and "Module ..." headings; the intro shows, the rest opens with See more. */
function AboutText({ lines }: { lines: string[] }) {
  const cut = lines.findIndex((l) => l.startsWith('• ') || /^(module|section|week|part|subject|unit)\b/i.test(l));
  const head = cut > 0 ? lines.slice(0, cut) : lines.slice(0, 2);
  const rest = lines.slice(head.length);
  const render = (ls: string[]) => {
    const out: React.ReactNode[] = [];
    for (let i = 0; i < ls.length; i++) {
      if (ls[i].startsWith('• ')) {
        const items: string[] = [];
        while (i < ls.length && ls[i].startsWith('• ')) items.push(ls[i++].slice(2));
        i--;
        out.push(
          <ul key={i} className="list-disc space-y-1 pl-5">
            {items.map((t, k) => <li key={k}>{t}</li>)}
          </ul>
        );
      } else if (/^(module|section|week|part|subject|unit)\b/i.test(ls[i])) out.push(<h3 key={i} className="pt-2 font-bold">{ls[i]}</h3>);
      else out.push(<p key={i}>{ls[i]}</p>);
    }
    return out;
  };
  return (
    <div className="space-y-3 leading-relaxed">
      {render(head)}
      {rest.length > 0 && (
        <details className="group">
          <summary className="btn-primary inline-flex cursor-pointer list-none rounded-full px-5 py-2 text-sm group-open:hidden [&::-webkit-details-marker]:hidden">See more</summary>
          <div className="space-y-3">{render(rest)}</div>
        </details>
      )}
    </div>
  );
}

const day = (d: string | Date | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';

/** Public page of one published or coming-soon batch: what it is, who teaches it, and how to enrol. */
async function Content({ params }: PageProps<'/courses/[id]'>) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const b = await queryOne<{
    id: string; title: string; status: string; start_date: string | Date | null; end_date: string | Date | null; short_desc: string;
    cover_key: string | null; overview: Overview | null; course: string; qualification: string; course_id: string; qualification_id: string; price: string; duration: string; sessions: number | null; delivery: string;
  }>(
    `SELECT b.id, b.title, b.status, b.start_date, b.end_date, b.short_desc, b.cover_key, b.price, b.duration, b.sessions, b.delivery,
            c.overview, c.title AS course, q.title AS qualification, c.id AS course_id, q.id AS qualification_id
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE b.id = $1 AND NOT b.archived AND NOT c.archived AND NOT q.archived AND b.status IN ('published', 'coming_soon')`,
    [id]
  );
  if (!b) notFound();
  const subjects = await query<{ title: string }>('SELECT title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id', [id]);
  // A programme with several courses (like a diploma in semesters) shows every part with its subjects;
  // a single course shows its subjects only. Other parts take the subjects of their newest public batch.
  const parts = await query<{ id: string; title: string; batch: string | null; subjects: string[] | null }>(
    `SELECT c.id, c.title,
            (SELECT b2.title FROM batches b2 WHERE b2.course_id = c.id AND NOT b2.archived AND b2.status IN ('published', 'coming_soon')
              ORDER BY b2.start_date DESC NULLS LAST, b2.id DESC LIMIT 1) AS batch,
            (SELECT array_agg(s.title ORDER BY s.sort, s.id) FROM subjects s
              WHERE NOT s.archived AND s.batch_id = (
                SELECT b2.id FROM batches b2 WHERE b2.course_id = c.id AND NOT b2.archived AND b2.status IN ('published', 'coming_soon')
                 ORDER BY b2.start_date DESC NULLS LAST, b2.id DESC LIMIT 1)) AS subjects
       FROM courses c WHERE c.qualification_id = $1 AND NOT c.archived ORDER BY c.sort, c.id`,
    [b.qualification_id]
  );
  // Only a real programme (diploma in semesters) lists its other parts; groups like 'Individual Courses' never do.
  const allDemos = await publicDemos(id);
  const demoVideos = allDemos.filter((d) => d.kind === 'video'); // these play in place of the poster
  const demos = allDemos.filter((d) => d.kind !== 'video');
  const instructors = await publicInstructors(id); // this batch's teachers only, never the whole course's
  const teachers = await query<{ name: string }>(
    `SELECT u.name FROM batch_trainers t JOIN users u ON u.id = t.user_id WHERE t.batch_id = $1 AND t.active AND u.active
        AND NOT EXISTS (SELECT 1 FROM instructors i WHERE i.user_id = u.id AND i.visible AND NOT i.archived) ORDER BY u.name`,
    [id]
  );
  const ov: Overview = b.overview && typeof b.overview === 'object' ? b.overview : {};
  const about = arr(ov.about);
  const curriculum = (Array.isArray(ov.curriculum) ? ov.curriculum : [])
    .map((c) => (typeof c === 'string' ? { title: c, summary: '', units: [] as string[] } : { title: c?.title ?? '', summary: c?.summary ?? '', units: arr(c?.units) }))
    .filter((c) => c.title.trim() !== '');
  // Like almidrar.com: the course content already lists every semester, so the parts are not listed a second time.
  const programme = curriculum.length === 0 && parts.length > 1 && /diploma|programme|program|alim/i.test(b.qualification);
  // The semester of this batch ("Batch #28 (Semester-II)"), to open and mark it in the course content.
  const semester = semesterIn(b.title) ?? semesterIn(b.course);
  const here = semester === null ? -1 : curriculum.findIndex((c) => semesterIn(c.title) === semester);
  const inSemesters = curriculum.some((c) => semesterIn(c.title) !== null);
  // Parts that share one name (a course entered once per semester) are told apart by their semester.
  const partName = (p: (typeof parts)[number]) => {
    const s = semesterIn(p.batch ?? '');
    return s !== null && parts.filter((x) => x.title === p.title).length > 1 ? `${p.title} · Semester ${s}` : p.title;
  };
  const intro = (ov.short || '').trim() || b.short_desc;
  const facts = [
    b.duration && [Clock, 'Duration', b.duration],
    b.sessions && [PlayCircle, 'Sessions', String(b.sessions)],
    [Radio, 'Classes', b.delivery === 'recorded' ? 'Recorded' : 'Live online'],
    b.start_date && [CalendarDays, 'Starts', day(b.start_date)],
    subjects.length > 0 && [BookOpen, 'Subjects', String(subjects.length)],
    ov.facts?.level && [Signal, 'Level', ov.facts.level],
    ov.facts?.language && [Languages, 'Language', ov.facts.language],
  ].filter(Boolean) as [typeof Clock, string, string][];

  return (
    <>
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/#courses" className="mb-5 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> All courses
      </Link>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          {demoVideos.length > 0 ? (
            <DemoVideo videos={demoVideos} poster={b.cover_key ? `/api/cover/${b.id}` : undefined} />
          ) : (
            <div className="overflow-hidden rounded-2xl">
              <CoverImage b={{ id: Number(b.id), course: b.course, hasCover: !!b.cover_key }} className="aspect-[16/8] w-full" />
            </div>
          )}
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-brand-dark">{b.qualification}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{b.course}</h1>
          <p className="mt-1 text-lg text-muted">{b.title}</p>
          {intro && <p className="mt-4 max-w-2xl text-muted">{intro}</p>}
          {demos.length > 0 && <DemoLessons demos={demos} more={demoVideos.length > 0} />}

          {about.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">About the course</h2>
              <AboutText lines={about} />
            </section>
          )}
          <Ticks title="What you will learn" items={arr(ov.learn)} />
          <Ticks title="Who this course is for" items={arr(ov.audience)} />
          <Ticks title="Materials included" items={arr(ov.materials)} />

          {curriculum.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">Course content</h2>
              {ov.facts && (ov.facts.duration || ov.facts.structure || ov.facts.format || ov.facts.level) && (
                <dl className="card mb-3 flex flex-wrap gap-x-6 gap-y-1 px-4 py-3 text-sm">
                  {([['Duration', ov.facts.duration], ['Structure', ov.facts.structure], ['Format', ov.facts.format], ['Level', ov.facts.level]] as const)
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="flex gap-1.5"><dt className="font-semibold">{k}:</dt><dd className="text-muted">{v}</dd></div>
                    ))}
                </dl>
              )}
              <div className="space-y-2">
                {curriculum.map((c, n) => (
                  <details key={n} open={n === Math.max(0, here)} className="card group overflow-hidden open:border-l-4 open:border-l-brand">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-bold uppercase tracking-wide [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1">{c.title}</span>
                      {n === here && <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[12px] font-semibold normal-case tracking-normal text-brand-dark">This batch</span>}
                      <ChevronDown size={18} className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                    </summary>
                    {c.summary && <p className="border-t border-line px-4 py-2.5 text-sm text-muted">{c.summary}</p>}
                    {c.units.length > 0 && (
                      <ol className="divide-y divide-line border-t border-line">
                        {c.units.map((u, i) => (
                          <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                            <PlayCircle size={15} className="shrink-0 text-brand" /> {u}
                          </li>
                        ))}
                      </ol>
                    )}
                  </details>
                ))}
              </div>
            </section>
          )}

          {programme ? (
            <section className="mt-8">
              <h2 className="text-xl font-bold tracking-tight">Programme parts</h2>
              <p className="mb-3 text-sm text-muted">
                {b.qualification} has {parts.length} parts. You are looking at {partName(parts.find((p) => String(p.id) === String(b.course_id)) ?? parts[0])}.
              </p>
              <div className="space-y-2">
                {parts.map((p, n) => {
                  const here = String(p.id) === String(b.course_id);
                  const list = here ? subjects.map((s) => s.title) : p.subjects ?? [];
                  return (
                    <details key={p.id} open={here} className={`card group overflow-hidden ${here ? 'border-l-4 border-l-brand' : ''}`}>
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-sm font-bold text-brand-dark">{n + 1}</span>
                        <span className="flex-1">{partName(p)}</span>
                        <span className="text-xs font-normal text-muted">
                          {list.length ? `${list.length} ${list.length === 1 ? 'subject' : 'subjects'}` : 'Subjects to be announced'}
                        </span>
                      </summary>
                      {list.length > 0 && (
                        <ol className="divide-y divide-line border-t border-line">
                          {list.map((s, i) => (
                            <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                              <span className="w-14 shrink-0 text-xs font-semibold text-muted">Unit {i + 1}</span>
                              {s}
                            </li>
                          ))}
                        </ol>
                      )}
                    </details>
                  );
                })}
              </div>
            </section>
          ) : subjects.length > 0 && (curriculum.length === 0 || (inSemesters && here < 0)) && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">{subjects.length === 1 ? 'What you will study' : `What you will study · ${subjects.length} subjects`}</h2>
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

          {instructors.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">Meet your instructors</h2>
              <ul className="grid gap-4 sm:grid-cols-2">
                {instructors.map((t) => (
                  <li key={t.id}>
                    <InstructorCard t={t} showCourses={false} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {teachers.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-bold tracking-tight">{instructors.length > 0 ? 'Also teaching' : 'Teachers'}</h2>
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
          {b.price && <p className="text-3xl font-bold tracking-tight">{formatPrice(b.price)}</p>}
          <dl className="mt-4 space-y-3 text-sm">
            {facts.map(([Icon, k, v]) => (
              <div key={k} className="flex items-center gap-3">
                <Icon size={17} className="shrink-0 text-brand" />
                <dt className="text-muted">{k}</dt>
                <dd className="ml-auto font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          {allDemos.length > 0 && (
            <a href="#demo" className="btn-ghost mt-5 w-full justify-center"><PlayCircle size={16} /> Watch the free demo</a>
          )}
          <div className="mt-6 border-t border-line pt-5">
            <EnrolPanel course={b.course} batch={b.title} whatsapp={INSTITUTE.whatsapp} />
          </div>
          <Ticks title="Course features" items={arr(ov.features)} cols={false} />
          <Ticks title="Requirements" items={arr(ov.requirements)} cols={false} />
          <p className="mt-5 text-center text-xs text-muted">
            Or call {INSTITUTE.phones[0]}. Enrolled already?{' '}
            <Link href="/login" className="font-semibold text-brand-dark hover:underline">Sign in</Link>
          </p>
        </aside>
      </div>
    </main>
    <Suspense fallback={null}>
      <CourseSlider title="More courses" note="Other courses you can join at Al Midrar." skip={b.course} />
    </Suspense>
    </>
  );
}

export default function CoursePage(props: PageProps<'/courses/[id]'>) {
  return (
    <div className="min-h-svh overflow-x-clip">
      <PublicHeader />
      <Suspense fallback={<div className="mx-auto h-[60svh] max-w-6xl animate-pulse px-4 py-10" />}>
        <Content {...props} />
      </Suspense>
      <PublicFooter />
    </div>
  );
}
