'use client';

import { useState, useTransition } from 'react';
import { MessageCircle } from 'lucide-react';
import { setCounselingStatus } from '@/app/actions/instructors';
import { COUNSELING_STATUS, type CounselingStatus } from '@/lib/counseling';

export type CounselingRow = {
  id: number;
  name: string;
  phone: string;
  email: string;
  kind: string;
  mode: string;
  counsellor: string;
  preferred: string;
  message: string;
  status: CounselingStatus;
  note: string;
  at: string;
};

const TONE: Record<CounselingStatus, string> = {
  new: 'bg-brand-soft text-brand-dark',
  contacted: 'bg-blue-50 text-blue-700',
  done: 'bg-emerald-50 text-emerald-700',
  closed: 'bg-paper text-muted',
};

export function CounselingRequests({ rows }: { rows: CounselingRow[] }) {
  if (!rows.length) return <p className="card p-6 text-sm text-muted">No requests yet. They appear here when someone fills the form on the counseling page.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <Request key={r.id} r={r} />
      ))}
    </ul>
  );
}

function Request({ r }: { r: CounselingRow }) {
  const [status, setStatus] = useState<CounselingStatus>(r.status);
  const [note, setNote] = useState(r.note);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const changed = status !== r.status || note !== r.note;
  const wa = `https://wa.me/${r.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Assalam u alaikum ${r.name}, this is Al Midrar about your ${r.kind} request.`)}`;
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">
            {r.name} <span className="font-normal text-muted">· {r.kind}</span>
          </p>
          <p className="text-xs text-muted">
            {r.at} · {r.mode === 'in_person' ? 'In person' : 'Online'}
            {r.counsellor && ` · wants ${r.counsellor}`}
            {r.preferred && ` · prefers ${r.preferred}`}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[r.status]}`}>{COUNSELING_STATUS[r.status]}</span>
      </div>
      {r.message && <p className="mt-2 whitespace-pre-line rounded-xl bg-paper p-3 text-sm">{r.message}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-ghost py-1.5">
          <MessageCircle size={15} /> {r.phone}
        </a>
        {r.email && <a href={`mailto:${r.email}`} className="text-brand-dark hover:underline">{r.email}</a>}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[160px_1fr_auto]">
        <select className="input py-1.5" value={status} onChange={(e) => setStatus(e.target.value as CounselingStatus)} disabled={pending}>
          {Object.entries(COUNSELING_STATUS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <input className="input py-1.5" placeholder="Note for the office (not shown to the person)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} disabled={pending} />
        <button
          type="button"
          className="btn-primary py-1.5"
          disabled={!changed || pending}
          onClick={() =>
            start(async () => {
              const res = await setCounselingStatus(r.id, status, note);
              setMsg(res.ok ? 'Saved.' : res.error);
            })
          }
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
      {msg && <p className="mt-1 text-xs text-muted">{msg}</p>}
    </li>
  );
}
