'use client';

import { useState, useTransition } from 'react';
import { Check, EyeOff, Star } from 'lucide-react';
import { setReviewStatus } from '@/app/actions/reviews';

export type ModRow = {
  id: number; name: string; email: string; course: string; rating: number; body: string;
  hasVideo: boolean; status: 'pending' | 'approved' | 'hidden'; updated: string;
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
              {r.hasVideo && (
                <video src={`/api/review-video/${r.id}`} controls playsInline preload="metadata" className="aspect-[9/12] w-full rounded-xl bg-night object-contain md:aspect-auto md:max-h-80" />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs text-muted">The website shows only the first name and the first letter of the last name, with the course.</p>
    </div>
  );
}
