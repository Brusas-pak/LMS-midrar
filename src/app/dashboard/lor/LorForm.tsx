'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Send } from 'lucide-react';
import { LocationButton } from '@/components/LocationButton';
import { sendLorRequest } from '@/app/actions/lor';
import type { LorCourse } from '@/lib/lor';

/** New LoR request. Name, phone and city come from the profile; everything can be changed before sending. */
export function LorForm({ courses, name, phone, place }: { courses: LorCourse[]; name: string; phone: string; place: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [f, setF] = useState({ batchId: courses.length === 1 ? String(courses[0].batchId) : '', fullName: name, age: '', address: place, phone, purpose: '', copy: 'soft', declaration: false });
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
      router.refresh();
    });
  };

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
