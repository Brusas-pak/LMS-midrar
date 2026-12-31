import { Skeleton } from '@/components/Skeleton';
import { Notices } from '@/components/Notices';
import { LIVE_TODAY } from '@/lib/liveToday';
import { Suspense } from 'react';
import Link from 'next/link';
import { ClassHere } from '@/components/ClassHere';
import { LiveWatch } from '@/components/LiveWatch';
import { notFound, redirect } from 'next/navigation';
import { Activity, Award, BellRing, CheckCircle2, ChevronDown, ChevronLeft, ClipboardCheck, Download, ExternalLink, FileSignature, FileText, Layers, Lock, NotebookPen, PlayCircle, Video } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { openableBatch, waitsForEarlier } from '@/lib/access';
import { examsToTake, lorNotes, pkTime } from '@/lib/studentNotes';
import { notesIn } from '@/lib/classNotes';
import { cardsToReview, deckSizes } from '@/lib/flashcards';
import { forBatch, studentReminders, unreadMarks } from '@/lib/reminders';
import { Reminders } from '@/components/Reminders';
import { query, queryOne } from '@/lib/db';
import { WaitingCount } from '@/components/waiting';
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
  locked: boolean;
  start_at: Date | string | null;
  duration_min: number | null;
  zoom_meeting_id: string | null;
  zoom_account_id: string | null;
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
  { key: 'activity', short: 'Activity', label: 'Your activity', icon: Activity, kinds: [] },
] as const;
type TabKey = (typeof TABS)[number]['key'];

