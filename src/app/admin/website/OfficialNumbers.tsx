'use client';

import { useState, useTransition } from 'react';
import { Check, Flag, Plus } from 'lucide-react';
import { markReportChecked, saveOfficialNumber, type OfficialNumber } from '@/app/actions/officialNumbers';

export type ReportRow = { id: number; phone: string; note: string; status: 'new' | 'checked'; when: string; count: number };

const EMPTY: OfficialNumber = { id: null, phone: '', team: '', designation: '', whatsapp: true, calls: true, active: true };

/** Official numbers the public can verify, and the fake numbers visitors reported. */
export function OfficialNumbers({ numbers, reports }: { numbers: OfficialNumber[]; reports: ReportRow[] }) {
  const [rows, setRows] = useState(numbers);
  const [adding, setAdding] = useState<OfficialNumber | null>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checked, setChecked] = useState<number[]>([]);

  const save = (n: OfficialNumber, done?: () => void) =>
    start(async () => {
      const r = await saveOfficialNumber(n);
      setMsg(r.ok ? { ok: true, text: 'Saved.' } : { ok: false, text: r.error });
      if (r.ok) done?.();
    });
  const set = (i: number, patch: Partial<OfficialNumber>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <div className="card p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold tracking-tight">Official numbers</p>
          {!adding && (
            <button type="button" className="btn-ghost" onClick={() => setAdding({ ...EMPTY })}>
              <Plus size={16} /> Add a number
            </button>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">Visitors see the designation and the team, never a name. For example “Team lead” of “Admissions team”.</p>
        <ul className="mt-4 divide-y divide-line">
          {adding && (
            <li className="py-3">
              <Editor n={adding} onChange={(p) => setAdding({ ...adding, ...p })} />
              <div className="mt-2 flex gap-2">
                <button type="button" className="btn-primary" disabled={pending} onClick={() => save(adding, () => location.reload())}>Add</button>
                <button type="button" className="btn-ghost" onClick={() => setAdding(null)}>Cancel</button>
              </div>
            </li>
          )}
          {rows.map((n, i) => (
            <li key={n.id} className={`py-3 ${n.active ? '' : 'opacity-60'}`}>
              <Editor n={n} onChange={(p) => set(i, p)} />
              <button type="button" className="btn-ghost mt-2" disabled={pending} onClick={() => save(n)}>Save</button>
            </li>
          ))}
        </ul>
        <datalist id="number-designations">
          {['Team lead', 'Coordinator', 'Team member', 'Office', 'Help desk'].map((d) => <option key={d} value={d} />)}
        </datalist>
        <datalist id="number-teams">
          {[...new Set(['Admissions team', 'Student affairs team', 'Accounts team', 'Exams team', 'Al Midrar office', ...rows.map((r) => r.team)])].filter(Boolean).map((t) => <option key={t} value={t} />)}
        </datalist>
        {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
      </div>

      <div className="card p-5">
        <p className="flex items-center gap-2 font-bold tracking-tight"><Flag size={16} className="text-red-600" /> Reported numbers</p>
        <p className="mt-1 text-xs text-muted">Numbers visitors said were pretending to be Al Midrar. Warn students about the ones reported often.</p>
        <ul className="mt-4 space-y-3">
          {reports.map((r) => {
            const isDone = r.status === 'checked' || checked.includes(r.id);
            return (
              <li key={r.id} className={`rounded-xl border border-line p-3 text-sm ${isDone ? 'opacity-60' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{r.phone}</span>
                  <span className="text-xs text-muted">{r.when}{r.count > 1 ? ` · reported ${r.count} times` : ''}</span>
                </div>
                {r.note && <p className="mt-1 text-muted" dir="auto">{r.note}</p>}
                {!isDone && (
                  <button
                    type="button"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-dark"
                    disabled={pending}
                    onClick={() => start(async () => { const x = await markReportChecked(r.id); if (x.ok) setChecked([...checked, r.id]); })}
                  >
                    <Check size={14} /> Mark as checked
                  </button>
                )}
              </li>
            );
          })}
          {reports.length === 0 && <li className="text-sm text-muted">No reports yet.</li>}
        </ul>
      </div>
    </div>
  );
}

function Editor({ n, onChange }: { n: OfficialNumber; onChange: (p: Partial<OfficialNumber>) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-xs text-muted">
        Number
        <input className="input mt-1" inputMode="tel" maxLength={30} placeholder="+92 300 1234567" value={n.phone} onChange={(e) => onChange({ phone: e.target.value })} />
      </label>
      <label className="text-xs text-muted">
        Designation
        <input className="input mt-1" maxLength={60} list="number-designations" placeholder="Team lead" value={n.designation} onChange={(e) => onChange({ designation: e.target.value })} />
      </label>
      <label className="text-xs text-muted">
        Team
        <input className="input mt-1" maxLength={60} list="number-teams" placeholder="Admissions team" value={n.team} onChange={(e) => onChange({ team: e.target.value })} />
      </label>
      <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" checked={n.whatsapp} onChange={(e) => onChange({ whatsapp: e.target.checked })} /> WhatsApp</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={n.calls} onChange={(e) => onChange({ calls: e.target.checked })} /> Calls</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={n.active} onChange={(e) => onChange({ active: e.target.checked })} /> Official now</label>
      </div>
    </div>
  );
}
