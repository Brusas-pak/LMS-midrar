'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, FileSpreadsheet, Search, X } from 'lucide-react';
import { KIND_LABEL } from '@/components/kinds';
import { noteReportExport } from '@/app/actions/report';
import type { CCell, CItem, CStudent } from '@/lib/contentReport';
import { colName, makeXlsx, type Cell } from '@/lib/xlsx';
import { saveFile } from './charts';

const PAGE = 50;
const COLOR: Record<string, string> = { video: '#dc2626', audio: '#a855f7', live: '#2563eb', pdf: '#d9701c', document: '#d9701c', image: '#0891b2', link: '#64748b', exam: '#0f766e' };
const STATUS = ['Enrolled', 'Expired', 'Unenrolled'] as const;
const fileSafe = (s: string) => s.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 60);
const nice = (d: string) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');

/** Runs of neighbouring columns that share a subject or section, for the joined header cells. */
function runs(items: CItem[], key: (i: CItem) => string | number, label: (i: CItem) => string) {
  const out: { label: string; from: number; n: number }[] = [];
  items.forEach((it, i) => {
    const last = out[out.length - 1];
    if (last && key(items[i - 1]) === key(it)) last.n++;
    else out.push({ label: label(it), from: i, n: 1 });
  });
  return out;
}

