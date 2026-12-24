'use client';

import { Fragment, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Download, FileSpreadsheet, Image as ImageIcon, Printer, Search } from 'lucide-react';
import {
  MARKS,
  MARK_COLOR,
  MARK_LABEL,
  atRisk,
  bySubject,
  byStudent,
  byWeek,
  engagedPct,
  filterSessions,
  livePct,
  periodRange,
  pkDate,
  sessionCounts,
  totals,
  type Counts,
  type Period,
  type RSession,
  type RStudent,
  type StudentRow,
} from '@/lib/activityStats';
import { makeXlsx, type Cell, type Sheet } from '@/lib/xlsx';
import { noteReportExport } from '@/app/actions/report';
import { Donut, StackedBars, saveFile, svgToPng, type BarRow } from './charts';
import { printPage } from '@/lib/appNative';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '');
const pkTime = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
/** wa.me link from a saved number ("+92 3001234567" -> 923001234567); null when it is not a full number. */
const waLink = (phone: string) => {
  const d = phone.replace(/\D/g, '');
  return d.length >= 10 && d.length <= 15 && phone.trim().startsWith('+') ? `https://wa.me/${d}` : null;
};
const fileSafe = (s: string) => s.replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 60);

const PERIODS: { key: Period; label: string }[] = [
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'all', label: 'Whole batch' },
  { key: 'custom', label: 'Dates…' },
];

type Filter = 'all' | 'B' | 'L' | 'R' | 'N' | 'risk';