async function Course({ params, searchParams }: PageProps<'/learn/[id]'>) {
  const user = await requireUser();
  const id = Number((await params).id);
  // Staff see a batch in the staff panel (the student view here is for students).
  if (user.role !== 'student' && Number.isInteger(id)) redirect(`/admin/batches/${id}`);
  const batch = await openableBatch(user, id);
  if (!batch) notFound();
  const sp = await searchParams;
  const student = user.role === 'student';

  // Together: none of these waits for another.
  const [subjects, result, upcomingExams, lor, all, decks, written] = await Promise.all([
    query<{ id: string; title: string }>('SELECT id, title FROM subjects WHERE batch_id = $1 AND NOT archived ORDER BY sort, id', [id]),
    queryOne('SELECT 1 FROM batch_results WHERE batch_id = $1 AND published', [id]),
    // Exams in any subject of this course, so a student on another subject tab still sees them.
    student ? examsToTake(user.id, [Number(id)]) : [],
    student ? lorNotes(user.id) : null,
    student ? studentReminders(user.id) : null,
    deckSizes(id),
    student ? notesIn(user.id, id) : 0,
  ]);
  const resultOut = Boolean(result);
  const lorHere = lor?.notes.filter((n) => n.batchId === Number(id)) ?? [];
  const mine = all && forBatch(all, Number(id));
  const wait = mine ? unreadMarks(mine).length : 0;
  const current = subjects.find((s) => Number(s.id) === Number(sp.subject)) ?? subjects[0];
  const deckSize = current ? (decks.get(Number(current.id)) ?? 0) : 0;
  const toReview = deckSize ? ((await cardsToReview(user.id, [id])).find((d) => d.subjectId === Number(current!.id))?.count ?? 0) : 0;
  const sections = current
    ? await query<{ id: string; title: string }>(
        'SELECT id, title FROM sections WHERE subject_id = $1 AND NOT archived ORDER BY sort, id',
        [current.id]
      )
    : [];
  const items = sections.length
    ? await query<Row>(
        `SELECT a.id, a.section_id, a.kind, a.title, a.size_bytes, a.url, a.allow_download,
                w.seconds_watched, w.duration_sec, w.completed, l.start_at, l.duration_min, l.zoom_meeting_id, l.zoom_account_id,
                e.opens_at, e.closes_at, e.duration_min AS exam_minutes,
                (SELECT max(t.score) FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = $2 AND t.submitted_at IS NOT NULL) AS best,
                (SELECT max(t.total) FROM exam_attempts t WHERE t.activity_id = a.id AND t.user_id = $2 AND t.submitted_at IS NOT NULL) AS best_total,
                COALESCE(${waitsForEarlier('$2')}, false) AS locked
           FROM activities a
           JOIN sections x ON x.id = a.section_id
           JOIN subjects s ON s.id = x.subject_id
           JOIN batches b ON b.id = s.batch_id
           LEFT JOIN watch_progress w ON w.activity_id = a.id AND w.user_id = $2
           LEFT JOIN live_classes l ON l.activity_id = a.id
           LEFT JOIN exams e ON e.activity_id = a.id
          WHERE a.section_id = ANY($1::bigint[]) AND NOT a.archived AND a.visible
            AND (a.kind <> 'live' OR ${LIVE_TODAY})
          ORDER BY a.sort, a.id`,
        [sections.map((s) => Number(s.id)), user.id]
      )
    : [];

  const byTab = (key: TabKey) => items.filter((it) => (TABS.find((t) => t.key === key)!.kinds as readonly string[]).includes(it.kind));
  const counts = Object.fromEntries(TABS.map((t) => [t.key, byTab(t.key).length])) as Record<TabKey, number>;
  const liveRows = await Promise.all(
    byTab('live')
      .filter((it) => it.start_at && it.zoom_meeting_id)
      .map(async (it) => ({ it, state: await classStatus(it.start_at!, it.duration_min ?? 60, it.zoom_meeting_id!, it.zoom_account_id == null ? null : Number(it.zoom_account_id), true) }))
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
      <Link href="/dashboard" className="site-only mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-dark">
        <ChevronLeft size={16} /> My courses
      </Link>
      {all && <WaitingCount unread={unreadMarks(all)} />}
      <Notices batchIds={[Number(batch.id)]} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="min-w-0">
      {/* Phone app: the cover as it is, the name and the progress under it. */}
      <section className="app-only">
        <div className="rise aspect-[16/8] overflow-hidden rounded-[1.25rem]"><BatchCover id={batch.id} title={batch.course} coverKey={batch.cover_key} className="h-full w-full" /></div>
        <h1 dir="auto" className="mt-3 text-left text-xl font-bold leading-tight tracking-tight">{batch.course}</h1>
        <p className="mt-0.5 text-[13px] text-muted">{batch.title}{recordings.length > 0 && ` · ${watched} of ${recordings.length} recordings watched`}</p>
        {recordings.length > 0 && <span className="ap-bar"><i className="progress-fill" style={{ '--w': `${Math.round((watched / recordings.length) * 100)}%` } as React.CSSProperties} /></span>}
      </section>
      <section className="site-only rise relative overflow-hidden rounded-3xl text-white">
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

      {/* Phones and tablets: this course's reminders fold open here; on a computer they stay at the side. */}
      {mine && (
        <details className="mt-4 lg:hidden">
          <summary className="card flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-bold tracking-tight [&::-webkit-details-marker]:hidden">
            <BellRing size={17} className="text-brand" /> Reminders for this course
            {wait > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold text-night">{wait}</span>}
            <ChevronDown size={17} className="ml-auto text-muted" />
          </summary>
          <div className="mt-2"><Reminders r={mine} here /></div>
        </details>
      )}

      {(upcomingExams.length > 0 || resultOut || lorHere.length > 0 || deckSize > 0 || written > 0) && (
        <div className="rise mt-4 grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
          {resultOut && (
            <Link href={`/learn/${id}/result`} className="card flex items-center gap-3 border-emerald-600/30 p-4 transition hover:border-emerald-600">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600/10 text-emerald-700"><Award size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold tracking-tight">Your result is out</span>
                <span className="block text-xs text-muted">See and print your result card</span>
              </span>
            </Link>
          )}
          {current && deckSize > 0 && (
            <Link href={`/learn/${id}/cards?subject=${current.id}`} className="card flex items-center gap-3 p-4 transition hover:border-brand">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><Layers size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold tracking-tight">Flashcards · {current.title}</span>
                <span className="block truncate text-xs text-muted">{deckSize} cards{toReview ? ` · ${toReview} to review now` : ''}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-brand-dark">Study</span>
            </Link>
          )}
          {written > 0 && (
            <Link href={`/dashboard/notes?batch=${id}`} className="card flex items-center gap-3 p-4 transition hover:border-brand">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><NotebookPen size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold tracking-tight">My class notes</span>
                <span className="block truncate text-xs text-muted">Written in {written} {written === 1 ? 'class' : 'classes'}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-brand-dark">Open</span>
            </Link>
          )}
          {lorHere.map((n) => (
            <Link key={n.key} href="/dashboard/lor" className="site-only card flex items-center gap-3 border-brand/40 p-4 transition hover:border-brand lg:hidden">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><FileSignature size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold tracking-tight">{n.title}</span>
                <span className="block truncate text-xs text-muted">Letter of Recommendation</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-brand-dark">{n.cta}</span>
            </Link>
          ))}
          {upcomingExams.map((e) => (
            <Link key={e.id} href={`/learn/${id}/exam/${e.id}`} className="card flex items-center gap-3 border-brand/40 p-4 transition hover:border-brand lg:hidden">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand"><ClipboardCheck size={18} /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold tracking-tight">{e.title}</span>
                <span className="block truncate text-xs text-muted">
                  {e.subject} · {e.open ? `Open now, closes ${pkTime(e.closesAt)}` : `Opens ${pkTime(e.opensAt)}`}
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-brand-dark">{e.open ? 'Start' : 'Details'}</span>
            </Link>
          ))}
        </div>
      )}

      {/* Subjects first (like the old LMS), then what is inside the chosen subject */}
      {subjects.length > 0 && (
        <nav aria-label="Subjects" className="subject-tabs mt-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
          {subjects.map((s) => {
            const active = current && s.id === current.id;
            return (
              <Link
                key={s.id}
                href={href({ subject: s.id })}
                aria-current={active ? 'true' : undefined}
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
      <nav aria-label="Course" className="type-tabs mt-3 flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1 [scrollbar-width:none] sm:grid sm:grid-cols-5">
        {TABS.map((t) => {
          const active = t.key === tab;
          const Icon = t.icon;
          return (
            <Link
              key={t.key}
              href={href({ tab: t.key })}
              scroll={false}
              aria-current={active ? 'true' : undefined}
              className={`flex shrink-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                active ? 'bg-brand text-white shadow-sm' : 'text-muted hover:bg-paper hover:text-ink'
              }`}
            >
              <Icon size={16} className="hidden shrink-0 min-[380px]:block" />
              <span className="truncate sm:hidden">{t.short}</span>
              <span className="hidden truncate sm:inline">{t.label}</span>
              {t.key === 'live' && liveOn ? (
                <span className={`live-dot ${active ? 'bg-white' : ''}`} />
              ) : t.key === 'activity' ? null : (
                <span className={`hidden text-xs sm:inline ${active ? 'text-white/80' : 'text-muted'}`}>{counts[t.key]}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div key={`${current?.id}-${tab}`} className="mt-4 space-y-5">
        {tab !== 'activity' && list.length === 0 && (
          <div className="card rise p-8 text-center text-sm text-muted">
            {tab === 'live' ? 'No live classes scheduled yet.' : tab === 'recordings' ? 'No recordings yet.' : tab === 'exams' ? 'No exams yet.' : 'No notes or files yet.'}
          </div>
        )}
        {tab === 'activity' ? (
          <YourActivity batchId={id} userId={user.id} />
        ) : tab === 'live' ? (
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
      </div>
      {mine && (
        <div className="sticky top-20 hidden max-h-[calc(100dvh-6rem)] space-y-4 overflow-y-auto [scrollbar-width:none] lg:block">
          <Reminders r={mine} here />
          <Link href="/dashboard?view=reminders" className="block px-1 text-sm font-semibold text-brand-dark hover:underline">All my reminders</Link>
        </div>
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
  const on = withState.filter((r) => r.state === 'live' || r.state === 'waiting');
  return (
    <>
    {on.map(({ it, state }) => (
      <section key={it.id} className="app-only ap-hero rise mb-3">
        <span className={`ap-pill ${state === 'live' ? 'bg-[#c02626] text-white' : 'bg-brand text-night'}`}>{state === 'live' ? <><span className="live-dot bg-white" /> Live now</> : 'Starting soon'}</span>
        <h2 dir="auto">{it.title}</h2>
        <p>{formatClassTime(it.start_at!)}</p>
        <LiveWatch id={it.id} status={state} />
        <ClassHere id={it.id} className="mt-4">
          <Link href={`/learn/${batchId}/live/${it.id}`} className="btn-primary mt-4 min-h-12 w-full justify-center text-[15px]"><Video size={19} /> Join class</Link>
        </ClassHere>
      </section>
    ))}
    <ul className="space-y-2">
      {withState.map(({ it, state }, i) => {
        const d = new Date(it.start_at!);
        return (
          <li
            key={it.id}
            className={`${state === 'live' || state === 'waiting' ? 'site-only ' : ''}card rise flex items-center gap-4 p-4 max-sm:flex-wrap ${state === 'live' ? 'border-red-400 bg-red-50 ring-1 ring-red-300' : state === 'waiting' ? 'border-amber-200' : ''} ${state === 'ended' ? 'opacity-60' : ''}`}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className={`grid w-14 shrink-0 place-items-center rounded-xl py-2 ${state === 'live' ? 'bg-red-50 text-red-600' : 'bg-paper text-ink'}`}>
              <span className="text-[12px] font-bold uppercase">{d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', month: 'short' })}</span>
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
                {formatClassTime(it.start_at!)}
              </p>
            </div>
            {state === 'live' || state === 'waiting' ? (
              <ClassHere id={it.id} className="!w-auto max-sm:basis-full">
                <Link href={`/learn/${batchId}/live/${it.id}`} className="btn-primary shrink-0">
                  Join
                </Link>
              </ClassHere>
            ) : (
              <span className="shrink-0 rounded-full bg-paper px-3 py-1 text-xs text-muted">{state === 'upcoming' ? 'Upcoming' : 'Ended'}</span>
            )}
          </li>
        );
      })}
    </ul>
    </>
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
  const href = it.kind === 'link' ? `/api/open/${it.id}` : playable ? `/learn/${batchId}/watch/${it.id}` : exam ? `/learn/${batchId}/exam/${it.id}` : `/learn/${batchId}/read/${it.id}`;
  const newTab = it.kind === 'link';
  const examState = exam ? examLabel(it) : '';
  // Watch in order: an earlier recording must be watched (90%) first. The server enforces it as well.
  if (playable && it.locked)
    return (
      <li className="rise relative" style={{ animationDelay: `${index * 40}ms` }}>
        <div className="flex items-center gap-3 px-5 py-3.5 opacity-60" title="Watch the earlier recordings first">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper">
            <Lock size={18} className="text-muted" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{it.title}</span>
            <span className="text-xs text-muted">Opens after you watch the one before it</span>
          </span>
        </div>
      </li>
    );
  const pct =
    playable && it.duration_sec ? Math.min(100, Math.round(((it.seconds_watched ?? 0) / it.duration_sec) * 100)) : null;
  return (
    <li className="rise group relative" style={{ animationDelay: `${index * 40}ms` }}>
      <div className="flex items-center gap-3 px-5 py-3.5 transition group-hover:bg-paper/60">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-paper transition group-hover:bg-surface">
          <KindIcon kind={it.kind} size={20} />
        </span>
        {/* A Link inside the portal: a full page load would end a live class that is open. */}
        <Link
          href={href}
          prefetch={false}
          {...(newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="min-w-0 flex-1 after:absolute after:inset-0"
        >
          <span className="block truncate text-sm font-semibold">{it.title}</span>
          <span className="text-xs text-muted">
            {playable && !it.completed && pct ? `${Math.max(1, Math.ceil((it.duration_sec! - Math.min(it.duration_sec!, it.seconds_watched ?? 0)) / 60))} min left` : KIND_LABEL[it.kind]}
            {it.size_bytes && !playable ? ` · ${formatSize(it.size_bytes)}` : ''}
            {examState && ` · ${it.exam_minutes} min · ${examState}`}
          </span>
        </Link>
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
          <div className="progress-fill h-full bg-brand" style={{ '--w': `${pct}%` } as React.CSSProperties} />
        </div>
      )}
    </li>
  );
}

export default function LearnPage(props: PageProps<'/learn/[id]'>) {
  return (
    <StudentShell>
      <Suspense fallback={<Skeleton shape="course" label="Loading course…" />}>
        <Course {...props} />
      </Suspense>
    </StudentShell>
  );
}

/** The student's own record in this batch: only their rows (user id from the session), never anyone else's. */
async function YourActivity({ batchId, userId }: { batchId: number; userId: number }) {
  const IN_BATCH = `JOIN sections x ON x.id = a.section_id JOIN subjects s ON s.id = x.subject_id
    WHERE s.batch_id = $1 AND NOT a.archived AND NOT x.archived AND NOT s.archived AND a.visible`;
  const totals = await queryOne<{ videos: string; watched: string; lives: string; attended: string; minutes: string; exams: string; done: string }>(
    `SELECT
       (SELECT count(*) FROM activities a ${IN_BATCH} AND a.kind IN ('video','audio')) AS videos,
       (SELECT count(*) FROM watch_progress w JOIN activities a ON a.id = w.activity_id ${IN_BATCH} AND w.user_id = $2 AND w.completed) AS watched,
       (SELECT count(*) FROM activities a JOIN live_classes l ON l.activity_id = a.id ${IN_BATCH} AND l.start_at < now()) AS lives,
       (SELECT count(DISTINCT la.activity_id) FROM live_attendance la JOIN activities a ON a.id = la.activity_id ${IN_BATCH} AND la.user_id = $2) AS attended,
       (SELECT coalesce(round(sum(la.seconds) / 60.0), 0) FROM live_attendance la JOIN activities a ON a.id = la.activity_id ${IN_BATCH} AND la.user_id = $2) AS minutes,
       (SELECT count(*) FROM activities a ${IN_BATCH} AND a.kind = 'exam') AS exams,
       (SELECT count(DISTINCT e.activity_id) FROM exam_attempts e JOIN activities a ON a.id = e.activity_id ${IN_BATCH} AND e.user_id = $2 AND e.submitted_at IS NOT NULL) AS done`,
    [batchId, userId]
  );
  const recent = await query<{ kind: string; title: string; at: Date | string; detail: string }>(
    `SELECT * FROM (
       SELECT 'watch' AS kind, a.title, w.updated_at AS at, CASE WHEN w.completed THEN 'Watched' ELSE 'Started watching' END AS detail
         FROM watch_progress w JOIN activities a ON a.id = w.activity_id ${IN_BATCH} AND w.user_id = $2
       UNION ALL
       SELECT 'live', a.title, min(la.joined_at), round(sum(la.seconds) / 60.0) || ' min in class'
         FROM live_attendance la JOIN activities a ON a.id = la.activity_id ${IN_BATCH} AND la.user_id = $2 GROUP BY a.id, a.title
       UNION ALL
       SELECT 'exam', a.title, e.submitted_at, 'Exam submitted'
         FROM exam_attempts e JOIN activities a ON a.id = e.activity_id ${IN_BATCH} AND e.user_id = $2 AND e.submitted_at IS NOT NULL
     ) r ORDER BY at DESC LIMIT 30`,
    [batchId, userId]
  );
  const n = (v?: string) => Number(v ?? 0);
  const stats = [
    { label: 'Recordings watched', done: n(totals?.watched), of: n(totals?.videos), icon: PlayCircle, tone: 'text-red-500' },
    { label: 'Live classes joined', done: n(totals?.attended), of: n(totals?.lives), icon: Video, tone: 'text-brand', extra: `${n(totals?.minutes)} min` },
    { label: 'Exams submitted', done: n(totals?.done), of: n(totals?.exams), icon: ClipboardCheck, tone: 'text-emerald-600' },
  ];
  const ICON = { watch: PlayCircle, live: Video, exam: ClipboardCheck } as const;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => {
          const pct = s.of ? Math.min(100, Math.round((s.done / s.of) * 100)) : 0;
          return (
            <div key={s.label} className="card rise p-4">
              <div className="flex items-center gap-2 text-sm text-muted"><s.icon size={16} className={s.tone} /> {s.label}</div>
              <p className="mt-2 text-2xl font-bold tracking-tight">
                {s.done}<span className="text-base font-semibold text-muted"> / {s.of}</span>
                {s.extra && <span className="ml-2 text-xs font-medium text-muted">{s.extra}</span>}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper"><div className="progress-fill h-full rounded-full bg-brand" style={{ '--w': `${pct}%` } as React.CSSProperties} /></div>
            </div>
          );
        })}
      </div>
      <div className="card rise overflow-hidden">
        <h2 className="border-b border-line px-5 py-3 text-sm font-bold tracking-tight">Recent</h2>
        {recent.length === 0 && <p className="p-8 text-center text-sm text-muted">Nothing yet. Watch a recording or join a class and it shows here.</p>}
        <ul className="divide-y divide-line">
          {recent.map((r, i) => {
            const Icon = ICON[r.kind as keyof typeof ICON] ?? Activity;
            return (
              <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper"><Icon size={15} className="text-brand" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.title}</span><span className="text-xs text-muted">{r.detail}</span></span>
                <span className="shrink-0 text-xs text-muted">{formatClassTime(new Date(r.at).toISOString())}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
