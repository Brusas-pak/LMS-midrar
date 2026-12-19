'use client';

import { useState, useTransition } from 'react';
import { Check, Download, EyeOff, Star, Upload } from 'lucide-react';
import { setReviewStatus } from '@/app/actions/reviews';

export type ModRow = {
  v?: number;
  id: number; name: string; email: string; course: string; rating: number; body: string;
  hasVideo: boolean; edited: boolean; status: 'pending' | 'approved' | 'hidden'; updated: string;
};

const FILTERS = [
  ['pending', 'Waiting'],
  ['approved', 'On the website'],
  ['hidden', 'Hidden'],
] as const;

/** Reviews students sent from their accounts. The admin only approves or hides them. */
export function ReviewModeration({ initial }: { initial: ModRow[] }) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<ModRow['status']>(initial.some((r) => r.status === 'pending') ? 'pending' : 'approved');
  const [pending, start] = useTransition();
  const [err, setErr] = useState('');
  const shown = rows.filter((r) => r.status === filter);

  const act = (id: number, status: 'approved' | 'hidden') =>
    start(async () => {
      setErr('');
      const res = await setReviewStatus(id, status);
      if (res.ok) setRows((list) => list.map((r) => (r.id === id ? { ...r, status } : r)));
      else setErr(res.error);
    });

  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([id, label]) => {
          const n = rows.filter((r) => r.status === id).length;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${filter === id ? 'bg-brand text-white' : 'bg-paper text-muted hover:text-ink'}`}
            >
              {label} <span className="opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
      {shown.length === 0 ? (
        <p className="card mt-5 p-6 text-sm text-muted">
          {filter === 'pending'
            ? 'No new reviews. Students write them from their account (menu → Write a review, or the card on My Courses).'
            : 'Nothing here.'}
        </p>
      ) : (
        <ul className="mt-5 space-y-4">
          {shown.map((r) => (
            <li key={r.id} className="card grid gap-4 p-5 md:grid-cols-[1fr_240px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold tracking-tight">{r.name}</span>
                  <span className="text-xs text-muted">{r.email}</span>
                </div>
                <p className="text-sm text-muted">{r.course} · {r.updated}</p>
                <span className="mt-2 flex gap-0.5" aria-label={`${r.rating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} className={n <= r.rating ? 'fill-brand text-brand' : 'text-line'} />)}
                </span>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed">{r.body}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {r.status !== 'approved' && (
                    <button type="button" className="btn-primary" disabled={pending} onClick={() => act(r.id, 'approved')}>
                      <Check size={16} /> Show on website
                    </button>
                  )}
                  {r.status !== 'hidden' && (
                    <button type="button" className="btn-ghost" disabled={pending} onClick={() => act(r.id, 'hidden')}>
                      <EyeOff size={16} /> Hide
                    </button>
                  )}
                </div>
              </div>
              {r.hasVideo && <VideoTools row={r} onEdited={() => setRows((list) => list.map((x) => (x.id === r.id ? { ...x, edited: true, v: Date.now() } : x)))} />}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs text-muted">The website shows only the first name and the first letter of the last name, with the course.</p>
    </div>
  );
}

/** The video with Download (to edit it) and Upload edited video. The student's own video is always kept. */
function VideoTools({ row, onEdited }: { row: ModRow; onEdited: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(mp4|mov|m4v|webm)$/i.test(f.name)) return setMsg({ ok: false, text: 'Use an MP4, MOV or WebM video.' });
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/review-video/${row.id}?name=${encodeURIComponent(f.name)}`, { method: 'PUT', body: f })
      .then((r) => r.json())
      .catch(() => ({ ok: false, error: 'Upload stopped. Try again.' }));
    setBusy(false);
    if (res.ok) {
      onEdited();
      setMsg({ ok: true, text: 'Edited video is now used.' });
    } else setMsg({ ok: false, text: res.error });
  };
  return (
    <div className="space-y-2">
      <video key={row.v ?? 0} src={`/api/review-video/${row.id}${row.v ? `?v=${row.v}` : ''}`} controls playsInline preload="metadata" className="aspect-[9/12] w-full rounded-xl bg-night object-contain md:aspect-auto md:max-h-80" />
      <div className="flex flex-wrap gap-2 text-sm">
        <a href={`/api/review-video/${row.id}?download=1`} className="btn-ghost px-3 py-1.5"><Download size={15} /> Download</a>
        <label className={`btn-ghost cursor-pointer px-3 py-1.5 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          <Upload size={15} /> {busy ? 'Uploading…' : 'Upload edited'}
          <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      </div>
      {row.edited && (
        <p className="text-xs text-muted">
          Edited by the office. <a className="font-semibold text-brand-dark hover:underline" href={`/api/review-video/${row.id}?original=1&download=1`}>Student&rsquo;s original</a>
        </p>
      )}
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
    </div>
  );
}
