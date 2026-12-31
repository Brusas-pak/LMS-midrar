import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch, staffSubjects } from '@/lib/access';
import { queryOne } from '@/lib/db';
import { loadActivity } from '@/lib/activityReport';
import { IdChip } from '@/components/IdChip';
import { loadContent } from '@/lib/contentReport';
import { ContentGrid } from './ContentGrid';
import { ReportView } from './ReportView';

export const metadata = { title: 'Activity report' };

async function Content({ params, searchParams }: PageProps<'/admin/batches/[id]/report'>) {
  const user = await requireUser('admin', 'trainer');
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await staffCanSeeBatch(user, id))) notFound();
  const batch = await queryOne<{ title: string; course: string }>(
    'SELECT b.title, c.title AS course FROM batches b JOIN courses c ON c.id = b.course_id WHERE b.id = $1 AND NOT b.archived',
    [id]
  );
  if (!batch) notFound();
  const live = (await searchParams).view === 'live';
  // The subject the person came from, only for the way back.
  const from = Number((await searchParams).subject);
  const keep = Number.isInteger(from) && from > 0 ? `subject=${from}` : '';
  // Trainers see names only, never students' contact details (same rule as the rest of the staff panel).
  const isAdmin = user.role === 'admin';
  const hide = <T extends { email: string; phone: string }>(list: T[]) => (isAdmin ? list : list.map((st) => ({ ...st, email: '', phone: '' })));
  const only = isAdmin ? null : (await staffSubjects(user, id)).ids;
  const report = live ? await loadActivity(id, only) : null;
  const all = live ? null : await loadContent(id, only);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  return (
    <>
      <Link href={`/admin/batches/${id}${keep && `?${keep}`}`} className="site-only no-print mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {batch.title}
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div>
          <h1 className="site-only text-xl font-bold tracking-tight">Activity report</h1>
          <p className="text-sm text-muted">
            {batch.course} · {batch.title}
          </p>
        </div>
        <IdChip code={`B-${id}`} className="ml-auto" />
      </div>
      <nav className="no-print mb-4 inline-flex gap-1 rounded-full border border-line bg-surface p-1" aria-label="Report">
        {[
          { on: !live, href: `/admin/batches/${id}/report${keep && `?${keep}`}`, label: 'All content' },
          { on: live, href: `/admin/batches/${id}/report?view=live${keep && `&${keep}`}`, label: 'Live classes and charts' },
        ].map((t) => (
          <Link key={t.label} href={t.href} aria-current={t.on ? 'page' : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${t.on ? 'bg-night text-white dark:bg-line' : 'text-muted hover:text-ink'}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {report && <ReportView batch={{ id, title: batch.title, course: batch.course }} students={hide(report.students)} sessions={report.sessions} today={today} />}
      {all && (
        <ContentGrid
          batch={{ id, title: batch.title, course: batch.course }}
          students={hide(all.students).map((s) => (isAdmin ? s : { ...s, enrolled: '', until: '' }))}
          items={all.items}
          cells={all.cells}
          staff={isAdmin ? 'admin' : 'trainer'}
        />
      )}
    </>
  );
}

export default function ReportPage(props: PageProps<'/admin/batches/[id]/report'>) {
  return (
    <div className="mx-auto max-w-[1680px]">
      <Suspense fallback={<Skeleton shape="report" label="Loading the report…" />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
