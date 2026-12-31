import { Skeleton } from '@/components/Skeleton';
import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BarChart3, Check, ChevronDown, ChevronLeft, ClipboardList, Pencil, Layers } from 'lucide-react';
import { query, queryOne } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { staffCanSeeBatch, staffSubjects } from '@/lib/access';
import { EditableTitle, InlineAdd } from '@/components/tree';
import { StatusBadge } from '@/components/StatusBadge';
import { BatchForm } from './BatchForm';
import { SectionItems, type Item } from './SectionItems';
import { formatClassTime } from '@/lib/live';
import { pkTime } from '@/lib/scheduleToday';
import { zoomConfigured } from '@/lib/zoom';
import { Students, type Enrolled } from './Students';
import { CoverEditor } from './CoverEditor';
import { Fold } from '@/components/Fold';
import { SectionFold } from './SectionFold';
import { CopySectionButton, PasteSection } from './SectionClipboard';
import { Sortable } from '@/components/Sortable';
import { Trainers } from './Trainers';
import { SubjectTeachers } from './SubjectTeachers';
import { TeacherFolders } from './TeacherFolders';
import { IdChip } from '@/components/IdChip';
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
  price: string;
  duration: string;
  sessions: number | null;
  delivery: string;
  in_popup: boolean;
  in_order: boolean;
};

const day = (d: string | Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : '');

