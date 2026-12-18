'use client';

import { useState, useTransition } from 'react';
import { saveHomeStats, type HomeStat } from '@/app/actions/homeStats';

const SUFFIXES = ['', '+', 'K+', 'M+'];

/** The headline numbers on the home page: name, number, ending (+, K+, M+) and whether it shows. */
export function Numbers({ initial }: { initial: HomeStat[] }) {
  const [rows, setRows] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (i: number, patch: Partial<HomeStat>) => {
    setMsg(null);
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  return (
    <div className="card max-w-3xl p-5">
      <div className="hidden grid-cols-[1fr_120px_90px_70px] gap-3 pb-2 text-xs font-bold uppercase tracking-wide text-muted sm:grid">
        <span>Name</span>
        <span>Number</span>
        <span>Ending</span>
        <span>Show</span>
      </div>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.key} className="grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-[1fr_120px_90px_70px] sm:items-center">
            <input className="input col-span-2 sm:col-span-1" value={r.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} aria-label="Name" />
            <input
              className="input"
              inputMode="numeric"
              value={String(r.value)}
              onChange={(e) => set(i, { value: Number(e.target.value.replace(/\D/g, '') || 0) })}
              aria-label={`${r.label}: number`}
            />
            <select className="input" value={r.suffix} onChange={(e) => set(i, { suffix: e.target.value })} aria-label={`${r.label}: ending`}>
              {SUFFIXES.map((s) => (
                <option key={s} value={s}>{s || 'none'}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={r.visible} onChange={(e) => set(i, { visible: e.target.checked })} /> Show
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">
        Preview: {rows.filter((r) => r.visible).map((r) => `${r.value.toLocaleString('en-US')}${r.suffix} ${r.label}`).join(' · ') || 'nothing shown'}
      </p>
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveHomeStats(rows);
              setMsg(res.ok ? { ok: true, text: 'Saved. The home page shows the new numbers.' } : { ok: false, text: res.error });
            })
          }
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
