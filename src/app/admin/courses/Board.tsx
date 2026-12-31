'use client';

import { findGo } from '@/app/actions/find';

import { useEffect, useEffectEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BatchCover } from '@/components/BatchCover';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { EditableTitle, InlineAdd } from '@/components/tree';
import { StatusBadge } from '@/components/StatusBadge';
import { Sortable } from '@/components/Sortable';
import { HoverDetails, type Detail } from '@/components/HoverDetails';

export type BoardBatch = { id: number; title: string; status: string; start: string | null; end: string | null; cover: string | null; subjects: number; students: number };

const STATUS: Record<string, string> = { published: 'Published', private: 'Private', draft: 'Draft', coming_soon: 'Coming soon' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d: string | null) => (d ? `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '—');

function runState(b: BoardBatch) {
  const today = new Date().toISOString().slice(0, 10);
  if (b.end && b.end < today) return 'Ended';
  if (b.start && b.start > today) return 'Starts later';
  return b.start ? 'Running' : '—';
}

function batchDetails(b: BoardBatch): Detail[] {
  return [
    { label: 'Status', value: STATUS[b.status] ?? b.status },
    { label: 'Dates', value: b.start || b.end ? `${day(b.start)} → ${day(b.end)}` : 'Not set' },
    { label: 'Now', value: runState(b) },
    { label: 'Subjects', value: String(b.subjects) },
    { label: 'Students', value: String(b.students) },
  ];
}

function courseDetails(c: BoardCourse): Detail[] {
  const pub = c.batches.filter((b) => b.status === 'published').length;
  const running = c.batches.filter((b) => runState(b) === 'Running');
  const latest = [...c.batches].sort((a, b) => String(b.start ?? '').localeCompare(String(a.start ?? '')))[0];
  return [
    { label: 'Batches', value: `${c.batches.length} (${pub} published)` },
    { label: 'Running now', value: running.length ? running.map((b) => b.title.replace(/\s*\(.*$/, '')).slice(0, 3).join(', ') : 'None' },
    { label: 'Students', value: String(c.batches.reduce((n, b) => n + b.students, 0)) },
    { label: 'Newest batch', value: latest ? `${latest.title.replace(/\s*\(.*$/, '')}${latest.start ? `, ${day(latest.start)}` : ''}` : '—' },
  ];
}
export type BoardCourse = { id: number; title: string; batches: BoardBatch[] };
export type BoardQualification = { id: number; title: string; courses: BoardCourse[] };

export function Board({ data, canEdit }: { data: BoardQualification[]; canEdit: boolean }) {
  return (
    <>
    <div className="app-only">{canEdit ? <AppCourses data={data} /> : <AppBatches data={data} />}</div>
    <div className="site-only">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{canEdit ? 'Course Management' : 'My courses'}</h1>
          <p className="text-sm text-muted">
            {canEdit
              ? 'Qualification → Course → Batch. Open a batch to add subjects and sections.'
              : data.length
                ? 'The batches you teach. Open one to see its content, start a live class or prepare the result.'
                : 'You are not teaching a batch yet. The office adds you to one.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action={findGo} className="relative" title="Find anything by its ID: C-425 content, SE- section, S- subject, B- batch">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <FindInput />
          </form>
          {canEdit && (
            <div className="card px-3 py-2">
              <InlineAdd kind="qualification" parentId={null} />
            </div>
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="card p-10 text-center text-sm text-muted">
          No qualifications yet. {canEdit && 'Use “Add qualification” to make the first column.'}
        </div>
      ) : (
        <Sortable kind="qualification" parentId={null} ids={data.map((q) => q.id)} disabled={!canEdit} grip={false} className="flex gap-4 overflow-x-auto pb-4">
          {data.map((q) => (
            <Column key={q.id} q={q} canEdit={canEdit} />
          ))}
        </Sortable>
      )}
    </div>
    </>
  );
}

const Thumb = ({ b, title }: { b?: BoardBatch; title: string }) => (
  <span className="ap-thumb !h-[3.25rem] !w-[4.75rem]"><BatchCover id={b?.id ?? 1} title={title} coverKey={b?.cover} className="h-full w-full" /></span>
);
const people = (n: number) => `${n} ${n === 1 ? 'student' : 'students'}`;

/** Phone app, teacher: the batches they teach, one line each. */
function AppBatches({ data }: { data: BoardQualification[] }) {
  const list = data.flatMap((q) => q.courses.flatMap((c) => c.batches.map((b) => ({ b, course: c.title }))));
  if (!list.length) return <p className="card px-5 py-10 text-center text-sm text-muted">You are not teaching a batch yet. The office adds you to one.</p>;
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {list.map(({ b, course }) => (
        <Link key={b.id} href={`/admin/batches/${b.id}`} className="ap-row">
          <Thumb b={b} title={course} />
          <span className="ap-text"><b className="!whitespace-normal" dir="auto">{course}</b><small dir="auto">{b.title}</small><small>{people(b.students)} · {runState(b) === '—' ? STATUS[b.status] ?? b.status : runState(b)}</small></span>
          <ChevronRight size={18} />
        </Link>
      ))}
    </div>
  );
}

/** Phone app, admin: one kind of course at a time, up and down; a course opens to its batches. Sorting by drag stays on the website. */
function AppCourses({ data }: { data: BoardQualification[] }) {
  const [kind, setKind] = useState(data[0]?.id ?? 0);
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  useFoldOnLeave(() => setOpen(null));
  const router = useRouter();
  const word = find.trim().toLowerCase();
  const q = data.find((x) => x.id === kind) ?? data[0];
  // A search looks in every kind, in course names and in batch names.
  const courses = word
    ? data.flatMap((x) => x.courses).filter((c) => c.title.toLowerCase().includes(word) || c.batches.some((b) => b.title.toLowerCase().includes(word)))
    : (q?.courses ?? []);
  return (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^(c|se|s|b|cr)\s*[-#:]?\s*\d+$/i.test(word)) router.push(`/admin/find?q=${encodeURIComponent(word)}`);
        }}
        className="flex min-h-12 items-center gap-2.5 rounded-2xl border border-line bg-surface px-4 text-muted focus-within:border-brand"
      >
        <Search size={18} className="shrink-0" />
        <input type="search" enterKeyHint="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Course, batch or ID like B-43" aria-label="Find a course or batch" className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted" />
      </form>
      {!word && (
        <div className="ap-chips !mt-3">
          {data.map((x) => <button key={x.id} type="button" aria-pressed={x.id === q?.id} onClick={() => { setKind(x.id); setOpen(null); }}>{x.title}</button>)}
        </div>
      )}
      <ul className="mt-3.5 space-y-2.5">
        {courses.length === 0 && <li className="card px-5 py-10 text-center text-sm text-muted">{word ? 'Nothing found. An ID like B-43 opens with Search.' : 'No courses here yet.'}</li>}
        {courses.map((c) => {
          const on = open === c.id || (!!word && courses.length === 1);
          return (
            <li key={c.id} className="card overflow-hidden">
              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : c.id)} className="ap-row">
                <Thumb b={c.batches.find((b) => b.cover) ?? c.batches[0]} title={c.title} />
                <span className="ap-text"><b className="!whitespace-normal" dir="auto">{c.title}</b><small>{c.batches.length} {c.batches.length === 1 ? 'batch' : 'batches'} · {people(c.batches.reduce((n, b) => n + b.students, 0))}</small></span>
                <ChevronDown size={18} className={`transition-transform ${on ? 'rotate-180' : ''}`} />
              </button>
              {on && (
                <div className="unfold border-t border-line">
                  <div className="divide-y divide-line">
                    {c.batches.map((b) => (
                      <Link key={b.id} href={`/admin/batches/${b.id}`} className="ap-row !min-h-14 !pl-5">
                        <span className="ap-text"><b dir="auto">{b.title}</b><small>B-{b.id} · {people(b.students)} · {runState(b) === '—' ? 'no dates' : runState(b)}</small></span>
                        <StatusBadge status={b.status} />
                        <ChevronRight size={18} />
                      </Link>
                    ))}
                  </div>
                  <div className="tree-open flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-2">
                    <InlineAdd kind="batch" parentId={c.id} />
                    <EditableTitle kind="course" id={c.id} title={c.title} canEdit className="!flex-none"><span className="text-[13px] text-muted">Course</span></EditableTitle>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-3.5 flex flex-wrap gap-x-6 gap-y-1 px-1">
        {q && !word && <InlineAdd kind="course" parentId={q.id} />}
        <InlineAdd kind="qualification" parentId={null} />
      </div>
    </>
  );
}

function Column({ q, canEdit }: { q: BoardQualification; canEdit: boolean }) {
  const [filter, setFilter] = useState('');
  const courses = q.courses.filter((c) => c.title.toLowerCase().includes(filter.toLowerCase()));
  return (
    <section className="card flex h-[calc(100dvh-13.75rem)] min-h-[24rem] w-80 shrink-0 flex-col">
      <div className="border-b border-line p-4">
        <EditableTitle kind="qualification" id={q.id} title={q.title} canEdit={canEdit}>
          <h2 className="font-bold leading-snug tracking-tight break-words">{q.title}</h2>
        </EditableTitle>
        <div className="relative mt-3">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a course…"
            className="input py-1.5 pl-8"
          />
        </div>
      </div>
      <div className="study-bg min-h-0 flex-1 overflow-y-auto p-3 pl-4 [scrollbar-width:thin]">
        <Sortable kind="course" parentId={q.id} ids={courses.map((c) => c.id)} disabled={!canEdit || !!filter} className="space-y-2">
          {courses.map((c) => (
            <CourseRow key={c.id} c={c} canEdit={canEdit} />
          ))}
        </Sortable>
        {courses.length === 0 && <p className="px-1 text-sm text-muted">No courses.</p>}
      </div>
      {canEdit && (
        <div className="border-t border-line p-3">
          <InlineAdd kind="course" parentId={q.id} />
        </div>
      )}
    </section>
  );
}

/** Next keeps a page we left in memory as it was: what was opened here is folded on the way out, so it comes back tidy. */
function useFoldOnLeave(fold: () => void) {
  const run = useEffectEvent(fold);
  useEffect(() => () => run(), []);
}

function CourseRow({ c, canEdit }: { c: BoardCourse; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  useFoldOnLeave(() => setOpen(false));
  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-1 px-2 py-1.5">
        <button
          onClick={() => setOpen(!open)}
          className="rounded-lg p-1 text-muted hover:bg-paper"
          aria-label={open ? 'Hide batches' : 'Show batches'}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        <HoverDetails title={c.title} details={courseDetails(c)} className="min-w-0 flex-1">
          <EditableTitle kind="course" id={c.id} title={c.title} canEdit={canEdit}>
            <button onClick={() => setOpen(!open)} className="w-full text-left text-sm font-medium leading-snug break-words">
              {c.title} <span className="text-xs text-muted">({c.batches.length})</span>
            </button>
          </EditableTitle>
        </HoverDetails>
      </div>
      {open && (
        <div className="unfold space-y-1 border-t border-line bg-paper/60 p-2">
          <Sortable kind="batch" parentId={c.id} ids={c.batches.map((b) => b.id)} disabled={!canEdit} grip={false} className="space-y-1">
          {c.batches.map((b) => (
            <HoverDetails key={b.id} title={b.title} details={batchDetails(b)} className="flex items-center rounded-lg bg-surface px-2 py-1">
              <EditableTitle kind="batch" id={b.id} title={b.title} canEdit={canEdit}>
                <Link href={`/admin/batches/${b.id}`} className="flex items-center gap-2 text-sm hover:text-brand-dark">
                  <span className="truncate">{b.title}</span>
                  <StatusBadge status={b.status} />
                </Link>
              </EditableTitle>
            </HoverDetails>
          ))}
          </Sortable>
          {c.batches.length === 0 && <p className="px-2 text-xs text-muted">No batches yet.</p>}
          {canEdit && <InlineAdd kind="batch" parentId={c.id} className="px-2 pt-1" />}
        </div>
      )}
    </div>
  );
}

/**
 * IDs (C-425, B-5, 42) show as typed; anything else is shown as dots, so the hidden door code cannot be
 * read off the screen. Not a password field, so the browser does not offer to save it.
 */
function FindInput() {
  const [v, setV] = useState('');
  const masked = v.length > 0 && !/^[a-z]{0,2}-?\s*\d*$/i.test(v);
  return (
    <input
      name="q"
      value={v}
      onChange={(e) => setV(e.target.value)}
      placeholder="Find by ID, e.g. C-425"
      maxLength={100}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      aria-label="Find by ID"
      className="input w-52 py-1.5 pl-8"
      style={masked ? ({ WebkitTextSecurity: 'disc' } as React.CSSProperties) : undefined}
    />
  );
}
