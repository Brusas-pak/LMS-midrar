'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Pencil } from 'lucide-react';
import { setEnrollmentAccess } from '@/app/actions/content';
import { Drawer } from './Drawer';

const nice = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
/** `n` months after today; the 31st becomes the last day of a shorter month. */
const inMonths = (n: number) => {
  const [y, m, d] = today().split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
};

/** A student's last day in a batch, with a button to change it at any time (admins only; the server checks again). */
export function AccessDate({ id, name, until, batchEnd, expired }: { id: number; name: string; until: string | null; batchEnd: string | null; expired: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const quick = [
    { label: '1 month', d: inMonths(1) },
    { label: '3 months', d: inMonths(3) },
    { label: '6 months', d: inMonths(6) },
    ...(batchEnd && batchEnd >= today() ? [{ label: 'Batch end', d: batchEnd }] : []),
  ];
  const ended = !!batchEnd && batchEnd < today();
  const save = (to: string | null) =>
    start(async () => {
      if (to !== null && to < today() && !confirm(`${nice(to)} has passed, so the course closes for this student now. Continue?`)) return;
      const r = await setEnrollmentAccess(id, to);
      if (!r.ok) return setError(r.error);
      setOpen(false);
      router.refresh();
    });
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDay(until ?? '');
          setError('');
          setOpen(true);
        }}
        className="group inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg text-left hover:text-brand-dark"
        aria-label={`Change access for ${name}: ${until ? nice(until) : 'no limit'}`}
      >
        {until ? nice(until) : 'No limit'}
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${expired ? 'bg-brand text-night' : 'bg-paper text-muted group-hover:text-brand-dark'}`}>
          <Pencil size={11} /> {expired ? 'Give more time' : 'Change'}
        </span>
      </button>
      {open && (
        <Drawer
          title="Access until"
          sub={name}
          icon={<CalendarClock size={18} />}
          onClose={() => setOpen(false)}
          foot={
            <>
              <button type="button" className="btn-ghost" data-close>Cancel</button>
              <button type="button" className="btn-primary" disabled={pending || !day || day === until} onClick={() => save(day)}>
                {pending ? 'Saving…' : 'Save'}
              </button>
            </>
          }
        >
          <label className="block">
            <span className="label">Last day in this course</span>
            <input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <p className="mb-2 mt-5 text-xs font-semibold text-muted">From today</p>
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <button key={q.label} type="button" onClick={() => setDay(q.d)} aria-pressed={day === q.d} className="chip">
                {q.label}
              </button>
            ))}
          </div>
          <p className="mt-5 text-sm text-muted">
            {batchEnd ? `The batch ${ended ? 'ended' : 'ends'} on ${nice(batchEnd)}. ` : 'The batch has no end date. '}
            A later day gives this student more time than the batch.
          </p>
          {until !== null && !ended && (
            <button type="button" className="mt-4 text-sm font-semibold text-brand-dark hover:underline" disabled={pending} onClick={() => save(null)}>
              Remove the limit{batchEnd ? ' (closes with the batch)' : ''}
            </button>
          )}
          {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
        </Drawer>
      )}
    </>
  );
}
