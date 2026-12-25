'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, KeyRound, Pencil, Plus, Search, X } from 'lucide-react';
import { PhoneInput } from '@/components/PhoneInput';
import { useKeepForm } from '@/components/useKeepForm';
import { PhoneNote, usePhoneCheck } from '@/components/usePhoneCheck';
import { enrollUser, setUserPassword, updateUser } from '@/app/actions/users';
import { setEnrollmentStatus } from '@/app/actions/content';

export type Info = { id: number; name: string; email: string; phone: string; city: string; country: string; role: string };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

/** The User info tab: read view, or the edit form after "Edit". */
export function InfoPanel({ u, self }: { u: Info; self: boolean }) {
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const { state, onSubmit, pending } = useKeepForm(async (p: Awaited<ReturnType<typeof updateUser>>, f: FormData) => {
    const r = await updateUser(u.id, p, f);
    if (r.ok) {
      setEditing(false);
      router.refresh();
    }
    return r;
  });
  const phone = usePhoneCheck(state);

  if (!editing)
    return (
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold tracking-tight">User info</h2>
          <button className="btn-ghost" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
        </div>
        {state?.ok && <p className="mb-3 rounded-xl bg-green-50 px-3 py-2 text-sm text-green-700">Saved.</p>}
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {[
            ['Full name', u.name],
            ['Email', u.email],
            ['WhatsApp number', u.phone],
            ['Role', u.role],
            ['City', u.city],
            ['Country', u.country],
          ].map(([k, v]) => (
            <div key={k} className="border-b border-line pb-2">
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt>
              <dd className="mt-1 font-medium">
                {k === 'WhatsApp number' && v ? (
                  <a className="text-brand-dark hover:underline" href={`https://wa.me/${v.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">{v}</a>
                ) : (
                  <span className={k === 'Role' ? 'capitalize' : ''}>{v || '—'}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );

  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-5">
      <h2 className="font-bold tracking-tight">Edit user</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><input name="name" defaultValue={u.name} required maxLength={120} className="input" /></Field>
        <Field label="Email"><input name="email" type="email" defaultValue={u.email} required maxLength={200} className="input" /></Field>
        <div>
          <Field label="WhatsApp number"><PhoneInput defaultValue={u.phone} check={phone.props} /></Field>
          <PhoneNote message={phone.message} />
        </div>
        <Field label="Role">
          <select name="role" defaultValue={u.role} className="input" disabled={self}>
            <option value="student">Student</option>
            <option value="trainer">Trainer</option>
            <option value="admin">Admin</option>
          </select>
          {self && <input type="hidden" name="role" value={u.role} />}
        </Field>
        <Field label="City"><input name="city" defaultValue={u.city} maxLength={80} className="input" /></Field>
        <Field label="Country"><input name="country" defaultValue={u.country} maxLength={80} className="input" /></Field>
      </div>
      <p className="text-xs text-muted">A new email or role signs this user out, so the change applies at once.</p>
      {state?.error && !phone.isPhoneError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
        <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

export function PasswordPanel({ userId }: { userId: number }) {
  const [open, setOpen] = useState(false);
  const { state, onSubmit, pending } = useKeepForm(async (p: Awaited<ReturnType<typeof setUserPassword>>, f: FormData) => {
    const r = await setUserPassword(userId, p, f);
    if (r.ok) setOpen(false);
    return r;
  });
  return (
    <div>
      {!open ? (
        <button className="btn-ghost" onClick={() => setOpen(true)}><KeyRound size={15} /> Set new password</button>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
          <input name="password" type="text" autoComplete="off" required minLength={8} maxLength={200} placeholder="New password" className="input w-52 py-1.5" />
          <button className="btn-primary py-1.5" disabled={pending}>{pending ? '…' : 'Set'}</button>
          <button type="button" className="btn-ghost py-1.5" onClick={() => setOpen(false)}><X size={15} /></button>
        </form>
      )}
      {state?.error && <p className="mt-1 text-xs text-red-600">{state.error}</p>}
      {state?.ok && <p className="mt-1 text-xs text-green-700">Password set. They were signed out; share the new one with them.</p>}
    </div>
  );
}

const SORT = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export type Avail = { id: number; title: string; course: string; status: string; ended: boolean; enrolled: boolean; over: boolean };

/** Enroll the student in one or more batches: search, tick, optional expiry, Enroll. */
export function EnrollPanel({ userId, batches }: { userId: number; batches: Avail[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hidden, setHidden] = useState(false); // private and draft batches
  const [ended, setEnded] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [expires, setExpires] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    // By default only batches students can be in: published, or coming soon (enrol early, publish on the day).
    return batches
      .filter(
        (b) =>
          (hidden || b.status === 'published' || b.status === 'coming_soon') &&
          (ended || !b.ended) &&
          (!t || String(b.id) === t || b.title.toLowerCase().includes(t) || b.course.toLowerCase().includes(t))
      )
      // Course A–Z, then the newest batch number first (Batch #28 before #27 … before #9).
      .sort((x, y) => SORT.compare(x.course, y.course) || SORT.compare(y.title, x.title) || y.id - x.id);
  }, [batches, q, hidden, ended]);

  if (!open)
    return (
      <div className="flex items-center gap-3">
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Enroll in courses</button>
        {msg && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</p>}
      </div>
    );

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="font-bold tracking-tight">Enroll in courses</h3>
        <button className="rounded-lg p-1.5 text-muted hover:bg-paper" onClick={() => setOpen(false)} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by ID, course or batch" className="input pl-9" />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Include private and drafts</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={ended} onChange={(e) => setEnded(e.target.checked)} /> Include ended</label>
      </div>
      <ul className="mt-4 max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
        {list.length === 0 && <li className="p-4 text-sm text-muted">No batches to show.</li>}
        {list.map((b) => {
          const on = picked.includes(b.id);
          const has = b.enrolled && !b.over; // in it with access: shown, so a search never looks empty, but nothing to do
          return (
            <li key={b.id}>
              <label className={`flex items-center gap-3 px-4 py-3 transition ${has ? 'opacity-60' : 'cursor-pointer hover:bg-paper'} ${on ? 'bg-brand-soft/40' : ''}`}>
                <input type="checkbox" className="h-4 w-4 accent-[#f48a33]" checked={on} disabled={has} onChange={() => setPicked(on ? picked.filter((x) => x !== b.id) : [...picked, b.id])} />
                <span className="w-12 shrink-0 text-xs text-muted">#{b.id}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.title}</span>
                  <span className="block truncate text-xs text-muted">{b.course}</span>
                </span>
                {b.enrolled && (
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.over ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700'}`}>
                    {b.over ? 'Access ended · tick to give it again' : 'Already enrolled'}
                  </span>
                )}
                <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold capitalize text-muted">
                  {b.ended ? 'Ended' : b.status.replace('_', ' ')}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          Access until (optional)
          <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="input w-auto py-1.5" />
        </label>
        <button
          className="btn-primary"
          disabled={pending || !picked.length}
          onClick={() =>
            start(async () => {
              const r = await enrollUser(userId, picked, expires);
              setMsg(r.ok ? { ok: true, text: `Enrolled in ${r.count} batch${r.count === 1 ? '' : 'es'}.` } : { ok: false, text: r.error || 'Failed.' });
              if (r.ok) {
                setPicked([]);
                setOpen(false);
                router.refresh();
              }
            })
          }
        >
          <Check size={16} /> {pending ? 'Enrolling…' : `Enroll${picked.length ? ` (${picked.length})` : ''}`}
        </button>
      </div>
      {msg && !msg.ok && <p className="mt-2 text-right text-sm text-red-600">{msg.text}</p>}
    </div>
  );
}

/** Unenroll keeps the row (and progress) and only removes access; Enroll again gives it back. */
export function EnrollmentAction({ id, blocked }: { id: number; blocked: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState('');
  return (
    <span className="inline-flex flex-col items-end">
      <button
        disabled={pending}
        className={`text-xs font-semibold hover:underline ${blocked ? 'text-green-700' : 'text-red-600'}`}
        onClick={() => {
          if (!blocked && !confirm('Unenroll? The student loses access; their progress is kept.')) return;
          start(async () => {
            const r = await setEnrollmentStatus(id, blocked ? 'allowed' : 'blocked');
            if (!r.ok) setErr(r.error);
            else router.refresh();
          });
        }}
      >
        {blocked ? 'Enroll again' : 'Unenroll'}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