/** Every student against every item of the batch: opened or not, how much was watched, minutes in class, marks. */
export function ContentGrid({ batch, students, items, cells, staff }: { batch: { id: number; title: string; course: string }; students: CStudent[]; items: CItem[]; cells: CCell[][]; staff: 'admin' | 'trainer' }) {
  const kinds = useMemo(() => [...new Set(items.map((i) => i.kind))], [items]);
  const [off, setOff] = useState<string[]>([]);
  const [status, setStatus] = useState<string[]>(['Enrolled', 'Expired']);
  const [subject, setSubject] = useState(0);
  const [find, setFind] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const admin = staff === 'admin';

  const cols = useMemo(() => items.map((it, i) => ({ it, i })).filter(({ it }) => !off.includes(it.kind) && (!subject || it.subjectId === subject)), [items, off, subject]);
  const shownItems = useMemo(() => cols.map((c) => c.it), [cols]);
  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    return students
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => status.includes(s.status) && (!q || `${s.id} ${s.name} ${s.email} ${s.phone}`.toLowerCase().includes(q)));
  }, [students, status, find]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const view = rows.slice(at * PAGE, at * PAGE + PAGE);
  const subjects = useMemo(() => [...new Map(items.map((i) => [i.subjectId, i.subject])).entries()], [items]);
  const count = (i: number) => cols.reduce((n, c) => n + (typeof cells[i][c.i] === 'string' ? 1 : 0), 0);
  const of = (i: number) => cols.reduce((n, c) => n + (cells[i][c.i] === null ? 0 : 1), 0);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function excel() {
    setBusy(true);
    setMsg('');
    try {
      const r = await noteReportExport(batch.id, 'content', 'All content');
      if (!r.ok) return setMsg(('error' in r && r.error) || 'Not allowed.');
      const info = ['StudentID', 'Name', ...(admin ? ['Email', 'Phone'] : []), 'EnrollmentStatus', ...(admin ? ['EnrolledAt', 'AccessEndsAt'] : []), 'Opened'];
      const lead = info.length;
      const head = (v: string): Cell => ({ v, s: 'head' });
      const line = (labels: string[]): Cell[] => [...info.map(() => head('')), ...labels.map(head)];
      const subj = runs(shownItems, (i) => i.subjectId, (i) => i.subject);
      const sect = runs(shownItems, (i) => i.sectionId, (i) => i.section);
      const spread = (rs: typeof subj) => rs.flatMap((x) => [x.label, ...Array<string>(x.n - 1).fill('')]);
      const join = (rs: typeof subj, row: number) => rs.filter((x) => x.n > 1).map((x) => `${colName(lead + x.from)}${row}:${colName(lead + x.from + x.n - 1)}${row}`);
      const first = line(spread(subj));
      info.forEach((t, i) => (first[i] = head(t)));
      saveFile(
        makeXlsx([
          {
            name: 'UserContentActivity',
            freezeAt: { rows: 4, cols: 2 },
            merges: [...info.map((_, i) => `${colName(i)}1:${colName(i)}4`), ...join(subj, 1), ...join(sect, 2)],
            widths: [11, 26, ...(admin ? [30, 17] : []), 17, ...(admin ? [13, 13] : []), 10, ...cols.map(() => 17)],
            rows: [
              first,
              line(spread(sect)),
              line(shownItems.map((i) => i.title)),
              line(shownItems.map((i) => KIND_LABEL[i.kind] ?? i.kind)),
              ...rows.map(({ s, i }): Cell[] => [
                s.id, s.name, ...(admin ? [s.email, s.phone] : []), s.status, ...(admin ? [nice(s.enrolled), nice(s.until) || 'No limit'] : []), { v: `${count(i)}/${of(i)}`, s: 'mid' },
                ...cols.map((c): Cell => {
                  const v = cells[i][c.i];
                  return v === null ? '' : v === 0 ? { v: '✕', s: 'no' } : { v: v ? `✓ (${v})` : '✓', s: 'yes' };
                }),
              ]),
            ],
          },
        ]),
        `${fileSafe(batch.course)}_${fileSafe(batch.title)}_content_activity.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    } catch (e) {
      console.error(e);
      setMsg('The file could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!items.length || !students.length) {
    return <div className="card p-10 text-center text-sm text-muted">{items.length ? 'No students in this batch yet.' : 'No content in this batch yet. Add it with Edit content.'}</div>;
  }
  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[13rem] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={find} onChange={(e) => { setFind(e.target.value); setPage(0); }} placeholder={admin ? 'Find by name, email, phone or ID' : 'Find by name or ID'} aria-label="Find a student" className="input pl-9" />
          </label>
          <select value={subject} onChange={(e) => setSubject(Number(e.target.value))} className="input w-auto max-w-full" aria-label="Subject">
            <option value={0}>All subjects</option>
            {subjects.map(([id, t]) => <option key={id} value={id}>{t}</option>)}
          </select>
          <button type="button" onClick={excel} disabled={busy || !rows.length || !cols.length} className="btn-primary">
            <FileSpreadsheet size={16} /> {busy ? 'Making…' : 'Export to Excel'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {kinds.map((k) => (
            <button key={k} type="button" aria-pressed={!off.includes(k)} onClick={() => setOff((o) => toggle(o, k))} className="chip">
              <i className="h-2 w-2 rounded-full" style={{ background: COLOR[k] ?? '#64748b' }} /> {KIND_LABEL[k] ?? k}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-line" />
          {STATUS.map((k) => (
            <button key={k} type="button" aria-pressed={status.includes(k)} onClick={() => { setStatus((o) => toggle(o, k)); setPage(0); }} className="chip">
              {k} <span className="tabular-nums opacity-70">{students.filter((s) => s.status === k).length}</span>
            </button>
          ))}
        </div>
        {msg && <p role="alert" className="text-sm text-red-600">{msg}</p>}
      </div>

      <div className="card overflow-hidden">
        <div className="max-h-[70svh] overflow-auto overscroll-contain" tabIndex={0} role="region" aria-label="Activity of every student">
          <table className="content-grid border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th rowSpan={3} className="sticky left-0 top-0 z-30 min-w-[9.5rem] max-w-[9.5rem] border-b border-r border-line bg-surface px-3 text-left sm:min-w-[15rem] sm:max-w-[15rem]">Students ({rows.length})</th>
                {runs(shownItems, (i) => i.subjectId, (i) => i.subject).map((x) => (
                  <th key={x.from} colSpan={x.n} className="sticky top-0 z-20 h-10 border-b border-r border-line bg-paper px-3 text-left font-bold"><span className="sticky left-[10.25rem] whitespace-nowrap sm:left-[15.75rem]">{x.label}</span></th>
                ))}
              </tr>
              <tr>
                {runs(shownItems, (i) => i.sectionId, (i) => i.section).map((x) => (
                  <th key={x.from} colSpan={x.n} className="sticky top-10 z-20 h-9 border-b border-r border-line bg-surface px-3 text-left text-xs font-semibold text-muted"><span className="sticky left-[10.25rem] whitespace-nowrap sm:left-[15.75rem]">{x.label}</span></th>
                ))}
              </tr>
              <tr>
                {shownItems.map((it) => (
                  <th key={it.id} title={`${KIND_LABEL[it.kind] ?? it.kind}: ${it.title}`} className="sticky top-[4.75rem] z-20 h-16 min-w-[7.5rem] max-w-[7.5rem] border-b border-r border-line bg-surface px-2 text-xs font-semibold" style={{ boxShadow: `inset 0 3px 0 ${COLOR[it.kind] ?? '#64748b'}` }}>
                    <span className="line-clamp-2" dir="auto">{it.title}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.map(({ s, i }) => (
                <tr key={s.id} className="group">
                  <th scope="row" className="sticky left-0 z-10 max-w-[9.5rem] border-b border-r border-line bg-surface px-3 py-2.5 text-left font-normal group-hover:bg-paper sm:max-w-[15rem]">
                    <span className="block truncate font-semibold" title={s.name}>{s.name}</span>
                    <span className="block truncate text-xs text-muted">#{s.id} · {count(i)}/{of(i)} opened{s.status !== 'Enrolled' ? ` · ${s.status}` : ''}</span>
                    {admin && <span className="hidden truncate text-xs text-muted sm:block" title={s.email}>{s.email}</span>}
                  </th>
                  {cols.map((c) => {
                    const v = cells[i][c.i];
                    return (
                      <td key={c.it.id} className="border-b border-r border-line px-2 text-center tabular-nums group-hover:bg-paper">
                        {v === null ? (
                          <span className="text-muted" title="Before this student joined">–</span>
                        ) : v === 0 ? (
                          <X size={16} className="mx-auto text-red-600" aria-label="Not opened" />
                        ) : (
                          <span className="inline-flex flex-col items-center text-[12px] font-semibold leading-tight text-emerald-700">
                            <Check size={17} strokeWidth={2.6} aria-label="Opened" />
                            {v}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {!view.length && <p className="p-10 text-center text-sm text-muted">No students here. Change the search or the filters.</p>}
        </div>
        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
            <span className="text-muted">{at * PAGE + 1} to {Math.min(rows.length, (at + 1) * PAGE)} of {rows.length}</span>
            <span className="flex gap-2">
              <button type="button" className="btn-ghost" disabled={at === 0} onClick={() => setPage(at - 1)}><ChevronLeft size={16} /> Previous</button>
              <button type="button" className="btn-ghost" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Next <ChevronRight size={16} /></button>
            </span>
          </div>
        )}
      </div>
      <p className="text-xs text-muted">
        Recordings show how much was watched, live classes the minutes in class, exams the marks. A dash means the class was before the student joined. Notes, pictures and links are counted from 25 December 2026.
      </p>
    </div>
  );
}
