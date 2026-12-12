import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft, Download, ExternalLink } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableBatch } from '@/lib/access';
import { query } from '@/lib/db';
import { StudentShell } from '@/components/StudentShell';
import { KindIcon, KIND_LABEL, formatSize } from '@/components/kinds';
import { formatClassTime, liveState } from '@/lib/live';

export const metadata = { title: 'Course' };

type Row = {
  id: string;
  section_id: string;
  kind: string;
  title: string;
  size_bytes: string | null;
  url: string | null;
  allow_download: boolean;
  seconds_watched: number | null;
  duration_sec: number | null;
  completed: boolean | null;
  start_at: Date | string | null;
  duration_min: number | null;
};

async function Course({ params, searchParams }: PageProps<'/learn/[id]'>) {
  const user = await requireUser();
  const id = Number((await params).id);
  const batch = await openableBatch(user, id);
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
  const items = sections.length
    ? await query<Row>(
        `SELECT a.id, a.section_id, a.kind, a.title, a.size_bytes, a.url, a.allow_download,
                w.seconds_watched, w.duration_sec, w.completed, l.start_at, l.duration_min
           FROM activities a
           LEFT JOIN watch_progress w ON w.activity_id = a.id AND w.user_id = $2
           LEFT JOIN live_classes l ON l.activity_id = a.id
          WHERE a.section_id = ANY($1::bigint[]) AND NOT a.archived AND a.visible
          ORDER BY a.sort, a.id`,
        [sections.map((s) => Number(s.id)), user.id]
      )
    : [];

  return (
    <>
      <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>
      <div className="rounded-2xl bg-ink p-6 text-white">
        <p className="text-xs font-semibold text-white/60">{batch.course}</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{batch.title}</h1>
      </div>

      {/* Subject tabs */}
      <nav className="my-4 flex gap-2 overflow-x-auto pb-1">
        {subjects.map((s) => {
          const active = current && s.id === current.id;
          return (
            <Link
              key={s.id}
              href={`/learn/${id}?subject=${s.id}`}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                active ? 'bg-brand text-white' : 'border border-line bg-white text-ink hover:border-brand'
              }`}
            >
              {s.title}
            </Link>
          );
        })}
      </nav>

      {!current && <div className="card p-6 text-sm text-muted">Nothing here yet.</div>}
      <div className="space-y-3">
        {sections.map((sec, i) => {
          const list = items.filter((it) => String(it.section_id) === String(sec.id));
          return (
            <details key={sec.id} open={i === 0} className="card group overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 font-semibold">
                {sec.title}
                <span className="text-xs font-normal text-muted">{list.length} item{list.length === 1 ? '' : 's'}</span>
              </summary>
              {list.length === 0 ? (
                <p className="border-t border-line px-5 py-3 text-sm text-muted">No content available.</p>
              ) : (
                <ul className="divide-y divide-line border-t border-line">
                  {list.map((it) => (
                    <ItemRow key={it.id} batchId={id} it={it} />
                  ))}
                </ul>
              )}
            </details>
          );
        })}
      </div>
    </>
  );
}

function ItemRow({ batchId, it }: { batchId: number; it: Row }) {
  if (it.kind === 'live' && it.start_at) return <LiveRow batchId={batchId} it={it} />;
  const playable = it.kind === 'video' || it.kind === 'audio';
  const href = it.kind === 'link' ? it.url! : playable ? `/learn/${batchId}/watch/${it.id}` : `/api/files/${it.id}`;
  const newTab = !playable;
  const pct =
    playable && it.duration_sec ? Math.min(100, Math.round(((it.seconds_watched ?? 0) / it.duration_sec) * 100)) : null;
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <KindIcon kind={it.kind} />
      <a
        href={href}
        {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="min-w-0 flex-1 hover:text-brand-dark"
      >
        <span className="block truncate text-sm font-medium">{it.title}</span>
        <span className="text-xs text-muted">
          {KIND_LABEL[it.kind]}
          {it.size_bytes && !playable ? ` · ${formatSize(it.size_bytes)}` : ''}
          {it.completed ? ' · watched' : pct !== null && pct > 0 ? ` · ${pct}% watched` : ''}
        </span>
      </a>
      {it.kind === 'link' && <ExternalLink size={15} className="text-muted" />}
      {it.allow_download && it.kind !== 'link' && (
        <a href={`/api/files/${it.id}?download=1`} title="Download" className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-brand-dark">
          <Download size={16} />
        </a>
      )}
    </li>
  );
}

function LiveRow({ batchId, it }: { batchId: number; it: Row }) {
  const state = liveState(it.start_at!, it.duration_min ?? 60);
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <KindIcon kind="live" />
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{it.title}</span>
        <span className="text-xs text-muted">
          Live class · {formatClassTime(it.start_at!)} · {it.duration_min} min
          {state === 'ended' && ' · ended'}
        </span>
      </div>
      {state === 'open' ? (
        <Link href={`/learn/${batchId}/live/${it.id}`} className="btn-primary py-1.5">
          Join now
        </Link>
      ) : (
        <span className="rounded-full bg-paper px-3 py-1 text-xs text-muted">{state === 'upcoming' ? 'Upcoming' : 'Ended'}</span>
      )}
    </li>
  );
}

export default function LearnPage(props: PageProps<'/learn/[id]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<p className="text-sm text-muted">Loading course…</p>}>
        <Course {...props} />
      </Suspense>
    </StudentShell>
  );
}