async function Content({ params, searchParams }: PageProps<'/admin/batches/[id]'>) {
  const user = await requireUser('admin', 'trainer');
  const canEdit = user.role === 'admin';
  const id = Number((await params).id);
  if (!Number.isInteger(id) || !(await staffCanSeeBatch(user, id))) notFound();

  const batch = await queryOne<Batch>(
    `SELECT b.id, b.title, b.status, b.start_date, b.end_date, b.short_desc, b.cover_key,
            b.price, b.duration, b.sessions, b.delivery, b.in_popup, b.in_order,
            c.title AS course, q.title AS qualification
       FROM batches b JOIN courses c ON c.id = b.course_id JOIN qualifications q ON q.id = c.qualification_id
      WHERE b.id = $1 AND NOT b.archived`,
    [id]
  );
  if (!batch) notFound();

  // A teacher sees only their own subjects.
  const { list: subjects, ids: subjectIds } = await staffSubjects(user, id);
  const sp = await searchParams;
  const wanted = Number(sp.subject);
  // A published batch opens as a clean read-only view; "Edit content" shows every tool. Drafts open in edit mode.
  const editing = canEdit && (sp.edit === '1' || (sp.edit !== '0' && batch.status === 'draft'));
  const openSection = String(sp.open ?? ''); // Find by ID opens the section that holds the item
  const current = subjects.find((s) => Number(s.id) === wanted) ?? subjects[0];
  const sections = current
    ? await query<{ id: string; title: string; teacher_adds: boolean }>(
        'SELECT id, title, teacher_adds FROM sections WHERE subject_id = $1 AND NOT archived ORDER BY sort, id',
        [current.id]
      )
    : [];

  const itemRows = sections.length
    ? await query<{
        id: string; section_id: string; kind: string; title: string; size_bytes: string | null;
        url: string | null; visible: boolean; allow_download: boolean; is_demo: boolean; mine: boolean; added_by: string | null;
        start_at: Date | string | null; opens_at: Date | string | null; duration_min: number | null; lead_min: number | null; attended: string | null;
      }>(
        `SELECT a.id, a.section_id, a.kind, a.title, a.size_bytes, a.url, a.visible, a.allow_download, a.is_demo,
                a.created_by = $2 AS mine, (SELECT u.name FROM users u WHERE u.id = a.created_by AND u.role = 'trainer') AS added_by,
                l.start_at, l.duration_min, l.lead_min,
                CASE WHEN l.start_at > now() THEN l.start_at - make_interval(mins => COALESCE(l.lead_min, 15)) END AS opens_at,
                (SELECT count(DISTINCT t.user_id) FROM live_attendance t WHERE t.activity_id = a.id) AS attended
           FROM activities a LEFT JOIN live_classes l ON l.activity_id = a.id
          WHERE a.section_id = ANY($1::bigint[]) AND NOT a.archived ORDER BY a.sort, a.id`,
        [sections.map((s) => Number(s.id)), user.id]
      )
    : [];
  const itemsBySection = new Map<string, Item[]>();
  for (const r of itemRows) {
    const list = itemsBySection.get(String(r.section_id)) ?? [];
    list.push({
      id: Number(r.id), kind: r.kind, title: r.title, size: r.size_bytes ? Number(r.size_bytes) : null,
      url: r.url, visible: r.visible, allowDownload: r.allow_download, demo: r.is_demo, mine: r.mine && r.kind !== 'live' && r.kind !== 'exam', by: canEdit ? r.added_by ?? undefined : undefined,
      live: r.start_at
        ? { when: formatClassTime(r.start_at) + (r.opens_at ? ` · link opens ${pkTime(r.opens_at)}` : ''), local: karachiLocal(r.start_at), lead: Number(r.lead_min ?? 15), minutes: Number(r.duration_min), attended: Number(r.attended ?? 0), batchId: id }
        : undefined,
    });
    itemsBySection.set(String(r.section_id), list);
  }

  const enrolled = (
    await query<{ id: string; user_id: string; name: string; email: string; status: string; expires_at: string | Date | null; expired: boolean; watched: string }>(
      `SELECT e.id, u.id AS user_id, u.name, u.email, e.status, e.expires_at,
              COALESCE((e.expires_at < CURRENT_DATE OR EXISTS (SELECT 1 FROM batches b WHERE b.id = e.batch_id AND b.end_date < CURRENT_DATE AND NOT COALESCE(e.expires_at > b.end_date, false))), false) AS expired,
              (SELECT count(*) FROM watch_progress w
                 JOIN activities a ON a.id = w.activity_id
                 JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
                WHERE w.user_id = u.id AND w.completed AND s.batch_id = e.batch_id AND ($2::boolean OR s.id = ANY($3::bigint[]))) AS watched
         FROM enrollments e JOIN users u ON u.id = e.user_id
        WHERE e.batch_id = $1 AND u.deleted_at IS NULL ORDER BY u.name`,
      [id, canEdit, subjectIds]
    )
  ).map<Enrolled>((r) => ({
    id: Number(r.id), userId: Number(r.user_id), name: r.name, email: canEdit ? r.email : '', status: r.status, expires: day(r.expires_at),
    expired: r.expired, watched: Number(r.watched),
  }));

  const batchEnded = !!batch.end_date && day(batch.end_date) < new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const recDefault = editing
    ? Boolean((await queryOne<{ value: { autoAdd?: boolean } }>("SELECT value FROM app_settings WHERE key = 'recordings'"))?.value?.autoAdd)
    : false;
  const zoomAccounts = editing
    ? (await query<{ id: string; label: string }>('SELECT id, label FROM zoom_accounts WHERE active ORDER BY id')).map((a) => ({ id: Number(a.id), label: a.label }))
    : [];

  const trainers = canEdit
    ? await query<{ id: string; name: string; email: string; on: boolean }>(
        `SELECT u.id, u.name, u.email, EXISTS (SELECT 1 FROM batch_trainers t WHERE t.batch_id = $1 AND t.user_id = u.id AND t.active) AS on
           FROM users u WHERE u.role = 'trainer' AND u.active ORDER BY u.name`,
        [id]
      )
    : [];
  const chosen = canEdit && subjectIds.length
    ? (await query<{ subject_id: string; user_id: string }>('SELECT subject_id, user_id FROM subject_trainers WHERE active AND subject_id = ANY($1::bigint[])', [subjectIds]))
        .map((r) => ({ subject: Number(r.subject_id), user: Number(r.user_id) }))
    : [];
  const inBatch = new Set(trainers.filter((t) => t.on).map((t) => Number(t.id)));
  const teaching = chosen.filter((c) => inBatch.has(c.user)); // only logins that are on, and still in this batch

  return (
    <div className="mx-auto max-w-[1680px]">
      <Link href="/admin/courses" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> {canEdit ? 'Course Management' : 'My courses'}
      </Link>
      {/* Phone app: the batch in one card, its other pages as four equal tabs. */}
      <div className="app-only mb-3.5">
        <section className="card p-4">
          <div className="flex items-center gap-3">
            <span className="ap-thumb"><BatchCover id={batch.id} title={batch.course} coverKey={batch.cover_key} className="h-full w-full" /></span>
            <div className="min-w-0 flex-1">
              <h1 className="text-[17px] font-bold leading-snug tracking-tight" dir="auto">{batch.course}</h1>
              <p className="text-[13px] text-muted" dir="auto">{batch.title}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <span className="mr-auto flex items-center gap-2 text-[13px] text-muted">B-{batch.id} · {enrolled.length} {enrolled.length === 1 ? 'student' : 'students'} <StatusBadge status={batch.status} /></span>
            {canEdit && (
              <Link replace href={`/admin/batches/${batch.id}?${current ? `subject=${current.id}&` : ''}edit=${editing ? 0 : 1}`} className={editing ? 'btn-primary min-h-11' : 'btn-ghost min-h-11 border border-line'}>
                {editing ? <><Check size={16} /> Done</> : <><Pencil size={16} /> Edit</>}
              </Link>
            )}
          </div>
        </section>
        <nav className="ap-seg !mb-0 mt-3.5" aria-label="Parts of this batch">
          <Link href={`/admin/batches/${batch.id}`} replace aria-current="page">Lessons</Link>
          <Link href={`/admin/batches/${batch.id}/results${current ? `?subject=${current.id}` : ''}`}>Results</Link>
          <Link href={`/admin/batches/${batch.id}/report${current ? `?subject=${current.id}` : ''}`}>Activity</Link>
          <Link href={`/admin/batches/${batch.id}/cards${current ? `?subject=${current.id}` : ''}`}>Cards</Link>
        </nav>
      </div>
      <div className="site-only rise relative mb-5 overflow-hidden rounded-2xl text-white">
        <BatchCover id={batch.id} title={batch.course} coverKey={batch.cover_key} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/10" />
        <div className="relative flex flex-wrap items-end gap-3 px-6 py-7">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white/70">
              {batch.qualification} · {batch.course}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{batch.title}</h1>
            <p className="mt-1 flex items-center gap-2 text-xs text-white/60">
              Batch ID <IdChip code={`B-${batch.id}`} className="border-white/25 bg-white/10 text-white/80 hover:text-white" />
            </p>
          </div>
          {canEdit && (
            <Link
              href={`/admin/batches/${batch.id}?${current ? `subject=${current.id}&` : ''}edit=${editing ? 0 : 1}`}
              className={`btn ${editing ? 'bg-brand text-white hover:bg-brand-dark' : 'bg-white/95 text-night hover:bg-white'}`}
            >
              {editing ? <><Check size={16} /> Done editing</> : <><Pencil size={16} /> Edit content</>}
            </Link>
          )}
          <Link href={`/admin/batches/${batch.id}/report${current ? `?subject=${current.id}` : ''}`} className="btn bg-white/95 text-night hover:bg-white">
            <BarChart3 size={16} /> Activity report
          </Link>
          <Link href={`/admin/batches/${batch.id}/results${current ? `?subject=${current.id}` : ''}`} className="btn bg-white/95 text-night hover:bg-white">
            <ClipboardList size={16} /> Results
          </Link>
          <Link href={`/admin/batches/${batch.id}/cards${current ? `?subject=${current.id}` : ''}`} className="btn bg-white/95 text-night hover:bg-white">
            <Layers size={16} /> Flashcards
          </Link>
          <span className="rounded-full bg-surface px-1 py-0.5">
            <StatusBadge status={batch.status} />
          </span>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="card">
          {/* Subject tabs */}
          <div className="staff-subjects flex flex-wrap items-center gap-1 border-b border-line px-3 pt-3">
            <Sortable kind="subject" parentId={id} ids={subjects.map((s) => Number(s.id))} disabled={!canEdit} grip={false} className="flex flex-wrap items-center gap-1">
            {subjects.map((s) => {
              const active = current && s.id === current.id;
              return (
                <div
                  key={`${s.id}-${active ? 'on' : 'off'}`}
                  className={`-mb-px flex items-center rounded-t-xl border px-1 ${
                    active ? 'tab-pop border-line border-b-surface bg-surface' : 'border-transparent'
                  }`}
                >
                  <EditableTitle kind="subject" id={Number(s.id)} title={s.title} canEdit={editing && !!active}>
                    <Link
                      href={`/admin/batches/${id}?subject=${s.id}${editing ? '&edit=1' : sp.edit === '0' ? '&edit=0' : ''}`}
                      aria-current={active ? 'true' : undefined}
                      className={`block px-2 py-2 text-sm ${active ? 'font-semibold text-brand-dark' : 'text-muted hover:text-ink'}`}
                    >
                      {s.title}
                    </Link>
                  </EditableTitle>
                </div>
              );
            })}
            </Sortable>
            {canEdit && <InlineAdd kind="subject" parentId={id} className="px-2 py-2" />}
          </div>

          {/* Sections of the chosen subject */}
          <div key={current ? String(current.id) : 'none'} className="settle-in space-y-3 p-4">
            {!current && <p className="text-sm text-muted">{canEdit ? 'Add a subject first (for example “Grammar”).' : 'No subjects here yet.'}</p>}
            {current && canEdit && (
              <SubjectTeachers
                key={`t-${current.id}`}
                subjectId={Number(current.id)}
                subject={current.title}
                all={trainers.map((t) => ({ id: Number(t.id), name: t.name, email: t.email, inBatch: t.on }))}
                chosen={teaching.filter((c) => c.subject === Number(current.id)).map((c) => c.user)}
                closed={chosen.some((c) => c.subject === Number(current.id))}
                alone={subjects.length === 1 || inBatch.size <= 1}
              />
            )}
            {current && editing && sections.length > 0 && (
              <TeacherFolders
                key={`f-${current.id}-${sections.map((s) => s.id).join()}`}
                subjectId={Number(current.id)}
                folders={sections.map((s) => ({ id: Number(s.id), title: s.title, on: s.teacher_adds }))}
                more={subjects.length > 1}
              />
            )}
            {current && (
              <Sortable kind="section" parentId={Number(current.id)} ids={sections.map((s) => Number(s.id))} disabled={!canEdit} className="space-y-3">
              {sections.map((sec, i) => {
                const items = itemsBySection.get(String(sec.id)) ?? [];
                return editing ? (
                  <SectionFold
                    key={sec.id}
                    defaultOpen={i === 0 || String(sec.id) === openSection}
                    count={items.length}
                    id={<IdChip code={`SE-${sec.id}`} />}
                    title={
                      <div className="flex items-center gap-1">
                        <div className="min-w-0 flex-1">
                          <EditableTitle kind="section" id={Number(sec.id)} title={sec.title} canEdit>
                            <h3 className="truncate font-semibold">{sec.title}</h3>
                          </EditableTitle>
                        </div>
                        <CopySectionButton id={Number(sec.id)} title={sec.title} />
                      </div>
                    }
                  >
                    <SectionItems sectionId={Number(sec.id)} items={items} canEdit zoomReady={zoomConfigured()} zoomAccounts={zoomAccounts} recDefault={recDefault} />
                  </SectionFold>
                ) : (
                  // View mode: each section folds; the first one starts open.
                  <details key={sec.id} id={`se-${sec.id}`} open={i === 0 || String(sec.id) === openSection || (!canEdit && sec.teacher_adds)} className="group/sec scroll-mt-24 rounded-xl border border-line">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                      <ChevronDown size={17} className="shrink-0 -rotate-90 text-muted transition group-open/sec:rotate-0" />
                      <h3 className="min-w-0 flex-1 truncate font-semibold">{sec.title}</h3>
                      {sec.teacher_adds && <span className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">{canEdit ? 'Teacher adds' : 'You can add'}</span>}
                      <span className="shrink-0 text-xs text-muted">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
                      <IdChip code={`SE-${sec.id}`} />
                    </summary>
                    <SectionItems sectionId={Number(sec.id)} items={items} canEdit={false} zoomReady={false} manageLive={canEdit} teacher={!canEdit && sec.teacher_adds} />
                  </details>
                );
              })}
              </Sortable>
            )}
            {current && sections.length === 0 && <p className="text-sm text-muted">No sections in this subject yet.</p>}
            {current && editing && <PasteSection subjectId={Number(current.id)} />}
            {current && canEdit && <InlineAdd kind="section" parentId={Number(current.id)} />}
          </div>
        </div>

        <div className="space-y-5">
          {editing ? (
            <>
              <aside className="card h-fit p-4">
                <h2 className="mb-3 text-sm font-bold tracking-tight">Batch settings</h2>
                <BatchForm
                  canEdit
                  batch={{
                    id: Number(batch.id),
                    title: batch.title,
                    status: batch.status,
                    start_date: day(batch.start_date),
                    end_date: day(batch.end_date),
                    short_desc: batch.short_desc,
                    price: batch.price,
                    duration: batch.duration,
                    sessions: batch.sessions ? String(batch.sessions) : '',
                    delivery: batch.delivery,
                    in_popup: batch.in_popup,
                    in_order: batch.in_order,
                  }}
                />
              </aside>
              <aside className="card h-fit p-4">
                <h2 className="mb-3 text-sm font-bold tracking-tight">Teachers</h2>
                <p className="mb-2 text-xs text-muted">They show on this batch&rsquo;s page on the website. Choose who teaches which subject inside each subject.</p>
                <Trainers
                  batchId={id}
                  all={trainers.map((t) => ({
                    id: Number(t.id), name: t.name,
                    subjects: subjects.filter((s) => teaching.some((c) => c.user === Number(t.id) && c.subject === Number(s.id))).map((s) => s.title).join(', '),
                  }))}
                  chosen={trainers.filter((t) => t.on).map((t) => Number(t.id))}
                />
              </aside>
              <aside className="card h-fit p-4">
                <h2 className="mb-3 text-sm font-bold tracking-tight">Cover picture</h2>
                <CoverEditor batchId={Number(batch.id)} coverKey={batch.cover_key} canEdit />
              </aside>
            </>
          ) : (
            <aside className="card h-fit p-4">
              <h2 className="mb-3 text-sm font-bold tracking-tight">About this batch</h2>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Starts</dt>
                  <dd className="font-medium">{day(batch.start_date) || '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Ends</dt>
                  <dd className="font-medium">{day(batch.end_date) || '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Subjects</dt>
                  <dd className="font-medium">{subjects.length}</dd>
                </div>
              </dl>
              {batch.short_desc && <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{batch.short_desc}</p>}
            </aside>
          )}
          <Fold className="group/st card h-fit">
            <summary className="flex cursor-pointer list-none items-center gap-2 p-4 [&::-webkit-details-marker]:hidden">
              <h2 className="flex-1 text-sm font-bold tracking-tight">Students ({enrolled.length})</h2>
              <ChevronDown size={17} className="text-muted transition group-open/st:rotate-180" />
            </summary>
            <div className="px-4 pb-4">
              <Students rows={enrolled} isAdmin={canEdit} batchEnd={day(batch.end_date)} reopen={batchEnded ? undefined : { batchId: id, until: day(batch.end_date) }} />
            </div>
          </Fold>
        </div>
      </div>
    </div>
  );
}

export default function BatchPage(props: PageProps<'/admin/batches/[id]'>) {
  return (
    <Suspense fallback={<Skeleton shape="batch" label="Loading batch…" />}>
      <Content {...props} />
    </Suspense>
  );
}

/** "2026-12-19T17:50" in Pakistan time, for a datetime-local input. */
function karachiLocal(d: Date | string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(d))
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
