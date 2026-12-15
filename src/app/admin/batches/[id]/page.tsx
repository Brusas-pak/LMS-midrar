import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, ClipboardList } from 'lucide-react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { EditableTitle, InlineAdd } from '@/components/tree';
import { StatusBadge } from '@/components/StatusBadge';
import { BatchForm } from './BatchForm';
import { SectionItems, type Item } from './SectionItems';
import { formatClassTime } from '@/lib/live';
import { zoomConfigured } from '@/lib/zoom';
import { Students, type Enrolled } from './Students';
import { CoverEditor } from './CoverEditor';
import { BatchCover } from '@/components/BatchCover';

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
  cover_key: string | null;
};

const day = (d: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');

async function Content({ params, searchParams }: PageProps<'/admin/batches/[id]'>) {
  const user = await requireUser('admin', 'trainer');
  const canEdit = user.role === 'admin';
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const batch = await queryOne<Batch>(
    `SELECT b.id, b.title, b.status, b.start_date, b.end_date, b.short_desc, b.cover_key,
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

  const itemRows = sections.length
    ? await query<{
        id: string; section_id: string; kind: string; title: string; size_bytes: string | null;
        url: string | null; visible: boolean; allow_download: boolean;
        start_at: Date | string | null; duration_min: number | null; attended: string | null;
      }>(
        `SELECT a.id, a.section_id, a.kind, a.title, a.size_bytes, a.url, a.visible, a.allow_download,
                l.start_at, l.duration_min,
                (SELECT count(DISTINCT t.user_id) FROM live_attendance t WHERE t.activity_id = a.id) AS attended
           FROM activities a LEFT JOIN live_classes l ON l.activity_id = a.id
          WHERE a.section_id = ANY($1::bigint[]) AND NOT a.archived ORDER BY a.sort, a.id`,
        [sections.map((s) => Number(s.id))]
      )
    : [];
  const itemsBySection = new Map<string, Item[]>();
  for (const r of itemRows) {
    const list = itemsBySection.get(String(r.section_id)) ?? [];
    list.push({
      id: Number(r.id), kind: r.kind, title: r.title, size: r.size_bytes ? Number(r.size_bytes) : null,
      url: r.url, visible: r.visible, allowDownload: r.allow_download,
      live: r.start_at
        ? { when: formatClassTime(r.start_at), minutes: Number(r.duration_min), attended: Number(r.attended ?? 0), batchId: id }
        : undefined,
    });
    itemsBySection.set(String(r.section_id), list);
  }

  const enrolled = (
    await query<{ id: string; name: string; email: string; status: string; expires_at: string | Date | null; expired: boolean; watched: string }>(
      `SELECT e.id, u.name, u.email, e.status, e.expires_at,
              (e.expires_at IS NOT NULL AND e.expires_at < CURRENT_DATE) AS expired,
              (SELECT count(*) FROM watch_progress w
                 JOIN activities a ON a.id = w.activity_id
                 JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
                WHERE w.user_id = u.id AND w.completed AND s.batch_id = e.batch_id) AS watched
         FROM enrollments e JOIN users u ON u.id = e.user_id
        WHERE e.batch_id = $1 ORDER BY u.name`,
      [id]
    )
  ).map<Enrolled>((r) => ({
    id: Number(r.id), name: r.name, email: r.email, status: r.status, expires: day(r.expires_at),
    expired: r.expired, watched: Number(r.watched),
  }));

  return (
    <div className="mx-auto max-w-[1680px]">
      <Link href="/admin/courses" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> Course Management
      </Link>
      <div className="rise relative mb-5 overflow-hidden rounded-2xl text-white">
        <BatchCover id={batch.id} title={batch.course} coverKey={batch.cover_key} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/10" />
        <div className="relative flex flex-wrap items-end gap-3 px-6 py-7">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white/70">
              {batch.qualification} · {batch.course}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{batch.title}</h1>
            <p className="mt-1 text-xs text-white/60">Batch ID {batch.id}</p>
          </div>
          <Link href={`/admin/batches/${batch.id}/results`} className="btn bg-white/95 text-ink hover:bg-white">
            <ClipboardList size={16} /> Results
          </Link>
          <span className="rounded-full bg-white px-1 py-0.5">
            <StatusBadge status={batch.status} />
          </span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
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
                  <SectionItems sectionId={Number(sec.id)} items={itemsBySection.get(String(sec.id)) ?? []} canEdit={canEdit} zoomReady={zoomConfigured()} />
                </div>
              ))}
            {current && sections.length === 0 && <p className="text-sm text-muted">No sections in this subject yet.</p>}
            {current && canEdit && <InlineAdd kind="section" parentId={Number(current.id)} />}
          </div>
        </div>

        <div className="space-y-5">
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
        <aside className="card h-fit p-4">
          <h2 className="mb-3 text-sm font-bold tracking-tight">Cover picture</h2>
          <CoverEditor batchId={Number(batch.id)} coverKey={batch.cover_key} canEdit={canEdit} />
        </aside>
        <aside className="card h-fit p-4">
          <h2 className="mb-3 text-sm font-bold tracking-tight">Students ({enrolled.length})</h2>
          <Students batchId={id} rows={enrolled} canEdit={canEdit} />
        </aside>
        </div>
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
