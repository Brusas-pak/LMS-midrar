'use client';

import { useEffect, useState, useTransition } from 'react';
import { Eye, EyeOff, Mail, Printer, Trophy, X } from 'lucide-react';
import { emailResults, setPassPercent, setPublished } from '@/app/actions/results';
import { ResultCard } from '@/components/ResultCard';
import { ordinal, type BatchResult, type ResultRow } from '@/lib/resultShared';
import { printPage } from '@/lib/appNative';

const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const MEDAL = ['text-amber-500', 'text-slate-400', 'text-orange-700'];

export function ResultsBoard({
  result: r, canEdit, mailReady, lastMail,
}: { result: BatchResult; canEdit: boolean; mailReady: boolean; lastMail: Record<number, { ok: boolean; at: string }> }) {
  const [pass, setPass] = useState(String(r.passPercent));
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const [card, setCard] = useState<ResultRow | null>(null);
  const [printing, setPrinting] = useState<'sheet' | 'card' | null>(null);

  useEffect(() => {
    if (!card) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setCard(null);
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [card]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; sent?: number; failed?: number }>, done?: string) =>
    start(async () => {
      setMsg('');
      const res = await fn();
      if (!res.ok) return setMsg(res.error || 'Could not save.');
      if (res.sent !== undefined) setMsg(`Emails sent: ${res.sent}${res.failed ? ` · failed: ${res.failed}` : ''}.`);
      else if (done) setMsg(done);
    });

  const print = (what: 'sheet' | 'card') => {
    setPrinting(what);
    setTimeout(() => {
      printPage();
      setPrinting(null);
    }, 50);
  };

  // Top three positions, with everyone who shares them (as in the old result sheets).
  const toppers = [1, 2, 3]
    .map((p) => ({ p, names: r.rows.filter((x) => x.position === p && x.obtained > 0).map((x) => x.name) }))
    .filter((t) => t.names.length);
  const passedCount = r.rows.filter((x) => x.passed).length;

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted">{r.qualification} · {r.course}</p>
          <h1 className="text-2xl font-bold tracking-tight">Results · {r.batch}</h1>
          <p className="mt-1 text-sm text-muted">
            {r.subjects.length} {r.subjects.length === 1 ? 'subject' : 'subjects'} · {r.total} marks · {r.rows.length} students · {passedCount} passed
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${r.published ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
          {r.published ? 'Released to students' : 'Not released yet'}
        </span>
      </div>

      {canEdit && (
        <div className="no-print card flex flex-wrap items-end gap-3 p-4">
          <label className="text-xs text-muted">
            Pass mark per subject
            <span className="mt-1 flex items-center gap-1">
              <input type="number" min={1} max={100} className="input w-20 py-1.5" value={pass} onChange={(e) => setPass(e.target.value)} />
              <span className="text-sm">%</span>
              <button type="button" className="btn-ghost py-1.5" disabled={pending || pass === String(r.passPercent)} onClick={() => run(() => setPassPercent(r.batchId, Number(pass)), 'Pass mark saved.')}>
                Save
              </button>
            </span>
          </label>
          <div className="flex-1" />
          {r.published ? (
            <button type="button" className="btn-ghost" disabled={pending} onClick={() => confirm('Hide the result from students again?') && run(() => setPublished(r.batchId, false), 'Hidden from students.')}>
              <EyeOff size={16} /> Take back
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              disabled={pending || !r.subjects.length}
              onClick={() => confirm('Release this result? Every student of the batch will see their own result card.') && run(() => setPublished(r.batchId, true), 'Released.')}
            >
              <Eye size={16} /> Release to students
            </button>
          )}
          <button
            type="button"
            className="btn-ghost"
            disabled={pending || !r.published || !mailReady}
            title={!mailReady ? 'Email is not set up yet' : !r.published ? 'Release the result first' : ''}
            onClick={() => confirm(`Email the result to all ${r.rows.length} students?`) && run(() => emailResults(r.batchId))}
          >
            <Mail size={16} /> Email all
          </button>
          <button type="button" className="btn-ghost" onClick={() => print('sheet')}>
            <Printer size={16} /> Print sheet
          </button>
          {msg && <p className="w-full text-sm text-muted">{msg}</p>}
          {!mailReady && (
            <p className="w-full text-xs text-muted">
              Email is off: put SMTP_USER and SMTP_PASS (a Gmail address and its App Password) in the server settings to turn it on.
            </p>
          )}
        </div>
      )}

      {!r.subjects.length ? (
        <p className="card p-6 text-sm text-muted">This batch has no exams with questions yet.</p>
      ) : (
        <div className={`card overflow-hidden ${printing === 'sheet' ? 'print-area' : ''}`}>
          <div className="border-b border-line px-5 py-4">
            <p className="hidden text-lg font-bold print:block">{r.course} · {r.batch}</p>
            {toppers.length > 0 && (
              <div className="flex flex-wrap gap-x-6 gap-y-1">
                {toppers.map((t, i) => (
                  <p key={t.p} className="flex items-center gap-1.5 text-sm">
                    <Trophy size={16} className={MEDAL[i]} />
                    <b dir="auto">{t.names.join(' & ')}</b> <span className="text-muted">{ordinal(t.p)}</span>
                  </p>
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-muted">Passing marks are {r.passPercent}% of each subject. Marks in red are below passing.</p>
          </div>
          <ul className="app-only no-print divide-y divide-line">
            {r.rows.map((x) => (
              <li key={x.userId}>
                <button type="button" className="ap-row" disabled={!canEdit} onClick={() => setCard(x)}>
                  <span className="ap-ic bg-paper text-[13px] font-bold tabular-nums">{ordinal(x.position)}</span>
                  <span className="ap-text"><b dir="auto">{x.name}</b><small>{x.obtained} of {r.total} · {x.percent}% · grade {x.grade}</small></span>
                  <span className={`ap-pill ${x.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{x.passed ? 'Pass' : 'Fail'}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className={`overflow-x-auto ${printing === 'sheet' ? '' : 'site-only'}`}>
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/70 text-xs uppercase tracking-wider text-muted">
                  <th className="p-2.5 text-center">Pos.</th>
                  <th className="p-2.5 text-left">Student</th>
                  {r.subjects.map((s) => (
                    <th key={s.id} className="p-2.5 text-center normal-case tracking-normal" dir="auto">
                      {s.title}
                      <span className="block text-[12px] font-normal text-muted">{s.total} · pass {s.passing}</span>
                    </th>
                  ))}
                  <th className="p-2.5 text-center">Total<span className="block text-[12px] font-normal normal-case">of {r.total}</span></th>
                  <th className="p-2.5 text-center">%</th>
                  <th className="p-2.5 text-center">Grade</th>
                  <th className="p-2.5 text-center">Status</th>
                  <th className="no-print p-2.5" />
                </tr>
              </thead>
              <tbody>
                {r.rows.map((x) => {
                  const mail = lastMail[x.userId];
                  return (
                    <tr key={x.userId} className="border-b border-line/60 last:border-0">
                      <td className="p-2.5 text-center font-semibold">{ordinal(x.position)}</td>
                      <td className="p-2.5">
                        <p className="font-medium" dir="auto">{x.name}</p>
                        <p className="no-print text-xs text-muted">
                          {x.email}
                          {mail && <span className={mail.ok ? 'text-emerald-700' : 'text-red-600'}> · {mail.ok ? 'emailed' : 'email failed'}</span>}
                        </p>
                      </td>
                      {r.subjects.map((s) => {
                        const m = x.marks[s.id];
                        return (
                          <td key={s.id} className={`p-2.5 text-center ${x.failed.includes(s.id) ? 'font-bold text-red-600' : ''}`}>
                            {m ?? <span className="text-xs font-normal text-muted">Absent</span>}
                          </td>
                        );
                      })}
                      <td className="p-2.5 text-center font-bold">{x.obtained}</td>
                      <td className="p-2.5 text-center">{x.percent}</td>
                      <td className="p-2.5 text-center font-semibold">{x.grade}</td>
                      <td className={`p-2.5 text-center text-xs font-bold ${x.passed ? 'text-emerald-700' : 'text-red-600'}`}>{x.passed ? 'PASS' : 'FAIL'}</td>
                      <td className="no-print p-2.5 text-right">
                        <span className="inline-flex gap-1.5">
                          {canEdit && r.published && mailReady && (
                            <button
                              type="button"
                              className="btn-ghost px-2.5 py-1 text-xs"
                              disabled={pending}
                              title={`Email the result to ${x.email || x.name}`}
                              onClick={() => confirm(`Email the result to ${x.name}${x.email ? ` (${x.email})` : ''}?`) && run(() => emailResults(r.batchId, [x.userId]))}
                            >
                              <Mail size={13} /> Email
                            </button>
                          )}
                          {canEdit && <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setCard(x)}>Card</button>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {card && (
        <div role="dialog" aria-modal="true" aria-label={`Result card of ${card.name}`} className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4" onClick={() => setCard(null)}>
          <div className="mx-auto max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="no-print mb-2 flex justify-end gap-2">
              <button type="button" className="btn-primary" onClick={() => print('card')}><Printer size={16} /> Print / save PDF</button>
              <button type="button" className="btn-ghost bg-surface" onClick={() => setCard(null)}><X size={16} /> Close</button>
            </div>
            <ResultCard
              course={r.course} batch={r.batch} qualification={r.qualification} subjects={r.subjects} total={r.total}
              passPercent={r.passPercent} row={card} of={r.rows.length} date={today()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
