import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Award, CheckCircle2, ChevronLeft, ClipboardCheck, Download, ExternalLink, FileText, PlayCircle, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableBatch } from '@/lib/access';
import { query, queryOne } from '@/lib/db';
import { StudentShell } from '@/components/StudentShell';
import { BatchCover } from '@/components/BatchCover';
import { KindIcon, KIND_LABEL, formatSize } from '@/components/kinds';
import { classStatus, formatClassTime, type ClassStatus } from '@/lib/live';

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
  zoom_meeting_id: string | null;
  opens_at: Date | string | null;
  closes_at: Date | string | null;
  exam_minutes: number | null;
  best: number | null;
  best_total: number | null;
};

const TABS = [
  { key: 'live', short: 'Live', label: 'Live classes', icon: Video, kinds: ['live'] },
  { key: 'recordings', short: 'Videos', label: 'Recordings', icon: PlayCircle, kinds: ['video', 'audio'] },
  { key: 'files', short: 'Files', label: 'Notes & files', icon: FileText, kinds: ['pdf', 'image', 'document', 'link'] },
  { key: 'exams', short: 'Exams', label: 'Exams', icon: ClipboardCheck, kinds: ['exam'] },
] as const;
type TabKey = (typeof TABS)[number]['key'];

async function Course({ params, searchParams }: PageProps<'/learn/[id]'>) {
  const user = await requireUser();
  const id = Number((await params).id);
  const batch = await openableBatch(user, id);
  if (!batch) notFound();
  const sp = await searchParams;

  const subjects = await query<{ id: string; title: string }>(
    'SELECT id, title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id',
    [id]
  );
  const resultOut = Boolean(await queryOne('SELECT 1 FROM batch_results WHERE batch_id = $1 AND published', [id]));
  const current = subjects.find((s) => Number(s.id) === Number(sp.subject)) ?? subjects[0];
  const sections = current
    ? await query<{ id: string; title: string }>(
        'SELECT id, title FROM sections WHERE subject_id = $1 AND NOT archived ORDER BY sort, id',
        [current.id]
      )
    : [];
  const items = sections.length
    ? await query<Row>(
        `SELECT a.id, a.section_id, a.kind, a.title, a.size_bytes, a.url, a.allow_download,
                w.seconds_watched, w.duration_sec, w.completed, l.start_at, l.duration_min, l.zoom_meeting_id,
                e.opens_at, e.closes_at, e.duration_min AS exam_minutes,
                (SELECT max(t.score) FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = $2 AND t.submitted_at IS NOT NULL) AS best,
                (SELECT max(t.total) FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = $2 AND t.submitted_at IS NOT NULL) AS best_total
           FROM activities a
           LEFT JOIN watch_progress w ON w.activity_id = a.id AND w.user_id = $2
           LEFT JOIN live_classes l ON l.activity_id = a.id
           LEFT JOIN exams e ON e.activity_id = a.id
          WHERE a.section_id = ANY($1::bigint[]) AND NOT a.archived AND a.visible
          ORDER BY a.sort, a.id`,
        [sections.map((s) => Number(s.id)), user.id]
      )
    : [];

  const byTab = (key: TabKey) => items.filter((it) => (TABS.find((t) => t.key === key)!.kinds as readonly string[]).includes(it.kind));
  const counts = Object.fromEntries(TABS.map((t) => [t.key, byTab(t.key).length])) as Record<TabKey, number>;
  const liveRows = await Promise.all(
    byTab('live')
      .filter((it) => it.start_at && it.zoom_meeting_id)
      .map(async (it) => ({ it, state: await classStatus(it.start_at!, it.duration_min ?? 60, it.zoom_meeting_id!) }))
  );
  const liveOpen = liveRows.some((r) => r.state === 'live' || r.state === 'waiting');
  const liveOn = liveRows.some((r) => r.state === 'live');
  const wanted = TABS.find((t) => t.key === sp.tab)?.key;
  // Default tab: live while a class is on, else the first tab that has something.
  const tab: TabKey = wanted ?? (liveOpen ? 'live' : (TABS.find((t) => counts[t.key] > 0)?.key ?? 'live'));
  const list = byTab(tab);

  const recordings = byTab('recordings');
  const watched = recordings.filter((r) => r.completed).length;

  const href = (q: { subject?: string; tab?: string }) => {
    const p = new URLSearchParams();
    if (q.subject ?? current?.id) p.set('subject', String(q.subject ?? current!.id));
    if (q.tab) p.set('tab', q.tab);
    return `/learn/${id}?${p}`;
  };

  return (
    <>
      <Link href="/dashboard" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>

      <section className="rise relative overflow-hidden rounded-3xl text-white">
        <BatchCover id={batch.id} title={batch.course} coverKey={batch.cover_key} initials={false} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-transparent" />
        <div className="relative px-6 py-8 sm:px-8">
          <p className="text-xs font-semibold text-white/70">{batch.course}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{batch.title}</h1>
          {resultOut && (
            <Link href={`/learn/${id}/result`} className="btn mt-4 bg-white text-night hover:bg-brand-soft">
              <Award size={16} className="text-brand" /> My result card
            </Link>
          )}
          {recordings.length > 0 && (
            <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs backdrop-blur">
              <CheckCircle2 size={14} /> {watched} of {recordings.length} recordings watched in {current?.title}
            </p>
          )}
        </div>
      </section>

      {/* Subjects first (like the old LMS), then what is inside the chosen subject */}
      {subjects.length > 0 && (
        <nav className="mt-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
          {subjects.map((s) => {
            const active = current && s.id === current.id;
            return (
              <Link
                key={s.id}
                href={href({ subject: s.id })}
                className={`-mb-px shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                  active ? 'border-brand text-brand-dark' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {s.title}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Type tabs */}
      <nav className="mt-3 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-surface p-1">
        {TABS.map((t) => {
          const active = t.key === tab;
          const Icon = t.icon;
          return (
            <Link
              key={t.key}
              href={href({ tab: t.key })}
              scroll={false}
              className={`flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-sm font-semibold transition ${
                active ? 'bg-brand text-white shadow-sm' : 'text-muted hover:bg-paper hover:text-ink'
              }`}
            >
              <Icon size={16} className="hidden shrink-0 min-[380px]:block" />
              <span className="truncate sm:hidden">{t.short}</span>
              <span className="hidden truncate sm:inline">{t.label}</span>
              {t.key === 'live' && liveOn ? (
                <span className={`live-dot ${active ? 'bg-white' : ''}`} />
              ) : (
                <span className={`hidden text-xs sm:inline ${active ? 'text-white/80' : 'text-muted'}`}>{counts[t.key]}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div key={`${current?.id}-${tab}`} className="mt-4 space-y-5">
        {list.length === 0 && (
          <div className="card rise p-8 text-center text-sm text-muted">
            {tab === 'live' ? 'No live classes scheduled yet.' : tab === 'recordings' ? 'No recordings yet.' : tab === 'exams' ? 'No exams yet.' : 'No notes or files yet.'}
          </div>
        )}
        {tab === 'live' ? (
          <LiveList batchId={id} rows={liveRows} />
        ) : (
          sections.map((sec) => {
            const rows = list.filter((it) => String(it.section_id) === String(sec.id));
            if (!rows.length) return null;
            return (
              <div key={sec.id}>
                <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-muted">{sec.title}</h2>
                <ul className="card divide-y divide-line overflow-hidden">
                  {rows.map((it, i) => (
                    <ItemRow key={it.id} batchId={id} it={it} index={i} />
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

function LiveList({ batchId, rows }: { batchId: number; rows: { it: Row; state: ClassStatus }[] }) {
  const withState = [...rows];
  const order = { live: 0, waiting: 1, upcoming: 2, ended: 3 } as const;
  withState.sort((a, b) =>
    a.state !== b.state
      ? order[a.state] - order[b.state]
      : (new Date(a.it.start_at!).getTime() - new Date(b.it.start_at!).getTime()) * (a.state === 'ended' ? -1 : 1)
  );
  return (
    <ul className="space-y-2">
      {withState.map(({ it, state }, i) => {
        const d = new Date(it.start_at!);
        return (
          <li
            key={it.id}
            className={`card rise flex items-center gap-4 p-4 ${state === 'live' ? 'border-red-200' : state === 'waiting' ? 'border-amber-200' : ''} ${state === 'ended' ? 'opacity-60' : ''}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className={`grid w-14 shrink-0 place-items-center rounded-xl py-2 ${state === 'live' ? 'bg-red-50 text-red-600' : 'bg-paper text-ink'}`}>
              <span className="text-[10px] font-bold uppercase">{d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', month: 'short' })}</span>
              <span className="text-xl font-bold leading-none">{d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric' })}</span>
            </div>
            <div className="min-w-0 flex-1">
              {state === 'live' && (
                <p className="flex items-center gap-2 text-xs font-semibold text-red-600">
                  <span className="live-dot" /> LIVE NOW
                </p>
              )}
              {state === 'waiting' && <p className="text-xs font-semibold text-amber-700">Starting soon</p>}
              <p className="truncate font-semibold">{it.title}</p>
              <p className="text-xs text-muted">
                {formatClassTime(it.start_at!)} · {it.duration_min} min
              </p>
            </div>
            {state === 'live' || state === 'waiting' ? (
              <Link href={`/learn/${batchId}/live/${it.id}`} className="btn-primary shrink-0">
                Join
              </Link>
            ) : (
              <span className="shrink-0 rounded-full bg-paper px-3 py-1 text-xs text-muted">{state === 'upcoming' ? 'Upcoming' : 'Ended'}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Exam timing as students see it (the server decides again when they press Start). */
function examLabel(it: Row) {
  if (!it.opens_at || !it.closes_at) return '';
  const now = Date.now();
  if (now < new Date(it.opens_at).getTime()) return `Opens ${formatClassTime(it.opens_at)}`;
  if (now >= new Date(it.closes_at).getTime()) return 'Closed';
  return `Open until ${formatClassTime(it.closes_at)}`;
}

function ItemRow({ batchId, it, index }: { batchId: number; it: Row; index: number }) {
  const playable = it.kind === 'video' || it.kind === 'audio';
  const exam = it.kind === 'exam';
  const href = it.kind === 'link' ? it.url! : playable ? `/learn/${batchId}/watch/${it.id}` : exam ? `/learn/${batchId}/exam/${it.id}` : `/api/files/${it.id}`;
  const newTab = !playable && !exam;
  const examState = exam ? examLabel(it) : '';
  const pct =
    playable && it.duration_sec ? Math.min(100, Math.round(((it.seconds_watched ?? 0) / it.duration_sec) * 100)) : null;
  return (
    <li className="rise group relative" style={{ animationDelay: `${index * 40}ms` }}>
      <div className="flex items-center gap-3 px-5 py-3.5 transition group-hover:bg-paper/60">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper transition group-hover:bg-surface">
          <KindIcon kind={it.kind} size={20} />
        </span>
        <a
          href={href}
          {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="min-w-0 flex-1 after:absolute after:inset-0"
        >
          <span className="block truncate text-sm font-semibold">{it.title}</span>
          <span className="text-xs text-muted">
            {KIND_LABEL[it.kind]}
            {it.size_bytes && !playable ? ` · ${formatSize(it.size_bytes)}` : ''}
            {examState && ` · ${it.exam_minutes} min · ${examState}`}
          </span>
        </a>
        {playable &&
          (it.completed ? (
            <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-600">
              <CheckCircle2 size={15} /> Watched
            </span>
          ) : pct !== null && pct > 0 ? (
            <span className="shrink-0 text-xs font-semibold text-brand-dark">{pct}%</span>
          ) : null)}
        {exam && it.best !== null && (
          <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">
            {it.best}/{it.best_total}
          </span>
        )}
        {it.kind === 'link' && <ExternalLink size={15} className="shrink-0 text-muted" />}
        {it.allow_download && it.kind !== 'link' && !exam && (
          <a
            href={`/api/files/${it.id}?download=1`}
            title="Download"
            className="relative z-10 shrink-0 rounded-lg p-1.5 text-muted hover:bg-surface hover:text-brand-dark"
          >
            <Download size={16} />
          </a>
        )}
      </div>
      {playable && pct !== null && pct > 0 && !it.completed && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-paper">
          <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
        </div>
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
