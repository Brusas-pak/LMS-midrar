'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Mail, Plus, Search, Send } from 'lucide-react';
import { CopyId } from '@/components/CopyId';
import { LocationButton } from '@/components/LocationButton';
import { sendLorRequest } from '@/app/actions/lor';
import type { LorCourse } from '@/lib/lor';

const NEXT = [
  ['Checking', 'Fees, attendance and recordings from your LMS record.'],
  ['Viva time', 'Sent here and by email, with the Zoom button.'],
  ['Viva', 'A short talk with the faculty.'],
  ['Letter', 'Your signed letter, here on this page.'],
] as const;

/** Falling petals in the brand colours. CSS only; positions come from the index, so render stays pure. */
function Petals() {
  const colors = ['#f48a33', '#d9701c', '#5A1818', '#D4B27B', '#fdeedf'];
  return (
    <div className="petals" aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          className="petal"
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            ['--dx' as string]: `${((i * 53) % 120) - 60}px`,
            ['--rot' as string]: `${(i % 2 ? 1 : -1) * (240 + ((i * 29) % 300))}deg`,
            ['--dur' as string]: `${2.6 + ((i * 7) % 14) / 10}s`,
            ['--delay' as string]: `${((i * 11) % 9) / 10}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Shown once the request is sent, in place of the form. */
function Sent({ name, course, id }: { name: string; course: string; id: string }) {
  const router = useRouter();
  return (
    <section className="card bubble-in overflow-hidden p-0" role="status">
      <Petals />
      <div className="border-b border-line bg-brand/5 p-6 text-center">
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full border border-brand/40 bg-surface text-brand">
          <CheckCircle2 size={24} />
        </span>
        <h2 className="text-xl font-bold tracking-tight">Request received</h2>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted" dir="auto">
          Assalam u alaikum <span className="font-semibold text-ink">{name}</span>, your LoR request for {course} has reached Al Midrar Institute.
        </p>
      </div>
      <div className="space-y-4 p-5 text-sm">
        {id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/40 p-3">
            <div>
              <p className="text-xs text-muted">Your LoR ID</p>
              <CopyId id={id} className="mt-1 min-h-11" />
            </div>
            <button
              type="button"
              className="btn-primary min-h-11"
              onClick={() => {
                router.push(`/dashboard/lor?id=${id}`, { scroll: false });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Search size={15} /> Check status
            </button>
          </div>
        )}
        <p className="flex items-center gap-2 text-xs text-muted">
          <Mail size={14} className="shrink-0 text-brand" /> A confirmation email with this ID is on its way. Your request and its steps are at the top of this page.
        </p>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted">What happens next</h3>
          <ol className="mt-2 grid gap-2 sm:grid-cols-4">
            {NEXT.map(([t, d], i) => (
              <li key={t} className="rounded-xl border border-line bg-brand/5 p-3">
                <span className="mb-1.5 grid h-6 w-6 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                <span className="block font-semibold">{t}</span>
                <span className="mt-0.5 block text-xs text-muted">{d}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/**
 * New LoR request. Name, phone and city come from the profile; everything can be changed before sending.
 * `initial`: the course to show first (the one finishing); the student can choose another.
 * `folded`: a request is already open, so the form waits behind a button.
 */
export function LorForm({ courses, initial, folded, name, phone, place }: { courses: LorCourse[]; initial: number | null; folded: boolean; name: string; phone: string; place: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ name: string; course: string; id: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [f, setF] = useState({ batchId: initial ? String(initial) : '', fullName: name, age: '', address: place, phone, purpose: '', copy: 'soft', declaration: false });
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    start(async () => {
      const r = await sendLorRequest({
        ...f,
        batchId: Number(f.batchId),
        mapLink: pin ? `https://www.google.com/maps?q=${pin.lat},${pin.lng}` : '',
      });
      if (!r.ok) return setError(r.error || 'Could not send.');
      setSent({ name: f.fullName, course: courses.find((c) => String(c.batchId) === f.batchId)?.label ?? 'your course', id: r.ref ?? '' });
      setOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      router.refresh();
    });
  };

  if (sent) return <Sent {...sent} />;
  if (folded && !open) {
    return (
      <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
        <p className="text-sm text-muted">Need a letter for another course too?</p>
        <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
          <Plus size={15} /> Ask for another letter
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <div>
        <h2 className="text-base font-bold tracking-tight">Ask for a letter</h2>
        <p className="text-sm text-muted">Your attendance, recordings and exams are seen by the faculty from your LMS record.</p>
      </div>

      <label className="block text-sm font-semibold">
        Course
        <select className="input mt-1" required value={f.batchId} onChange={(e) => set('batchId', e.target.value)}>
          <option value="">Choose your course</option>
          {courses.map((c) => <option key={c.batchId} value={c.batchId}>{c.label}</option>)}
        </select>
      </label>

      <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
        <label className="block text-sm font-semibold">
          Full name, as it should be on the letter
          <input className="input mt-1" dir="auto" required maxLength={100} value={f.fullName} onChange={(e) => set('fullName', e.target.value)} />
        </label>
        <label className="block text-sm font-semibold">
          Age
          <input className="input mt-1" type="number" required min={10} max={120} value={f.age} onChange={(e) => set('age', e.target.value)} />
        </label>
      </div>

      <label className="block text-sm font-semibold">
        Address
        <input className="input mt-1" dir="auto" required maxLength={300} placeholder="City, country or full address" value={f.address} onChange={(e) => set('address', e.target.value)} />
      </label>
      <LocationButton
        pin={pin}
        onClear={() => setPin(null)}
        hint="Optional · fills the address for you"
        onPlace={(p) => {
          setPin({ lat: p.lat, lng: p.lng });
          if (p.address) set('address', p.address.slice(0, 300));
        }}
      />

      <label className="block text-sm font-semibold">
        Phone / WhatsApp <span className="font-normal text-muted">(optional)</span>
        <input className="input mt-1" inputMode="tel" maxLength={30} value={f.phone} onChange={(e) => set('phone', e.target.value)} />
      </label>

      <label className="block text-sm font-semibold">
        Your current qualification and why you need the letter
        <textarea
          className="input mt-1 min-h-28"
          dir="auto"
          required
          maxLength={1500}
          placeholder="e.g. BS Computer Science. Applying for an MPhil in Islamic Studies, Fall 2027."
          value={f.purpose}
          onChange={(e) => set('purpose', e.target.value)}
        />
      </label>

      <fieldset>
        <legend className="text-sm font-semibold">Letter</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {([
            ['soft', 'Soft copy', 'Download the signed PDF once it is approved.'],
            ['hard', 'Printed copy', 'A printed, signed letter by post (our team tells you the charges), plus one download.'],
          ] as const).map(([v, t, d]) => (
            <label key={v} className={`flex cursor-pointer gap-2 rounded-xl border p-3 text-sm transition ${f.copy === v ? 'border-brand bg-brand/5' : 'border-line'}`}>
              <input type="radio" name="copy" value={v} checked={f.copy === v} onChange={() => set('copy', v)} className="mt-1" />
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="block text-xs text-muted">{d}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="flex gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={f.declaration} onChange={(e) => set('declaration', e.target.checked)} />
        <span>I confirm that my fees are cleared, I have watched all the lecture recordings, and I am ready for a short viva.</span>
      </label>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="submit" className="btn-primary" disabled={pending || !f.declaration}>
        <Send size={15} /> {pending ? 'Sending…' : 'Send request'}
      </button>
    </form>
  );
}