function Tile({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
return (
  <div className="card p-4">
    <p className="text-xs text-muted">{label}</p>
    <p className="mt-1 text-2xl font-bold tracking-tight" style={color ? { color } : undefined}>{value}</p>
    {sub && <p className="text-xs text-muted">{sub}</p>}
  </div>
);
}

function ChartCard({ children, onPng }: { children: React.ReactNode; onPng: () => void }) {
return (
  <div className="card relative p-3">
    {children}
    <button onClick={onPng} className="no-print absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-muted hover:text-ink" title="Download this chart as a picture">
      <ImageIcon size={13} /> PNG
    </button>
  </div>
);
}


export function ReportView({ batch, students, sessions, today }: { batch: { id: number; title: string; course: string }; students: RStudent[]; sessions: RSession[]; today: string }) {
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState<number | null>(null);
  const [threshold, setThreshold] = useState(2);
  const [find, setFind] = useState('');
  const [show, setShow] = useState<Filter>('all');
  const [openClass, setOpenClass] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const donut = useRef<SVGSVGElement>(null);
  const classBars = useRef<SVGSVGElement>(null);
  const subjectBars = useRef<SVGSVGElement>(null);
  const weekBars = useRef<SVGSVGElement>(null);

  const subjects = useMemo(() => [...new Map(sessions.map((s) => [s.subjectId, s.subject])).entries()], [sessions]);
  const range = periodRange(period, today, from, to);
  const shown = useMemo(() => filterSessions(sessions, range, subject), [sessions, range.from, range.to, subject]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = totals(shown);
  const people = byStudent(students, shown).filter((r) => r.total > 0);
  const risky = atRisk(people, threshold);
  const riskIds = new Set(risky.map((r) => r.id));
  const subjRows = bySubject(shown);
  const weeks = byWeek(shown);
  const periodText =
    period === 'all' ? 'Whole batch' : `${PERIODS.find((p) => p.key === period)!.label} (${niceDate(range.from) || 'start'} – ${niceDate(range.to) || 'now'})`;
  const subjectText = subject === null ? 'All subjects' : subjects.find(([id]) => id === subject)?.[1] ?? '';

  const classRows: BarRow[] = shown.map((s) => ({ label: s.subject, sub: niceDate(pkDate(s.at)).slice(0, 6), counts: sessionCounts(s) }));
  const visible = people.filter((r) => {
    if (find && !`${r.name} ${r.email}`.toLowerCase().includes(find.toLowerCase())) return false;
    if (show === 'risk') return riskIds.has(r.id);
    if (show === 'B') return r.B > 0;
    if (show === 'L') return r.L > 0;
    if (show === 'R') return r.R > 0;
    if (show === 'N') return r.N > 0;
    return true;
  });

  async function note(kind: string) {
    const r = await noteReportExport(batch.id, kind, `${periodText} · ${subjectText}`);
    if (!r.ok) {
      setMsg(('error' in r && r.error) || 'Not allowed.');
      return false;
    }
    return true;
  }

  const base = `${fileSafe(batch.course)}_${fileSafe(batch.title)}_${period === 'all' ? 'whole_batch' : `${range.from}_to_${range.to}`}`;

  async function exportExcel() {
    setBusy('excel');
    setMsg('');
    try {
      if (!(await note('excel'))) return;
      const pics = [];
      let row = 1;
      for (const [ref, w] of [[donut, 420], [classBars, 720], [subjectBars, 720], [weekBars, 720]] as const) {
        if (!ref.current) continue;
        const vb = ref.current.viewBox.baseVal;
        const png = await svgToPng(ref.current);
        pics.push({ png, row, col: 0, width: w, height: Math.round((vb.height / vb.width) * w) });
        row += Math.ceil(((vb.height / vb.width) * w) / 20) + 2;
      }
      const head = (title: string): Cell[][] => [
        [title],
        ['Batch', `${batch.course} · ${batch.title}`],
        ['Period', periodText],
        ['Subject', subjectText],
        ['Made', new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi' })],
        [],
      ];
      const summary: Sheet = {
        name: 'Summary',
        widths: [28, 14, 12],
        rows: [
          ...head('Batch activity report'),
          ['Classes', shown.length],
          ['Students', people.length],
          ['At risk (came ≤ ' + threshold + ' classes)', risky.length],
          [],
          ['Activity', 'Count', 'Share %'],
          ...MARKS.map((m): Cell[] => [MARK_LABEL[m], all[m], pct(all[m], all.total)]),
          ['Came live (live + rec, live only)', all.B + all.L, livePct(all)],
          ['Came at all (live or recording)', all.B + all.L + all.R, engagedPct(all)],
          [],
          ['Subject', 'Classes', 'Live %', 'Came at all %', ...MARKS.map((m) => MARK_LABEL[m])],
          ...subjRows.map((s): Cell[] => [s.subject, s.sessions, livePct(s.counts), engagedPct(s.counts), ...MARKS.map((m) => s.counts[m])]),
          [],
          ['Rules: Live = in the class at least 5 minutes (or a quarter of a short class), or opened it in the Zoom app. Recording = watched the class recording at least 5 minutes, or to the end. Students who joined the batch after a class are not counted for it.'],
        ],
        bold: [0, 10, 17],
      };
      const classes: Sheet = {
        name: 'Classes',
        freeze: true,
        widths: [12, 10, 24, 30, 10, 12, 10, 12, 12, 8, 12],
        bold: [0],
        rows: [
          ['Date', 'Time', 'Subject', 'Class', 'Students', ...MARKS.map((m) => MARK_LABEL[m]), 'Live %', 'Came at all %', 'Recording linked'],
          ...shown.map((s): Cell[] => {
            const c = sessionCounts(s);
            return [pkDate(s.at), pkTime(s.at), s.subject, s.title, c.total, ...MARKS.map((m) => c[m]), livePct(c), engagedPct(c), s.hasRec ? 'Yes' : 'No'];
          }),
        ],
      };
      const studentsSheet: Sheet = {
        name: 'Students',
        freeze: true,
        widths: [5, 26, 30, 18, 8, 12, 10, 12, 10, 10, 12, 12, 14, 8],
        bold: [0],
        rows: [
          ['#', 'Name', 'Email', 'Phone', 'Classes', ...MARKS.map((m) => MARK_LABEL[m]), 'Came live', 'Watched rec', 'Came at all %', 'Last activity', 'At risk'],
          ...people.map((r, i): Cell[] => [i + 1, r.name, r.email, r.phone, r.total, ...MARKS.map((m) => r[m]), r.live, r.rec, r.pct, r.lastSeen ? pkDate(r.lastSeen) : '', riskIds.has(r.id) ? 'Yes' : '']),
        ],
      };
      const idx = new Map(students.map((s, i) => [s.id, i]));
      const matrix: Sheet = {
        name: 'Class by class',
        freeze: true,
        widths: [26, 30, ...shown.map(() => 14)],
        bold: [0],
        rows: [
          ['Name', 'Email', ...shown.map((s) => `${s.subject.slice(0, 18)} ${niceDate(pkDate(s.at)).slice(0, 6)}`)],
          ...people.map((r): Cell[] => [
            r.name,
            r.email,
            ...shown.map((s) => {
              const m = s.marks[idx.get(r.id)!];
              return m === 'B' || m === 'L' || m === 'R' || m === 'N' ? MARK_LABEL[m] : '—';
            }),
          ]),
        ],
      };
      const riskSheet: Sheet = {
        name: 'At risk',
        widths: [26, 30, 18, 10, 12, 12, 12, 14],
        bold: [0],
        rows: [['Name', 'Email', 'Phone', 'Classes', 'Came (any)', 'Came live', 'Watched rec', 'Last activity'], ...risky.map((r): Cell[] => [r.name, r.email, r.phone, r.total, r.engaged, r.live, r.rec, r.lastSeen ? pkDate(r.lastSeen) : 'Never'])],
      };
      const weekSheet: Sheet = {
        name: 'Weekly',
        widths: [14, 9, 9, 12, ...MARKS.map(() => 14)],
        bold: [0],
        rows: [
          ['Week from', 'Classes', 'Live %', 'Came at all %', ...MARKS.map((m) => MARK_LABEL[m])],
          ...weeks.map((w): Cell[] => [w.week, w.sessions, livePct(w.counts), engagedPct(w.counts), ...MARKS.map((m) => w.counts[m])]),
        ],
      };
      const charts: Sheet = { name: 'Charts', rows: [['Charts']], bold: [0], pictures: pics };
      saveFile(makeXlsx([summary, charts, classes, studentsSheet, matrix, weekSheet, riskSheet]), `${base}_activity_report.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e) {
      console.error(e);
      setMsg('The file could not be made. Try again.');
    } finally {
      setBusy('');
    }
  }

  async function exportClass(s: RSession) {
    if (!(await note('class'))) return;
    const groups = MARKS.map((m) => ({ m, list: students.filter((_, i) => s.marks[i] === m) }));
    const rows: Cell[][] = [
      ['Class activity'],
      ['Batch', `${batch.course} · ${batch.title}`],
      ['Class', `${s.subject} · ${s.title}`],
      ['Date', `${pkDate(s.at)} ${pkTime(s.at)}`],
      [],
      ['Group', 'Name', 'Email', 'Phone'],
      ...groups.flatMap((g) => g.list.map((st): Cell[] => [MARK_LABEL[g.m], st.name, st.email, st.phone])),
    ];
    saveFile(makeXlsx([{ name: 'Class', rows, bold: [0, 5], widths: [18, 28, 32, 18] }]), `${fileSafe(s.subject)}_${pkDate(s.at)}_class_${s.id}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  async function chartPng(ref: React.RefObject<SVGSVGElement | null>, name: string) {
    if (!ref.current || !(await note('chart'))) return;
    saveFile(await svgToPng(ref.current), `${base}_${name}.png`, 'image/png');
  }

  return (
    <div className="print-area space-y-5">
      {/* Filters */}
      <div className="card no-print flex flex-wrap items-center gap-2 p-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-paper p-1">
          {PERIODS.map((p) => (
            <button key={p.key} onClick={() => setPeriod(p.key)} className={`rounded-lg px-3 py-1.5 text-sm ${period === p.key ? 'bg-surface font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}>
              {p.label}
            </button>
          ))}
        </div>
        {period === 'custom' && (
          <span className="flex items-center gap-1 text-sm">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="input w-auto py-1.5" aria-label="From" />
            <span className="text-muted">to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input w-auto py-1.5" aria-label="To" />
          </span>
        )}
        <select value={subject ?? ''} onChange={(e) => setSubject(e.target.value ? Number(e.target.value) : null)} className="input w-auto py-1.5" aria-label="Subject">
          <option value="">All subjects</option>
          {subjects.map(([id, t]) => (
            <option key={id} value={id}>{t}</option>
          ))}
        </select>
        <div className="ml-auto flex flex-wrap gap-2">
          <button onClick={exportExcel} disabled={!!busy || !shown.length} className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-sm disabled:opacity-50">
            <FileSpreadsheet size={15} /> {busy === 'excel' ? 'Making…' : 'Excel (full report)'}
          </button>
          <button onClick={async () => (await note('print')) && printPage()} disabled={!shown.length} className="btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-sm disabled:opacity-50">
            <Printer size={15} /> Print / PDF
          </button>
        </div>
        {msg && <p className="w-full text-sm text-red-600">{msg}</p>}
      </div>

      <p className="hidden text-sm font-semibold print:block">
        {batch.course} · {batch.title} · {periodText} · {subjectText}
      </p>

      {/* Numbers */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Classes" value={shown.length} sub={subjectText} />
        <Tile label="Students" value={people.length} />
        <Tile label="Came live" value={`${livePct(all)}%`} sub={`${all.B + all.L} of ${all.total}`} color={MARK_COLOR.L} />
        <Tile label="Live + recording" value={all.B} color={MARK_COLOR.B} />
        <Tile label="Recording only" value={all.R} color={MARK_COLOR.R} />
        <Tile label="No activity" value={all.N} sub={`${pct(all.N, all.total)}%`} color={MARK_COLOR.N} />
      </div>

      {shown.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">No live class has taken place in this period yet.</div>
      ) : (
        <>
          {/* Charts */}
          <div className="grid gap-4 2xl:grid-cols-[minmax(0,420px)_1fr]">
            <ChartCard onPng={() => chartPng(donut, 'overall')}>
              <Donut ref={donut} counts={all} title="Overall" />
            </ChartCard>
            <ChartCard onPng={() => chartPng(subjectBars, 'by_subject')}>
              <StackedBars ref={subjectBars} title="By subject" rows={subjRows.map((s) => ({ label: s.subject, sub: `${s.sessions} cl.`, counts: s.counts }))} />
            </ChartCard>
          </div>
          <ChartCard onPng={() => chartPng(weekBars, 'by_week')}>
            <StackedBars ref={weekBars} title="Week by week" rows={weeks.map((w) => ({ label: `Week of ${niceDate(w.week)}`, sub: `${w.sessions} cl.`, counts: w.counts }))} />
          </ChartCard>
          <ChartCard onPng={() => chartPng(classBars, 'by_class')}>
            <StackedBars ref={classBars} title="Class by class" rows={classRows} />
          </ChartCard>

          {/* Classes */}
          <div className="card overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 text-sm font-bold tracking-tight">Classes ({shown.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-paper text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Date</th>
                    <th className="px-3 py-2 text-left font-medium">Subject · class</th>
                    {MARKS.map((m) => (
                      <th key={m} className="px-3 py-2 text-right font-medium">{MARK_LABEL[m]}</th>
                    ))}
                    <th className="px-3 py-2 text-right font-medium">Live %</th>
                  </tr>
                </thead>
                <tbody>
                  {[...shown].reverse().map((s) => {
                    const c = sessionCounts(s);
                    const open = openClass === s.id;
                    return (
                      <Fragment key={s.id}>
                        <tr className="cursor-pointer border-t border-line hover:bg-paper/60" onClick={() => setOpenClass(open ? null : s.id)}>
                          <td className="whitespace-nowrap px-3 py-2">
                            {open ? <ChevronDown size={14} className="mr-1 inline" /> : <ChevronRight size={14} className="mr-1 inline" />}
                            {niceDate(pkDate(s.at))}, {pkTime(s.at)}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-medium">{s.subject}</span> <span className="text-muted">· {s.title}</span>
                            {!s.hasRec && <span className="ml-1 text-xs text-muted">(no recording linked)</span>}
                          </td>
                          {MARKS.map((m) => (
                            <td key={m} className="px-3 py-2 text-right tabular-nums">{c[m]}</td>
                          ))}
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{livePct(c)}%</td>
                        </tr>
                        {open && (
                          <tr className="bg-paper/40">
                            <td colSpan={7} className="px-4 py-3">
                              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                {MARKS.map((m) => {
                                  const list = students.filter((_, i) => s.marks[i] === m);
                                  return (
                                    <div key={m}>
                                      <p className="mb-1 text-xs font-semibold" style={{ color: MARK_COLOR[m] }}>
                                        {MARK_LABEL[m]} ({list.length})
                                      </p>
                                      <ul className="max-h-40 space-y-0.5 overflow-y-auto text-xs">
                                        {list.map((st) => (
                                          <li key={st.id} className="truncate" title={`${st.email}${st.phone ? ` · ${st.phone}` : ''}`}>
                                            {st.name}
                                            {st.phone && <span className="text-muted"> · {st.phone}</span>}
                                          </li>
                                        ))}
                                        {!list.length && <li className="text-muted">—</li>}
                                      </ul>
                                    </div>
                                  );
                                })}
                              </div>
                              <button onClick={() => exportClass(s)} className="mt-3 inline-flex items-center gap-1 text-xs text-brand-dark hover:underline">
                                <Download size={13} /> Excel for this class
                              </button>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Students */}
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
              <h2 className="text-sm font-bold tracking-tight">Students ({visible.length})</h2>
              <div className="no-print flex flex-wrap gap-1">
                {(['all', 'B', 'L', 'R', 'N', 'risk'] as Filter[]).map((f) => (
                  <button key={f} onClick={() => setShow(f)} className={`rounded-full border px-2.5 py-0.5 text-xs ${show === f ? 'border-brand bg-brand/10 text-brand-dark' : 'border-line text-muted hover:text-ink'}`}>
                    {f === 'all' ? 'All' : f === 'risk' ? `At risk (${risky.length})` : MARK_LABEL[f]}
                  </button>
                ))}
              </div>
              <div className="no-print relative ml-auto">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a student…" className="input w-48 py-1 pl-7 text-sm" />
              </div>
            </div>
            <div className="max-h-[32rem] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-paper text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Name</th>
                    <th className="px-3 py-2 text-right font-medium">Classes</th>
                    {MARKS.map((m) => (
                      <th key={m} className="px-3 py-2 text-right font-medium">{MARK_LABEL[m]}</th>
                    ))}
                    <th className="px-3 py-2 text-right font-medium">Came at all</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r: StudentRow) => (
                    <tr key={r.id} className="border-t border-line">
                      <td className="px-3 py-2">
                        <span className="font-medium">{r.name}</span>
                        {riskIds.has(r.id) && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-red-50 px-1.5 text-[11px] text-red-700">
                            <AlertTriangle size={11} /> at risk
                          </span>
                        )}
                        <span className="block text-xs text-muted">
                          {r.email}
                          {r.phone && (
                            <>
                              {' · '}
                              <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} className="hover:text-ink">{r.phone}</a>
                              {waLink(r.phone) && (
                                <a href={waLink(r.phone)!} target="_blank" rel="noopener noreferrer" className="no-print ml-1.5 rounded-full bg-green-50 px-1.5 text-[11px] text-green-700 hover:bg-green-100">
                                  WhatsApp
                                </a>
                              )}
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.total}</td>
                      {MARKS.map((m) => (
                        <td key={m} className="px-3 py-2 text-right tabular-nums">{r[m as keyof Counts]}</td>
                      ))}
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.pct}%</td>
                    </tr>
                  ))}
                  {!visible.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-muted">No students here.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="no-print flex flex-wrap items-center gap-2 border-t border-line px-4 py-2 text-xs text-muted">
              <AlertTriangle size={13} className="text-red-600" />
              At risk = came (live or recording) to
              <input type="number" min={0} max={50} value={threshold} onChange={(e) => setThreshold(Math.max(0, Math.min(50, Number(e.target.value) || 0)))} className="input w-14 px-2 py-0.5 text-xs" aria-label="At risk threshold" />
              classes or fewer in this period.
            </div>
          </div>
        </>
      )}

      <p className="text-xs text-muted">
        Live = in the class at least 5 minutes (or a quarter of a short class), or opened it in the Zoom app. Recording = watched that class&rsquo;s recording at least 5 minutes, or to the end (only the recording linked to the class counts). Students who joined the batch after a class are not counted for it.
      </p>
    </div>
  );
}
