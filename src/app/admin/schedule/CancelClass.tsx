'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarX2 } from 'lucide-react';
import { takeClassOff } from '@/app/actions/schedule';
import { Drawer } from '@/components/Drawer';
import { offText, type OffHow } from '@/lib/noticeText';

const CHOICES: { how: OffHow; label: string; text: string; done: string }[] = [
  { how: 'cancelled', label: 'Cancelled this week', text: 'No class this week. The Zoom class is removed.', done: 'Cancel class' },
  { how: 'postponed', label: 'Postponed to a new time', text: 'The same class moves, in Zoom too.', done: 'Postpone class' },
  { how: 'undecided', label: 'Postponed, time not decided', text: 'The Zoom class is removed. Send the new time in the schedule when it is known.', done: 'Postpone class' },
];

/** "2026-12-26T20:30" in Pakistan time. */
const pk = (ms: number) => new Date(ms + 5 * 3600_000).toISOString().slice(0, 16);
const nowMs = () => Date.now();

type Props = { id: number; subject: string; batch: string; startAt: number; movable: boolean };

function CancelDrawer({ id, subject, batch, startAt, movable, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const [now] = useState(nowMs);
  const [how, setHow] = useState<OffHow>('cancelled');
  const [when, setWhen] = useState(pk(startAt + 86_400_000)); // first guess: tomorrow, same time
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const pick = CHOICES.find((c) => c.how === how)!;
  const save = () =>
    start(async () => {
      setError('');
      const r = await takeClassOff(id, how, how === 'postponed' ? when : '', note).catch(() => null);
      if (!r?.ok) return setError(r?.error || 'No connection. Nothing was changed; try again.');
      onClose();
      router.refresh();
    });
  return (
    <Drawer
      title={`${subject} class`}
      sub={batch}
      icon={<CalendarX2 size={18} />}
      onClose={onClose}
      foot={
        <>
          <button type="button" data-close className="btn-ghost min-h-11 justify-center" disabled={pending}>Keep class</button>
          <button type="button" className="btn-primary min-h-11 justify-center" disabled={pending || (how === 'postponed' && !when)} onClick={save}>
            {pending ? 'Working…' : pick.done}
          </button>
        </>
      }
    >
      <fieldset className="space-y-2" disabled={pending}>
        <legend className="mb-2 text-sm font-semibold">What happened?</legend>
        {CHOICES.map((c) => {
          const off = c.how === 'postponed' && !movable;
          return (
            <label key={c.how} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 ${how === c.how ? 'border-brand bg-brand/5' : 'border-line'} ${off ? 'cursor-not-allowed opacity-60' : ''}`}>
              <input type="radio" name="how" className="mt-1" checked={how === c.how} disabled={off} onChange={() => setHow(c.how)} />
              <span>
                <span className="block text-sm font-semibold">{c.label}</span>
                <span className="block text-xs text-muted">{off ? 'Join is already open for this class, so it cannot move now.' : c.text}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {how === 'postponed' && (
        <label className="mt-4 block text-sm font-semibold">
          New day and time (Pakistan)
          <input type="datetime-local" className="input mt-1.5 font-normal" value={when} min={pk(now)} disabled={pending} onChange={(e) => setWhen(e.target.value)} />
        </label>
      )}
      <label className="mt-4 block text-sm font-semibold">
        Note for the students <span className="font-normal text-muted">(optional)</span>
        <textarea dir="auto" rows={4} maxLength={3000} className="input mt-1.5 font-normal" value={note} disabled={pending} onChange={(e) => setNote(e.target.value)}
          placeholder="The reason, or paste the office's WhatsApp message." />
      </label>
      <p className="mt-4 text-sm font-semibold">Students will read</p>
      <p dir="auto" className="mt-1.5 break-words rounded-xl bg-paper p-3.5 text-sm">{offText(how, subject, pk(startAt), when, pk(now).slice(0, 10), note)}</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    </Drawer>
  );
}

/** Beside a class of today: cancel or postpone it, and tell its students. */
export function CancelClassButton(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Cancel or postpone ${p.subject}`} onClick={() => setOpen(true)}
        className="tap inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-line px-3 text-xs font-semibold sm:h-9 sm:px-3.5 text-red-700 hover:border-red-600">
        Cancel
      </button>
      {open && <CancelDrawer {...p} onClose={() => setOpen(false)} />}
    </>
  );
}
