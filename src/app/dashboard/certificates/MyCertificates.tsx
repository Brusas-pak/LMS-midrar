'use client';

import { PHONE_INPUT } from '@/lib/phone';
import { useMemo, useRef, useState, useTransition } from 'react';
import { Award, CircleCheck, Download, Loader2, LocateFixed, Printer, ShieldCheck, X } from 'lucide-react';
import { cancelHardCopy, requestHardCopy } from '@/app/actions/certificates';
import { imgUrl } from '@/components/ImageUpload';
import { CertificateCanvas, type CertificateHandle, type CertValues } from '@/components/CertificateCanvas';
import { certDate, type Fields } from '@/lib/certificateFields';

export type RequestStatus = 'pending' | 'printed' | 'posted' | 'cancelled';
export type MyCert = {
  id: number; name: string; course: string; issuedOn: string; code: string; title: string;
  template: { imageKey: string; width: number; height: number; fields: Fields };
  request: { id: number; status: RequestStatus; note: string } | null;
};

const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: 'Printed copy asked for. The office will print it soon.',
  printed: 'Printed. It will be posted soon.',
  posted: 'Posted to you.',
  cancelled: 'Request cancelled.',
};

const origin = () => (typeof window === 'undefined' ? '' : window.location.origin);

export function MyCertificates({ certs }: { certs: MyCert[] }) {
  if (!certs.length)
    return (
      <div className="card mt-6 grid place-items-center p-10 text-center text-sm text-muted">
        <Award className="mb-2 text-brand" size={28} />
        No certificates yet. They appear here when the institute gives one to you.
      </div>
    );
  return (
    <div className="mt-6 space-y-8">
      {certs.map((c) => (
        <CertCard key={c.id} c={c} />
      ))}
    </div>
  );
}

function CertCard({ c }: { c: MyCert }) {
  const ref = useRef<CertificateHandle>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const template = useMemo(
    () => ({ imageUrl: imgUrl(c.template.imageKey), width: c.template.width, height: c.template.height, fields: c.template.fields }),
    [c.template]
  );
  const values = useMemo<CertValues>(
    () => ({ name: c.name, course: c.course, date: certDate(c.issuedOn), code: c.code, verifyUrl: `${origin()}/verify/${c.code}` }),
    [c]
  );
  const open = c.request && c.request.status !== 'cancelled';

  return (
    <article className="card overflow-hidden">
      <div className="bg-paper/60 p-3 sm:p-5">
        <CertificateCanvas ref={ref} template={template} values={values} />
      </div>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-bold tracking-tight">{c.title}</h2>
            <p className="text-sm text-muted">
              {certDate(c.issuedOn)} · <span className="font-mono">{c.code}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/verify/${c.code}`} target="_blank" rel="noreferrer" className="btn-ghost">
              <ShieldCheck size={16} /> Verify link
            </a>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await ref.current?.pdf(`${c.title} - ${c.name}`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Download size={16} /> {busy ? 'Making PDF…' : 'Download PDF'}
            </button>
          </div>
        </div>

        {open ? (
          <RequestState c={c} />
        ) : asking ? (
          <HardCopyForm c={c} onDone={() => setAsking(false)} />
        ) : (
          <button type="button" className="btn-ghost" onClick={() => setAsking(true)}>
            <Printer size={16} /> Ask for a printed copy
          </button>
        )}
      </div>
    </article>
  );
}

function RequestState({ c }: { c: MyCert }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const r = c.request!;
  return (
    <div className="rounded-xl bg-brand-soft/60 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium"><Printer size={16} /> {STATUS_TEXT[r.status]}</p>
      {r.note && <p className="mt-1 text-muted">Note from the office: {r.note}</p>}
      {r.status === 'pending' && (
        <button
          type="button"
          className="mt-2 text-xs font-semibold text-red-700 hover:underline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await cancelHardCopy(r.id);
              if (!res.ok) setError(res.error);
            })
          }
        >
          Cancel this request
        </button>
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function HardCopyForm({ c, onDone }: { c: MyCert; onDone: () => void }) {
  const [form, setForm] = useState({ fullName: c.name, phone: '', address: '', city: '', country: 'Pakistan' });
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [error, setError] = useState('');
  /** Like sharing a location on WhatsApp: a map pin for the courier, and the address filled in where it is empty. */
  const attachLocation = () => {
    setLocError('');
    if (!navigator.geolocation) return setLocError('Location is not supported on this device. Please type your address.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
        const lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
        setPin({ lat, lng });
        try {
          // OpenStreetMap turns the pin into a written address (free; only the two numbers are sent).
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
            headers: { 'Accept-Language': 'en' },
          });
          if (res.ok) {
            const d = (await res.json()) as { display_name?: string; address?: Record<string, string> };
            const a = d.address ?? {};
            const city = a.city || a.town || a.village || a.county || '';
            setForm((f) => ({
              ...f,
              address: f.address.trim() ? f.address : String(d.display_name ?? '').slice(0, 500),
              city: f.city.trim() ? f.city : city.slice(0, 80),
              country: a.country ? a.country.slice(0, 80) : f.country,
            }));
          }
        } catch {
          // The pin is still attached; the student can type the address.
        }
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Allow location in your browser, or type your address.'
            : 'We could not get your location. Please try again or type your address.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  };
  const [pending, start] = useTransition();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <form
      className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError('');
          const r = await requestHardCopy(c.id, { ...form, lat: pin?.lat ?? null, lng: pin?.lng ?? null });
          if (!r.ok) return setError(r.error);
          onDone();
        });
      }}
    >
      <p className="text-sm font-semibold sm:col-span-2">Where should we post it?</p>
      <label className="text-xs text-muted">Name<input className="input mt-1" dir="auto" value={form.fullName} onChange={set('fullName')} required /></label>
      <label className="text-xs text-muted">Phone<input className="input mt-1" {...PHONE_INPUT} value={form.phone} onChange={set('phone')} required /></label>
      <label className="text-xs text-muted sm:col-span-2">Address<textarea className="input mt-1 min-h-16" dir="auto" value={form.address} onChange={set('address')} required /></label>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        {pin ? (
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-600/30 bg-emerald-600/10 px-3 py-1 text-xs font-semibold text-emerald-700">
            <CircleCheck size={14} aria-hidden /> Current location attached
            <a href={`https://maps.google.com/?q=${pin.lat},${pin.lng}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">View on map</a>
            <button type="button" className="rounded-full p-0.5 hover:bg-emerald-600/15" aria-label="Remove attached location" onClick={() => setPin(null)}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ) : (
          <button type="button" className="btn-ghost py-1.5 text-xs" onClick={attachLocation} disabled={locating}>
            {locating ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <LocateFixed size={14} aria-hidden />}
            {locating ? 'Getting your location…' : 'Use my current location'}
          </button>
        )}
        <span className="text-[11px] text-muted">Optional · helps us post your printed certificate</span>
        {locError && <p className="w-full text-xs text-red-600" role="alert">{locError}</p>}
      </div>
      <label className="text-xs text-muted">City<input className="input mt-1" value={form.city} onChange={set('city')} required /></label>
      <label className="text-xs text-muted">Country<input className="input mt-1" value={form.country} onChange={set('country')} /></label>
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{pending ? 'Sending…' : 'Send request'}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
