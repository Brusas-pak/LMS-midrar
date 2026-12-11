import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, Video } from 'lucide-react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { EditableTitle, InlineAdd } from '@/components/tree';
import { StatusBadge } from '@/components/StatusBadge';
import { BatchForm } from './BatchForm';

export const metadata = { title: 'Batch' };

type Batch = {
  id: string;
  title: string;
  status: string;
  start_date: string | Date | null;
  end_date: string | Date | null;
  short_desc: string;
  course: string;
  qualification: string;
};

const day = (d: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');

async function Content({ params, searchParams }: PageProps<'/admin/batches/[id]'>) {
  const user = await requireUser('admin', 'trainer');
  const canEdit = user.role === 'admin';
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const batch = await queryOne<Batch>(
    `SELECT b.id, b.title, b.status, b.start_date, b.end_date, b.short_desc,
            c.title AS course, q.title AS qualification
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE b.id = $1 AND NOT b.archived`,
    [id]
  );
  if (!batch) notFound();

  const subjects = await query<{ id: string; title: string }>(
    'SELECT id, title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id',
    [id]
  );
  const wanted = Number((await searchParams).subject);
  const current = subjects.find((s) => Number(s.id) === wanted) ?? subjects[0];
  const sections = current
    ? await query<{ id: string; title: string }>(
        'SELECT id, title FROM sections WHERE subject_id = $1 AND NOT archived ORDER BY sort, id',
        [current.id]
      )
    : [];

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/admin/courses" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Course Management
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div>
          <p className="text-xs font-semibold text-muted">
            {batch.qualification} · {batch.course}
          </p>
          <h1 className="text-xl font-bold tracking-tight">{batch.title}</h1>
        </div>
        <StatusBadge status={batch.status} />
        <span className="text-xs text-muted">Batch ID {batch.id}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="card">
          {/* Subject tabs */}
          <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 pt-3">
            {subjects.map((s) => {
              const active = current && s.id === current.id;
              return (
                <div
                  key={s.id}
                  className={`-mb-px flex items-center rounded-t-xl border px-1 ${
                    active ? 'border-line border-b-white bg-white' : 'border-transparent'
                  }`}
                >
                  <EditableTitle kind="subject" id={Number(s.id)} title={s.title} canEdit={canEdit && !!active}>
                    <Link
                      href={`/admin/batches/${id}?subject=${s.id}`}
                      className={`block px-2 py-2 text-sm ${active ? 'font-semibold text-brand-dark' : 'text-muted hover:text-ink'}`}
                    >
                      {s.title}
                    </Link>
                  </EditableTitle>
                </div>
              );
            })}
            {canEdit && <InlineAdd kind="subject" parentId={id} className="px-2 py-2" />}
          </div>

          {/* Sections of the chosen subject */}
          <div className="space-y-3 p-4">
            {!current && <p className="text-sm text-muted">Add a subject first (for example “Grammar”).</p>}
            {current &&
              sections.map((sec) => (
                <div key={sec.id} className="rounded-xl border border-line">
                  <div className="flex items-center px-4 py-3">
                    <EditableTitle kind="section" id={Number(sec.id)} title={sec.title} canEdit={canEdit}>
                      <h3 className="truncate font-semibold">
                        <span className="mr-2 text-xs font-normal text-muted">{sec.id}</span>
                        {sec.title}
                      </h3>
                    </EditableTitle>
                  </div>
                  <div className="flex items-center gap-2 border-t border-dashed border-line px-4 py-3 text-xs text-muted">
                    <Video size={14} /> Live classes, recordings and study material come in phase 2–4.
                  </div>
                </div>
              ))}
            {current && sections.length === 0 && <p className="text-sm text-muted">No sections in this subject yet.</p>}
            {current && canEdit && <InlineAdd kind="section" parentId={Number(current.id)} />}
          </div>
        </div>

        <aside className="card h-fit p-4">
          <h2 className="mb-3 text-sm font-bold tracking-tight">Batch settings</h2>
          <BatchForm
            canEdit={canEdit}
            batch={{
              id: Number(batch.id),
              title: batch.title,
              status: batch.status,
              start_date: day(batch.start_date),
              end_date: day(batch.end_date),
              short_desc: batch.short_desc,
            }}
          />
        </aside>
      </div>
    </div>
  );
}

export default function BatchPage(props: PageProps<'/admin/batches/[id]'>) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">Loading batch…</p>}>
      <Content {...props} />
    </Suspense>
  );
}
